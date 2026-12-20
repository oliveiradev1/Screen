// Mantém o projeto Supabase acordado no plano gratuito, que pausa
// após cerca de uma semana sem uso. Chamado pelo cron da Vercel.
export default async function handler(req, res) {
  const url = process.env.VITE_SUPABASE_URL
  const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) return res.status(503).json({ ok: false })
  try {
    const response = await fetch(`${url}/auth/v1/health`, {
      headers: { apikey: key },
    })
    return res.status(200).json({ ok: response.ok })
  } catch {
    return res.status(502).json({ ok: false })
  }
}
