import { useCallback, useEffect, useState } from 'react'
import { About } from './components/About'
import { Home } from './components/Home'
import { Room } from './components/Room'
import { isConfigured, isValidRoomCode, normalizeRoomCode } from './lib/screen'

interface Session {
  code: string
  nick: string
  mode: 'create' | 'join'
}

function codeFromPath(): string {
  const match = window.location.pathname.match(/^\/s\/([^/]+)/)
  if (!match) return ''
  const code = normalizeRoomCode(decodeURIComponent(match[1]))
  return isValidRoomCode(code) ? code : ''
}

function restoredSession(): Session | null {
  const code = codeFromPath()
  if (!code) return null
  const nick = sessionStorage.getItem(`screen:joined:${code}`)
  if (!nick) return null
  const mode = sessionStorage.getItem(`screen:mode:${code}`) === 'create' ? 'create' : 'join'
  return { code, nick, mode }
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
  const [about, setAbout] = useState(() => window.location.pathname === '/sobre')

  const enter = useCallback((code: string, nick: string, mode: 'create' | 'join') => {
    sessionStorage.setItem(`screen:joined:${code}`, nick)
    sessionStorage.setItem(`screen:mode:${code}`, mode)
    window.history.pushState(null, '', `/s/${code}`)
    setSession({ code, nick, mode })
  }, [])

  const leave = useCallback(() => {
    if (session) {
      sessionStorage.removeItem(`screen:joined:${session.code}`)
      sessionStorage.removeItem(`screen:mode:${session.code}`)
    }
    window.history.pushState(null, '', '/')
    setInitialCode('')
    setAbout(false)
    setSession(null)
  }, [session])

  useEffect(() => {
    function onPopState() {
      setSession(restoredSession())
      setInitialCode(codeFromPath())
      setAbout(window.location.pathname === '/sobre')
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
        </div>
      </header>

      {session ? (
        <Room
          key={session.code}
          code={session.code}
          nick={session.nick}
          mode={session.mode}
          onLeave={leave}
        />
      ) : about ? (
        <About onBack={leave} />
      ) : (
        <Home initialCode={initialCode} onEnter={enter} />
      )}
    </>
  )
}
