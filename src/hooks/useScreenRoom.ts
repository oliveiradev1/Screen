import { useCallback, useEffect, useRef, useState } from 'react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import {
  fetchIceServers,
  getSupabase,
  qualityById,
  stunServers,
  type QualityId,
} from '../lib/screen'

export type Phase = 'joining' | 'ready' | 'full' | 'not-found' | 'error'
export type ConnectionState =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'failed'

export interface PeerInfo {
  id: string
  nick: string
  live: boolean
  hasAudio: boolean
}

export interface StreamStats {
  width: number | null
  height: number | null
  fps: number | null
  bitrate: number | null
  codec: string | null
  rttMs: number | null
}

type Signal =
  | { type: 'hello'; from: string; nick: string; live: boolean }
  | { type: 'stream-state'; from: string; nick: string; live: boolean; hasAudio: boolean }
  | { type: 'offer' | 'answer'; from: string; to: string; description: RTCSessionDescriptionInit }
  | { type: 'ice'; from: string; to: string; candidate: RTCIceCandidateInit }
  | { type: 'bye'; from: string }

interface PeerConnection {
  pc: RTCPeerConnection
  makingOffer: boolean
  ignoreOffer: boolean
  pendingIce: RTCIceCandidateInit[]
  restartTimer: number | null
}

const EMPTY_STATS: StreamStats = {
  width: null,
  height: null,
  fps: null,
  bitrate: null,
  codec: null,
  rttMs: null,
}

export function useScreenRoom(code: string, nick: string, mode: 'create' | 'join') {
  const [phase, setPhase] = useState<Phase>('joining')
  const [error, setError] = useState<string | null>(null)
  const [peers, setPeers] = useState<PeerInfo[]>([])
  const [connection, setConnection] = useState<ConnectionState>('idle')
  const [localStream, setLocalStream] = useState<MediaStream | null>(null)
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({})
  const [localLive, setLocalLive] = useState(false)
  const [localHasAudio, setLocalHasAudio] = useState(false)
  const [quality, setQualityState] = useState<QualityId>('1080p')
  const [notice, setNotice] = useState<string | null>(null)
  const [stats, setStats] = useState<StreamStats>(EMPTY_STATS)

  const myId = useRef(crypto.randomUUID())
  const channelRef = useRef<RealtimeChannel | null>(null)
  const connsRef = useRef(new Map<string, PeerConnection>())
  const peersRef = useRef(new Map<string, PeerInfo>())
  const localStreamRef = useRef<MediaStream | null>(null)
  const localLiveRef = useRef(false)
  const qualityRef = useRef<QualityId>('1080p')
  const iceServersRef = useRef<RTCIceServer[]>(stunServers())
  const statsPrevRef = useRef<{ bytes: number; at: number } | null>(null)

  const syncPeers = useCallback(() => {
    setPeers([...peersRef.current.values()])
  }, [])

  const upsertPeer = useCallback(
    (info: Partial<PeerInfo> & { id: string }) => {
      const current = peersRef.current.get(info.id)
      peersRef.current.set(info.id, {
        nick: 'Alguém',
        live: false,
        hasAudio: false,
        ...current,
        ...info,
      })
      syncPeers()
    },
    [syncPeers],
  )

  const sendSignal = useCallback((signal: Signal) => {
    void channelRef.current?.send({
      type: 'broadcast',
      event: 'signal',
      payload: signal,
    })
  }, [])

  const sendStreamState = useCallback(() => {
    const stream = localStreamRef.current
    sendSignal({
      type: 'stream-state',
      from: myId.current,
      nick,
      live: localLiveRef.current,
      hasAudio: Boolean(stream?.getAudioTracks().length),
    })
  }, [nick, sendSignal])

  const trackPresence = useCallback(() => {
    void channelRef.current?.track({
      peerId: myId.current,
      nick,
      live: localLiveRef.current,
    })
  }, [nick])

  const refreshConnection = useCallback(() => {
    const states = [...connsRef.current.values()].map((c) => c.pc.connectionState)
    if (states.length === 0) setConnection('idle')
    else if (states.includes('connected')) setConnection('connected')
    else if (states.every((s) => s === 'failed')) setConnection('failed')
    else if (states.includes('disconnected')) setConnection('disconnected')
    else setConnection('connecting')
  }, [])

  /* O teto de qualidade é dividido entre os espectadores: com 3 pessoas
     assistindo, cada cópia leva um terço da taxa, para o upload de quem
     transmite não multiplicar. A resolução continua a escolhida. */
  const applySenderParams = useCallback(async (onlyPeerId?: string) => {
    const q = qualityById(qualityRef.current)
    const viewers = Math.max(1, connsRef.current.size)
    const perViewer = Math.round(q.maxBitrate / viewers)
    const targets = onlyPeerId
      ? [connsRef.current.get(onlyPeerId)].filter(Boolean)
      : [...connsRef.current.values()]
    for (const conn of targets as PeerConnection[]) {
      for (const sender of conn.pc.getSenders()) {
        if (!sender.track) continue
        try {
          const params = sender.getParameters()
          if (!params.encodings?.length) params.encodings = [{}]
          if (sender.track.kind === 'video') {
            params.encodings[0].maxBitrate = perViewer
            params.encodings[0].maxFramerate = 60
            params.degradationPreference = 'maintain-resolution'
          } else {
            params.encodings[0].maxBitrate = 192_000
          }
          await sender.setParameters(params)
        } catch {
          /* alguns navegadores recusam parâmetros antes da negociação */
        }
      }
    }
  }, [])

  const preferCodecs = useCallback((pc: RTCPeerConnection) => {
    if (!('getCapabilities' in RTCRtpSender)) return
    const caps = RTCRtpSender.getCapabilities('video')
    if (!caps) return
    const rank = (mime: string) => {
      const m = mime.toLowerCase()
      if (m.includes('vp9')) return 0
      if (m.includes('h264')) return 1
      if (m.includes('vp8')) return 2
      if (m.includes('av1')) return 3
      return 4
    }
    const sorted = [...caps.codecs].sort((a, b) => rank(a.mimeType) - rank(b.mimeType))
    for (const transceiver of pc.getTransceivers()) {
      if (transceiver.sender.track?.kind === 'video' && 'setCodecPreferences' in transceiver) {
        try {
          transceiver.setCodecPreferences(sorted)
        } catch {
          /* preferência é opcional */
        }
      }
    }
  }, [])

  const negotiate = useCallback(
    async (peerId: string) => {
      const conn = connsRef.current.get(peerId)
      if (!conn || conn.makingOffer || conn.pc.signalingState !== 'stable') return
      try {
        conn.makingOffer = true
        await conn.pc.setLocalDescription()
        if (conn.pc.localDescription) {
          sendSignal({
            type: 'offer',
            from: myId.current,
            to: peerId,
            description: conn.pc.localDescription.toJSON(),
          })
        }
      } catch {
        /* a próxima mudança de faixa tenta de novo */
      } finally {
        conn.makingOffer = false
      }
    },
    [sendSignal],
  )

  const closePeer = useCallback(
    (peerId: string) => {
      const conn = connsRef.current.get(peerId)
      if (conn) {
        if (conn.restartTimer) window.clearTimeout(conn.restartTimer)
        conn.pc.close()
        connsRef.current.delete(peerId)
      }
      peersRef.current.delete(peerId)
      syncPeers()
      setRemoteStreams((streams) => {
        if (!(peerId in streams)) return streams
        const next = { ...streams }
        delete next[peerId]
        return next
      })
      refreshConnection()
      void applySenderParams()
    },
    [applySenderParams, refreshConnection, syncPeers],
  )

  const ensureConnection = useCallback(
    (peerId: string): PeerConnection => {
      const existing = connsRef.current.get(peerId)
      if (existing) return existing
      const pc = new RTCPeerConnection({
        iceServers: iceServersRef.current,
        bundlePolicy: 'max-bundle',
      })
      const conn: PeerConnection = {
        pc,
        makingOffer: false,
        ignoreOffer: false,
        pendingIce: [],
        restartTimer: null,
      }
      connsRef.current.set(peerId, conn)
      refreshConnection()

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendSignal({
            type: 'ice',
            from: myId.current,
            to: peerId,
            candidate: event.candidate.toJSON(),
          })
        }
      }
      pc.onnegotiationneeded = () => void negotiate(peerId)
      pc.ontrack = (event) => {
        setRemoteStreams((streams) => {
          const stream = streams[peerId] ?? new MediaStream()
          if (!stream.getTracks().includes(event.track)) stream.addTrack(event.track)
          return { ...streams, [peerId]: stream }
        })
      }
      pc.onconnectionstatechange = () => {
        refreshConnection()
        const state = pc.connectionState
        if (state === 'connected') {
          setNotice((n) => (n?.startsWith('Conexão') ? null : n))
        } else if (state === 'disconnected') {
          setNotice('Conexão instável com alguém da sala. Tentando reconectar.')
          if (conn.restartTimer) window.clearTimeout(conn.restartTimer)
          conn.restartTimer = window.setTimeout(() => {
            if (connsRef.current.get(peerId) === conn && pc.connectionState === 'disconnected') {
              try {
                pc.restartIce()
              } catch {
                /* navegador sem restartIce */
              }
              void negotiate(peerId)
            }
          }, 4000)
        } else if (state === 'failed') {
          setNotice(
            'A conexão com alguém da sala falhou. Uma das redes provavelmente bloqueia a ligação direta e o relay não deu conta. Tente de novo ou troque de rede (sair do Wi-Fi para os dados móveis, por exemplo).',
          )
        }
      }
      return conn
    },
    [negotiate, refreshConnection, sendSignal],
  )

  const attachLocalTracks = useCallback(
    async (onlyPeerId?: string) => {
      const stream = localStreamRef.current
      if (!stream) return
      const peerIds = onlyPeerId ? [onlyPeerId] : [...peersRef.current.keys()]
      for (const peerId of peerIds) {
        const conn = ensureConnection(peerId)
        const pc = conn.pc
        for (const kind of ['video', 'audio'] as const) {
          const track = stream.getTracks().find((t) => t.kind === kind) ?? null
          const sender = pc.getSenders().find((s) => s.track?.kind === kind)
          const transceiver = pc
            .getTransceivers()
            .find((t) => t.receiver.track?.kind === kind)
          if (sender) {
            await sender.replaceTrack(track)
          } else if (transceiver && track) {
            await transceiver.sender.replaceTrack(track)
            transceiver.direction = 'sendrecv'
          } else if (track) {
            pc.addTrack(track, stream)
          }
        }
        preferCodecs(pc)
        await negotiate(peerId)
      }
      await applySenderParams()
    },
    [applySenderParams, ensureConnection, negotiate, preferCodecs],
  )

  const handleSignal = useCallback(
    async (signal: Signal) => {
      if (signal.from === myId.current) return
      if (signal.type === 'hello') {
        upsertPeer({ id: signal.from, nick: signal.nick, live: signal.live })
        sendStreamState()
        if (localLiveRef.current) await attachLocalTracks(signal.from)
        return
      }
      if (signal.type === 'stream-state') {
        upsertPeer({
          id: signal.from,
          nick: signal.nick,
          live: signal.live,
          hasAudio: signal.hasAudio,
        })
        return
      }
      if (signal.type === 'bye') {
        const nickLeft = peersRef.current.get(signal.from)?.nick
        closePeer(signal.from)
        if (nickLeft) setNotice(`${nickLeft} saiu da sala.`)
        return
      }
      /* offer, answer e ice são endereçados: o broadcast chega em todos,
         mas só o destinatário processa */
      if (signal.to !== myId.current) return
      if (signal.type === 'ice') {
        const conn = connsRef.current.get(signal.from)
        if (conn?.pc.remoteDescription) {
          try {
            await conn.pc.addIceCandidate(signal.candidate)
          } catch {
            /* candidato de uma negociação já substituída */
          }
        } else if (conn) {
          conn.pendingIce.push(signal.candidate)
        }
        return
      }
      /* negociação perfeita por par: quem tem o menor id é o educado */
      const conn = ensureConnection(signal.from)
      const pc = conn.pc
      const polite = myId.current < signal.from
      try {
        if (signal.type === 'offer') {
          const collision = conn.makingOffer || pc.signalingState !== 'stable'
          conn.ignoreOffer = !polite && collision
          if (conn.ignoreOffer) return
          await pc.setRemoteDescription(signal.description)
          for (const candidate of conn.pendingIce.splice(0)) {
            await pc.addIceCandidate(candidate).catch(() => undefined)
          }
          /* se eu também estou transmitindo, minhas faixas entram nesta resposta */
          if (localLiveRef.current && localStreamRef.current) {
            for (const track of localStreamRef.current.getTracks()) {
              const sender = pc.getSenders().find((s) => s.track?.kind === track.kind)
              const transceiver = pc
                .getTransceivers()
                .find((t) => t.receiver.track?.kind === track.kind)
              if (sender && sender.track !== track) await sender.replaceTrack(track)
              else if (!sender && transceiver) {
                await transceiver.sender.replaceTrack(track)
                transceiver.direction = 'sendrecv'
              }
            }
            preferCodecs(pc)
          }
          await pc.setLocalDescription()
          if (pc.localDescription) {
            sendSignal({
              type: 'answer',
              from: myId.current,
              to: signal.from,
              description: pc.localDescription.toJSON(),
            })
          }
          await applySenderParams(signal.from)
        } else {
          await pc.setRemoteDescription(signal.description)
          for (const candidate of conn.pendingIce.splice(0)) {
            await pc.addIceCandidate(candidate).catch(() => undefined)
          }
          await applySenderParams(signal.from)
        }
      } catch {
        setNotice('Falha ao negociar a conexão. Saia e entre na sala de novo.')
      }
    },
    [
      applySenderParams,
      attachLocalTracks,
      closePeer,
      ensureConnection,
      preferCodecs,
      sendSignal,
      sendStreamState,
      upsertPeer,
    ],
  )

  const stopShare = useCallback(async () => {
    const stream = localStreamRef.current
    localStreamRef.current = null
    localLiveRef.current = false
    setLocalStream(null)
    setLocalLive(false)
    setLocalHasAudio(false)
    stream?.getTracks().forEach((t) => t.stop())
    for (const conn of connsRef.current.values()) {
      for (const sender of conn.pc.getSenders()) {
        await sender.replaceTrack(null).catch(() => undefined)
      }
    }
    sendStreamState()
    trackPresence()
  }, [sendStreamState, trackPresence])

  const startShare = useCallback(async () => {
    setNotice(null)
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setNotice(
        'Este navegador não captura tela. No celular dá para assistir; para transmitir, use Chrome ou Edge no computador.',
      )
      return
    }
    const q = qualityById(qualityRef.current)
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          width: { ideal: q.width },
          height: { ideal: q.height },
          frameRate: { ideal: 30, max: 60 },
        },
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: 2,
          sampleRate: 48000,
        },
        // opções do Chrome/Edge; outros navegadores ignoram
        systemAudio: 'include',
        surfaceSwitching: 'include',
        selfBrowserSurface: 'exclude',
      } as DisplayMediaStreamOptions)
    } catch (err) {
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        setNotice('Compartilhamento cancelado. Nada foi transmitido.')
      } else {
        setNotice('Não foi possível capturar a tela neste navegador.')
      }
      return
    }

    const videoTrack = stream.getVideoTracks()[0]
    if (videoTrack) {
      videoTrack.contentHint = 'detail'
      videoTrack.onended = () => void stopShare()
    }
    const hasAudio = stream.getAudioTracks().length > 0
    localStreamRef.current = stream
    localLiveRef.current = true
    setLocalStream(stream)
    setLocalLive(true)
    setLocalHasAudio(hasAudio)
    if (!hasAudio) {
      setNotice(
        'Transmitindo sem áudio. Para mandar o som, compartilhe uma aba e marque a opção de compartilhar o áudio dela, ou compartilhe a tela inteira no Windows.',
      )
    }
    sendStreamState()
    trackPresence()
    await attachLocalTracks()
  }, [attachLocalTracks, sendStreamState, stopShare, trackPresence])

  const setQuality = useCallback(
    async (id: QualityId) => {
      qualityRef.current = id
      setQualityState(id)
      const q = qualityById(id)
      const track = localStreamRef.current?.getVideoTracks()[0]
      if (track) {
        await track
          .applyConstraints({
            width: { ideal: q.width },
            height: { ideal: q.height },
            frameRate: { ideal: 30, max: 60 },
          })
          .catch(() => undefined)
      }
      await applySenderParams()
    },
    [applySenderParams],
  )

  /* estatísticas reais: da primeira transmissão remota ao vivo, ou da
     minha transmissão quando ninguém mais está ao vivo */
  useEffect(() => {
    if (phase !== 'ready') return
    const timer = window.setInterval(async () => {
      const livePeer = [...peersRef.current.values()].find((p) => p.live)
      const conn = livePeer
        ? connsRef.current.get(livePeer.id)
        : [...connsRef.current.values()][0]
      if (!conn) {
        setStats(EMPTY_STATS)
        return
      }
      try {
        const report = await conn.pc.getStats()
        const next: StreamStats = { ...EMPTY_STATS }
        let bytes: number | null = null
        report.forEach((stat) => {
          if (stat.type === 'candidate-pair' && stat.state === 'succeeded') {
            next.rttMs =
              typeof stat.currentRoundTripTime === 'number'
                ? Math.round(stat.currentRoundTripTime * 1000)
                : null
          }
          const isVideo =
            (stat.type === 'inbound-rtp' || stat.type === 'outbound-rtp') &&
            stat.kind === 'video'
          if (!isVideo) return
          const wantInbound = Boolean(livePeer)
          if ((stat.type === 'inbound-rtp') !== wantInbound) return
          next.width = stat.frameWidth ?? null
          next.height = stat.frameHeight ?? null
          next.fps =
            stat.framesPerSecond != null ? Math.round(stat.framesPerSecond) : null
          bytes =
            stat.type === 'inbound-rtp' ? stat.bytesReceived : stat.bytesSent
          const codec = stat.codecId ? report.get(stat.codecId) : null
          next.codec = codec?.mimeType?.split('/')[1]?.toUpperCase() ?? null
        })
        const now = performance.now()
        if (bytes !== null && statsPrevRef.current) {
          const dt = (now - statsPrevRef.current.at) / 1000
          if (dt > 0) {
            next.bitrate = Math.max(
              0,
              ((bytes - statsPrevRef.current.bytes) * 8) / dt,
            )
          }
        }
        if (bytes !== null) statsPrevRef.current = { bytes, at: now }
        setStats(next)
      } catch {
        /* estatísticas são só exibição */
      }
    }, 2000)
    return () => window.clearInterval(timer)
  }, [phase])

  /* entrada na sala */
  useEffect(() => {
    let cancelled = false
    let heartbeat: number | null = null
    const myPeerId = myId.current
    const conns = connsRef.current
    const supabase = getSupabase()

    async function init() {
      const { data: sessionData } = await supabase.auth.getSession()
      if (!sessionData.session) {
        const { error: authError } = await supabase.auth.signInAnonymously()
        if (authError) {
          if (!cancelled) {
            setPhase('error')
            const msg = authError.message.toLowerCase()
            setError(
              msg.includes('anonymous') || msg.includes('disabled')
                ? 'O login anônimo do Supabase está desligado. Ative em Authentication > Sign In / Providers > Anonymous sign-ins e recarregue.'
                : 'Não foi possível autenticar no Supabase. Confira a URL e a publishable key nas variáveis de ambiente.',
            )
          }
          return
        }
      }

      const rpc = mode === 'create' ? 'create_room' : 'join_room'
      const { data: status, error: rpcError } = await supabase.rpc(rpc, {
        p_code: code,
        p_nick: nick,
      })
      if (cancelled) return
      if (rpcError) {
        setPhase('error')
        setError(
          'Não foi possível falar com o Supabase. Confira se o SQL de supabase/setup.sql foi executado no projeto.',
        )
        return
      }
      if (status === 'full') {
        setPhase('full')
        return
      }
      if (status === 'not_found') {
        setPhase('not-found')
        return
      }
      if (status !== 'ok') {
        setPhase('error')
        setError('A sala recusou a entrada. Crie uma sala nova e compartilhe o link de novo.')
        return
      }

      /* credenciais de relay antes de qualquer negociação, com teto
         de espera para não travar a entrada na sala */
      iceServersRef.current = await Promise.race([
        fetchIceServers(code),
        new Promise<RTCIceServer[]>((resolve) =>
          window.setTimeout(() => resolve(stunServers()), 5000),
        ),
      ])
      if (cancelled) return

      const channel = supabase.channel(`screen:${code}`, {
        config: {
          private: true,
          broadcast: { self: false },
          presence: { key: myId.current },
        },
      })
      channelRef.current = channel

      channel.on('broadcast', { event: 'signal' }, ({ payload }) => {
        void handleSignal(payload as Signal)
      })
      channel.on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<{ peerId: string; nick: string; live: boolean }>()
        const others = Object.values(state)
          .flat()
          .filter((p) => p.peerId !== myId.current)
        const presentIds = new Set(others.map((p) => p.peerId))

        for (const other of others) {
          const isNew = !peersRef.current.has(other.peerId)
          upsertPeer({ id: other.peerId, nick: other.nick, live: other.live })
          if (isNew) {
            sendSignal({
              type: 'hello',
              from: myId.current,
              nick,
              live: localLiveRef.current,
            })
            if (localLiveRef.current) void attachLocalTracks(other.peerId)
          }
        }
        for (const knownId of [...peersRef.current.keys()]) {
          if (!presentIds.has(knownId)) {
            const nickLeft = peersRef.current.get(knownId)?.nick
            closePeer(knownId)
            if (nickLeft) setNotice(`${nickLeft} saiu da sala.`)
          }
        }
      })

      channel.subscribe((subscribeStatus) => {
        if (cancelled) return
        if (subscribeStatus === 'SUBSCRIBED') {
          setPhase('ready')
          trackPresence()
        } else if (subscribeStatus === 'CHANNEL_ERROR' || subscribeStatus === 'TIMED_OUT') {
          setPhase('error')
          setError(
            'O canal privado da sala foi recusado. Confira as políticas RLS do setup.sql e se o Realtime está ativo no projeto Supabase.',
          )
        }
      })

      heartbeat = window.setInterval(() => {
        void supabase.rpc('heartbeat_room', { p_code: code })
      }, 20_000)
    }

    void init()

    return () => {
      cancelled = true
      if (heartbeat) window.clearInterval(heartbeat)
      sendSignal({ type: 'bye', from: myPeerId })
      localStreamRef.current?.getTracks().forEach((t) => t.stop())
      localStreamRef.current = null
      localLiveRef.current = false
      for (const peerId of [...conns.keys()]) closePeer(peerId)
      const channel = channelRef.current
      channelRef.current = null
      if (channel) void supabase.removeChannel(channel)
      void supabase.rpc('leave_room', { p_code: code })
    }
    // handleSignal e amigos são estáveis o bastante para a vida da sala;
    // reexecutar este efeito derrubaria as conexões.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, nick, mode])

  return {
    phase,
    error,
    peers,
    connection,
    localStream,
    remoteStreams,
    localLive,
    localHasAudio,
    quality,
    setQuality,
    notice,
    setNotice,
    stats,
    startShare,
    stopShare,
  }
}
