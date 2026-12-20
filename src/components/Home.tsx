import { useState, type FormEvent } from 'react'
import { ArrowRight, LogOut, MonitorUp } from 'lucide-react'
import {
  isDiscordProviderEnabled,
  signInWithDiscord,
  signOutDiscord,
  type DiscordProfile,
} from '../lib/discord'
import {
  generateRoomCode,
  isConfigured,
  isValidRoomCode,
  normalizeRoomCode,
} from '../lib/screen'

interface Props {
  initialCode: string
  initialError?: string | null
  discordProfile: DiscordProfile | null
  onEnter: (code: string, nick: string, mode: 'create' | 'join') => void
}

const LOGIN_PENDING_KEY = 'screen:discord-login-pending'

function oauthErrorFromUrl(): string | null {
  try {
    const params = new URLSearchParams(
      window.location.search || window.location.hash.replace(/^#/, ''),
    )
    const description = params.get('error_description') ?? params.get('error')
    if (!description) return null
    window.history.replaceState(null, '', window.location.pathname)
    return 'O login com Discord não foi concluído. Dá para tentar de novo ou entrar só com nick.'
  } catch {
    return null
  }
}

export function Home({ initialCode, initialError, discordProfile, onEnter }: Props) {
  const [savedNick] = useState(() => {
    try {
      return localStorage.getItem('screen:nick') ?? ''
    } catch {
      return ''
    }
  })
  const [typedNick, setTypedNick] = useState<string | null>(null)
  const [code, setCode] = useState(initialCode)
  const [error, setError] = useState<string | null>(
    () => initialError ?? oauthErrorFromUrl(),
  )
  const [discordBusy, setDiscordBusy] = useState(false)
  const [loginPending] = useState(() => {
    try {
      const pending = sessionStorage.getItem(LOGIN_PENDING_KEY) === '1'
      if (pending) sessionStorage.removeItem(LOGIN_PENDING_KEY)
      return pending
    } catch {
      return false
    }
  })

  /* Voltando do login com Discord, o nick vem preenchido com o nome
     de lá. A pessoa pode trocar antes de entrar. Sem login novo, um
     nick já salvo continua valendo. */
  const nick =
    typedNick ??
    (discordProfile && (loginPending || !savedNick.trim())
      ? discordProfile.displayName.slice(0, 24)
      : savedNick)
  const cleanNick = nick.trim().slice(0, 24)

  async function loginDiscord() {
    if (discordBusy) return
    setDiscordBusy(true)
    setError(null)
    try {
      const enabled = await isDiscordProviderEnabled()
      if (!enabled) {
        setError(
          'O login com Discord ainda não foi ligado neste Screen. Dá para entrar só com nick normalmente; quem mantém o site precisa habilitar o provedor Discord no Supabase.',
        )
        return
      }
      try {
        sessionStorage.setItem(LOGIN_PENDING_KEY, '1')
      } catch {
        /* sem armazenamento, o nick só não vem preenchido sozinho */
      }
      const normalized = normalizeRoomCode(code)
      const redirectTo = isValidRoomCode(normalized)
        ? `${window.location.origin}/s/${normalized}`
        : `${window.location.origin}/`
      const message = await signInWithDiscord(redirectTo)
      if (message) {
        setError(
          'Não consegui abrir o login com Discord. Dá para tentar de novo ou entrar só com nick.',
        )
      }
    } finally {
      setDiscordBusy(false)
    }
  }

  async function logoutDiscord() {
    if (discordBusy) return
    setDiscordBusy(true)
    try {
      await signOutDiscord()
    } catch {
      /* sair do Discord é opcional; a entrada por nick segue igual */
    } finally {
      setDiscordBusy(false)
    }
  }

  function requireNick(): boolean {
    if (!cleanNick) {
      setError('Escolha um nick primeiro. Pode ser qualquer um, ele só aparece na sala.')
      return false
    }
    try {
      localStorage.setItem('screen:nick', cleanNick)
    } catch {
      /* nick salvo é conveniência; sem armazenamento a sala abre igual */
    }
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
              Cadastro opcional, sem chat, sem câmera. A voz continua onde já está.
            </p>
      <section className="home-showcase" aria-label="A sala por dentro">
        <figure>
          <img
            src="/sala-demo.png"
            alt="Sala do Screen com uma transmissão de tela ao vivo e o painel de pessoas ao lado"
            width={1624}
            height={969}
            loading="lazy"
          />
        </figure>
      </section>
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
              <div className="nick-row">
                <input
                  id="nick"
                  value={nick}
                  onChange={(e) => setTypedNick(e.target.value)}
                  placeholder="Ex.: Oli"
                  maxLength={24}
                  autoComplete="nickname"
                  autoFocus={Boolean(initialCode)}
                />
                {!discordProfile && (
                  <button
                    type="button"
                    className="btn ghost discord-btn"
                    onClick={() => void loginDiscord()}
                    disabled={!isConfigured || discordBusy}
                  >
                    {discordBusy ? 'Abrindo o Discord…' : 'Entrar com Discord'}
                  </button>
                )}
              </div>
              {discordProfile ? (
                <div className="discord-connected">
                  {discordProfile.avatarUrl && (
                    <img
                      className="avatar"
                      src={discordProfile.avatarUrl}
                      alt=""
                      width={1624}
            height={969}
                      referrerPolicy="no-referrer"
                    />
                  )}
                  <div className="discord-who">
                    <strong>{discordProfile.displayName}</strong>
                    <span className="hud">
                      {discordProfile.username
                        ? `@${discordProfile.username} · Discord conectado`
                        : 'Discord conectado'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn ghost discord-btn"
                    onClick={() => void logoutDiscord()}
                    disabled={discordBusy}
                  >
                    <LogOut size={15} aria-hidden />
                    Usar só nick
                  </button>
                </div>
              ) : (
                <p className="hint discord-hint">
                  Login opcional. Com Discord, seu avatar e banner aparecem
                  ao clicar no seu nome na sala. Nada do perfil fica salvo
                  no banco; sem login, entra só com nick.
                </p>
              )}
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
          <a href="/privacidade">Privacidade</a>
          <a href="/termos">Termos</a>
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
