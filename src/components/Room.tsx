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
import { useScreenRoom } from '../hooks/useScreenRoom'
import { QUALITIES, formatBitrate } from '../lib/screen'

interface Props {
  code: string
  nick: string
  mode: 'create' | 'join'
  onLeave: () => void
}

const CONNECTION_LABEL: Record<string, string> = {
  idle: 'Aguardando',
  connecting: 'Conectando',
  connected: 'Conectado',
  disconnected: 'Reconectando',
  failed: 'Falhou',
}

export function Room({ code, nick, mode, onLeave }: Props) {
  const room = useScreenRoom(code, nick, mode)
  const stageRef = useRef<HTMLDivElement>(null)
  const remoteVideoRef = useRef<HTMLVideoElement>(null)
  const localVideoRef = useRef<HTMLVideoElement>(null)
  const [volume, setVolume] = useState(1)
  const [muted, setMuted] = useState(false)
  const [copied, setCopied] = useState<'link' | 'code' | null>(null)
  const [railWidth, setRailWidth] = useState(() => {
    const saved = Number(localStorage.getItem('screen:rail-width'))
    return saved >= 220 && saved <= 520 ? saved : 320
  })
  const [railCollapsed, setRailCollapsed] = useState(false)

  function startRailDrag(event: React.PointerEvent) {
    if (railCollapsed) return
    event.preventDefault()
    const move = (e: PointerEvent) => {
      const width = Math.min(520, Math.max(220, window.innerWidth - e.clientX))
      setRailWidth(width)
      localStorage.setItem('screen:rail-width', String(width))
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  useEffect(() => {
    const video = remoteVideoRef.current
    if (video && room.remoteStream && video.srcObject !== room.remoteStream) {
      video.srcObject = room.remoteStream
    }
  }, [room.remoteStream, room.remoteLive])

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
  }, [volume, muted, room.remoteLive])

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
    void stageRef.current?.requestFullscreen?.().catch(() => undefined)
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
              title: 'Já tem duas pessoas aqui.',
              text: 'O Screen é feito para duas pessoas por sala. Peça um link novo ou espere alguém sair.',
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

  const showingRemote = room.remoteLive && room.remoteStream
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

          {showingRemote ? (
            <video
              ref={remoteVideoRef}
              className="main-video"
              autoPlay
              playsInline
            />
          ) : (
            <div className="stage-empty">
              <span className="hud">
                {room.peer
                  ? `${room.peer.nick} está na sala`
                  : 'Esperando a outra pessoa'}
              </span>
              <h2>
                {room.localLive
                  ? 'Você está transmitindo.'
                  : room.peer
                    ? 'Ninguém transmitindo ainda.'
                    : 'Mande o link e comece.'}
              </h2>
              <p>
                {room.localLive
                  ? room.peer
                    ? `${room.peer.nick} já está vendo sua tela${room.localHasAudio ? ' com áudio' : ''}.`
                    : 'Sua tela já está pronta. Quando a outra pessoa entrar, ela vê a transmissão na hora.'
                  : room.peer
                    ? 'Um dos dois aperta o botão e escolhe a aba, a janela ou a tela inteira.'
                    : 'A sala fica aberta enquanto você estiver aqui. O link está logo ali.'}
              </p>
              <div className="stage-actions">
                {!room.localLive && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => void room.startShare()}
                  >
                    <MonitorUp size={18} aria-hidden />
                    Transmitir minha tela
                  </button>
                )}
                {!room.peer && (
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
                {room.peer?.nick ?? 'Transmissão'} ao vivo
                {room.remoteHasAudio ? '' : ' · sem áudio'}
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
                <span className={`dot${room.localLive ? ' live' : ' on'}`} />
                <span className="who">{nick} (você)</span>
                <span className="hud">{room.localLive ? 'Ao vivo' : 'Na sala'}</span>
              </li>
              <li>
                <span
                  className={`dot${room.remoteLive ? ' live' : room.peer ? ' on' : ''}`}
                />
                <span className={`who${room.peer ? '' : ' waiting'}`}>
                  {room.peer ? room.peer.nick : 'Esperando entrar'}
                </span>
                <span className="hud">
                  {room.remoteLive ? 'Ao vivo' : room.peer ? 'Na sala' : '—'}
                </span>
              </li>
            </ul>
          </section>

          <section>
            <div className="section-label">
              <span className="num">03/</span>
              <span className="hud">Transmissão</span>
            </div>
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
              >
                <MonitorUp size={17} aria-hidden />
                Transmitir minha tela
              </button>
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
    </main>
  )
}
