// Gera credenciais temporárias do TURN da Cloudflare.
//
// A chave da Cloudflare (TURN_KEY_ID + TURN_KEY_API_TOKEN) fica só no
// servidor, nas variáveis de ambiente da Vercel. O navegador recebe
// apenas credenciais de curta duração, e só depois de provar que é
// membro da sala: o token do Supabase é validado e a linha de membro
// é conferida antes de gerar qualquer credencial.

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'method_not_allowed' })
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
  if (!token || !code || !/^[A-HJ-KM-NP-Z2-9-]{19}$/.test(code)) {
    res.status(400).json({ error: 'bad_request' })
    return
  }

  try {
    const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { apikey: supabaseKey, Authorization: `Bearer ${token}` },
    })
    if (!userRes.ok) {
      res.status(401).json({ error: 'unauthorized' })
      return
    }
    const user = await userRes.json()

    const memberRes = await fetch(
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

    const turnRes = await fetch(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${turnKeyId}/credentials/generate-ice-servers`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${turnKeyToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ttl: 86400 }),
      },
    )
    if (!turnRes.ok) {
      res
        .status(502)
        .json({ error: 'turn_provider_error', providerStatus: turnRes.status })
      return
    }
    const data = await turnRes.json()
    res.status(200).json({ iceServers: data.iceServers })
  } catch {
    res.status(502).json({ error: 'turn_unavailable' })
  }
}
