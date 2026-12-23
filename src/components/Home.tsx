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

import { L as LT, type Lang } from '../lib/i18n'
import { isDesktopApp } from '../lib/desktop'

interface Props {
  lang: Lang
  initialCode: string
  initialError?: string | null
  discordProfile: DiscordProfile | null
  onEnter: (code: string, nick: string, mode: 'create' | 'join') => void
}

const LOGIN_PENDING_KEY = 'screen:discord-login-pending'

export function rememberRoom(code: string) {
  try {
    const raw = localStorage.getItem('screen:recent-rooms')
    const list: string[] = raw ? JSON.parse(raw) : []
    const next = [code, ...list.filter((c) => c !== code)].slice(0, 5)
    localStorage.setItem('screen:recent-rooms', JSON.stringify(next))
  } catch {
    /* recentes sao conveniencia */
  }
}

function recentRooms(): string[] {
  try {
    const raw = localStorage.getItem('screen:recent-rooms')
    const list: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(list)
      ? list.filter((c): c is string => typeof c === 'string' && isValidRoomCode(c))
      : []
  } catch {
    return []
  }
}

function oauthErrorFromUrl(): string | null {
  try {
    const params = new URLSearchParams(
      window.location.search || window.location.hash.replace(/^#/, ''),
    )
    const description = params.get('error_description') ?? params.get('error')
    if (!description) return null
    window.history.replaceState(null, '', window.location.pathname)
    return LT('O login com Discord não foi concluído. Dá para tentar de novo ou entrar só com nick.', 'Discord sign-in was not completed. Try again or join with a nick only.')
  } catch {
    return null
  }
}

export function Home({ lang, initialCode, initialError, discordProfile, onEnter }: Props) {
  const L = (pt: string, en: string) => (lang === 'pt' ? pt : en)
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
          LT('O login com Discord ainda não foi ligado neste Screen. Dá para entrar só com nick normalmente; quem mantém o site precisa habilitar o provedor Discord no Supabase.', 'Discord sign-in is not enabled on this Screen yet. Join with a nick only.'),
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
          LT('Não consegui abrir o login com Discord. Dá para tentar de novo ou entrar só com nick.', 'Could not open Discord sign-in. Try again or join with a nick only.'),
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
      setError(LT('Escolha um nick primeiro. Pode ser qualquer um, ele só aparece na sala.', 'Pick a nick first. Any nick works, it only shows in the room.'))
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
      setError(LT('Esse código não tem o formato de uma sala do Screen. Confira e tente de novo.', 'That code does not match a Screen room format. Check it and try again.'))
      return
    }
    onEnter(normalized, cleanNick, 'join')
  }

  if (isDesktopApp) {
    const recents = recentRooms()
    return (
      <main className="app-home">
        <div className="app-home-box">
          <p className="app-home-kicker">{L('Transmissão privada · até 4 pessoas', 'Private streaming · up to 4 people')}</p>
          <h1>{L('Pronto pra transmitir?', 'Ready to stream?')}</h1>
          <div className="field">
            <label className="hud" htmlFor="app-nick">Nick</label>
            <div className="nick-row">
              <input
                id="app-nick"
                value={nick}
                onChange={(e) => setTypedNick(e.target.value)}
                placeholder={L('Ex.: Oli', 'E.g. Oli')}
                maxLength={24}
                autoComplete="nickname"
              />
              {!discordProfile && (
                <button type="button" className="btn ghost discord-btn" onClick={() => void loginDiscord()} disabled={!isConfigured || discordBusy}>
                  {discordBusy ? L('Abrindo…', 'Opening…') : 'Discord'}
                </button>
              )}
            </div>
            {discordProfile && (
              <p className="hint app-discord-line">
                {L('Discord conectado como', 'Discord connected as')} {discordProfile.displayName}
                <button type="button" className="app-logout" onClick={() => void logoutDiscord()} disabled={discordBusy}>
                  {L('Sair da conta', 'Sign out')}
                </button>
              </p>
            )}
          </div>
          <button type="button" className="btn wide app-create" onClick={createRoom} disabled={!isConfigured}>
            <MonitorUp size={18} aria-hidden />
            {L('Criar sala', 'Create room')}
          </button>
          <form className="app-join" onSubmit={joinRoom}>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="XXXX-XXXX-XXXX-XXXX"
              aria-label={L('Código da sala', 'Room code')}
              autoComplete="off"
              spellCheck={false}
            />
            <button type="submit" className="btn ghost" disabled={!isConfigured}>
              {L('Entrar', 'Join')}
              <ArrowRight size={16} aria-hidden />
            </button>
          </form>
          {recents.length > 0 && (
            <div className="app-recents">
              <span className="hud">{L('Salas recentes', 'Recent rooms')}</span>
              {recents.slice(0, 3).map((recent) => (
                <button
                  key={recent}
                  type="button"
                  className="app-recent"
                  onClick={() => {
                    if (requireNick()) onEnter(recent, cleanNick, 'join')
                  }}
                >
                  <span>{recent}</span>
                  <ArrowRight size={15} aria-hidden />
                </button>
              ))}
            </div>
          )}
          {error && <p className="form-error" role="alert">{error}</p>}
          <nav className="app-home-links" aria-label="Links">
            <a href="https://usescreen.vercel.app/sobre" target="_blank" rel="noreferrer">{L('Como funciona', 'How it works')}</a>
            <span aria-hidden>·</span>
            <a href="https://usescreen.vercel.app/privacidade" target="_blank" rel="noreferrer">{L('Privacidade', 'Privacy')}</a>
            <span aria-hidden>·</span>
            <a href="https://usescreen.vercel.app/termos" target="_blank" rel="noreferrer">{L('Termos', 'Terms')}</a>
            <span aria-hidden>·</span>
            <a
              href="/status"
              onClick={(event) => {
                event.preventDefault()
                window.history.pushState(null, '', '/status')
                window.dispatchEvent(new PopStateEvent('popstate'))
              }}
            >
              Status
            </a>
            <span aria-hidden>·</span>
            <a href="https://github.com/oliveiradev1/Screen" target="_blank" rel="noreferrer">GitHub</a>
          </nav>
        </div>
      </main>
    )
  }

  return (
    <main className="home">
      <div className="home-main">
        <section className="home-intro">
          <div>
            <div className="section-label">
              <span className="num">01/</span>
              <span className="hud">{L('Transmissão privada · até 4 pessoas', 'Private streaming · up to 4 people')}</span>
            </div>
            <h1>{L('Sua tela, direto para a outra pessoa.', 'Your screen, straight to the other person.')}</h1>
            <p className="lede">
{L('Crie uma sala, mande o link no Discord e transmita tela e áudio em 1080p ou mais, de navegador para navegador. Cadastro opcional, sem chat, sem câmera. A voz continua onde já está.', 'Create a room, send the link on Discord and stream screen and audio in 1080p or more, browser to browser. Optional sign-up, no chat, no camera. Voice stays where it already is.')}
            </p>
      <section className="home-showcase" aria-label={L('A sala por dentro', 'Inside the room')}>
        <figure>
          <img
            src="/sala-demo.png"
            alt={L('Sala do Screen com uma transmissão de tela ao vivo e o painel de pessoas ao lado', 'Screen room with a live screen stream and the people panel beside it')}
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
              <span className="hud">{L('Quem é você', 'Who are you')}</span>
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
                  placeholder={L('Ex.: Oli', 'E.g. Oli')}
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
                    {discordBusy ? L('Abrindo o Discord…', 'Opening Discord…') : L('Entrar com Discord', 'Sign in with Discord')}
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
                        ? `@${discordProfile.username} · ${L('Discord conectado', 'Discord connected')}`
                        : L('Discord conectado', 'Discord connected')}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn ghost discord-btn"
                    onClick={() => void logoutDiscord()}
                    disabled={discordBusy}
                  >
                    <LogOut size={15} aria-hidden />
                    {L('Usar só nick', 'Use nick only')}
                  </button>
                </div>
              ) : (
                <p className="hint discord-hint">
{L('Login opcional. Com Discord, seu avatar e banner aparecem ao clicar no seu nome na sala. Nada do perfil fica salvo no banco; sem login, entra só com nick.', 'Optional sign-in. With Discord, your avatar and banner show when someone clicks your name in the room. Nothing is saved; without it, join with a nick only.')}
                </p>
              )}
            </div>
          </section>

          <section className="form-block">
            <div className="section-label">
              <span className="num">03/</span>
              <span className="hud">{L('Nova sala', 'New room')}</span>
            </div>
            <h2>{L('Criar uma sala', 'Create a room')}</h2>
            <p className="hint">
{L('Gera um link privado para até quatro pessoas. Quem tiver o link entra, ninguém mais.', 'Generates a private link for up to four people. Whoever has the link joins, nobody else.')}
            </p>
            <button
              type="button"
              className="btn wide"
              onClick={createRoom}
              disabled={!isConfigured}
            >
              <MonitorUp size={18} aria-hidden />
              {L('Criar sala', 'Create room')}
            </button>
          </section>

          <section className="form-block">
            <div className="section-label">
              <span className="num">04/</span>
              <span className="hud">{L('Sala existente', 'Existing room')}</span>
            </div>
            <h2>{L('Entrar com código', 'Join with a code')}</h2>
            <p className="hint">{L('Recebeu um código em vez do link? Cola aqui.', 'Got a code instead of a link? Paste it here.')}</p>
            <form onSubmit={joinRoom}>
              <div className="field">
                <label className="hud" htmlFor="room-code">
                  {L('Código da sala', 'Room code')}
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
                {L('Entrar na sala', 'Join room')}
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

      <section className="home-steps" aria-label={L('Como funciona', 'How it works')}>
        <div>
          <span className="num">01</span>
          <p>
            {L('Crie a sala e escolha seu nick.', 'Create the room and pick your nick.')}
          </p>
        </div>
        <div>
          <span className="num">02</span>
          <p>
            {L('Compartilhe o link no Discord, como sempre.', 'Share the link on Discord, as always.')}
          </p>
        </div>
        <div>
          <span className="num">03</span>
          <p>
            {L('Transmita a tela com áudio, em até 4K se der.', 'Stream your screen with audio, up to 4K if possible.')}
          </p>
        </div>
      </section>

      <footer className="home-foot">
        <span className="hud">{L('Vídeo e áudio vão direto entre os navegadores', 'Video and audio go straight between browsers')}</span>
        <nav className="foot-links" aria-label="Links">
          <a href="/sobre">{L('Como funciona', 'How it works')}</a>
          <a href="/privacidade">{L('Privacidade', 'Privacy')}</a>
          <a href="/termos">{L('Termos', 'Terms')}</a>
          <a href="/status">Status</a>
          <a
            href="https://github.com/oliveiradev1/Screen"
            target="_blank"
            rel="noreferrer"
          >
            {L('Código no GitHub', 'Code on GitHub')}
          </a>
        </nav>
        <span className="hud">{L('Nada é gravado · nada fica salvo', 'Nothing is recorded · nothing is saved')}</span>
      </footer>
    </main>
  )
}
