// Gera credenciais temporárias do TURN da Cloudflare.
//
// A chave da Cloudflare (TURN_KEY_ID + TURN_KEY_API_TOKEN) fica só no
// servidor, nas variáveis de ambiente da Vercel. O navegador recebe
// apenas credenciais de curta duração, e só depois de provar que é
// membro da sala: o token do Supabase é validado e a linha de membro
// é conferida antes de gerar qualquer credencial.
//
// Proteções: rate limit por IP e por usuário (memória da instância,
// melhor esforço em serverless), timeout nas chamadas externas,
// validação da resposta da Cloudflare, Cache-Control: no-store e
// erros genéricos sem detalhe interno.

const TTL_SECONDS = 6 * 60 * 60
const RATE_LIMIT = 30
const RATE_WINDOW_MS = 10 * 60 * 1000
const hits = new Map()

function rateLimited(key, now = Date.now()) {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < RATE_WINDOW_MS)
  if (recent.length >= RATE_LIMIT) {
    hits.set(key, recent)
    return true
  }
  recent.push(now)
  hits.set(key, recent)
  if (hits.size > 5000) {
    for (const [k, v] of hits) {
      if (v.every((t) => now - t >= RATE_WINDOW_MS)) hits.delete(k)
    }
  }
  return false
}

async function fetchWithTimeout(url, options, ms = 5000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ms)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

/* Só repassa servidores STUN/TURN bem formados; qualquer outra coisa
   que o provedor devolva é descartada. */
function sanitizeIceServers(raw) {
  if (!Array.isArray(raw)) return null
  const servers = []
  for (const entry of raw.slice(0, 8)) {
    if (!entry || typeof entry !== 'object') continue
    const urls = (Array.isArray(entry.urls) ? entry.urls : [entry.urls])
      .filter(
        (u) =>
          typeof u === 'string' &&
          u.length <= 300 &&
          /^(stun|stuns|turn|turns):[A-Za-z0-9.-]+(:\d{1,5})?(\?transport=(udp|tcp))?$/.test(u),
      )
      .slice(0, 16)
    if (urls.length === 0) continue
    const server = { urls }
    if (typeof entry.username === 'string' && entry.username.length <= 512) {
      server.username = entry.username
    }
    if (typeof entry.credential === 'string' && entry.credential.length <= 512) {
      server.credential = entry.credential
    }
    servers.push(server)
  }
  return servers.length > 0 ? servers : null
}

const APP_ORIGINS = new Set([
  'http://tauri.localhost',
  'https://tauri.localhost',
  'tauri://localhost',
])

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  const origin = req.headers.origin
  if (APP_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
    res.setHeader('Vary', 'Origin')
  }
  if (req.method === 'OPTIONS') {
    res.status(APP_ORIGINS.has(origin) ? 204 : 403).end()
    return
  }
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'method_not_allowed' })
    return
  }

  const ip =
    (req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
    req.socket?.remoteAddress ||
    'unknown'
  if (rateLimited(`ip:${ip}`)) {
    res.status(429).json({ error: 'rate_limited' })
    return
  }

  const turnKeyId = process.env.TURN_KEY_ID?.trim()
  const turnKeyToken = process.env.TURN_KEY_API_TOKEN?.trim()
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const supabaseKey =
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY

  if (!turnKeyId || !turnKeyToken || !supabaseUrl || !supabaseKey) {
    res.status(501).json({ error: 'turn_not_configured' })
    return
  }

  const auth = req.headers.authorization || ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null
  const code = typeof req.body?.code === 'string' ? req.body.code : null
  if (
    !token ||
    token.length > 4096 ||
    !code ||
    !/^[A-HJ-KM-NP-Z2-9]{4}(-[A-HJ-KM-NP-Z2-9]{4}){3}$/.test(code)
  ) {
    res.status(400).json({ error: 'bad_request' })
    return
  }

  try {
    const userRes = await fetchWithTimeout(`${supabaseUrl}/auth/v1/user`, {
      headers: { apikey: supabaseKey, Authorization: `Bearer ${token}` },
    })
    if (!userRes.ok) {
      res.status(401).json({ error: 'unauthorized' })
      return
    }
    const user = await userRes.json()
    if (!user || typeof user.id !== 'string') {
      res.status(401).json({ error: 'unauthorized' })
      return
    }
    if (rateLimited(`user:${user.id}`)) {
      res.status(429).json({ error: 'rate_limited' })
      return
    }
    /* limite global no banco, válido entre instâncias serverless;
       se a migration ainda não rodou, o limite de memória acima
       continua como melhor esforço */
    /* fail-closed: sem confirmação do limite global, nenhuma
       credencial nova é emitida. Erro é genérico e a pessoa pode
       tentar de novo quando o banco voltar. */
    let allowed = null
    try {
      const rateRes = await fetchWithTimeout(
        `${supabaseUrl}/rest/v1/rpc/turn_rate_hit`,
        {
          method: 'POST',
          headers: {
            apikey: supabaseKey,
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: '{}',
        },
      )
      if (rateRes.ok) allowed = await rateRes.json().catch(() => null)
    } catch {
      allowed = null
    }
    if (allowed === false) {
      res.status(429).json({ error: 'rate_limited' })
      return
    }
    if (allowed !== true) {
      res.status(503).json({ error: 'turn_unavailable' })
      return
    }

    const memberRes = await fetchWithTimeout(
      `${supabaseUrl}/rest/v1/screen_members` +
        `?room_code=eq.${encodeURIComponent(code)}` +
        `&user_id=eq.${encodeURIComponent(user.id)}&select=room_code`,
      { headers: { apikey: supabaseKey, Authorization: `Bearer ${token}` } },
    )
    const members = memberRes.ok ? await memberRes.json() : []
    if (!Array.isArray(members) || members.length === 0) {
      res.status(403).json({ error: 'not_a_member' })
      return
    }

    const turnRes = await fetchWithTimeout(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(turnKeyId)}/credentials/generate-ice-servers`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${turnKeyToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ttl: TTL_SECONDS }),
      },
    )
    if (!turnRes.ok) {
      res.status(502).json({ error: 'turn_provider_error' })
      return
    }
    const data = await turnRes.json().catch(() => null)
    const iceServers = sanitizeIceServers(data?.iceServers)
    if (!iceServers) {
      res.status(502).json({ error: 'turn_provider_error' })
      return
    }
    res.status(200).json({ iceServers })
  } catch {
    res.status(502).json({ error: 'turn_unavailable' })
  }
}
