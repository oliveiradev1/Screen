import { useCallback, useEffect, useRef, useState } from 'react'
import { About } from './components/About'
import { Legal } from './components/Legal'
import { Bell } from 'lucide-react'
import { Home } from './components/Home'
import { Room } from './components/Room'
import {
  fetchDiscordProfile,
  isDiscordUser,
  mergeProfiles,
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
    : 'Esse link não tem o formato de uma sala do Screen. Ele pode ter sido copiado incompleto. Peça o link de novo ou cole o código abaixo.'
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
  const [session, setSession] = useState<Session | null>(restoredSession)
  const [initialCode, setInitialCode] = useState(codeFromPath)
  const [initialError, setInitialError] = useState(invalidLinkError)
  const [about, setAbout] = useState(() => window.location.pathname === '/sobre')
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
        if (!cancelled) setDiscordProfile(null)
        return
      }
      const base = profileFromUser(user)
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
    setLegal(null)
    setSession(null)
  }, [session])

  useEffect(() => {
    function onPopState() {
      setSession(restoredSession())
      setInitialCode(codeFromPath())
      setInitialError(invalidLinkError())
      setAbout(window.location.pathname === '/sobre')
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
    <>
      <header className="topbar">
        <button type="button" className="brand" onClick={leave} aria-label="Screen, voltar ao início">
          <BrandMark />
          SCREEN
        </button>
        <div className="topbar-status">
          <span className={`dot${isConfigured ? ' on' : ''}`} />
          <span className="hud">
            {isConfigured ? 'Sinalização pronta' : 'Falta conectar o Supabase'}
          </span>
          <a
            className="news-bell"
            href="https://github.com/oliveiradev1/Screen/releases/latest"
            target="_blank"
            rel="noreferrer"
            aria-label="Novidades do Screen"
            title="Novidades"
          >
            <Bell size={16} aria-hidden />
          </a>
        </div>
      </header>

      {session ? (
        <Room
          key={session.code}
          code={session.code}
          nick={session.nick}
          mode={session.mode}
          discordProfile={discordProfile}
          onLeave={leave}
        />
      ) : legal ? (
        <Legal page={legal} onBack={leave} />
      ) : about ? (
        <About onBack={leave} />
      ) : (
        <Home
          initialCode={initialCode}
          initialError={initialError}
          discordProfile={discordProfile}
          onEnter={enter}
        />
      )}
    </>
  )
}
