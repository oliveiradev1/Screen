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
  | { type: 'offer' | 'answer'; from: string; description: RTCSessionDescriptionInit }
  | { type: 'ice'; from: string; candidate: RTCIceCandidateInit }
  | { type: 'bye'; from: string }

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
  const [peer, setPeer] = useState<PeerInfo | null>(null)
  const [connection, setConnection] = useState<ConnectionState>('idle')
  const [localStream, setLocalStream] = useState<MediaStream | null>(null)
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null)
  const [localLive, setLocalLive] = useState(false)
  const [localHasAudio, setLocalHasAudio] = useState(false)
  const [remoteLive, setRemoteLive] = useState(false)
  const [remoteHasAudio, setRemoteHasAudio] = useState(false)
  const [quality, setQualityState] = useState<QualityId>('1080p')
  const [notice, setNotice] = useState<string | null>(null)
  const [stats, setStats] = useState<StreamStats>(EMPTY_STATS)

  const myId = useRef(crypto.randomUUID())
  const channelRef = useRef<RealtimeChannel | null>(null)
  const pcRef = useRef<RTCPeerConnection | null>(null)
  const peerIdRef = useRef<string | null>(null)
  const localStreamRef = useRef<MediaStream | null>(null)
  const remoteStreamRef = useRef<MediaStream | null>(null)
  const localLiveRef = useRef(false)
  const qualityRef = useRef<QualityId>('1080p')
  const makingOfferRef = useRef(false)
  const ignoreOfferRef = useRef(false)
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([])
  const iceServersRef = useRef<RTCIceServer[]>(stunServers())
  const statsPrevRef = useRef<{ bytes: number; at: number } | null>(null)
  const restartTimerRef = useRef<number | null>(null)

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

  const applySenderParams = useCallback(async () => {
    const pc = pcRef.current
    if (!pc) return
    const q = qualityById(qualityRef.current)
    for (const sender of pc.getSenders()) {
      if (!sender.track) continue
      try {
        const params = sender.getParameters()
        if (!params.encodings?.length) params.encodings = [{}]
        if (sender.track.kind === 'video') {
          params.encodings[0].maxBitrate = q.maxBitrate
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

  const negotiate = useCallback(async () => {
    const pc = pcRef.current
    if (!pc || makingOfferRef.current || pc.signalingState !== 'stable') return
    try {
      makingOfferRef.current = true
      await pc.setLocalDescription()
      if (pc.localDescription) {
        sendSignal({
          type: 'offer',
          from: myId.current,
          description: pc.localDescription.toJSON(),
        })
      }
    } catch {
      /* a próxima mudança de faixa tenta de novo */
    } finally {
      makingOfferRef.current = false
    }
  }, [sendSignal])

  const closePeerConnection = useCallback(() => {
    if (restartTimerRef.current) window.clearTimeout(restartTimerRef.current)
    pcRef.current?.close()
    pcRef.current = null
    pendingIceRef.current = []
    statsPrevRef.current = null
    remoteStreamRef.current = null
    setRemoteStream(null)
    setRemoteLive(false)
    setRemoteHasAudio(false)
    setConnection('idle')
    setStats(EMPTY_STATS)
  }, [])

  const ensurePeerConnection = useCallback((): RTCPeerConnection => {
    if (pcRef.current) return pcRef.current
    const pc = new RTCPeerConnection({
      iceServers: iceServersRef.current,
      bundlePolicy: 'max-bundle',
    })
    pcRef.current = pc
    setConnection('connecting')

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        sendSignal({ type: 'ice', from: myId.current, candidate: event.candidate.toJSON() })
      }
    }
    pc.onnegotiationneeded = () => void negotiate()
    pc.ontrack = (event) => {
      if (!remoteStreamRef.current) {
        remoteStreamRef.current = new MediaStream()
        setRemoteStream(remoteStreamRef.current)
      }
      const stream = remoteStreamRef.current
      if (!stream.getTracks().includes(event.track)) stream.addTrack(event.track)
      event.track.onunmute = () => {
        if (event.track.kind === 'video') setRemoteLive(true)
      }
      event.track.onmute = () => {
        if (event.track.kind === 'video') setRemoteLive(false)
      }
    }
    pc.onconnectionstatechange = () => {
      const state = pc.connectionState
      if (state === 'connected') {
        setConnection('connected')
        setNotice((n) => (n?.startsWith('Conexão') ? null : n))
      } else if (state === 'connecting' || state === 'new') {
        setConnection('connecting')
      } else if (state === 'disconnected') {
        setConnection('disconnected')
        setNotice('Conexão instável. Tentando reconectar sem sair da sala.')
        if (restartTimerRef.current) window.clearTimeout(restartTimerRef.current)
        restartTimerRef.current = window.setTimeout(() => {
          if (pcRef.current === pc && pc.connectionState === 'disconnected') {
            try {
              pc.restartIce()
            } catch {
              /* navegador sem restartIce */
            }
            void negotiate()
          }
        }, 4000)
      } else if (state === 'failed') {
        setConnection('failed')
        setNotice(
          'A conexão falhou. Uma das redes provavelmente bloqueia a ligação direta e o relay não deu conta. Tente de novo ou troque de rede (sair do Wi-Fi para os dados móveis, por exemplo).',
        )
      }
    }
    return pc
  }, [negotiate, sendSignal])

  const attachLocalTracks = useCallback(async () => {
    const stream = localStreamRef.current
    if (!stream || !peerIdRef.current) return
    const pc = ensurePeerConnection()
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
    await applySenderParams()
    await negotiate()
  }, [applySenderParams, ensurePeerConnection, negotiate, preferCodecs])

  const handleSignal = useCallback(
    async (signal: Signal) => {
      if (signal.from === myId.current) return
      if (signal.type === 'hello') {
        setPeer({ id: signal.from, nick: signal.nick, live: signal.live })
        sendStreamState()
        if (localLiveRef.current) await attachLocalTracks()
        return
      }
      if (signal.type === 'stream-state') {
        setPeer((p) =>
          p && p.id === signal.from ? { ...p, nick: signal.nick, live: signal.live } : p,
        )
        setRemoteLive(signal.live)
        setRemoteHasAudio(signal.hasAudio)
        return
      }
      if (signal.type === 'bye') {
        if (peerIdRef.current === signal.from) {
          peerIdRef.current = null
          setPeer(null)
          closePeerConnection()
        }
        return
      }
      if (signal.type === 'ice') {
        const pc = pcRef.current
        if (pc?.remoteDescription) {
          try {
            await pc.addIceCandidate(signal.candidate)
          } catch {
            if (!ignoreOfferRef.current) {
              /* candidato de uma negociação já substituída */
            }
          }
        } else {
          pendingIceRef.current.push(signal.candidate)
        }
        return
      }
      /* offer / answer: negociação perfeita, quem tem o menor id é o educado */
      const pc = ensurePeerConnection()
      const polite = myId.current < signal.from
      try {
        if (signal.type === 'offer') {
          const collision = makingOfferRef.current || pc.signalingState !== 'stable'
          ignoreOfferRef.current = !polite && collision
          if (ignoreOfferRef.current) return
          await pc.setRemoteDescription(signal.description)
          for (const candidate of pendingIceRef.current.splice(0)) {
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
              description: pc.localDescription.toJSON(),
            })
          }
          await applySenderParams()
        } else {
          await pc.setRemoteDescription(signal.description)
          for (const candidate of pendingIceRef.current.splice(0)) {
            await pc.addIceCandidate(candidate).catch(() => undefined)
          }
          await applySenderParams()
        }
      } catch {
        setNotice('Falha ao negociar a conexão. Saia e entre na sala de novo.')
      }
    },
    [
      applySenderParams,
      attachLocalTracks,
      closePeerConnection,
      ensurePeerConnection,
      preferCodecs,
      sendSignal,
      sendStreamState,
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
    const pc = pcRef.current
    if (pc) {
      for (const sender of pc.getSenders()) {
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

  /* estatísticas reais da conexão, uma vez a cada 2 segundos */
  useEffect(() => {
    if (phase !== 'ready') return
    const timer = window.setInterval(async () => {
      const pc = pcRef.current
      if (!pc) return
      try {
        const report = await pc.getStats()
        let next: StreamStats = { ...EMPTY_STATS }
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
          const wantInbound = remoteLive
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
  }, [phase, remoteLive])

  /* entrada na sala */
  useEffect(() => {
    let cancelled = false
    let heartbeat: number | null = null
    const myPeerId = myId.current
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
        const other = others[0]
        if (other) {
          if (peerIdRef.current !== other.peerId) {
            if (peerIdRef.current) closePeerConnection()
            peerIdRef.current = other.peerId
            setPeer({ id: other.peerId, nick: other.nick, live: other.live })
            sendSignal({
              type: 'hello',
              from: myId.current,
              nick,
              live: localLiveRef.current,
            })
            if (localLiveRef.current) void attachLocalTracks()
          } else {
            setPeer((p) =>
              p ? { ...p, nick: other.nick, live: other.live } : p,
            )
          }
        } else if (peerIdRef.current) {
          peerIdRef.current = null
          setPeer(null)
          closePeerConnection()
          setNotice('A outra pessoa saiu da sala.')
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
      closePeerConnection()
      const channel = channelRef.current
      channelRef.current = null
      if (channel) void supabase.removeChannel(channel)
      void supabase.rpc('leave_room', { p_code: code })
    }
    // handleSignal e amigos são estáveis o bastante para a vida da sala;
    // reexecutar este efeito derrubaria a conexão.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, nick, mode])

  return {
    phase,
    error,
    peer,
    connection,
    localStream,
    remoteStream,
    localLive,
    localHasAudio,
    remoteLive,
    remoteHasAudio,
    quality,
    setQuality,
    notice,
    setNotice,
    stats,
    startShare,
    stopShare,
  }
}
