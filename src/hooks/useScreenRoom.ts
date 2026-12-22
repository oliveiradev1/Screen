import { useCallback, useEffect, useRef, useState } from 'react'
import { L } from '../lib/i18n'
import type { RealtimeChannel } from '@supabase/supabase-js'
import {
  sanitizeDiscordProfile,
  type DiscordProfile,
} from '../lib/discord'
import {
  createPeerIdentity,
  ReplayGuard,
  verifySignalSignature,
  type PeerIdentity,
} from '../lib/identity'
import { screenLog, shortId } from '../lib/log'
import {
  FrozenDetector,
  PresenceGrace,
  SAFE_CAPTURE,
  gameCaptureCap,
} from '../lib/stability'
import {
  SignalRateLimiter,
  validateSignal,
  type Signal,
} from '../lib/signal'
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
  /* perfil do Discord só na presença efêmera; null = entrou só com nick */
  profile: DiscordProfile | null
}

export interface StreamingState {
  videoId: string
  controllerId: string
  playing: boolean
  position: number
  updatedAt: number
  control: 'owner' | 'anyone'
  lastReporterId: string
  rev: number
}

export interface StreamStats {
  width: number | null
  height: number | null
  fps: number | null
  bitrate: number | null
  codec: string | null
  rttMs: number | null
}


interface PeerConnection {
  pc: RTCPeerConnection
  makingOffer: boolean
  ignoreOffer: boolean
  pendingIce: RTCIceCandidateInit[]
  restartTimer: number | null
  restartAttempts: number
}

const EMPTY_STATS: StreamStats = {
  width: null,
  height: null,
  fps: null,
  bitrate: null,
  codec: null,
  rttMs: null,
}

export function useScreenRoom(
  code: string,
  nick: string,
  mode: 'create' | 'join',
  discordProfile: DiscordProfile | null = null,
) {
  const [phase, setPhase] = useState<Phase>('joining')
  const [error, setError] = useState<string | null>(null)
  const [peers, setPeers] = useState<PeerInfo[]>([])
  const [connection, setConnection] = useState<ConnectionState>('idle')
  const [localStream, setLocalStream] = useState<MediaStream | null>(null)
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({})
  const [localLive, setLocalLive] = useState(false)
  const [localHasAudio, setLocalHasAudio] = useState(false)
  const [quality, setQualityState] = useState<QualityId>('1080p')
  const [gameMode, setGameModeState] = useState(false)
  const gameModeRef = useRef(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [events, setEvents] = useState<string[]>([])
  const [startingShare, setStartingShare] = useState(false)
  const [streaming, setStreaming] = useState<StreamingState | null>(null)
  const [queue, setQueue] = useState<
    { id: string; videoId: string; nick: string }[]
  >([])
  const [skipVotes, setSkipVotes] = useState<string[]>([])
  const [kick, setKick] = useState<{
    targetId: string
    targetNick: string
    yes: string[]
    no: string[]
    rev: number
  } | null>(null)
  const kickRef = useRef<typeof kick>(null)
  const [kicked, setKicked] = useState(false)
  const queueRef = useRef<{
    items: { id: string; videoId: string; nick: string }[]
    skipVotes: string[]
    rev: number
  }>({ items: [], skipVotes: [], rev: 0 })
  const [myPeerId, setMyPeerId] = useState('')
  const streamingRef = useRef<StreamingState | null>(null)
  const [stats, setStats] = useState<StreamStats>(EMPTY_STATS)

  const myId = useRef<string>(crypto.randomUUID())
  const channelRef = useRef<RealtimeChannel | null>(null)
  const connsRef = useRef(new Map<string, PeerConnection>())
  const peersRef = useRef(new Map<string, PeerInfo>())
  const localStreamRef = useRef<MediaStream | null>(null)
  const localLiveRef = useRef(false)
  const qualityRef = useRef<QualityId>('1080p')
  const iceServersRef = useRef<RTCIceServer[]>(stunServers())
  const statsPrevRef = useRef<{ bytes: number; at: number } | null>(null)
  const startingShareRef = useRef(false)
  /* caminho seguro pós-crash: VP9 + teto 720p (ver stability.ts) */
  const safeEncodeRef = useRef(false)
  /* crash anterior especificamente no Modo Jogo: próxima tentativa
     do Jogo cai para 480p60 (ver stability.ts) */
  const gameCrashedRef = useRef(false)
  const qualityTouchedRef = useRef(false)
  const phaseRef = useRef<Phase>('joining')
  const profileRef = useRef<DiscordProfile | null>(sanitizeDiscordProfile(discordProfile))
  const signalLimiterRef = useRef(new SignalRateLimiter())
  const presenceGraceRef = useRef(new PresenceGrace())
  const frozenRef = useRef(new FrozenDetector())
  const bitrateFactorRef = useRef(1)
  const identityRef = useRef<PeerIdentity | null>(null)
  const peerKeysRef = useRef(new Map<string, JsonWebKey>())
  const keysEnforcedRef = useRef(false)
  const replayGuardRef = useRef(new ReplayGuard())
  const pendingSignalsRef = useRef<{ raw: unknown; at: number }[]>([])
  const keysFetchRef = useRef<Promise<void> | null>(null)
  const fetchPeerKeysRef = useRef<(() => Promise<void>) | null>(null)
  /* última busca de chaves motivada por assinatura inválida, por par:
     evita martelar o banco se alguém mandar lixo assinado errado */
  const badSigRefetchRef = useRef(new Map<string, number>())
  const handleSignalRef = useRef<
    ((raw: unknown, isRetry?: boolean) => Promise<void>) | null
  >(null)
  const remoteStreamsRef = useRef<Record<string, MediaStream>>({})
  const lastResyncRef = useRef(new Map<string, number>())
  /* último conjunto de parâmetros aplicado em cada sender: reaplicar
     o mesmo valor reconfigura o codificador de vídeo à toa, e
     reconfiguração repetida é gatilho conhecido de crash do
     renderizador no Chromium/Brave (STATUS_ILLEGAL_INSTRUCTION) */
  const senderParamsRef = useRef(new WeakMap<RTCRtpSender, string>())
  const lastAdaptiveRef = useRef(0)

  useEffect(() => {
    remoteStreamsRef.current = remoteStreams
  }, [remoteStreams])

  const syncPeers = useCallback(() => {
    setPeers([...peersRef.current.values()])
  }, [])

  const upsertPeer = useCallback(
    (info: Partial<PeerInfo> & { id: string }) => {
      const current = peersRef.current.get(info.id)
      if (!current && info.nick) {
        setEvents((e) => [`${info.nick} entrou`, ...e].slice(0, 6))
      }
      peersRef.current.set(info.id, {
        nick: L('Alguém', 'Someone'),
        live: false,
        hasAudio: false,
        profile: null,
        ...current,
        ...info,
      })
      syncPeers()
    },
    [syncPeers],
  )

  const sendSignal = useCallback((signal: Signal) => {
    const channel = channelRef.current
    if (!channel) return
    void (async () => {
      let payload: Signal = signal
      if (identityRef.current) {
        const stamped: Signal = {
          ...signal,
          ts: Date.now(),
          nonce: crypto.randomUUID().replace(/-/g, ''),
        }
        payload = {
          ...stamped,
          sig: await identityRef.current.sign(
            stamped as unknown as Record<string, unknown>,
          ),
        }
      }
      const send = () =>
        channel.send({ type: 'broadcast', event: 'signal', payload })
      try {
        const status = await send()
        /* queda curta do Realtime não pode engolir oferta/resposta:
           tenta uma vez de novo; duplicata é ignorada na recepção */
        if (status !== 'ok' && signal.type !== 'bye') {
          await new Promise((resolve) => window.setTimeout(resolve, 1500))
          if (channelRef.current === channel) await send()
        }
      } catch {
        /* a reconexão do canal ressincroniza estado e trilhas */
      }
    })()
  }, [])

  const sendStreaming = useCallback(
    (state: StreamingState | null) => {
      sendSignal({
        type: 'streaming',
        from: myId.current,
        videoId: state?.videoId ?? null,
        playing: state?.playing ?? false,
        position: state?.position ?? 0,
        control: state?.control ?? 'owner',
        rev: state?.rev ?? 0,
      })
    },
    [sendSignal],
  )

  const setStreamingVideo = useCallback(
    (videoId: string | null) => {
      const state: StreamingState | null = videoId
        ? {
            videoId,
            controllerId: myId.current,
            playing: true,
            position: 0,
            updatedAt: Date.now(),
            control: 'owner',
            lastReporterId: myId.current,
            rev: Math.max(Date.now(), (streamingRef.current?.rev ?? 0) + 1),
          }
        : null
      streamingRef.current = state
      setStreaming(state)
      sendStreaming(state)
    },
    [sendStreaming],
  )

  const updateStreaming = useCallback(
    (playing: boolean, position: number) => {
      const current = streamingRef.current
      if (
        !current ||
current.controllerId !== myId.current
      )
        return
      const state = {
        ...current,
        playing,
        position,
        updatedAt: Date.now(),
        lastReporterId: myId.current,
        rev: Math.max(Date.now(), current.rev + 1),
      }
      streamingRef.current = state
      setStreaming(state)
      sendStreaming(state)
    },
    [sendStreaming],
  )

  const sendQueue = useCallback(
    (
      items: { id: string; videoId: string; nick: string }[],
      votes: string[],
    ) => {
      /* revisão monotônica a partir da última vista, não só o relógio
         local: se o aparelho de quem votou está adiantado, a limpeza
         da fila/votos de quem controla chegaria com revisão menor e
         seria descartada naquela tela */
      const rev = Math.max(Date.now(), queueRef.current.rev + 1)
      queueRef.current = { items, skipVotes: votes, rev }
      setQueue(items)
      setSkipVotes(votes)
      sendSignal({
        type: 'queue',
        from: myId.current,
        items,
        skipVotes: votes,
        rev,
      })
    },
    [sendSignal],
  )

  /* fila aberta: qualquer pessoa adiciona; voto da maioria pula */
  const addToQueue = useCallback(
    (videoId: string) => {
      const items = [
        ...queueRef.current.items,
        { id: crypto.randomUUID(), videoId, nick },
      ].slice(0, 20)
      sendQueue(items, queueRef.current.skipVotes)
    },
    [nick, sendQueue],
  )

  const removeFromQueue = useCallback(
    (id: string) => {
      sendQueue(
        queueRef.current.items.filter((i) => i.id !== id),
        queueRef.current.skipVotes,
      )
    },
    [sendQueue],
  )

  const voteSkip = useCallback(() => {
    const votes = queueRef.current.skipVotes.includes(myId.current)
      ? queueRef.current.skipVotes.filter((v) => v !== myId.current)
      : [...queueRef.current.skipVotes, myId.current]
    sendQueue(queueRef.current.items, votes)
  }, [sendQueue])

  const advanceQueue = useCallback(() => {
    const [next, ...rest] = queueRef.current.items
    sendQueue(rest, [])
    setStreamingVideo(next ? next.videoId : null)
  }, [sendQueue, setStreamingVideo])

  /* botão de tirar o vídeo atual, na área da fila: quem colocou
     tira na hora (e os votos zeram, para não valerem no próximo
     vídeo); quem não colocou vota, e a maioria tira — se houver
     próximo na fila, ele entra no lugar */
  const removeCurrentVideo = useCallback(() => {
    if (streamingRef.current?.controllerId === myId.current) {
      sendQueue(queueRef.current.items, [])
      setStreamingVideo(null)
    } else {
      voteSkip()
    }
  }, [sendQueue, setStreamingVideo, voteSkip])

  const sendKick = useCallback(
    (state: NonNullable<typeof kick>) => {
      kickRef.current = state
      setKick(state)
      sendSignal({ type: 'kick', from: myId.current, ...state })
    },
    [sendSignal],
  )

  const startKick = useCallback(
    (targetId: string, targetNick: string) => {
      if (kickRef.current) return
      sendKick({
        targetId,
        targetNick,
        yes: [myId.current],
        no: [],
        rev: Date.now(),
      })
    },
    [sendKick],
  )

  const voteKick = useCallback(
    (yesVote: boolean) => {
      const current = kickRef.current
      if (!current || current.targetId === myId.current) return
      const yes = current.yes.filter((v) => v !== myId.current)
      const no = current.no.filter((v) => v !== myId.current)
      if (yesVote) yes.push(myId.current)
      else no.push(myId.current)
      sendKick({ ...current, yes, no, rev: Date.now() })
    },
    [sendKick],
  )

  useEffect(() => {
    if (!kick) return
    const total = peersRef.current.size + 1
    const needed = Math.floor((total - 1) / 2) + 1
    if (kick.yes.length >= needed) {
      if (kick.targetId === myId.current) {
        setKicked(true)
        setNotice(L('A sala votou para você sair.', 'The room voted you out.'))
      } else {
        setNotice(L(`${kick.targetNick} foi removido da sala.`, `${kick.targetNick} was removed from the room.`))
      }
      kickRef.current = null
      setKick(null)
      return
    }
    if (kick.no.length >= needed) {
      setNotice(L(`A votação para remover ${kick.targetNick} não passou.`, `The vote to remove ${kick.targetNick} did not pass.`))
      kickRef.current = null
      setKick(null)
      return
    }
    const timer = window.setTimeout(() => {
      kickRef.current = null
      setKick(null)
    }, 30000)
    return () => window.clearTimeout(timer)
  }, [kick])

  const sendStreamState = useCallback(() => {
    const stream = localStreamRef.current
    sendSignal({
      type: 'stream-state',
      from: myId.current,
      nick,
      live: localLiveRef.current,
      hasAudio: Boolean(stream?.getAudioTracks().length),
      profile: profileRef.current,
    })
  }, [nick, sendSignal])

  const trackPresence = useCallback(() => {
    void channelRef.current?.track({
      peerId: myId.current,
      nick,
      live: localLiveRef.current,
      profile: profileRef.current,
    })
  }, [nick])

  /* O perfil do Discord pode terminar de carregar depois de entrar na
     sala (banner vem de uma busca separada). Quando ele muda, só
     reanuncia presença e estado; não reinicia sala nem conexão. */
  useEffect(() => {
    const next = sanitizeDiscordProfile(discordProfile)
    const changed = JSON.stringify(next) !== JSON.stringify(profileRef.current)
    profileRef.current = next
    if (changed && channelRef.current && phaseRef.current === 'ready') {
      trackPresence()
      sendStreamState()
    }
  }, [discordProfile, sendStreamState, trackPresence])

  /* Detecção de crash: ao transmitir, um marcador fica no
     sessionStorage. Parar normalmente ou recarregar a página limpa
     o marcador (beforeunload); se a página voltar com o marcador
     presente, a transmissão anterior morreu com o renderizador
     (STATUS_ILLEGAL_INSTRUCTION, suspeito: codificador H.264 por
     hardware/driver). Aí o caminho seguro liga sozinho e fica
     guardado para as próximas visitas neste navegador. */
  useEffect(() => {
    try {
      if (window.localStorage.getItem('screen:safe-encode') === '1') {
        safeEncodeRef.current = true
      }
      /* marcador do Jogo fica no localStorage, não no sessionStorage:
         se a aba caiu e a pessoa abre o link em outra aba, o
         sessionStorage é novo e o caminho seguro nunca ligava */
      if (window.localStorage.getItem('screen:game-transmitting') === '1') {
        window.localStorage.removeItem('screen:game-transmitting')
        gameCrashedRef.current = true
        setNotice(
          L('A transmissão anterior no Modo Jogo caiu junto com a página. A próxima tentativa vai em 480p60, mais estável neste computador.', 'The previous Game mode stream crashed with the page. The next try will use 480p60, more stable on this computer.'),
        )
      }
      if (window.sessionStorage.getItem('screen:transmitting') === '1') {
        window.sessionStorage.removeItem('screen:transmitting')
        safeEncodeRef.current = true
        window.localStorage.setItem('screen:safe-encode', '1')
        setNotice(
          L('A transmissão anterior caiu junto com a página. Liguei o caminho seguro: VP9 em até 720p, mais estável neste computador.', 'The previous stream crashed with the page. Safe path on: VP9 up to 720p, more stable on this computer.'),
        )
      }
    } catch {
      /* armazenamento indisponível: segue no caminho normal */
    }
    const clearMarker = () => {
      try {
        window.sessionStorage.removeItem('screen:transmitting')
        window.localStorage.removeItem('screen:game-transmitting')
      } catch {
        /* ignore */
      }
    }
    window.addEventListener('beforeunload', clearMarker)
    return () => window.removeEventListener('beforeunload', clearMarker)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /* Teto efetivo de captura: Modo Texto como sempre (caminho seguro
     720p, senão a qualidade escolhida). Modo Jogo tem teto próprio
     em stability.ts: 540p60 padrão, 720p60 no máximo, 480p60 depois
     de um crash no Jogo. */
  const captureCap = useCallback(() => {
    const q = qualityById(qualityRef.current)
    if (gameModeRef.current) {
      return gameCaptureCap({
        qualityHeight: q.height,
        qualityTouched: qualityTouchedRef.current,
        safeEncode: safeEncodeRef.current,
        gameCrashed: gameCrashedRef.current,
      })
    }
    if (safeEncodeRef.current) return SAFE_CAPTURE
    return q
  }, [])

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
    /* Modo Jogo usa a taxa do teto próprio (540p60 = 2,8 Mb/s): taxa
       alta satura upload doméstico, o jogo sente no ping e o
       codificador trabalha mais */
    const capped = captureCap()
    const cap = gameModeRef.current
      ? capped.maxBitrate
      : Math.min(q.maxBitrate, capped.maxBitrate)
    /* no Jogo a taxa é fixa: fator adaptativo mudando a taxa no meio
       reconfigura o codificador, um dos suspeitos do crash */
    const factor = gameModeRef.current ? 1 : bitrateFactorRef.current
    const perViewer = Math.round((cap * factor) / viewers)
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
            /* Modo Texto é tela parada: teto de 30 fps corta pela
               metade o trabalho do codificador sem perder nitidez.
               60 fps só no Modo Jogo, que é movimento. */
            params.encodings[0].maxFramerate = gameModeRef.current ? 60 : 30
            /* qualidade automática mexe só na taxa. Mudar a escala de
               resolução no meio da transmissão obriga o codificador
               a reiniciar com outro tamanho, outro gatilho de crash
               em placa/driver fraco; a resolução fica a escolhida. */
            /* resolução fixa nos dois modos: no Jogo, o
               maintain-framerate com escala livre fazia o navegador
               redimensionar a imagem no meio da transmissão para
               segurar os quadros, e cada redimensionamento
               reconfigura o codificador — suspeito direto do crash
               que só acontecia no Jogo. Sob pressão ele derruba
               quadros, não o tamanho. */
            params.encodings[0].scaleResolutionDownBy = 1
            params.degradationPreference = 'maintain-resolution'
            params.encodings[0].networkPriority = gameModeRef.current
              ? 'medium'
              : 'high'
            params.encodings[0].priority = gameModeRef.current
              ? 'medium'
              : 'high'
          } else {
            params.encodings[0].maxBitrate = 192_000
          }
          const signature = JSON.stringify([
            params.encodings[0].maxBitrate,
            params.encodings[0].maxFramerate,
            params.encodings[0].scaleResolutionDownBy,
            params.degradationPreference,
          ])
          if (senderParamsRef.current.get(sender) === signature) continue
          await sender.setParameters(params)
          senderParamsRef.current.set(sender, signature)
        } catch {
          /* alguns navegadores recusam parâmetros antes da negociação */
        }
      }
    }
  }, [captureCap])

  const setGameMode = useCallback(
    (on: boolean) => {
      gameModeRef.current = on
      setGameModeState(on)
      const track = localStreamRef.current?.getVideoTracks()[0]
      if (track) {
        track.contentHint = on ? 'motion' : 'detail'
        /* trocar de modo no meio da transmissão também troca o teto
           de quadros da captura, não só o do codificador */
        const capNow = captureCap()
        void track
          .applyConstraints({
            width: { ideal: capNow.width, max: capNow.width },
            height: { ideal: capNow.height, max: capNow.height },
            frameRate: { ideal: on ? 60 : 30, max: on ? 60 : 30 },
          })
          .catch(() => undefined)
      }
      void applySenderParams()
    },
    [applySenderParams, captureCap],
  )

  const preferCodecs = useCallback((pc: RTCPeerConnection) => {
    if (!('getCapabilities' in RTCRtpSender)) return
    const caps = RTCRtpSender.getCapabilities('video')
    if (!caps) return
    const rank = (mime: string) => {
      const m = mime.toLowerCase()
      /* Modo Jogo: VP8 primeiro. É codificação por software leve e
         madura, longe do H.264 por hardware/driver e do VP9 pesado
         em 60fps — os dois caminhos que já derrubaram a página
         dele telando movimento. O Modo Texto segue no ranking de
         baixo, intocado. */
      if (gameModeRef.current) {
        if (m.includes('vp8')) return 0
        if (m.includes('vp9')) return 1
        if (m.includes('h264')) return 2
        if (m.includes('av1')) return 3
        return 4
      }
      /* H.264 primeiro nos dois modos: a placa de vídeo codifica e
         o processador fica livre. VP9 em 1080p é codificação por
         software pesada, e em PC fraco o renderizador do
         Chromium/Brave cai no meio da transmissão
         (STATUS_ILLEGAL_INSTRUCTION). VP9 segue como reserva
         quando o outro lado não aceita H.264. */
      /* caminho seguro pós-crash: VP9 primeiro, longe do
         codificador H.264 por hardware suspeito do crash */
      if (safeEncodeRef.current) {
        if (m.includes('vp9')) return 0
        if (m.includes('vp8')) return 1
        if (m.includes('h264')) return 2
        if (m.includes('av1')) return 3
        return 4
      }
      if (m.includes('h264')) return 0
      if (m.includes('vp9')) return 1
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
            description: {
              type: 'offer',
              sdp: conn.pc.localDescription.sdp ?? '',
            },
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

  const refreshIceServers = useCallback(async () => {
    const servers = await Promise.race([
      fetchIceServers(code),
      new Promise<RTCIceServer[]>((resolve) =>
        window.setTimeout(() => resolve(stunServers()), 5000),
      ),
    ])
    iceServersRef.current = servers
    return servers
  }, [code])

  const scheduleRestart = useCallback(
    function schedule(peerId: string, conn: PeerConnection, delay: number) {
      if (conn.restartTimer) return
      if (conn.restartAttempts >= 3) {
        setNotice(
          L('Não consegui restabelecer a conexão com alguém da sala. Confira a internet dos dois lados, tente sair do Wi-Fi para os dados móveis ou saia e entre na sala de novo.', 'Could not restore the connection with someone in the room. Check both connections or leave and join again.'),
        )
        return
      }
      conn.restartTimer = window.setTimeout(() => {
        conn.restartTimer = null
        void (async () => {
          if (connsRef.current.get(peerId) !== conn) return
          const state = conn.pc.connectionState
          if (state !== 'disconnected' && state !== 'failed') return
          conn.restartAttempts += 1
          try {
            /* credencial de relay vence; busca nova antes de reiniciar */
            const servers = await refreshIceServers()
            conn.pc.setConfiguration({
              iceServers: servers,
              bundlePolicy: 'max-bundle',
            })
          } catch {
            /* segue com os servidores que já estavam na conexão */
          }
          try {
            conn.pc.restartIce()
          } catch {
            /* navegador sem restartIce: a negociação abaixo tenta igual */
          }
          await negotiate(peerId)
          window.setTimeout(() => {
            const next = conn.pc.connectionState
            if (
              connsRef.current.get(peerId) === conn &&
              (next === 'disconnected' || next === 'failed')
            ) {
              schedule(peerId, conn, 6000)
            }
          }, 8000)
        })()
      }, delay)
    },
    [negotiate, refreshIceServers],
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
        restartAttempts: 0,
      }
      connsRef.current.set(peerId, conn)
      refreshConnection()

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendSignal({
            type: 'ice',
            from: myId.current,
            to: peerId,
            candidate: {
              candidate: event.candidate.candidate,
              sdpMid: event.candidate.sdpMid,
              sdpMLineIndex: event.candidate.sdpMLineIndex,
              usernameFragment: event.candidate.usernameFragment,
            },
          })
        }
      }
      pc.onnegotiationneeded = () => void negotiate(peerId)
      pc.ontrack = (event) => {
        event.track.onended = () => {
          setRemoteStreams((streams) => {
            const stream = streams[peerId]
            if (!stream) return streams
            stream.removeTrack(event.track)
            if (stream.getTracks().length > 0) return { ...streams }
            const next = { ...streams }
            delete next[peerId]
            return next
          })
        }
        setRemoteStreams((streams) => {
          const stream = streams[peerId] ?? new MediaStream()
          if (!stream.getTracks().includes(event.track)) stream.addTrack(event.track)
          return { ...streams, [peerId]: stream }
        })
      }
      pc.oniceconnectionstatechange = () => {
        screenLog('ice-state', { peer: shortId(peerId), state: pc.iceConnectionState })
        if (pc.iceConnectionState === 'failed') scheduleRestart(peerId, conn, 1000)
      }
      pc.onconnectionstatechange = () => {
        screenLog('connection-state', { peer: shortId(peerId), state: pc.connectionState })
        refreshConnection()
        const state = pc.connectionState
        if (state === 'connected') {
          conn.restartAttempts = 0
          setNotice((n) => (n?.startsWith(L('Conexão', 'Room connection')) || n?.startsWith('Unstable') ? null : n))
        } else if (state === 'disconnected') {
          setNotice(L('Conexão instável com alguém da sala. Tentando reconectar.', 'Unstable connection with someone in the room. Reconnecting.'))
          scheduleRestart(peerId, conn, 4000)
        } else if (state === 'failed') {
          setNotice(L('A conexão com alguém da sala caiu. Tentando restabelecer.', 'The connection with someone in the room dropped. Restoring it.'))
          scheduleRestart(peerId, conn, 1000)
        }
      }
      return conn
    },
    [negotiate, refreshConnection, scheduleRestart, sendSignal],
  )

  const attachLocalTracks = useCallback(
    async (onlyPeerId?: string) => {
      const stream = localStreamRef.current
      if (!stream) return
      const peerIds = onlyPeerId ? [onlyPeerId] : [...peersRef.current.keys()]
      let failed = false
      for (const peerId of peerIds) {
        try {
        const existed = connsRef.current.has(peerId)
        const conn = ensureConnection(peerId)
        const pc = conn.pc
        /* conexão reaproveitada de uma sessão anterior da mesma pessoa
           (atualizou a página e voltou) pode estar morta por dentro:
           reinicia o ICE para a nova instância receber mídia sem o
           transmissor precisar parar e começar de novo */
        if (
          existed &&
          (pc.connectionState === 'disconnected' ||
            pc.connectionState === 'failed' ||
            pc.iceConnectionState === 'disconnected' ||
            pc.iceConnectionState === 'failed')
        ) {
          try {
            pc.restartIce()
          } catch {
            /* a negociação abaixo tenta igual */
          }
        }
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
        } catch {
          failed = true
        }
      }
      if (failed) {
        setNotice(
          L('Sua tela está capturada, mas não consegui ligar a transmissão para todo mundo. Confira a conexão e tente parar e transmitir de novo.', 'Your screen is captured, but the stream could not reach everyone. Check the connection and try again.'),
        )
      }
      await applySenderParams()
    },
    [applySenderParams, ensureConnection, negotiate, preferCodecs],
  )

  const handleSignal = useCallback(
    async (rawSignal: unknown, isRetry = false) => {
      const signal = validateSignal(rawSignal)
      if (!signal || signal.from === myId.current) return
      if (!isRetry && !signalLimiterRef.current.allow(signal.from)) return
      /* identidade: com o registro de chaves ativo, evento sem
         assinatura válida da chave vinculada ao UUID do remetente
         é descartado. Falsificar o campo from não basta. */
      if (keysEnforcedRef.current) {
        const key = peerKeysRef.current.get(signal.from)
        if (!key) {
          /* chave ainda carregando: guarda o evento e busca as
             chaves uma vez só, em vez de descartar evento legítimo */
          if (pendingSignalsRef.current.length < 50) {
            pendingSignalsRef.current.push({ raw: rawSignal, at: Date.now() })
          }
          void fetchPeerKeysRef.current?.()
          return
        }
        const valid = await verifySignalSignature(
          signal as unknown as Record<string, unknown>,
          key,
        )
        if (!valid) {
          /* Quem atualiza a página ou reabre o app volta com a mesma
             conta, mas um par de chaves novo registrado no banco. A
             chave em cache aqui é a da sessão anterior, então todo
             sinal da pessoa (hello, resposta, ICE) falhava e ela
             nunca recebia a transmissão que já estava no ar. Busca a
             chave atual vinculada ao UUID no banco e reprocessa o
             sinal uma vez; continua exigindo assinatura válida da
             chave registrada, sem rebaixar a proteção. */
          const lastRefetch = badSigRefetchRef.current.get(signal.from) ?? 0
          if (!isRetry && Date.now() - lastRefetch > 3000) {
            badSigRefetchRef.current.set(signal.from, Date.now())
            await fetchPeerKeysRef.current?.()
            const fresh = peerKeysRef.current.get(signal.from)
            if (fresh && (fresh.x !== key.x || fresh.y !== key.y)) {
              screenLog('signal-key-rotated', { peer: shortId(signal.from) })
              await handleSignalRef.current?.(rawSignal, true)
              return
            }
          }
          screenLog('signal-bad-signature', { peer: shortId(signal.from) })
          return
        }
        /* anti-replay depois da assinatura: sinal com chave rotacionada
           reprocessado não pode ser descartado pelo nonce já visto, e
           replay de sinal capturado continua barrado pelo nonce */
        if (!replayGuardRef.current.accept(signal.from, signal.ts, signal.nonce)) {
          screenLog('signal-replay', { peer: shortId(signal.from) })
          return
        }
      }
      /* sala tem no máximo 4 pessoas: remetente desconhecido além dos
         3 outros participantes é ruído ou abuso, não vira conexão */
      const knownPeer =
        peersRef.current.has(signal.from) || connsRef.current.has(signal.from)
      if (!knownPeer && peersRef.current.size >= 3 && signal.type !== 'bye') return
      if (signal.type === 'hello') {
        upsertPeer({
          id: signal.from,
          nick: String(signal.nick ?? L('Alguém', 'Someone')).slice(0, 24),
          live: Boolean(signal.live),
          profile: sanitizeDiscordProfile(signal.profile),
        })
        sendStreamState()
        if (streamingRef.current?.controllerId === myId.current) {
          sendStreaming(streamingRef.current)
        }
        if (queueRef.current.items.length > 0 || queueRef.current.skipVotes.length > 0) {
          sendQueue(queueRef.current.items, queueRef.current.skipVotes)
        }
        if (localLiveRef.current) await attachLocalTracks(signal.from)
        return
      }
      if (signal.type === 'streaming') {
        if (signal.videoId === null) {
          if (streamingRef.current?.controllerId === signal.from) {
            streamingRef.current = null
            setStreaming(null)
            /* vídeo saiu (tirado na hora ou por votação sem próximo):
               votos não valem para o próximo vídeo em nenhuma tela */
            if (queueRef.current.skipVotes.length > 0) {
              queueRef.current = { ...queueRef.current, skipVotes: [] }
              setSkipVotes([])
            }
          }
          return
        }
        const previous = streamingRef.current
        const state: StreamingState = {
          videoId: signal.videoId,
          controllerId:
            previous?.videoId === signal.videoId
              ? previous.controllerId
              : signal.from,
          playing: signal.playing,
          position: signal.position,
          updatedAt: Date.now(),
          control: signal.control,
          lastReporterId: signal.from,
          rev: signal.rev,
        }
        /* estado velho ou repetido não ressuscita: só vale o mais novo */
        if (
          previous &&
          previous.videoId === signal.videoId &&
          signal.rev <= previous.rev
        )
          return
        streamingRef.current = state
        setStreaming(state)
        /* trocou o vídeo (avanço da fila por votação ou fim do atual):
           zera os votos e tira da fila o item que acabou de entrar,
           mesmo se o sinal da fila se perder ou chegar fora de ordem */
        if (previous && previous.videoId !== signal.videoId) {
          const items =
            queueRef.current.items[0]?.videoId === signal.videoId
              ? queueRef.current.items.slice(1)
              : queueRef.current.items
          if (
            items !== queueRef.current.items ||
            queueRef.current.skipVotes.length > 0
          ) {
            queueRef.current = { ...queueRef.current, items, skipVotes: [] }
            setQueue(items)
            setSkipVotes([])
          }
        }
        return
      }
      if (signal.type === 'kick') {
        if (kickRef.current && signal.rev <= kickRef.current.rev) return
        const state = {
          targetId: signal.targetId,
          targetNick: signal.targetNick,
          yes: signal.yes,
          no: signal.no,
          rev: signal.rev,
        }
        kickRef.current = state
        setKick(state)
        return
      }
      if (signal.type === 'queue') {
        if (signal.rev <= queueRef.current.rev) return
        queueRef.current = {
          items: signal.items,
          skipVotes: signal.skipVotes,
          rev: signal.rev,
        }
        setQueue(signal.items)
        setSkipVotes(signal.skipVotes)
        return
      }
      if (signal.type === 'stream-state') {
        upsertPeer({
          id: signal.from,
          nick: String(signal.nick ?? L('Alguém', 'Someone')).slice(0, 24),
          live: Boolean(signal.live),
          hasAudio: Boolean(signal.hasAudio),
          profile: sanitizeDiscordProfile(signal.profile),
        })
        return
      }
      if (signal.type === 'bye') {
        /* bye pode ser falsificado por outro membro: só fecha se a
           presença confirmar que a pessoa realmente saiu */
        const state = channelRef.current?.presenceState<{ peerId: string }>()
        const stillPresent = state
          ? Object.values(state).flat().some((p) => p.peerId === signal.from)
          : false
        if (stillPresent) return
        const nickLeft = peersRef.current.get(signal.from)?.nick
        closePeer(signal.from)
        signalLimiterRef.current.forget(signal.from)
        if (nickLeft) { setNotice(L(`${nickLeft} saiu da sala.`, `${nickLeft} left the room.`)); setEvents((e) => [L(`${nickLeft} saiu`, `${nickLeft} left`), ...e].slice(0, 6)) }
        return
      }
      /* offer, answer e ice são endereçados: o broadcast chega em todos,
         mas só o destinatário processa */
      if (signal.to !== myId.current) return
      if (signal.type === 'ice') {
        /* candidato pode chegar antes da oferta: cria a conexão e guarda */
        const conn = ensureConnection(signal.from)
        if (conn.pc.remoteDescription) {
          try {
            await conn.pc.addIceCandidate(signal.candidate)
          } catch {
            /* candidato de uma negociação já substituída */
          }
        } else if (conn.pendingIce.length < 100) {
          conn.pendingIce.push(signal.candidate)
        }
        return
      }
      /* negociação perfeita por par: quem tem o menor id é o educado */
      const conn = ensureConnection(signal.from)
      const pc = conn.pc
      const polite = myId.current < signal.from
      try {
        if (
          signal.type === 'offer' &&
          pc.signalingState === 'stable' &&
          pc.remoteDescription?.type === 'offer' &&
          pc.remoteDescription.sdp === signal.description.sdp
        ) {
          return
        }
        if (signal.type === 'answer' && pc.signalingState === 'stable') return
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
              description: {
                type: 'answer',
                sdp: pc.localDescription.sdp ?? '',
              },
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
        setNotice(L('Falha ao negociar a conexão. Saia e entre na sala de novo.', 'Connection negotiation failed. Leave and join the room again.'))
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
      sendStreaming,
      upsertPeer,
    ],
  )
  handleSignalRef.current = handleSignal

  const stopShare = useCallback(async () => {
    try {
      window.sessionStorage.removeItem('screen:transmitting')
      window.localStorage.removeItem('screen:game-transmitting')
    } catch {
      /* ignore */
    }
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
    if (startingShareRef.current || localLiveRef.current) return
    startingShareRef.current = true
    setStartingShare(true)
    try {
    setNotice(null)
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setNotice(
        L('Este navegador não captura tela. No celular dá para assistir; para transmitir, use Chrome ou Edge no computador.', 'This browser cannot capture the screen. Phones can watch; to stream, use Chrome or Edge on a computer.'),
      )
      return
    }
    const q = captureCap()
    try {
      window.sessionStorage.setItem('screen:transmitting', '1')
      if (gameModeRef.current) {
        window.localStorage.setItem('screen:game-transmitting', '1')
      }
    } catch {
      /* sem marcador, sem detecção de crash */
    }
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          width: { ideal: q.width, max: q.width },
          height: { ideal: q.height, max: q.height },
          frameRate: { ideal: gameModeRef.current ? 60 : 30, max: gameModeRef.current ? 60 : 30 },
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
      try {
        window.sessionStorage.removeItem('screen:transmitting')
        window.localStorage.removeItem('screen:game-transmitting')
      } catch {
        /* ignore */
      }
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        setNotice(
          L('Compartilhamento cancelado ou negado. Nada foi transmitido. Para tentar de novo, aperte Transmitir e escolha uma aba, janela ou a tela inteira.', 'Sharing cancelled or denied. Nothing was streamed.'),
        )
      } else if (err instanceof DOMException && err.name === 'NotReadableError') {
        setNotice(
          L('O navegador não conseguiu ler a tela escolhida. Feche programas de captura abertos e tente compartilhar uma aba.', 'The browser could not read the chosen screen. Close capture programs and try sharing a tab.'),
        )
      } else {
        setNotice(
          L('Não foi possível capturar a tela neste navegador. Tente no Chrome ou Edge do computador.', 'Could not capture the screen in this browser. Try Chrome or Edge on a computer.'),
        )
      }
      return
    }

    const videoTrack = stream.getVideoTracks()[0]
    if (videoTrack) {
      videoTrack.contentHint = gameModeRef.current ? 'motion' : 'detail'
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
        L('Transmitindo sem áudio. Para mandar o som, compartilhe uma aba e marque a opção de compartilhar o áudio dela, ou compartilhe a tela inteira no Windows.', 'Streaming without audio. Share a tab with its audio checked, or the whole screen on Windows.'),
      )
    }
    sendStreamState()
    trackPresence()
    await attachLocalTracks()
    } finally {
      startingShareRef.current = false
      setStartingShare(false)
    }
  }, [attachLocalTracks, captureCap, sendStreamState, stopShare, trackPresence])

  const setQuality = useCallback(
    async (id: QualityId) => {
      qualityRef.current = id
      qualityTouchedRef.current = true
      setQualityState(id)
      const q = captureCap()
      const track = localStreamRef.current?.getVideoTracks()[0]
      if (track) {
        await track
          .applyConstraints({
            width: { ideal: q.width, max: q.width },
            height: { ideal: q.height, max: q.height },
            frameRate: { ideal: gameModeRef.current ? 60 : 30, max: gameModeRef.current ? 60 : 30 },
          })
          .catch(() => undefined)
      }
      await applySenderParams()
    },
    [applySenderParams, captureCap],
  )

  useEffect(() => {
    phaseRef.current = phase
  }, [phase])

  /* estatísticas reais: da primeira transmissão remota ao vivo, ou da
     minha transmissão quando ninguém mais está ao vivo */
  useEffect(() => {
    if (phase !== 'ready') return
    const timer = window.setInterval(async () => {
      /* reavalia a graça de presença mesmo sem evento novo */
      const channel = channelRef.current
      if (channel) {
        const state = channel.presenceState<{ peerId: string }>()
        const presentIds = new Set(
          Object.values(state).flat().map((p) => p.peerId),
        )
        const healthyIds = new Set(
          [...connsRef.current.entries()]
            .filter(([, c]) => c.pc.connectionState === 'connected')
            .map(([id]) => id),
        )
        for (const knownId of presenceGraceRef.current.sync(
          presentIds,
          [...peersRef.current.keys()],
          healthyIds,
        )) {
          const nickLeft = peersRef.current.get(knownId)?.nick
          screenLog('presence-expired', { peer: shortId(knownId) })
          closePeer(knownId)
          if (nickLeft) { setNotice(L(`${nickLeft} saiu da sala.`, `${nickLeft} left the room.`)); setEvents((e) => [L(`${nickLeft} saiu`, `${nickLeft} left`), ...e].slice(0, 6)) }
        }
      }
      /* ressincronização: pessoa marcada AO VIVO na presença mas sem
         mídia chegando aqui (oferta perdida, volta de página
         atualizada) reanuncia a presença; quem transmite responde
         religando as trilhas e o estado do YouTube/fila, sem
         precisar parar e começar de novo */
      for (const peer of peersRef.current.values()) {
        if (!peer.live || remoteStreamsRef.current[peer.id]) continue
        const peerConn = connsRef.current.get(peer.id)
        if (peerConn?.pc.connectionState === 'connected') continue
        const last = lastResyncRef.current.get(peer.id) ?? 0
        if (Date.now() - last < 10_000) continue
        lastResyncRef.current.set(peer.id, Date.now())
        screenLog('resync-hello', { peer: shortId(peer.id) })
        sendSignal({
          type: 'hello',
          from: myId.current,
          nick,
          live: localLiveRef.current,
          profile: profileRef.current,
        })
      }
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
        let frames: number | null = null
        let packetsLost: number | null = null
        let packets: number | null = null
        let relay = false
        report.forEach((stat) => {
          if (stat.type === 'candidate-pair' && stat.state === 'succeeded') {
            const local = stat.localCandidateId ? report.get(stat.localCandidateId) : null
            const remote = stat.remoteCandidateId ? report.get(stat.remoteCandidateId) : null
            relay =
              local?.candidateType === 'relay' || remote?.candidateType === 'relay'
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
          frames = stat.framesDecoded ?? stat.framesEncoded ?? null
          packetsLost = stat.packetsLost ?? null
          packets = (stat.packetsReceived ?? stat.packetsSent ?? 0) + (stat.packetsLost ?? 0)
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
        /* congelamento: conectado mas sem quadros novos */
        if (livePeer && frozenRef.current.observe(frames, bytes, true)) {
          screenLog('stream-frozen', { peer: shortId(livePeer.id), relay })
          setNotice(L('A transmissão travou. Tentando restabelecer a conexão.', 'The stream froze. Restoring the connection.'))
          const frozenConn = connsRef.current.get(livePeer.id)
          if (frozenConn) scheduleRestart(livePeer.id, frozenConn, 500)
        } else if (!livePeer) {
          frozenRef.current.observe(null, null, false)
        }
        /* qualidade adaptativa: perda alta reduz a taxa enviada em
           degraus, sem mexer na resolução escolhida; rede limpa
           devolve o teto aos poucos */
        /* degrau no máximo a cada 6s: mudar a taxa a cada leitura
           reconfigura o codificador sem parar */
        if (
          !gameModeRef.current &&
          packetsLost !== null &&
          packets &&
          packets > 100 &&
          Date.now() - lastAdaptiveRef.current >= 6000
        ) {
          const lossRatio = packetsLost / packets
          if (lossRatio > 0.08 && bitrateFactorRef.current > 0.35) {
            bitrateFactorRef.current = Math.max(0.35, bitrateFactorRef.current * 0.7)
            lastAdaptiveRef.current = Date.now()
            screenLog('bitrate-down', { factor: bitrateFactorRef.current, relay })
            void applySenderParams()
          } else if (lossRatio < 0.02 && bitrateFactorRef.current < 1) {
            bitrateFactorRef.current = Math.min(1, bitrateFactorRef.current * 1.25)
            lastAdaptiveRef.current = Date.now()
            void applySenderParams()
          }
        }
      } catch {
        /* estatísticas são só exibição */
      }
    }, 2000)
    return () => window.clearInterval(timer)
  }, [phase, applySenderParams, closePeer, scheduleRestart, nick, sendSignal])

  /* entrada na sala */
  useEffect(() => {
    let cancelled = false
    let heartbeat: number | null = null
    let streamingResend: number | null = null
    let heartbeatBusy = false
    let subscribedOnce = false
    let releaseRoomLock: () => void = () => undefined
    let cleanupListeners: () => void = () => undefined
    let turnRefresh: number | null = null
    const joiningTimer = window.setTimeout(() => {
      if (!cancelled && phaseRef.current === 'joining') {
        setPhase('error')
        setError(
          L('A sala demorou demais para abrir. Confira sua internet e recarregue a página. Se continuar, peça um link novo para quem criou a sala.', 'The room took too long to open. Check your internet and reload.'),
        )
      }
    }, 25_000)
    const myPeerId = myId.current
    const conns = connsRef.current
    const supabase = getSupabase()

    async function init() {
      /* mesma sala em duas abas conta a pessoa duas vezes e sair de uma
         derruba a outra; a segunda aba espera a primeira fechar */
      if (navigator.locks?.request) {
        let acquired = true
        await new Promise<void>((resolveAcquired) => {
          void navigator.locks
            .request(`screen-room:${code}`, { ifAvailable: true }, async (lock) => {
              acquired = Boolean(lock)
              resolveAcquired()
              if (lock) {
                await new Promise<void>((resolveHold) => {
                  releaseRoomLock = resolveHold
                })
              }
            })
            .catch(() => resolveAcquired())
        })
        if (!acquired) {
          if (!cancelled) {
            setPhase('error')
            setError(
              L('Esta sala já está aberta em outra aba deste navegador. Volte para aquela aba ou feche ela e recarregue esta página.', 'This room is already open in another tab of this browser.'),
            )
          }
          return
        }
        if (cancelled) return
      }
      const { data: sessionData } = await supabase.auth.getSession()
      if (sessionData.session) {
        /* peerId é o UUID autenticado, não um id inventado */
        myId.current = sessionData.session.user.id
        setMyPeerId(sessionData.session.user.id)
      }
      if (!sessionData.session) {
        const { error: authError } = await supabase.auth.signInAnonymously()
        if (authError) {
          if (!cancelled) {
            setPhase('error')
            setError(
              L('Não consegui preparar sua entrada na sala. Confira sua internet e recarregue a página.', 'Could not prepare your entry. Check your internet and reload.'),
            )
          }
          return
        }
        const { data: fresh } = await supabase.auth.getSession()
        if (fresh.session) {
          myId.current = fresh.session.user.id
          setMyPeerId(fresh.session.user.id)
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
          L('Não consegui falar com o serviço da sala. Confira sua internet, recarregue a página e tente de novo.', 'Could not reach the room service. Check your internet and reload.'),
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
      if (status === 'rate_limited') {
        setPhase('error')
        setError(
          'Muitas salas ou entradas seguidas a partir desta conta. Aguarde alguns minutos e tente de novo.',
        )
        return
      }
      if (status !== 'ok') {
        setPhase('error')
        setError('A sala recusou a entrada. Crie uma sala nova e compartilhe o link de novo.')
        return
      }

      /* identidade assinada é obrigatória: sem registro de chave a
         sala não abre, em vez de cair para sinalização sem assinatura.
         A migration precisa estar aplicada antes do deploy. */
      const fetchPeerKeys = async (attempt = 0): Promise<void> => {
        if (keysFetchRef.current) return keysFetchRef.current
        keysFetchRef.current = (async () => {
          const { data: keys } = await supabase.rpc('room_peer_keys', {
            p_code: code,
          })
          if (Array.isArray(keys)) {
            for (const row of keys as { user_id: string; public_key: JsonWebKey }[]) {
              peerKeysRef.current.set(row.user_id, row.public_key)
            }
          }
          const queued = pendingSignalsRef.current.splice(0)
          for (const item of queued) {
            if (Date.now() - item.at < 30_000) await handleSignal(item.raw)
          }
        })().finally(() => {
          keysFetchRef.current = null
          /* sinal reenfileirado porque a chave ainda não estava no
             banco na primeira busca não pode ficar preso esperando
             um próximo evento: busca de novo algumas vezes */
          const stillPending = pendingSignalsRef.current.some(
            (item) => Date.now() - item.at < 30_000,
          )
          if (stillPending && attempt < 3 && !cancelled) {
            window.setTimeout(() => void fetchPeerKeys(attempt + 1), 1000)
          }
        })
        return keysFetchRef.current
      }
      fetchPeerKeysRef.current = fetchPeerKeys
      try {
        identityRef.current = await createPeerIdentity()
        const { data: registered, error: keyError } = await supabase.rpc(
          'register_peer_key',
          {
            p_code: code,
            p_public_key: identityRef.current.publicKeyJwk,
          },
        )
        if (keyError || registered !== 'ok') {
          throw new Error('register_peer_key recusado')
        }
        await fetchPeerKeys()
        keysEnforcedRef.current = true
        screenLog('signal-identity-enforced', {
          keys: peerKeysRef.current.size,
        })
      } catch {
        if (!cancelled) {
          setPhase('error')
          setError(
            L('Não consegui ativar a proteção de identidade da sala. Confira sua internet e recarregue a página. Se continuar, o serviço da sala pode estar em manutenção.', 'Could not enable room identity protection. Check your internet and reload.'),
          )
        }
        return
      }
      if (cancelled) return

      /* credenciais de relay antes de qualquer negociação, com teto
         de espera para não travar a entrada na sala */
      await refreshIceServers()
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
        void handleSignal(payload)
      })
      channel.on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<{
          peerId: string
          nick: string
          live: boolean
          profile?: DiscordProfile | null
        }>()
        const uuidRe =
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
        const others = Object.values(state)
          .flat()
          .filter(
            (p) =>
              typeof p.peerId === 'string' &&
              uuidRe.test(p.peerId) &&
              p.peerId !== myId.current,
          )
          .slice(0, 3)
        const presentIds = new Set(others.map((p) => p.peerId))

        for (const other of others) {
          const isNew = !peersRef.current.has(other.peerId)
          upsertPeer({
            id: other.peerId,
            nick: String(other.nick ?? L('Alguém', 'Someone')).slice(0, 24),
            live: Boolean(other.live),
            profile: sanitizeDiscordProfile(other.profile),
          })
          if (isNew) {
            /* busca sempre, mesmo já tendo chave em cache: quem voltou
               com a mesma conta registrou chave nova, e a antiga em
               cache faria todo sinal dela ser descartado */
            if (keysEnforcedRef.current) {
              void fetchPeerKeysRef.current?.()
            }
            sendSignal({
              type: 'hello',
              from: myId.current,
              nick,
              live: localLiveRef.current,
              profile: profileRef.current,
            })
            if (localLiveRef.current) void attachLocalTracks(other.peerId)
          }
        }
        /* sumir de uma sincronização pode ser oscilação do Realtime,
           não saída: só remove depois do período de graça, e conexão
           saudável (mídia fluindo) ganha graça bem maior */
        const healthyIds = new Set(
          [...connsRef.current.entries()]
            .filter(([, c]) => c.pc.connectionState === 'connected')
            .map(([id]) => id),
        )
        const expired = presenceGraceRef.current.sync(
          presentIds,
          [...peersRef.current.keys()],
          healthyIds,
        )
        for (const knownId of expired) {
          const nickLeft = peersRef.current.get(knownId)?.nick
          screenLog('presence-expired', { peer: shortId(knownId) })
          closePeer(knownId)
          if (nickLeft) { setNotice(L(`${nickLeft} saiu da sala.`, `${nickLeft} left the room.`)); setEvents((e) => [L(`${nickLeft} saiu`, `${nickLeft} left`), ...e].slice(0, 6)) }
        }
      })

      channel.subscribe((subscribeStatus) => {
        if (cancelled) return
        if (subscribeStatus === 'SUBSCRIBED') {
          const reconnected = subscribedOnce
          subscribedOnce = true
          setPhase('ready')
          trackPresence()
          if (reconnected) {
            setNotice(L('Conexão com a sala restabelecida.', 'Room connection restored.'))
            sendSignal({
              type: 'hello',
              from: myId.current,
              nick,
              live: localLiveRef.current,
              profile: profileRef.current,
            })
            sendStreamState()
            if (localLiveRef.current) void attachLocalTracks()
          }
        } else if (
          subscribeStatus === 'CHANNEL_ERROR' ||
          subscribeStatus === 'TIMED_OUT' ||
          subscribeStatus === 'CLOSED'
        ) {
          if (subscribedOnce) {
            /* queda transitória: o cliente tenta reconectar sozinho,
               não expulsa a pessoa da sala por isso */
            setNotice(L('Conexão com a sala caiu. Tentando reconectar.', 'Room connection dropped. Reconnecting.'))
          } else {
            setPhase('error')
            setError(
              L('Não consegui abrir o canal da sala. Confira sua internet e recarregue a página. Se o link for antigo, peça um novo.', 'Could not open the room channel. Check your internet and reload.'),
            )
          }
        }
      })

      const beatNow = () => {
        void supabase.rpc('heartbeat_room', { p_code: code }).then(
          ({ data }) => {
            if (data === 'gone' && !cancelled) {
              screenLog('member-expired-recovering', {})
            }
          },
          () => undefined,
        )
      }
      const onVisible = () => {
        if (document.visibilityState === 'visible') beatNow()
      }
      document.addEventListener('visibilitychange', onVisible)
      window.addEventListener('online', beatNow)
      cleanupListeners = () => {
        document.removeEventListener('visibilitychange', onVisible)
        window.removeEventListener('online', beatNow)
      }
      /* credencial TURN vale 6h; renova a cada 2h nas conexões vivas */
      turnRefresh = window.setInterval(() => {
        void refreshIceServers().then((servers) => {
          for (const conn of connsRef.current.values()) {
            try {
              conn.pc.setConfiguration({ iceServers: servers, bundlePolicy: 'max-bundle' })
            } catch { /* conexão encerrando */ }
          }
          screenLog('turn-credentials-refreshed', {})
        })
      }, 2 * 60 * 60 * 1000)
      /* quem colocou o vídeo reanuncia o estado de tempos em tempos:
         quem entrou depois, ou perdeu o anúncio inicial, recebe o
         vídeo sem precisar que alguém recolocasse */
      streamingResend = window.setInterval(() => {
        if (streamingRef.current?.controllerId === myId.current) {
          sendStreaming(streamingRef.current)
        }
        if (queueRef.current.items.length > 0 || queueRef.current.skipVotes.length > 0) {
          sendQueue(queueRef.current.items, queueRef.current.skipVotes)
        }
      }, 8000)
      heartbeat = window.setInterval(() => {
        if (heartbeatBusy) return
        heartbeatBusy = true
        void (async () => {
          try {
            const { data: beat, error: beatError } = await supabase.rpc(
              'heartbeat_room',
              { p_code: code },
            )
            if (cancelled) return
            if (beatError) {
              setNotice(L('Conexão com a sala instável. Tentando manter você dentro.', 'Room connection unstable. Keeping you in.'))
              return
            }
            /* 'ok' = registro vivo. Versões antigas do SQL retornam
               null; nesse caso o registro é presumido vivo. */
            if (beat === 'ok' || beat === null) return
            /* registro limpo após queda longa: recoloca a pessoa na
               sala. Quem criou tenta recriar; se a sala seguiu com
               gente dentro ('exists'), entra como participante. A
               identidade é a da sessão autenticada, ninguém assume o
               lugar de outro. */
            let status: string | null = null
            if (mode === 'create') {
              const created = await supabase.rpc('create_room', {
                p_code: code,
                p_nick: nick,
              })
              status = created.data
              if (status === 'exists') {
                const joined = await supabase.rpc('join_room', {
                  p_code: code,
                  p_nick: nick,
                })
                status = joined.data
              }
            } else {
              const joined = await supabase.rpc('join_room', {
                p_code: code,
                p_nick: nick,
              })
              status = joined.data
            }
            if (cancelled) return
            if (status === 'ok') {
              trackPresence()
              sendSignal({
                type: 'hello',
                from: myId.current,
                nick,
                live: localLiveRef.current,
                profile: profileRef.current,
              })
              sendStreamState()
              if (localLiveRef.current) void attachLocalTracks()
            } else if (status === 'full') {
              setPhase('full')
            } else if (status === 'not_found') {
              setPhase('not-found')
            } else if (status === 'rate_limited') {
              setNotice(L('Muitas tentativas seguidas. Aguarde um pouco e recarregue a página.', 'Too many attempts. Wait a bit and reload.'))
            }
          } catch {
            if (!cancelled) {
              setNotice(L('Conexão com a sala instável. Tentando manter você dentro.', 'Room connection unstable. Keeping you in.'))
            }
          } finally {
            heartbeatBusy = false
          }
        })()
      }, 20_000)
    }

    void init()

    return () => {
      cancelled = true
      window.clearTimeout(joiningTimer)
      if (heartbeat) window.clearInterval(heartbeat)
      if (streamingResend) window.clearInterval(streamingResend)
      if (turnRefresh) window.clearInterval(turnRefresh)
      cleanupListeners()
      screenLog('room-left', {})
      sendSignal({ type: 'bye', from: myPeerId })
      localStreamRef.current?.getTracks().forEach((t) => t.stop())
      localStreamRef.current = null
      localLiveRef.current = false
      for (const peerId of [...conns.keys()]) closePeer(peerId)
      const channel = channelRef.current
      channelRef.current = null
      if (channel) void supabase.removeChannel(channel)
      void supabase.rpc('leave_room', { p_code: code })
      releaseRoomLock()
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
    gameMode,
    setGameMode,
    notice,
    setNotice,
    events,
    stats,
    startingShare,
    startShare,
    stopShare,
    streaming,
    setStreamingVideo,
    updateStreaming,
    queue,
    skipVotes,
    addToQueue,
    removeFromQueue,
    voteSkip,
    removeCurrentVideo,
    advanceQueue,
    kick,
    kicked,
    startKick,
    voteKick,
    myId: myPeerId,
  }
}
