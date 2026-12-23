import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { L } from '../lib/i18n'
import { publicOrigin } from '../lib/desktop'
import { supabaseKey, supabaseUrl } from '../lib/screen'

interface Props {
  onBack: () => void
}

type State = 'checking' | 'ok' | 'warn' | 'down'

interface Check {
  id: string
  name: string
  detail: string
  state: State
  ms: number | null
}

async function timed(fn: () => Promise<State>): Promise<{ state: State; ms: number }> {
  const start = performance.now()
  try {
    const state = await fn()
    return { state, ms: Math.round(performance.now() - start) }
  } catch {
    return { state: 'down', ms: Math.round(performance.now() - start) }
  }
}

async function fetchWithTimeout(url: string, init?: RequestInit): Promise<Response> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 8000)
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } finally {
    window.clearTimeout(timer)
  }
}

/* Pagina de status: cada linha e uma verificacao real feita agora,
   do navegador de quem abriu. Nada de selo verde inventado. */
export function Status({ onBack }: Props) {
  const [checks, setChecks] = useState<Check[]>([])
  const [checkedAt, setCheckedAt] = useState<Date | null>(null)

  const run = useCallback(async () => {
    const base: Array<Omit<Check, 'state' | 'ms'> & { fn: () => Promise<State> }> = [
      {
        id: 'site',
        name: L('Site', 'Site'),
        detail: 'usescreen.vercel.app',
        fn: async () => {
          const res = await fetchWithTimeout(`${publicOrigin}/api/keepalive`)
          return res.ok ? 'ok' : 'down'
        },
      },
      {
        id: 'rooms',
        name: L('Salas e sinalização', 'Rooms and signaling'),
        detail: L('banco de dados e tempo real', 'database and realtime'),
        fn: async () => {
          if (!supabaseUrl || !supabaseKey) return 'down'
          const res = await fetchWithTimeout(`${supabaseUrl}/auth/v1/health`, {
            headers: { apikey: supabaseKey },
          })
          return res.ok ? 'ok' : 'down'
        },
      },
      {
        id: 'discord',
        name: L('Login com Discord', 'Discord sign-in'),
        detail: L('provedor de autenticação', 'auth provider'),
        fn: async () => {
          if (!supabaseUrl || !supabaseKey) return 'down'
          const res = await fetchWithTimeout(`${supabaseUrl}/auth/v1/settings`, {
            headers: { apikey: supabaseKey },
          })
          if (!res.ok) return 'down'
          const settings = (await res.json()) as { external?: { discord?: boolean } }
          return settings.external?.discord ? 'ok' : 'warn'
        },
      },
      {
        id: 'turn',
        name: L('Relay de conexão (TURN)', 'Connection relay (TURN)'),
        detail: L('para redes que bloqueiam ligação direta', 'for networks that block direct connections'),
        fn: async () => {
          /* Sem login a API responde 400: isso prova que ela esta de
             pe e recusando quem nao e membro, que e o esperado. */
          const res = await fetchWithTimeout(`${publicOrigin}/api/turn`, { method: 'POST' })
          return res.status === 400 || res.status === 401 || res.status === 403 ? 'ok' : 'down'
        },
      },
      {
        id: 'app',
        name: L('App para Windows', 'Windows app'),
        detail: L('instalador na release mais recente', 'installer in the latest release'),
        fn: async () => {
          const res = await fetchWithTimeout(
            'https://api.github.com/repos/oliveiradev1/Screen/releases/latest',
          )
          if (!res.ok) return 'down'
          const release = (await res.json()) as { assets?: Array<{ name: string }> }
          const hasInstaller = release.assets?.some((a) => a.name.endsWith('.exe'))
          return hasInstaller ? 'ok' : 'warn'
        },
      },
      {
        id: 'updates',
        name: L('Atualização automática do app', 'App auto-update'),
        detail: L('arquivo de atualização assinado', 'signed update file'),
        fn: async () => {
          const res = await fetchWithTimeout(
            'https://api.github.com/repos/oliveiradev1/Screen/releases/latest',
          )
          if (!res.ok) return 'down'
          const release = (await res.json()) as { assets?: Array<{ name: string }> }
          return release.assets?.some((a) => a.name === 'latest.json') ? 'ok' : 'warn'
        },
      },
    ]
    setChecks(base.map(({ fn: _fn, ...rest }) => ({ ...rest, state: 'checking', ms: null })))
    const results = await Promise.all(base.map(async (item) => ({ item, ...(await timed(item.fn)) })))
    setChecks(
      results.map(({ item, state, ms }) => ({
        id: item.id,
        name: item.name,
        detail: item.detail,
        state,
        ms,
      })),
    )
    setCheckedAt(new Date())
  }, [])

  useEffect(() => {
    void run()
    const timer = window.setInterval(() => void run(), 30000)
    return () => window.clearInterval(timer)
  }, [run])

  const allOk = checks.length > 0 && checks.every((c) => c.state === 'ok')
  const anyDown = checks.some((c) => c.state === 'down')
  const label = (state: State) =>
    state === 'ok'
      ? L('Funcionando', 'Operational')
      : state === 'warn'
        ? L('Parcial', 'Partial')
        : state === 'down'
          ? L('Fora do ar', 'Down')
          : L('Verificando', 'Checking')

  return (
    <main className="about">
      <button type="button" className="about-back" onClick={onBack}>
        <ArrowLeft size={16} aria-hidden />
        {L('Voltar', 'Back')}
      </button>
      <section className="about-head">
        <div className="section-label">
          <span className="num">01/</span>
          <span className="hud">Status</span>
        </div>
        <h1>
          {anyDown
            ? L('Algo está fora do ar.', 'Something is down.')
            : allOk
              ? L('Tudo funcionando.', 'All systems operational.')
              : L('Verificando os serviços…', 'Checking services…')}
        </h1>
        <p className="lede">
          {L(
            'Cada linha abaixo é testada de verdade, agora, do seu navegador. Atualiza sozinho a cada 30 segundos.',
            'Each line below is really tested, right now, from your browser. Refreshes every 30 seconds.',
          )}
        </p>
      </section>
      <section className="about-block">
        <ul className="status-list">
          {checks.map((check) => (
            <li key={check.id} className="status-row">
              <span className={`status-dot ${check.state}`} aria-hidden />
              <div className="status-who">
                <strong>{check.name}</strong>
                <span>{check.detail}</span>
              </div>
              <span className="status-ms">{check.ms !== null ? `${check.ms} ms` : ''}</span>
              <span className={`status-label ${check.state}`}>{label(check.state)}</span>
            </li>
          ))}
        </ul>
        {checkedAt && (
          <p className="hint">
            {L('Última verificação', 'Last checked')}: {checkedAt.toLocaleTimeString()}
          </p>
        )}
      </section>
    </main>
  )
}
