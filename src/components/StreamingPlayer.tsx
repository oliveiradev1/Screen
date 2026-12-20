import { useEffect, useMemo, useRef } from 'react'
import type { StreamingState } from '../hooks/useScreenRoom'

/* Player oficial do YouTube num iframe único, controlado por
   postMessage (enablejsapi). Quem colocou o vídeo reporta
   play/pausa/posição; quem assiste corrige o atraso aos poucos,
   acelerando ou freando de leve em vez de pular o tempo toda hora. */

const YOUTUBE_ORIGIN = 'https://www.youtube-nocookie.com'
const PLAYING = 1
const PAUSED = 2

interface Props {
  streaming: StreamingState
  canReport: boolean
  follow: boolean
  onReport: (playing: boolean, position: number) => void
  volume: number
  toggleSignal: number
  onEnded: () => void
}

export function StreamingPlayer({
  streaming,
  canReport,
  follow,
  onReport,
  volume,
  toggleSignal,
  onEnded,
}: Props) {
  const frameRef = useRef<HTMLIFrameElement>(null)
  const stateRef = useRef(streaming)
  const reportRef = useRef(onReport)
  const canReportRef = useRef(canReport)
  const followRef = useRef(follow)
  const localRef = useRef({ position: 0, playerState: -1 })
  const lastReportedRef = useRef('')
  const lastLocalRef = useRef({ playerState: -1, position: 0, at: 0 })
  const remoteApplyRef = useRef(0)

  useEffect(() => {
    stateRef.current = streaming
    reportRef.current = onReport
    canReportRef.current = canReport
    followRef.current = follow
  })

  const src = useMemo(() => {
    const startAt = Math.max(
      0,
      Math.floor(
        streaming.position +
          (streaming.playing
            ? (Date.now() - streaming.updatedAt) / 1000
            : 0),
      ),
    )
    const params = new URLSearchParams({
      autoplay: streaming.playing ? '1' : '0',
      enablejsapi: '1',
      rel: '0',
      playsinline: '1',
      start: String(startAt),
      origin: window.location.origin,
    })
    return `${YOUTUBE_ORIGIN}/embed/${streaming.videoId}?${params}`
    // o endereço só nasce com o vídeo; sincronia depois é por comando
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [streaming.videoId])

  useEffect(() => {
    function command(func: string, args: unknown[] = []) {
      frameRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'command', func, args }),
        YOUTUBE_ORIGIN,
      )
    }

    function onMessage(event: MessageEvent) {
      if (event.origin !== YOUTUBE_ORIGIN) return
      try {
        const data = JSON.parse(String(event.data))
        const info = data?.info
        if (!info) return
        if (typeof info.currentTime === 'number') {
          localRef.current.position = info.currentTime
        }
        if (typeof info.playerState === 'number') {
          localRef.current.playerState = info.playerState
        }
      } catch {
        /* mensagem de outro iframe */
      }
    }
    window.addEventListener('message', onMessage)

    const timer = window.setInterval(() => {
      frameRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'listening', id: 'screen-streaming' }),
        YOUTUBE_ORIGIN,
      )
      const local = localRef.current
      if (local.playerState < 0) return
      const now = Date.now()
      const buffering = local.playerState === 3

      if (canReportRef.current && !buffering) {
        /* Intenção, não estado bruto: buffering nunca é pausa nem
           play, e pausa/play só valem estáveis. Reportar o estado
           transitório do YouTube fazia os players oscilarem. */
        const playing = local.playerState === PLAYING
        const prev = lastLocalRef.current
        const expected =
          prev.position +
          (prev.playerState === PLAYING ? (now - prev.at) / 1000 : 0)
        const jumped = prev.at > 0 && Math.abs(local.position - expected) > 1.2
        const stateChanged =
          prev.playerState !== -1 &&
          (local.playerState === PLAYING || local.playerState === PAUSED) &&
          local.playerState !== prev.playerState
        const echo = now - remoteApplyRef.current < 3000
        if (!echo && (stateChanged || jumped)) {
          const key = `${playing}:${Math.floor(local.position)}`
          if (key !== lastReportedRef.current) {
            lastReportedRef.current = key
            reportRef.current(playing, local.position)
          }
        }
      }
      /* baseline sempre atualizada, inclusive durante a trava:
         senão o estado aplicado remotamente vaza como ação local
         quando a trava expira */
      if (!buffering) {
        lastLocalRef.current = {
          playerState: local.playerState,
          position: local.position,
          at: now,
        }
      }

      if (!followRef.current || buffering) return
      const target = stateRef.current
      const expected =
        target.position +
        (target.playing ? (now - target.updatedAt) / 1000 : 0)
      const drift = expected - local.position
      if (!target.playing) {
        if (local.playerState === PLAYING) {
          remoteApplyRef.current = now
          command('pauseVideo')
        }
        if (Math.abs(drift) > 0.5) {
          remoteApplyRef.current = now
          command('seekTo', [expected, true])
        }
        return
      }
      if (local.playerState === PAUSED) {
        remoteApplyRef.current = now
        command('playVideo')
      }
      /* correção de atraso é só local e nunca reportada; taxa
         fracionária no YouTube é ignorada, então só seek quando
         o atraso é grande de verdade */
      if (Math.abs(drift) > 2) {
        remoteApplyRef.current = now
        command('seekTo', [expected, true])
      }
    }, 250)

    return () => {
      window.removeEventListener('message', onMessage)
      window.clearInterval(timer)
    }
  }, [])

  useEffect(() => {
    frameRef.current?.contentWindow?.postMessage(
      JSON.stringify({
        event: 'command',
        func: 'setVolume',
        args: [Math.round(volume * 100)],
      }),
      YOUTUBE_ORIGIN,
    )
  }, [volume])

  const firstToggle = useRef(true)
  useEffect(() => {
    if (firstToggle.current) {
      firstToggle.current = false
      return
    }
    const func =
      localRef.current.playerState === PLAYING ? 'pauseVideo' : 'playVideo'
    frameRef.current?.contentWindow?.postMessage(
      JSON.stringify({ event: 'command', func, args: [] }),
      YOUTUBE_ORIGIN,
    )
  }, [toggleSignal])

  const endedRef = useRef(false)
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (localRef.current.playerState === 0 && !endedRef.current) {
        endedRef.current = true
        if (canReportRef.current) onEnded()
      }
    }, 1000)
    return () => window.clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <iframe
      ref={frameRef}
      className="main-video streaming-frame"
      src={src}
      title="Vídeo do YouTube compartilhado na sala"
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
      allowFullScreen
      referrerPolicy="strict-origin-when-cross-origin"
    />
  )
}
