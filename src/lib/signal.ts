/* Validação em tempo de execução da sinalização WebRTC.
   Broadcast do Supabase não autentica o remetente: qualquer membro da
   sala pode mandar qualquer payload. Por isso nada aqui confia em tipo
   do TypeScript: forma, tamanhos e campos são conferidos um a um, e o
   que não passa é descartado em silêncio. */

export type Signal =
  | { type: 'hello'; from: string; nick: string; live: boolean; profile: unknown }
  | {
      type: 'stream-state'
      from: string
      nick: string
      live: boolean
      hasAudio: boolean
      profile: unknown
    }
  | {
      type: 'offer' | 'answer'
      from: string
      to: string
      description: { type: 'offer' | 'answer'; sdp: string }
    }
  | {
      type: 'ice'
      from: string
      to: string
      candidate: {
        candidate: string
        sdpMid: string | null
        sdpMLineIndex: number | null
        usernameFragment: string | null
      }
    }
  | { type: 'bye'; from: string }

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_SDP = 65_536
const MAX_CANDIDATE = 1_024

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function peerId(value: unknown): string | null {
  return typeof value === 'string' && UUID_RE.test(value) ? value : null
}

function nick(value: unknown): string {
  return typeof value === 'string' ? value.slice(0, 24) : 'Alguém'
}

export function validateSignal(raw: unknown): Signal | null {
  if (!isRecord(raw)) return null
  const from = peerId(raw.from)
  if (!from) return null

  switch (raw.type) {
    case 'hello':
      return {
        type: 'hello',
        from,
        nick: nick(raw.nick),
        live: raw.live === true,
        profile: raw.profile ?? null,
      }
    case 'stream-state':
      return {
        type: 'stream-state',
        from,
        nick: nick(raw.nick),
        live: raw.live === true,
        hasAudio: raw.hasAudio === true,
        profile: raw.profile ?? null,
      }
    case 'bye':
      return { type: 'bye', from }
    case 'offer':
    case 'answer': {
      const to = peerId(raw.to)
      if (!to || to === from) return null
      if (!isRecord(raw.description)) return null
      const { type, sdp } = raw.description
      if (type !== raw.type) return null
      if (typeof sdp !== 'string' || sdp.length === 0 || sdp.length > MAX_SDP) {
        return null
      }
      if (!sdp.startsWith('v=0')) return null
      return { type: raw.type, from, to, description: { type: raw.type, sdp } }
    }
    case 'ice': {
      const to = peerId(raw.to)
      if (!to || to === from) return null
      if (!isRecord(raw.candidate)) return null
      const c = raw.candidate
      if (
        typeof c.candidate !== 'string' ||
        c.candidate.length === 0 ||
        c.candidate.length > MAX_CANDIDATE ||
        !c.candidate.startsWith('candidate:')
      ) {
        return null
      }
      const sdpMid =
        typeof c.sdpMid === 'string' && c.sdpMid.length <= 64 ? c.sdpMid : null
      const sdpMLineIndex =
        typeof c.sdpMLineIndex === 'number' &&
        Number.isInteger(c.sdpMLineIndex) &&
        c.sdpMLineIndex >= 0 &&
        c.sdpMLineIndex <= 64
          ? c.sdpMLineIndex
          : null
      const usernameFragment =
        typeof c.usernameFragment === 'string' && c.usernameFragment.length <= 256
          ? c.usernameFragment
          : null
      return {
        type: 'ice',
        from,
        to,
        candidate: { candidate: c.candidate, sdpMid, sdpMLineIndex, usernameFragment },
      }
    }
    default:
      return null
  }
}

/* Limite de frequência por remetente: sinalização legítima é rajada
   curta na negociação e depois silêncio. Acima do teto, descarta. */
export class SignalRateLimiter {
  private buckets = new Map<string, number[]>()
  private limit: number
  private windowMs: number

  constructor(limit = 120, windowMs = 10_000) {
    this.limit = limit
    this.windowMs = windowMs
  }

  allow(from: string, now = Date.now()): boolean {
    const recent = (this.buckets.get(from) ?? []).filter(
      (t) => now - t < this.windowMs,
    )
    if (recent.length >= this.limit) {
      this.buckets.set(from, recent)
      return false
    }
    recent.push(now)
    this.buckets.set(from, recent)
    return true
  }

  forget(from: string): void {
    this.buckets.delete(from)
  }
}
