import { useState, type FormEvent } from 'react'
import { ArrowRight, MonitorUp } from 'lucide-react'
import {
  generateRoomCode,
  isConfigured,
  isValidRoomCode,
  normalizeRoomCode,
} from '../lib/screen'

interface Props {
  initialCode: string
  onEnter: (code: string, nick: string, mode: 'create' | 'join') => void
}

export function Home({ initialCode, onEnter }: Props) {
  const [nick, setNick] = useState(() => localStorage.getItem('screen:nick') ?? '')
  const [code, setCode] = useState(initialCode)
  const [error, setError] = useState<string | null>(null)

  const cleanNick = nick.trim().slice(0, 24)

  function requireNick(): boolean {
    if (!cleanNick) {
      setError('Escolha um nick primeiro. Pode ser qualquer um, ele só aparece na sala.')
      return false
    }
    localStorage.setItem('screen:nick', cleanNick)
    return true
  }

  function createRoom() {
    if (!requireNick()) return
    onEnter(generateRoomCode(), cleanNick, 'create')
  }

  function joinRoom(event: FormEvent) {
    event.preventDefault()
    if (!requireNick()) return
    const normalized = normalizeRoomCode(code)
    if (!isValidRoomCode(normalized)) {
      setError('Esse código não tem o formato de uma sala do Screen. Confira e tente de novo.')
      return
    }
    onEnter(normalized, cleanNick, 'join')
  }

  return (
    <main className="home">
      <div className="home-main">
        <section className="home-intro">
          <div>
            <div className="section-label">
              <span className="num">01/</span>
              <span className="hud">Transmissão privada · até 4 pessoas</span>
            </div>
            <h1>Sua tela, direto para a outra pessoa.</h1>
            <p className="lede">
              Crie uma sala, mande o link no Discord e transmita tela e áudio
              em <strong>1080p ou mais</strong>, de navegador para navegador.
              Sem cadastro, sem chat, sem câmera. A voz continua onde já está.
            </p>
          </div>
          <div className="capture-frame" aria-hidden="true">
            <span className="corner tl" />
            <span className="corner tr" />
            <span className="corner bl" />
            <span className="corner br" />
          </div>
        </section>

        <div className="home-form">
          <section className="form-block">
            <div className="section-label">
              <span className="num">02/</span>
              <span className="hud">Quem é você</span>
            </div>
            <div className="field">
              <label className="hud" htmlFor="nick">
                Nick
              </label>
              <input
                id="nick"
                value={nick}
                onChange={(e) => setNick(e.target.value)}
                placeholder="Ex.: Oli"
                maxLength={24}
                autoComplete="nickname"
                autoFocus={Boolean(initialCode)}
              />
            </div>
          </section>

          <section className="form-block">
            <div className="section-label">
              <span className="num">03/</span>
              <span className="hud">Nova sala</span>
            </div>
            <h2>Criar uma sala</h2>
            <p className="hint">
              Gera um link privado para até quatro pessoas. Quem tiver o link entra,
              ninguém mais.
            </p>
            <button
              type="button"
              className="btn wide"
              onClick={createRoom}
              disabled={!isConfigured}
            >
              <MonitorUp size={18} aria-hidden />
              Criar sala
            </button>
          </section>

          <section className="form-block">
            <div className="section-label">
              <span className="num">04/</span>
              <span className="hud">Sala existente</span>
            </div>
            <h2>Entrar com código</h2>
            <p className="hint">Recebeu um código em vez do link? Cola aqui.</p>
            <form onSubmit={joinRoom}>
              <div className="field">
                <label className="hud" htmlFor="room-code">
                  Código da sala
                </label>
                <input
                  id="room-code"
                  className="code-input"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="XXXX-XXXX-XXXX-XXXX"
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
              <button type="submit" className="btn ghost wide" disabled={!isConfigured}>
                Entrar na sala
                <ArrowRight size={17} aria-hidden />
              </button>
            </form>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            {!isConfigured && (
              <div className="setup-note" style={{ marginTop: 18 }}>
                <strong>Falta conectar o Supabase.</strong> A sinalização entre
                os navegadores usa um projeto gratuito dele. Siga o passo a
                passo no <code>README.md</code> e preencha{' '}
                <code>VITE_SUPABASE_URL</code> e{' '}
                <code>VITE_SUPABASE_PUBLISHABLE_KEY</code>.
              </div>
            )}
          </section>
        </div>
      </div>

      <section className="home-steps" aria-label="Como funciona">
        <div>
          <span className="num">01</span>
          <p>
            Crie a sala <span>e escolha seu nick.</span>
          </p>
        </div>
        <div>
          <span className="num">02</span>
          <p>
            Compartilhe o link <span>no Discord, como sempre.</span>
          </p>
        </div>
        <div>
          <span className="num">03</span>
          <p>
            Transmita a tela <span>com áudio, em até 4K se der.</span>
          </p>
        </div>
      </section>

      <footer className="home-foot">
        <span className="hud">Vídeo e áudio vão direto entre os navegadores</span>
        <nav className="foot-links" aria-label="Links">
          <a href="/sobre">Como funciona</a>
          <a
            href="https://github.com/oliveiradev1/Screen"
            target="_blank"
            rel="noreferrer"
          >
            Código no GitHub
          </a>
        </nav>
        <span className="hud">Nada é gravado · nada fica salvo</span>
      </footer>
    </main>
  )
}
