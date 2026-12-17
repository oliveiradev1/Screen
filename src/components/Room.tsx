import { useEffect, useRef, useState } from 'react'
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
} from 'lucide-react'
import { useScreenRoom, type PeerInfo } from '../hooks/useScreenRoom'
import type { DiscordProfile } from '../lib/discord'
import { QUALITIES, formatBitrate } from '../lib/screen'
import { parseYouTubeId } from '../lib/youtube'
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

const CONNECTION_LABEL: Record<string, string> = {
  idle: 'Aguardando',
  connecting: 'Conectando',
  connected: 'Conectado',
  disconnected: 'Reconectando',
  failed: 'Falhou',
}

export function Room({ code, nick, mode, discordProfile, onLeave }: Props) {
  const room = useScreenRoom(code, nick, mode, discordProfile)
  const [selectedProfile, setSelectedProfile] = useState<SelectedProfile | null>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const remoteVideoRef = useRef<HTMLVideoElement>(null)
  const localVideoRef = useRef<HTMLVideoElement>(null)
  const [volume, setVolume] = useState(1)
  const [muted, setMuted] = useState(false)
  const [copied, setCopied] = useState<'link' | 'code' | null>(null)
  const [spotlightId, setSpotlightId] = useState<string | null>(null)
  const [railWidth, setRailWidth] = useState(() => {
    let saved = 0
    try {
      saved = Number(localStorage.getItem('screen:rail-width'))
    } catch {
      saved = 0
    }
    return saved >= 220 && saved <= 520 ? saved : 320
  })
  const [railCollapsed, setRailCollapsed] = useState(false)
  const [playbackBlocked, setPlaybackBlocked] = useState(false)
  const [transmissionTab, setTransmissionTab] = useState<'tela' | 'streaming'>('tela')
  const [youtubeLink, setYoutubeLink] = useState('')

  function startRailDrag(event: React.PointerEvent) {
    if (railCollapsed) return
    event.preventDefault()
    const move = (e: PointerEvent) => {
      const width = Math.min(520, Math.max(220, window.innerWidth - e.clientX))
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

  function addStreaming() {
    const videoId = parseYouTubeId(youtubeLink)
    if (!videoId) {
      room.setNotice('Esse link não parece um vídeo do YouTube. Cole o link do vídeo ou da live.')
      return
    }
    setYoutubeLink('')
    room.setStreamingVideo(videoId)
  }

  async function copy(kind: 'link' | 'code') {
    const text =
      kind === 'link' ? `${window.location.origin}/s/${code}` : code
    try {
      await navigator.clipboard.writeText(text)
      setCopied(kind)
      window.setTimeout(() => setCopied(null), 2000)
    } catch {
      room.setNotice('Não consegui copiar automaticamente. Copie o código da sala manualmente.')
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
            label: 'Entrando',
            title: 'Abrindo a sala.',
            text: 'Conectando na sinalização. Isso leva um instante.',
          }
        : room.phase === 'full'
          ? {
              label: 'Sala cheia',
              title: 'Já tem quatro pessoas aqui.',
              text: 'O Screen aceita até quatro pessoas por sala. Peça um link novo ou espere alguém sair.',
            }
          : room.phase === 'not-found'
            ? {
                label: 'Sala não encontrada',
                title: 'Esse código não abre nada.',
                text: 'A sala pode ter sido encerrada quando todo mundo saiu, ou o código foi copiado incompleto.',
              }
            : {
                label: 'Algo travou',
                title: 'Não deu para entrar.',
                text: room.error ?? 'Tente de novo em instantes.',
              }
    return (
      <main className="room-message">
        <span className="hud">{content.label}</span>
        <h1>{content.title}</h1>
        <p>{content.text}</p>
        {room.phase !== 'joining' && (
          <button type="button" className="btn" onClick={onLeave}>
            Voltar para o início
          </button>
        )}
      </main>
    )
  }

  const selectedPeer =
    selectedProfile && selectedProfile !== 'self'
      ? (room.peers.find((p) => p.id === selectedProfile) ?? null)
      : null
  const showingRemote = Boolean(spotlight && spotlightStream)
  const otherLive = liveRemotes.filter((p) => p.id !== spotlight?.id)
  const resolution =
    room.stats.width && room.stats.height
      ? `${room.stats.width}×${room.stats.height}`
      : '—'

  return (
    <main className="room">
      {room.notice && (
        <div className="notice" role="status">
          <p>{room.notice}</p>
          <button
            type="button"
            aria-label="Fechar aviso"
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
        <div className="stage" ref={stageRef}>
          <span className="corner tl" />
          <span className="corner tr" />
          <span className="corner bl" />
          <span className="corner br" />

          {streaming && !showingRemote ? (
            <StreamingPlayer
              key={streaming.videoId}
              streaming={streaming}
              canReport={iControlStreaming}
              follow={!iControlStreaming}
              onReport={room.updateStreaming}
            />
          ) : showingRemote ? (
            <>
              <video
                ref={remoteVideoRef}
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
                  Toque para assistir com som
                </button>
              )}
            </>
          ) : (
            <div className="stage-empty">
              <span className="hud">
                {room.peers.length > 0
                  ? `${room.peers.length + 1} pessoas na sala`
                  : 'Esperando o pessoal'}
              </span>
              <h2>
                {room.localLive
                  ? 'Você está transmitindo.'
                  : room.peers.length > 0
                    ? 'Ninguém transmitindo ainda.'
                    : 'Mande o link e comece.'}
              </h2>
              <p>
                {room.localLive
                  ? room.peers.length > 0
                    ? `Quem está na sala já está vendo sua tela${room.localHasAudio ? ' com áudio' : ''}.`
                    : 'Sua tela já está pronta. Quando alguém entrar, vê a transmissão na hora.'
                  : room.peers.length > 0
                    ? 'Alguém aperta o botão e escolhe a aba, a janela ou a tela inteira.'
                    : 'A sala fica aberta enquanto você estiver aqui. O link está logo ali.'}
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
                    {room.startingShare ? 'Abrindo o seletor…' : 'Transmitir minha tela'}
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
                    {copied === 'link' ? 'Link copiado' : 'Copiar link da sala'}
                  </button>
                )}
              </div>
            </div>
          )}

          {otherLive.length > 0 && (
            <div className="thumb-row">
              {otherLive.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="thumb"
                  onClick={() => setSpotlightId(p.id)}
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
              <span className="hud">Você · ao vivo</span>
            </div>
          )}

          <div className={`player-bar${showingRemote ? '' : ' always'}`}>
            {showingRemote ? (
              <span className="live-badge">
                <span className="dot live" />
                {spotlight?.nick ?? 'Transmissão'} ao vivo
                {spotlight?.hasAudio ? '' : ' · sem áudio'}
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
                    aria-label={muted ? 'Ativar som' : 'Silenciar'}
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
                    aria-label="Volume da transmissão"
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
              aria-label="Tela cheia"
            >
              <Maximize aria-hidden />
              Tela cheia
            </button>
          </div>
        </div>

        <div
          className={`rail-handle${railCollapsed ? ' collapsed' : ''}`}
          role="separator"
          aria-orientation="vertical"
          aria-label="Ajustar largura do painel lateral"
          title={
            railCollapsed
              ? 'Clique para mostrar o painel'
              : 'Arraste para ajustar · clique duplo para recolher'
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
              <span className="hud">Sala</span>
            </div>
            <p className="room-code">{code}</p>
            <div className="row">
              <button type="button" className="btn" onClick={() => void copy('link')}>
                {copied === 'link' ? (
                  <Check size={16} aria-hidden />
                ) : (
                  <Link2 size={16} aria-hidden />
                )}
                {copied === 'link' ? 'Copiado' : 'Copiar link'}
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
                Código
              </button>
            </div>
          </section>

          <section>
            <div className="section-label">
              <span className="num">02/</span>
              <span className="hud">Pessoas</span>
            </div>
            <ul className="people">
              <li>
                <button
                  type="button"
                  className="person"
                  onClick={() => setSelectedProfile('self')}
                  aria-label={`Ver seu perfil`}
                >
                  {discordProfile?.avatarUrl ? (
                    <img
                      className="avatar"
                      src={discordProfile.avatarUrl}
                      alt=""
                      width={28}
                      height={28}
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className={`dot${room.localLive ? ' live' : ' on'}`} />
                  )}
                  <span className="who">{nick} (você)</span>
                  <span className="hud">{room.localLive ? 'Ao vivo' : 'Na sala'}</span>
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
                    {p.profile?.avatarUrl ? (
                      <img
                        className="avatar"
                        src={p.profile.avatarUrl}
                        alt=""
                        width={28}
                        height={28}
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <span className={`dot${p.live ? ' live' : ' on'}`} />
                    )}
                    <span className="who">{p.nick}</span>
                    <span className="hud">{p.live ? 'Ao vivo' : 'Na sala'}</span>
                  </button>
                </li>
              ))}
              {room.peers.length === 0 && (
                <li>
                  <span className="person waiting-row">
                    <span className="dot" />
                    <span className="who waiting">Esperando entrar</span>
                    <span className="hud">—</span>
                  </span>
                </li>
              )}
            </ul>
            <p className="hint people-hint">
              Toque num nome para ver o perfil do Discord, quando a pessoa
              conectou.
            </p>
          </section>

          <section>
            <div className="section-label">
              <span className="num">03/</span>
              <span className="hud">Transmissão</span>
            </div>
            <div className="quality-grid transmission-tabs" role="group" aria-label="Tipo de transmissão">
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
              streaming ? (
                <>
                  <p className="hint">
                    {iControlStreaming
                      ? 'Você colocou o vídeo e só você controla a reprodução.'
                      : 'Vídeo colocado por outra pessoa da sala, sincronizado para todo mundo.'}
                  </p>
                  {iControlStreaming && (
                    <button
                      type="button"
                      className="btn danger wide"
                      onClick={() => room.setStreamingVideo(null)}
                    >
                      <Square size={16} aria-hidden />
                      Tirar o vídeo
                    </button>
                  )}
                </>
              ) : (
                <>
                  <input
                    className="streaming-input"
                    type="url"
                    inputMode="url"
                    placeholder="Link do vídeo ou live do YouTube"
                    value={youtubeLink}
                    onChange={(e) => setYoutubeLink(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') addStreaming()
                    }}
                    aria-label="Link do YouTube"
                  />
                  <button
                    type="button"
                    className="btn wide"
                    onClick={addStreaming}
                    disabled={!youtubeLink.trim()}
                  >
                    Colocar para a sala
                  </button>
                </>
              )
            ) : (
              <>
            <div className="quality-grid" role="group" aria-label="Qualidade máxima">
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
                Parar transmissão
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
                {room.startingShare ? 'Abrindo o seletor…' : 'Transmitir minha tela'}
              </button>
            )}
              </>
            )}
          </section>

          <section>
            <div className="section-label">
              <span className="num">04/</span>
              <span className="hud">Conexão</span>
            </div>
            <dl className="stats">
              <div>
                <dt className="hud">Resolução real</dt>
                <dd>{resolution}</dd>
              </div>
              <div>
                <dt className="hud">Taxa</dt>
                <dd>{formatBitrate(room.stats.bitrate)}</dd>
              </div>
              <div>
                <dt className="hud">Quadros</dt>
                <dd>{room.stats.fps ? `${room.stats.fps} fps` : '—'}</dd>
              </div>
              <div>
                <dt className="hud">Latência</dt>
                <dd>{room.stats.rttMs !== null ? `${room.stats.rttMs} ms` : '—'}</dd>
              </div>
            </dl>
          </section>

          <div className="rail-foot">
            <button type="button" className="btn ghost wide" onClick={onLeave}>
              <LogOut size={16} aria-hidden />
              Sair da sala
            </button>
          </div>
        </aside>
      </div>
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
        />
      ) : null}
    </main>
  )
}
