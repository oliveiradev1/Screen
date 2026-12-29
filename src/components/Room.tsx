import { useEffect, useRef, useState } from 'react'
import { publicOrigin } from '../lib/desktop'
import {
  Check,
  Copy,
  Link2,
  LogOut,
  Maximize,
  MonitorUp,
  Square,
  Volume2,
  VolumeX,
  X,
  ChevronLeft,
  QrCode,
} from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { L } from '../lib/i18n'
import { useScreenRoom, type PeerInfo } from '../hooks/useScreenRoom'
import type { DiscordProfile } from '../lib/discord'
import { QUALITIES, formatBitrate } from '../lib/screen'
import { parseYouTubeId } from '../lib/youtube'
import { skipVotesNeeded } from '../lib/stability'
import { StreamingPlayer } from './StreamingPlayer'
import { ProfileCard } from './ProfileCard'

interface Props {
  code: string
  nick: string
  mode: 'create' | 'join'
  discordProfile: DiscordProfile | null
  onLeave: () => void
}

/* 'self' ou o id de quem está na sala; os dados do cartão são derivados
   da presença atual, então somem junto quando a pessoa sai */
type SelectedProfile = 'self' | string

/* título do vídeo da fila pelo oEmbed público do YouTube; sem chave,
   com cache por vídeo e o link bruto como reserva se falhar */
const queueTitleCache = new Map<string, string>()
function QueueVideoTitle({ videoId }: { videoId: string }) {
  const [title, setTitle] = useState<string | null>(
    () => queueTitleCache.get(videoId) ?? null,
  )
  useEffect(() => {
    if (title) return
    let cancelled = false
    const url = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      `https://www.youtube.com/watch?v=${videoId}`,
    )}&format=json`
    fetch(url)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { title?: unknown } | null) => {
        if (cancelled || typeof data?.title !== 'string') return
        const clean = data.title.slice(0, 120)
        queueTitleCache.set(videoId, clean)
        setTitle(clean)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [videoId, title])
  return <>{title ?? `youtube.com/watch?v=${videoId}`}</>
}

const CONNECTION_LABEL: Record<string, string> = {
  idle: L('Aguardando', 'Waiting'),
  connecting: L('Conectando', 'Connecting'),
  connected: L('Conectado', 'Connected'),
  disconnected: L('Reconectando', 'Reconnecting'),
  failed: L('Falhou', 'Failed'),
}

export function Room({ code, nick, mode, discordProfile, onLeave }: Props) {
  const room = useScreenRoom(code, nick, mode, discordProfile)
  const [selectedProfile, setSelectedProfile] = useState<SelectedProfile | null>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const remoteVideoRef = useRef<HTMLVideoElement>(null)
  const localVideoRef = useRef<HTMLVideoElement>(null)
  const [volume, setVolume] = useState(1)
  const [toggleSignal, setToggleSignal] = useState(0)
  const [queueLink, setQueueLink] = useState('')
  const [muted, setMuted] = useState(false)
  const [copied, setCopied] = useState<'link' | 'code' | null>(null)
  const [spotlightId, setSpotlightId] = useState<string | null>(null)
  const [mainSource, setMainSource] = useState<string | null>(null)
  const [railWidth, setRailWidth] = useState(() => {
    let saved = 0
    try {
      saved = Number(localStorage.getItem('screen:rail-width'))
    } catch {
      saved = 0
    }
    return saved >= 220 && saved <= 520 ? saved : 300
  })
  const [railCollapsed, setRailCollapsed] = useState(false)
  const [playbackBlocked, setPlaybackBlocked] = useState(false)
  const [transmissionTab, setTransmissionTab] = useState<'tela' | 'streaming'>('tela')
  const [youtubeLink, setYoutubeLink] = useState('')
  const [showQr, setShowQr] = useState(false)

  useEffect(() => {
    if (!room.kicked) return
    const timer = window.setTimeout(onLeave, 2500)
    return () => window.clearTimeout(timer)
  }, [room.kicked, onLeave])

  function startRailDrag(event: React.PointerEvent) {
    if (railCollapsed) return
    event.preventDefault()
    const move = (e: PointerEvent) => {
      const raw = window.innerWidth - e.clientX
      if (raw < 120) {
        setRailCollapsed(true)
        return
      }
      const width = Math.min(520, Math.max(220, raw))
      setRailWidth(width)
      try {
        localStorage.setItem('screen:rail-width', String(width))
      } catch {
        /* largura do painel é preferência, não pode travar a sala */
      }
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const liveRemotes = room.peers.filter(
    (p) => p.live && room.remoteStreams[p.id],
  )
  const spotlight =
    liveRemotes.find((p) => p.id === spotlightId) ?? liveRemotes[0] ?? null
  const spotlightStream = spotlight ? room.remoteStreams[spotlight.id] : null

  useEffect(() => {
    const video = remoteVideoRef.current
    if (!video || !spotlightStream) return
    if (video.srcObject !== spotlightStream) video.srcObject = spotlightStream
    /* navegador pode barrar vídeo com som sem clique: tenta tocar e,
       se barrar, mostra botão em vez de tela preta silenciosa */
    video
      .play()
      .then(() => setPlaybackBlocked(false))
      .catch(() => setPlaybackBlocked(true))
  }, [spotlightStream])

  useEffect(() => {
    const video = localVideoRef.current
    if (video && room.localStream && video.srcObject !== room.localStream) {
      video.srcObject = room.localStream
    }
  }, [room.localStream, room.localLive])

  useEffect(() => {
    const video = remoteVideoRef.current
    if (video) {
      video.volume = volume
      video.muted = muted
    }
  }, [volume, muted, spotlightStream])

  const streaming = room.streaming
  const iControlStreaming = streaming?.controllerId === room.myId

  const totalPeople = room.peers.length + 1
  /* maioria de quem não colocou o vídeo: com 2 pessoas, o voto do outro já tira */
  const skipNeeded = skipVotesNeeded(totalPeople)
  useEffect(() => {
    if (
      streaming &&
      room.skipVotes.length >= skipNeeded &&
      iControlStreaming
    ) {
      room.advanceQueue()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.skipVotes, skipNeeded, streaming?.videoId])

  function addToQueue() {
    const videoId = parseYouTubeId(queueLink)
    if (!videoId) {
      room.setNotice(L('Esse link não parece um vídeo do YouTube.', 'That link does not look like a YouTube video.'))
      return
    }
    setQueueLink('')
    room.addToQueue(videoId)
  }

  async function pictureInPicture() {
    try {
      const video = remoteVideoRef.current
      if (video && document.pictureInPictureEnabled) {
        await video.requestPictureInPicture()
      } else {
        room.setNotice(L('Picture-in-picture vale para a tela transmitida; o YouTube fica na aba.', 'Picture-in-picture is for the shared screen; YouTube stays in the tab.'))
      }
    } catch {
      room.setNotice(L('Não consegui abrir o picture-in-picture agora.', 'Could not open picture-in-picture right now.'))
    }
  }

  function addStreaming() {
    const videoId = parseYouTubeId(youtubeLink)
    if (!videoId) {
      room.setNotice(L('Esse link não parece um vídeo do YouTube. Cole o link do vídeo ou da live.', 'That link does not look like a YouTube video. Paste the video or live link.'))
      return
    }
    setYoutubeLink('')
    room.setStreamingVideo(videoId)
  }

  async function copy(kind: 'link' | 'code') {
    const text =
      kind === 'link' ? `${publicOrigin}/s/${code}` : code
    try {
      await navigator.clipboard.writeText(text)
      setCopied(kind)
      window.setTimeout(() => setCopied(null), 2000)
    } catch {
      room.setNotice(L('Não consegui copiar automaticamente. Copie o código da sala manualmente.', 'Could not copy automatically. Copy the room code manually.'))
    }
  }

  function fullscreen() {
    const stage = stageRef.current
    if (stage?.requestFullscreen) {
      void stage.requestFullscreen().catch(() => undefined)
      return
    }
    /* Safari do iPhone só amplia o próprio vídeo */
    const video = remoteVideoRef.current as
      | (HTMLVideoElement & { webkitEnterFullscreen?: () => void })
      | null
    video?.webkitEnterFullscreen?.()
  }

  function playWithSound() {
    const video = remoteVideoRef.current
    if (!video) return
    setMuted(false)
    video.muted = false
    video
      .play()
      .then(() => setPlaybackBlocked(false))
      .catch(() => setPlaybackBlocked(true))
  }

  if (room.phase !== 'ready') {
    const content =
      room.phase === 'joining'
        ? {
            label: L('Entrando', 'Joining'),
            title: L('Abrindo a sala.', 'Opening the room.'),
            text: L('Conectando na sinalização. Isso leva um instante.', 'Connecting to signaling. This takes a moment.'),
          }
        : room.phase === 'full'
          ? {
              label: L('Sala cheia', 'Room full'),
              title: L('Já tem quatro pessoas aqui.', 'There are already four people here.'),
              text: L('O Screen aceita até quatro pessoas por sala. Peça um link novo ou espere alguém sair.', 'Screen allows up to four people per room. Ask for a new link or wait for someone to leave.'),
            }
          : room.phase === 'not-found'
            ? {
                label: L('Sala não encontrada', 'Room not found'),
                title: L('Esse código não abre nada.', 'That code opens nothing.'),
                text: L('A sala pode ter sido encerrada quando todo mundo saiu, ou o código foi copiado incompleto.', 'The room may have ended when everyone left, or the code was copied incompletely.'),
              }
            : {
                label: L('Algo travou', 'Something got stuck'),
                title: L('Não deu para entrar.', 'Could not join.'),
                text: room.error ?? L('Tente de novo em instantes.', 'Try again in a moment.'),
              }
    return (
      <main className="room-message">
        <span className="hud">{content.label}</span>
        <h1>{content.title}</h1>
        <p>{content.text}</p>
        {room.phase !== 'joining' && (
          <button type="button" className="btn" onClick={onLeave}>
            {L('Voltar para o início', 'Back to home')}
          </button>
        )}
      </main>
    )
  }

  const selectedPeer =
    selectedProfile && selectedProfile !== 'self'
      ? (room.peers.find((p) => p.id === selectedProfile) ?? null)
      : null
  /* Palco com fonte principal e miniaturas: tela de alguém e vídeo
     do YouTube coexistem, clicar na miniatura troca quem fica grande. */
  const mainIsStreaming =
    Boolean(streaming) &&
    (mainSource === 'streaming' ||
      (mainSource === null && !(spotlight && spotlightStream)))
  const showingRemote = Boolean(spotlight && spotlightStream) && !mainIsStreaming
  const otherLive = liveRemotes.filter(
    (p) => mainIsStreaming || p.id !== spotlight?.id,
  )
  const resolution =
    room.stats.width && room.stats.height
      ? `${room.stats.width}×${room.stats.height}`
      : '—'
  /* modo de quem esta telando na tela principal: ela, ou a gente */
  const watchedGameMode = showingRemote
    ? spotlight?.gameMode
    : room.localLive
      ? room.gameMode
      : undefined
  const watchedMode =
    watchedGameMode === undefined
      ? '—'
      : watchedGameMode
        ? L('Jogo', 'Game')
        : L('Texto', 'Text')
  /* motivo da limitacao de quem tela: cpu sempre aparece; rede so
     quando a resolucao realmente caiu, porque o navegador marca
     rede quase o tempo todo mesmo com a transmissao saudavel */
  const watchedLimitation = showingRemote
    ? spotlight?.limitation
    : room.localLive
      ? room.stats.limitation
      : undefined
  const limitationLabel =
    watchedLimitation === undefined
      ? '—'
      : watchedLimitation === 'cpu'
        ? L('PC de quem tela', "Streamer's PC")
        : watchedLimitation === 'bandwidth' &&
            room.stats.width !== null &&
            room.stats.width < 1280
          ? L('Rede', 'Network')
          : L('Nenhum', 'None')

  return (
    <main className="room">
      {room.notice && (
        <div className="notice" role="status">
          <p>{room.notice}</p>
          <button
            type="button"
            aria-label={L('Fechar aviso', 'Close notice')}
            onClick={() => room.setNotice(null)}
          >
            <X size={16} aria-hidden />
          </button>
        </div>
      )}
      <div
        className="room-main"
        style={
          { '--rail-w': railCollapsed ? '0px' : `${railWidth}px` } as React.CSSProperties
        }
      >
        <div className="stage" ref={stageRef} tabIndex={-1}>
          <span className="corner tl" />
          <span className="corner tr" />
          <span className="corner bl" />
          <span className="corner br" />

          {showingRemote ? (
            <>
              <video
                ref={(el) => {
                  remoteVideoRef.current = el
                  /* srcObject é estado do nó: elemento remontado nasce
                     sem ele, então atribui a cada montagem */
                  if (el && spotlightStream && el.srcObject !== spotlightStream) {
                    el.srcObject = spotlightStream
                    el.play().catch(() => setPlaybackBlocked(true))
                  }
                }}
                className="main-video"
                autoPlay
                playsInline
                onPlay={() => setPlaybackBlocked(false)}
              />
              {playbackBlocked && (
                <button
                  type="button"
                  className="btn playback-blocked"
                  onClick={playWithSound}
                >
                  <Volume2 size={18} aria-hidden />
                  {L('Toque para assistir com som', 'Tap to watch with sound')}
                </button>
              )}
            </>
          ) : !streaming ? (
            <div className="stage-empty">
              <span className="hud">
                {room.peers.length > 0
                  ? `${room.peers.length + 1} pessoas na sala`
                  : L('Esperando o pessoal', 'Waiting for people')}
              </span>
              <h2>
                {room.localLive
                  ? L('Você está transmitindo.', 'You are streaming.')
                  : room.peers.length > 0
                    ? L('Ninguém transmitindo ainda.', 'Nobody is streaming yet.')
                    : L('Mande o link e comece.', 'Send the link and start.')}
              </h2>
              <p>
                {room.localLive
                  ? room.peers.length > 0
                    ? L(`Quem está na sala já está vendo sua tela${room.localHasAudio ? ' com áudio' : ''}.`, `People in the room already see your screen${room.localHasAudio ? ' with audio' : ''}.`)
                    : L('Sua tela já está pronta. Quando alguém entrar, vê a transmissão na hora.', 'Your screen is ready. When someone joins, they see the stream right away.')
                  : room.peers.length > 0
                    ? L('Alguém aperta o botão e escolhe a aba, a janela ou a tela inteira.', 'Someone presses the button and picks a tab, window or the whole screen.')
                    : L('A sala fica aberta enquanto você estiver aqui. O link está logo ali.', 'The room stays open while you are here. The link is right there.')}
              </p>
              <div className="stage-actions">
                {!room.localLive && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => void room.startShare()}
                    disabled={room.startingShare}
                  >
                    <MonitorUp size={18} aria-hidden />
                    {room.startingShare ? L('Abrindo o seletor…', 'Opening the picker…') : L('Transmitir minha tela', 'Share my screen')}
                  </button>
                )}
                {room.peers.length === 0 && (
                  <button
                    type="button"
                    className="btn ghost"
                    onClick={() => void copy('link')}
                  >
                    {copied === 'link' ? (
                      <Check size={17} aria-hidden />
                    ) : (
                      <Link2 size={17} aria-hidden />
                    )}
                    {copied === 'link' ? L('Link copiado', 'Link copied') : L('Copiar link da sala', 'Copy room link')}
                  </button>
                )}
              </div>
            </div>
          ) : null}

          {streaming && (
            <div
              className={
                mainIsStreaming ? 'streaming-main' : 'streaming-mini'
              }
            >
              <StreamingPlayer
                key={streaming.videoId}
                streaming={streaming}
                canReport={iControlStreaming}
                follow={!iControlStreaming}
                onReport={room.updateStreaming}
                volume={1}
                toggleSignal={toggleSignal}
                onEnded={room.advanceQueue}
              />
              {!mainIsStreaming && (
                <button
                  type="button"
                  className="streaming-mini-swap"
                  onClick={() => setMainSource('streaming')}
                  aria-label={L('Ver o vídeo do YouTube em destaque', 'Show the YouTube video in spotlight')}
                >
                  <span className="hud">{L('YouTube · toque para ampliar', 'YouTube · tap to enlarge')}</span>
                </button>
              )}
            </div>
          )}

          {otherLive.length > 0 && (
            <div className="thumb-row">
              {otherLive.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="thumb"
                  onClick={() => { setSpotlightId(p.id); setMainSource(p.id) }}
                  aria-label={`Ver a tela de ${p.nick} em destaque`}
                >
                  <video
                    autoPlay
                    muted
                    playsInline
                    ref={(el) => {
                      if (el && el.srcObject !== room.remoteStreams[p.id]) {
                        el.srcObject = room.remoteStreams[p.id]
                      }
                    }}
                  />
                  <span className="hud">{p.nick} · ao vivo</span>
                </button>
              ))}
            </div>
          )}

          {room.localLive && room.localStream && (
            <div className="local-preview">
              <video ref={localVideoRef} autoPlay muted playsInline />
              <span className="hud">{L('Você · ao vivo', 'You · live')}</span>
            </div>
          )}

          <div className={`player-bar${showingRemote ? '' : ' always'}`}>
            {showingRemote ? (
              <span className="live-badge">
                <span className="dot live" />
                {spotlight?.nick ?? L('Transmissão', 'Stream')} ao vivo
                {spotlight?.hasAudio ? '' : L(' · sem áudio', ' · no audio')}
              </span>
            ) : (
              <span className="hud">
                Conexão <strong>{CONNECTION_LABEL[room.connection]}</strong>
              </span>
            )}
            <span className="spacer" />
            {showingRemote && (
              <>
                <span className="hud">{resolution}</span>
                <div className="volume">
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={muted ? L('Ativar som', 'Unmute') : L('Silenciar', 'Mute')}
                    onClick={() => setMuted((m) => !m)}
                  >
                    {muted || volume === 0 ? (
                      <VolumeX aria-hidden />
                    ) : (
                      <Volume2 aria-hidden />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={muted ? 0 : volume}
                    aria-label={L('Volume da transmissão', 'Stream volume')}
                    onChange={(e) => {
                      setVolume(Number(e.target.value))
                      setMuted(false)
                    }}
                  />
                </div>
              </>
            )}
            <button
              type="button"
              className="icon-btn"
              onClick={fullscreen}
              aria-label={L('Tela cheia', 'Fullscreen')}
            >
              <Maximize aria-hidden />
              {L('Tela cheia', 'Fullscreen')}
            </button>
          </div>
        </div>

        <div
          className={`rail-handle${railCollapsed ? ' collapsed' : ''}`}
          role="separator"
          aria-orientation="vertical"
          aria-label={L('Ajustar largura do painel lateral', 'Adjust side panel width')}
          title={
            railCollapsed
              ? L('Clique para mostrar o painel', 'Click to show the panel')
              : L('Arraste para ajustar · clique duplo para recolher', 'Drag to adjust · double-click to collapse')
          }
          onPointerDown={startRailDrag}
          onClick={() => {
            if (railCollapsed) setRailCollapsed(false)
          }}
          onDoubleClick={() => setRailCollapsed((c) => !c)}
        />
        <aside className={`rail${railCollapsed ? ' collapsed' : ''}`}>
          <section>
            <div className="section-label">
              <span className="num">01/</span>
              <span className="hud">{L('Sala', 'Room')}</span>
            </div>
            <p className="room-code">{code}</p>
            <div className="row">
              <button type="button" className="btn" onClick={() => void copy('link')}>
                {copied === 'link' ? (
                  <Check size={16} aria-hidden />
                ) : (
                  <Link2 size={16} aria-hidden />
                )}
                {copied === 'link' ? L('Copiado', 'Copied') : L('Copiar link', 'Copy link')}
              </button>
              <button
                type="button"
                className="btn ghost"
                onClick={() => setShowQr(true)}
              >
                <QrCode size={16} aria-hidden />
                QR code
              </button>
              <button
                type="button"
                className="btn ghost"
                onClick={() => void copy('code')}
              >
                {copied === 'code' ? (
                  <Check size={16} aria-hidden />
                ) : (
                  <Copy size={16} aria-hidden />
                )}
                {L('Código', 'Code')}
              </button>
            </div>
          </section>

          <section>
            <div className="section-label">
              <span className="num">02/</span>
              <span className="hud">{L('Pessoas', 'People')}</span>
            </div>
            <ul className="people">
              <li>
                <button
                  type="button"
                  className="person"
                  onClick={() => setSelectedProfile('self')}
                  aria-label={`Ver seu perfil`}
                >
                  {discordProfile?.nameplateUrl && (
                    <video className="person-nameplate" src={discordProfile.nameplateUrl} autoPlay muted loop playsInline aria-hidden />
                  )}
                  {discordProfile?.avatarUrl ? (
                    <span className="avatar-wrap">
                      <img className="avatar" src={discordProfile.avatarUrl} alt="" width={28} height={28} referrerPolicy="no-referrer" />
                      {discordProfile.decorationUrl && (
                        <img className="avatar-decoration" src={discordProfile.decorationUrl} alt="" aria-hidden referrerPolicy="no-referrer" />
                      )}
                    </span>
                  ) : (
                    <span className={`dot${room.localLive ? ' live' : ' on'}`} />
                  )}
                  <span className="who">
<span>{nick} ({L('você', 'you')})</span>
                  </span>
                  <span className="hud">{room.localLive ? L('Ao vivo', 'Live') : L('Na sala', 'In the room')}</span>
                </button>
              </li>
              {room.peers.map((p: PeerInfo) => (
                <li key={p.id}>
                  <button
                    type="button"
                    className="person"
                    onClick={() => setSelectedProfile(p.id)}
                    aria-label={`Ver perfil de ${p.nick}`}
                  >
                    {p.profile?.nameplateUrl && (
                      <video className="person-nameplate" src={p.profile.nameplateUrl} autoPlay muted loop playsInline aria-hidden />
                    )}
                    {p.profile?.avatarUrl ? (
                      <span className="avatar-wrap">
                        <img className="avatar" src={p.profile.avatarUrl} alt="" width={28} height={28} referrerPolicy="no-referrer" />
                        {p.profile.decorationUrl && (
                          <img className="avatar-decoration" src={p.profile.decorationUrl} alt="" aria-hidden referrerPolicy="no-referrer" />
                        )}
                      </span>
                    ) : (
                      <span className={`dot${p.live ? ' live' : ' on'}`} />
                    )}
                    <span className="who">
<span>{p.nick}</span>
                    </span>
                    <span className="hud">{p.live ? L('Ao vivo', 'Live') : L('Na sala', 'In the room')}</span>
                  </button>
                </li>
              ))}
              {room.peers.length === 0 && (
                <li>
                  <span className="person waiting-row">
                    <span className="dot" />
                    <span className="who waiting">{L('Esperando entrar', 'Waiting to join')}</span>
                    <span className="hud">—</span>
                  </span>
                </li>
              )}
            </ul>
            {room.events.length > 0 && (
              <ul className="events-list">
                {room.events.map((event, index) => (
                  <li key={index} className="hud">{event}</li>
                ))}
              </ul>
            )}
            <p className="hint people-hint">
              Toque num nome para ver o perfil do Discord, quando a pessoa
              conectou.
            </p>
          </section>

          <section>
            <div className="section-label">
              <span className="num">03/</span>
              <span className="hud">{L('Transmissão', 'Stream')}</span>
            </div>
            <div className="quality-grid transmission-tabs" role="group" aria-label={L('Tipo de transmissão', 'Stream type')}>
              <button
                type="button"
                aria-pressed={transmissionTab === 'tela'}
                onClick={() => setTransmissionTab('tela')}
              >
                Tela
              </button>
              <button
                type="button"
                aria-pressed={transmissionTab === 'streaming'}
                onClick={() => setTransmissionTab('streaming')}
              >
                Streaming
              </button>
            </div>
            {transmissionTab === 'streaming' ? (
              <>
                {streaming ? (
                  <>
                    <p className="hint">
                      {iControlStreaming
                        ? L('Você colocou o vídeo e só você controla a reprodução.', 'You added the video and only you control playback.')
                        : L('Vídeo colocado por outra pessoa da sala, sincronizado para todo mundo.', 'Video added by someone else in the room, synced for everyone.')}
                    </p>
                <p className="hint">
                  {L('Fila aberta: qualquer pessoa da sala pode adicionar o próximo vídeo.', 'Open queue: anyone in the room can add the next video.')}
                </p>
                <input
                  className="streaming-input"
                  type="url"
                  inputMode="url"
                  placeholder={L('Link para a fila', 'Queue link')}
                  value={queueLink}
                  onChange={(e) => setQueueLink(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') addToQueue()
                  }}
                  aria-label={L('Link para a fila', 'Queue link')}
                />
                <button
                  type="button"
                  className="btn ghost wide"
                  onClick={addToQueue}
                  disabled={!queueLink.trim()}
                >
                  {L('Adicionar à fila', 'Add to queue')}
                </button>
                    {/* tirar o vídeo atual: quem colocou tira na hora;
                        quem não colocou abre votação e a maioria tira */}
                    <button
                      type="button"
                      className={iControlStreaming ? 'btn danger wide' : 'btn ghost wide'}
                      onClick={room.removeCurrentVideo}
                    >
                      {iControlStreaming ? (
                        <>
                          <Square size={16} aria-hidden />
                          {L('Tirar o vídeo', 'Remove the video')}
                        </>
                      ) : (
                        <>
                          {room.skipVotes.includes(room.myId)
                            ? L('Retirar meu voto para tirar', 'Remove my vote to remove')
                            : L('Votar para tirar o vídeo', 'Vote to remove the video')}{' '}
                          ({room.skipVotes.length}/{skipNeeded})
                        </>
                      )}
                    </button>
                    {iControlStreaming && (
                      <button
                        type="button"
                        className="btn ghost wide"
                        onClick={() => setToggleSignal((n) => n + 1)}
                      >
                        {L('Pausar ou retomar o vídeo', 'Pause or resume the video')}
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <input
                      className="streaming-input"
                      type="url"
                      inputMode="url"
                      placeholder={L('Link do vídeo ou live do YouTube', 'YouTube video or live link')}
                      value={youtubeLink}
                      onChange={(e) => setYoutubeLink(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') addStreaming()
                      }}
                      aria-label={L('Link do YouTube', 'YouTube link')}
                    />
                    <button
                      type="button"
                      className="btn wide"
                      onClick={addStreaming}
                      disabled={!youtubeLink.trim()}
                    >
                      {L('Colocar para a sala', 'Play for the room')}
                    </button>
                  </>
                )}
                {room.queue.length > 0 && (
                  <ol className="queue-list">
                    {room.queue.map((item, index) => (
                      <li key={item.id}>
                        <span>
                          {index + 1}. <QueueVideoTitle videoId={item.videoId} />
                          <small> por {item.nick}</small>
                        </span>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={L('Tirar da fila', 'Remove from queue')}
                          onClick={() => room.removeFromQueue(item.id)}
                        >
                          <X size={14} aria-hidden />
                        </button>
                      </li>
                    ))}
                  </ol>
                )}
                <button
                  type="button"
                  className="btn ghost wide"
                  onClick={() => void pictureInPicture()}
                >
                  Picture-in-picture da tela
                </button>
              </>
            ) : (
              <>
            <div className="quality-grid transmission-tabs" role="group" aria-label={L('Modo de transmissão', 'Stream mode')}>
              <button
                type="button"
                aria-pressed={!room.gameMode}
                onClick={() => room.setGameMode(false)}
              >
                {L('Texto', 'Text')}
              </button>
              <button
                type="button"
                aria-pressed={room.gameMode}
                onClick={() => room.setGameMode(true)}
              >
                {L('Jogo', 'Game')}
              </button>
            </div>
            <p className="hint">
              {room.gameMode
                ? L('Modo Jogo: captura até 60 quadros por segundo mantendo a nitidez.', 'Game mode: captures up to 60 frames per second while keeping sharpness.')
                : L('Modo Texto: prioriza a nitidez para código e documentos.', 'Text mode: prioritizes sharpness for code and documents.')}
            </p>
            <div className="quality-grid" role="group" aria-label={L('Qualidade máxima', 'Maximum quality')}>
              {QUALITIES.map((q) => (
                <button
                  key={q.id}
                  type="button"
                  aria-pressed={room.quality === q.id}
                  onClick={() => void room.setQuality(q.id)}
                >
                  {q.id}
                </button>
              ))}
            </div>
            {room.localLive ? (
              <button
                type="button"
                className="btn danger wide"
                style={{ marginTop: 0 }}
                onClick={() => void room.stopShare()}
              >
                <Square size={16} aria-hidden />
                {L('Parar transmissão', 'Stop streaming')}
              </button>
            ) : (
              <button
                type="button"
                className="btn wide"
                style={{ marginTop: 0 }}
                onClick={() => void room.startShare()}
                disabled={room.startingShare}
              >
                <MonitorUp size={17} aria-hidden />
                {room.startingShare ? L('Abrindo o seletor…', 'Opening the picker…') : L('Transmitir minha tela', 'Share my screen')}
              </button>
            )}
              </>
            )}
          </section>

          <section>
            <div className="section-label">
              <span className="num">04/</span>
              <span className="hud">{L('Conexão', 'Connection')}</span>
            </div>
            <dl className="stats">
              <div>
                <dt className="hud">{L('Resolução real', 'Real resolution')}</dt>
                <dd>{resolution}</dd>
              </div>
              <div>
                <dt className="hud">{L('Taxa', 'Bitrate')}</dt>
                <dd>{formatBitrate(room.stats.bitrate)}</dd>
              </div>
              <div>
                <dt className="hud">{L('Quadros', 'Frames')}</dt>
                <dd>{room.stats.fps ? `${room.stats.fps} fps` : '—'}</dd>
              </div>
              <div>
                <dt className="hud">{L('Latência', 'Latency')}</dt>
                <dd>{room.stats.rttMs !== null ? `${room.stats.rttMs} ms` : '—'}</dd>
              </div>
              <div>
                <dt className="hud">{L('Modo', 'Mode')}</dt>
                <dd>{watchedMode}</dd>
              </div>
              <div>
                <dt className="hud">{L('Limite', 'Limit')}</dt>
                <dd>{limitationLabel}</dd>
              </div>
            </dl>
          </section>

          <div className="rail-foot">
            <button type="button" className="btn ghost wide" onClick={onLeave}>
              <LogOut size={16} aria-hidden />
              {L('Sair da sala', 'Leave room')}
            </button>
          </div>
        </aside>
      </div>
      {railCollapsed && (
        <button
          type="button"
          className="theater-restore"
          aria-label={L('Mostrar painel lateral', 'Show side panel')}
          title={L('Mostrar painel', 'Show panel')}
          onClick={() => setRailCollapsed(false)}
        >
          <ChevronLeft size={22} aria-hidden />
        </button>
      )}
      {room.kick && (
        <div className="kick-popup" role="alertdialog" aria-label={L('Votação para remover pessoa', 'Vote to remove person')}>
          <p>
            {L('Expulsar', 'Remove')} <strong>{room.kick.targetNick}</strong>?
          </p>
          {room.kick.targetId !== room.myId ? (
            <div className="kick-actions">
              <button type="button" className="kick-yes" onClick={() => room.voteKick(true)} aria-label="Sim">
                <Check size={18} aria-hidden /> {room.kick.yes.length}
              </button>
              <button type="button" className="kick-no" onClick={() => room.voteKick(false)} aria-label={L('Não', 'No')}>
                <X size={18} aria-hidden /> {room.kick.no.length}
              </button>
            </div>
          ) : (
            <p className="hint">
              Sim {room.kick.yes.length} · Não {room.kick.no.length}
            </p>
          )}
        </div>
      )}
      {showQr && (
        <div className="profile-overlay" role="presentation" onClick={() => setShowQr(false)}>
          <div
            className="qr-card"
            role="dialog"
            aria-modal="true"
            aria-label={L('QR code da sala', 'Room QR code')}
            onClick={(event) => event.stopPropagation()}
          >
            <p className="qr-title">{L('Convite da sala', 'Room invite')}</p>
            <div className="qr-box">
              <QRCodeSVG
                value={`${publicOrigin}/s/${code}`}
                size={220}
                marginSize={4}
              />
            </div>
            <p className="hud">{window.location.host}</p>
            <button type="button" className="btn ghost wide" onClick={() => setShowQr(false)}>
              {L('Fechar', 'Close')}
            </button>
          </div>
        </div>
      )}
      {selectedProfile === 'self' ? (
        <ProfileCard
          nick={nick}
          profile={discordProfile}
          live={room.localLive}
          isSelf
          onClose={() => setSelectedProfile(null)}
        />
      ) : selectedPeer ? (
        <ProfileCard
          nick={selectedPeer.nick}
          profile={selectedPeer.profile}
          live={selectedPeer.live}
          onClose={() => setSelectedProfile(null)}
          onKick={
            room.peers.length >= 2 && !room.kick
              ? () => {
                  room.startKick(selectedPeer.id, selectedPeer.nick)
                  setSelectedProfile(null)
                }
              : undefined
          }
        />
      ) : null}
    </main>
  )
}
