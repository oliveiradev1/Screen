import { useCallback, useEffect, useRef, useState } from 'react'
import { About } from './components/About'
import { Legal } from './components/Legal'
import { Status } from './components/Status'
import { Settings } from './components/Settings'
import { Bell, ChevronLeft, ChevronRight, Download, Minus, Settings as SettingsIcon, Square, X } from 'lucide-react'
import { initialLang, L, t, type Lang } from './lib/i18n'
import { checkForUpdate, installUpdate, interceptExternalLinks, isDesktopApp, listenDeepLinks, syncDesktopSettings, windowAction } from './lib/desktop'
import { Home, rememberRoom } from './components/Home'
import { Room } from './components/Room'
import {
  fetchDiscordProfile,
  isDiscordUser,
  mergeProfiles,
  sanitizeDiscordProfile,
  profileFromUser,
  stripDiscordTokensFromStorage,
  type DiscordProfile,
} from './lib/discord'
import {
  getSupabase,
  isConfigured,
  isValidRoomCode,
  normalizeRoomCode,
} from './lib/screen'

interface Session {
  code: string
  nick: string
  mode: 'create' | 'join'
}

function rawCodeFromPath(): string | null {
  const match = window.location.pathname.match(/^\/s\/([^/]+)/)
  if (!match) return null
  try {
    return decodeURIComponent(match[1])
  } catch {
    /* URL malformada (% solto) não derruba o app: vira link inválido */
    return match[1]
  }
}

function codeFromPath(): string {
  const raw = rawCodeFromPath()
  if (raw === null) return ''
  const code = normalizeRoomCode(raw)
  return isValidRoomCode(code) ? code : ''
}

function sessionGet(key: string): string | null {
  try {
    return sessionStorage.getItem(key)
  } catch {
    return null
  }
}

function sessionSet(key: string, value: string) {
  try {
    sessionStorage.setItem(key, value)
  } catch {
    /* sem armazenamento, atualizar a página pede o nick de novo */
  }
}

function sessionRemove(key: string) {
  try {
    sessionStorage.removeItem(key)
  } catch {
    /* idem */
  }
}

function restoredSession(): Session | null {
  const code = codeFromPath()
  if (!code) return null
  const nick = sessionGet(`screen:joined:${code}`)
  if (!nick) return null
  const mode = sessionGet(`screen:mode:${code}`) === 'create' ? 'create' : 'join'
  return { code, nick, mode }
}

function invalidLinkError(): string | null {
  const raw = rawCodeFromPath()
  if (raw === null) return null
  const code = normalizeRoomCode(raw)
  return isValidRoomCode(code)
    ? null
    : L('Esse link não tem o formato de uma sala do Screen. Ele pode ter sido copiado incompleto. Peça o link de novo ou cole o código abaixo.', 'That link does not match a Screen room format. It may have been copied incompletely.')
}

function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 64 64" aria-hidden="true">
      <path
        d="M10 22V10h12M42 10h12v12M54 42v12H42M22 54H10V42"
        fill="none"
        stroke="currentColor"
        strokeWidth="6"
      />
      <circle cx="32" cy="32" r="7" fill="#ff4a2d" />
    </svg>
  )
}

export default function App() {
  const [installHint, setInstallHint] = useState(false)
  const isWindows = /windows/i.test(navigator.userAgent)
  const [updateVersion, setUpdateVersion] = useState<string | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [updating, setUpdating] = useState(false)
  const [lang, setLang] = useState<Lang>(initialLang)
  useEffect(() => {
    document.title =
      lang === 'pt'
        ? 'Screen — transmissão privada de tela'
        : 'Screen — private screen sharing'
    document.documentElement.lang = lang === 'pt' ? 'pt-BR' : 'en'
  }, [lang])
  function toggleLang() {
    const next = lang === 'pt' ? 'en' : 'pt'
    setLang(next)
    localStorage.setItem('screen:lang', next)
    document.documentElement.lang = next === 'pt' ? 'pt-BR' : 'en'
    window.location.reload()
  }

  useEffect(() => interceptExternalLinks(), [])
  useEffect(() => { void syncDesktopSettings() }, [])
  useEffect(() => {
    void checkForUpdate().then(setUpdateVersion)
  }, [])


  function install() {
    /* O app e um instalador de verdade, so para Windows, baixado
       direto da release mais recente no GitHub. */
    if (isWindows) {
      window.location.href =
        'https://github.com/oliveiradev1/Screen/releases/latest/download/Screen-Setup.exe'
    } else {
      setInstallHint(true)
    }
  }

  const [session, setSession] = useState<Session | null>(restoredSession)
  const [initialCode, setInitialCode] = useState(codeFromPath)
  const [initialError, setInitialError] = useState(invalidLinkError)
  useEffect(() => {
    let stop: (() => void) | undefined
    void listenDeepLinks(
      (raw) => {
        const code = normalizeRoomCode(raw)
        if (isValidRoomCode(code)) {
          window.history.pushState(null, '', `/s/${code}`)
          setSession(null)
          setInitialCode(code)
          setInitialError(null)
        }
      },
      (authCode) => {
        if (authCode && isConfigured) {
          void getSupabase().auth.exchangeCodeForSession(authCode)
        }
      },
    ).then((fn) => { stop = fn })
    return () => stop?.()
  }, [])
  const [about, setAbout] = useState(() => window.location.pathname === '/sobre')
  const [statusPage, setStatusPage] = useState(() => window.location.pathname === '/status')
  const [legal, setLegal] = useState<'privacidade' | 'termos' | null>(() =>
    window.location.pathname === '/privacidade'
      ? 'privacidade'
      : window.location.pathname === '/termos'
        ? 'termos'
        : null,
  )
  const [discordProfile, setDiscordProfile] = useState<DiscordProfile | null>(null)
  const profileForUser = useRef<string | null>(null)

  /* Login com Discord é opcional e acontece antes da sala. O perfil
     fica só em memória aqui e na presença da sala; nada vai para o
     banco. Sessão anônima (só nick) não gera perfil nenhum. */
  useEffect(() => {
    if (!isConfigured) return
    const supabase = getSupabase()
    let cancelled = false

    async function applySession(
      authSession: Awaited<ReturnType<typeof supabase.auth.getSession>>['data']['session'],
    ) {
      const user = authSession?.user
      if (!user || !isDiscordUser(user)) {
        profileForUser.current = null
        try { localStorage.removeItem('screen:discord-profile') } catch { /* ok */ }
        if (!cancelled) setDiscordProfile(null)
        return
      }
      /* banner, decoracao e barrinha vem da API do Discord no login;
         o token nao fica salvo, entao sem cache o perfil restaurado
         voltava so com o avatar. Guardamos so os campos publicos. */
      let cached: DiscordProfile | null = null
      try {
        const raw = localStorage.getItem('screen:discord-profile')
        const parsed = raw ? JSON.parse(raw) : null
        if (parsed?.userId === user.id) cached = sanitizeDiscordProfile(parsed.profile)
      } catch { /* cache ilegivel: segue com o basico */ }
      const base = mergeProfiles(profileFromUser(user), cached)
      if (!cancelled) {
        /* getSession e o evento inicial podem chegar em qualquer ordem;
           nunca sobrescreve banner já buscado com o perfil básico */
        setDiscordProfile((current) =>
          current && profileForUser.current === user.id
            ? mergeProfiles(base, current)
            : base,
        )
      }
      /* banner e cor atuais vêm da API do Discord com o token da
         própria pessoa, uma vez por login, só em memória */
      if (authSession?.provider_token && profileForUser.current !== user.id) {
        profileForUser.current = user.id
        const providerToken = authSession.provider_token
        stripDiscordTokensFromStorage()
        const fresh = await fetchDiscordProfile(providerToken)
        if (!fresh && profileForUser.current === user.id) {
          /* falha transitória não marca como buscado: próximo evento
             de sessão tenta de novo em vez de ficar incompleto */
          profileForUser.current = null
        }
        if (fresh && profileForUser.current === user.id) {
          try {
            localStorage.setItem(
              'screen:discord-profile',
              JSON.stringify({ userId: user.id, profile: mergeProfiles(base, fresh) }),
            )
          } catch { /* sem espaco: perfil segue em memoria */ }
        }
        if (!cancelled && fresh && profileForUser.current === user.id) {
          setDiscordProfile((current) => mergeProfiles(current ?? base, fresh))
        }
      }
    }

    void supabase.auth.getSession().then(({ data }) => applySession(data.session))
    const { data: listener } = supabase.auth.onAuthStateChange((_event, authSession) => {
      void applySession(authSession)
    })
    return () => {
      cancelled = true
      listener.subscription.unsubscribe()
    }
  }, [])

  const enter = useCallback((code: string, nick: string, mode: 'create' | 'join') => {
    sessionSet(`screen:joined:${code}`, nick)
    sessionSet(`screen:mode:${code}`, mode)
    rememberRoom(code)
    window.history.pushState(null, '', `/s/${code}`)
    setSession({ code, nick, mode })
  }, [])

  const leave = useCallback(() => {
    if (session) {
      sessionRemove(`screen:joined:${session.code}`)
      sessionRemove(`screen:mode:${session.code}`)
    }
    window.history.pushState(null, '', '/')
    setInitialCode('')
    setInitialError(null)
    setAbout(false)
    setStatusPage(false)
    setLegal(null)
    setSession(null)
  }, [session])

  useEffect(() => {
    function onPopState() {
      setSession(restoredSession())
      setInitialCode(codeFromPath())
      setInitialError(invalidLinkError())
      setAbout(window.location.pathname === '/sobre')
      setStatusPage(window.location.pathname === '/status')
      setLegal(
        window.location.pathname === '/privacidade'
          ? 'privacidade'
          : window.location.pathname === '/termos'
            ? 'termos'
            : null,
      )
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  return (
    <div className={isDesktopApp ? 'desktop-app' : undefined}>
      {isDesktopApp ? (
        <header className="titlebar" data-tauri-drag-region>
          <div className="titlebar-nav">
            <button type="button" onClick={() => window.history.back()} aria-label={L('Voltar', 'Back')}>
              <ChevronLeft size={17} aria-hidden />
            </button>
            <button type="button" onClick={() => window.history.forward()} aria-label={L('Avançar', 'Forward')}>
              <ChevronRight size={17} aria-hidden />
            </button>
          </div>
          <div className="titlebar-title" data-tauri-drag-region>
            <BrandMark />
            <span>Screen</span>
          </div>
          <div className="titlebar-drag" data-tauri-drag-region />
          {updateVersion && (
            <button
              type="button"
              className="install-btn"
              disabled={updating}
              onClick={() => {
                setUpdating(true)
                void installUpdate().then((ok) => {
                  if (!ok) setUpdating(false)
                })
              }}
            >
              <Download size={14} aria-hidden="true" />
              {updating ? L('Atualizando...', 'Updating...') : L(`Atualizar para ${updateVersion}`, `Update to ${updateVersion}`)}
            </button>
          )}
          <button
            type="button"
            className="titlebar-bell"
            onClick={() => setSettingsOpen(true)}
            aria-label={L('Configurações', 'Settings')}
            title={L('Configurações', 'Settings')}
          >
            <SettingsIcon size={15} aria-hidden />
          </button>
          <a
            className="titlebar-bell"
            href="https://github.com/oliveiradev1/Screen/releases/latest"
            target="_blank"
            rel="noreferrer"
            aria-label={L('Novidades do Screen', 'Screen news')}
            title={t(lang, 'news')}
          >
            <Bell size={15} aria-hidden />
          </a>
          <span className="titlebar-sep" aria-hidden />
          <div className="titlebar-controls">
            <button type="button" onClick={() => void windowAction('minimize')} aria-label={L('Minimizar', 'Minimize')}>
              <Minus size={15} aria-hidden />
            </button>
            <button type="button" onClick={() => void windowAction('toggleMaximize')} aria-label={L('Maximizar', 'Maximize')}>
              <Square size={12} aria-hidden />
            </button>
            <button type="button" className="titlebar-close" onClick={() => void windowAction('close')} aria-label={L('Fechar', 'Close')}>
              <X size={16} aria-hidden />
            </button>
          </div>
        </header>
      ) : (
      <header className="topbar">
        <button type="button" className="brand" onClick={leave} aria-label={L('Screen, voltar ao início', 'Screen, back to home')}>
          <BrandMark />
          SCREEN
        </button>
        <div className="topbar-status">
          {updateVersion && (
            <button
              type="button"
              className="install-btn"
              disabled={updating}
              onClick={() => {
                setUpdating(true)
                void installUpdate().then((ok) => {
                  if (!ok) setUpdating(false)
                })
              }}
            >
              <Download size={16} aria-hidden="true" />
              {updating
                ? L('Atualizando...', 'Updating...')
                : L(`Atualizar para ${updateVersion}`, `Update to ${updateVersion}`)}
            </button>
          )}
          {(
            <button type="button" className="install-btn" onClick={install}>
              <Download size={15} aria-hidden />
              {t(lang, 'install')}
            </button>
          )}

          <button type="button" className="lang-btn" onClick={toggleLang} aria-label="Language">
            {lang === 'pt' ? 'EN' : 'PT'}
          </button>
          <a
            className="news-bell"
            href="https://github.com/oliveiradev1/Screen/releases/latest"
            target="_blank"
            rel="noreferrer"
            aria-label={L('Novidades do Screen', 'Screen news')}
            title={t(lang, 'news')}
          >
            <Bell size={16} aria-hidden />
          </a>
        </div>
      </header>
      )}
      {installHint && (
        <div className="install-hint-banner" role="status">
          <p>{t(lang, 'installHint')}</p>
          <button
            type="button"
            className="install-hint-close"
            aria-label={L('Fechar instruções de instalação', 'Close install instructions')}
            onClick={() => setInstallHint(false)}
          >
            ×
          </button>
        </div>
      )}

      {settingsOpen && isDesktopApp && <Settings onClose={() => setSettingsOpen(false)} />}
      {session ? (
        <Room
          key={session.code}
          code={session.code}
          nick={session.nick}
          mode={session.mode}
          discordProfile={discordProfile}
          onLeave={leave}
        />
      ) : statusPage ? (
        <Status onBack={leave} />
      ) : legal ? (
        <Legal page={legal} onBack={leave} />
      ) : about ? (
        <About onBack={leave} />
      ) : (
        <Home
          lang={lang}
          initialCode={initialCode}
          initialError={initialError}
          discordProfile={discordProfile}
          onEnter={enter}
        />
      )}
    </div>
  )
}
