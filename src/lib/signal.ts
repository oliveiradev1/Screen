/* Validação em tempo de execução da sinalização WebRTC.
   Broadcast do Supabase não autentica o remetente: qualquer membro da
   sala pode mandar qualquer payload. Por isso nada aqui confia em tipo
   do TypeScript: forma, tamanhos e campos são conferidos um a um, e o
   que não passa é descartado em silêncio. */

export type Signal = ({ sig?: string; ts?: number; nonce?: string } & (
  | { type: 'hello'; from: string; nick: string; live: boolean; gameMode: boolean; profile: unknown }
  | {
      type: 'stream-state'
      from: string
      nick: string
      live: boolean
      gameMode: boolean
      limitation: string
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
  | {
      type: 'queue'
      from: string
      items: { id: string; videoId: string; nick: string }[]
      skipVotes: string[]
      rev: number
    }
  | {
      type: 'kick'
      from: string
      targetId: string
      targetNick: string
      yes: string[]
      no: string[]
      rev: number
    }
  | {
      type: 'streaming'
      from: string
      videoId: string | null
      playing: boolean
      position: number
      control: 'owner' | 'anyone'
      rev: number
    }
))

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
  return typeof value === 'string' ? value.slice(0, 24) : 'Someone'
}

export function validateSignal(raw: unknown): Signal | null {
  if (!isRecord(raw)) return null
  const from = peerId(raw.from)
  if (!from) return null
  const sig =
    typeof raw.sig === 'string' && raw.sig.length <= 512 ? raw.sig : undefined
  const ts =
    typeof raw.ts === 'number' && Number.isFinite(raw.ts) ? raw.ts : undefined
  const nonce =
    typeof raw.nonce === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(raw.nonce)
      ? raw.nonce
      : undefined

  switch (raw.type) {
    case 'hello':
      return {
        type: 'hello',
        from,
        nick: nick(raw.nick),
        live: raw.live === true,
        gameMode: raw.gameMode === true,
        profile: raw.profile ?? null,
        sig,
        ts,
        nonce,
      }
    case 'stream-state':
      return {
        type: 'stream-state',
        from,
        nick: nick(raw.nick),
        live: raw.live === true,
        gameMode: raw.gameMode === true,
        limitation: ['cpu', 'bandwidth'].includes(String(raw.limitation)) ? String(raw.limitation) : 'none',
        hasAudio: raw.hasAudio === true,
        profile: raw.profile ?? null,
        sig,
        ts,
        nonce,
      }
    case 'bye':
      return { type: 'bye', from, sig, ts, nonce }
    case 'streaming': {
      const videoId =
        raw.videoId === null
          ? null
          : typeof raw.videoId === 'string' &&
              /^[A-Za-z0-9_-]{6,32}$/.test(raw.videoId)
            ? raw.videoId
            : undefined
      if (videoId === undefined) return null
      const position =
        typeof raw.position === 'number' &&
        Number.isFinite(raw.position) &&
        raw.position >= 0 &&
        raw.position <= 86400
          ? raw.position
          : 0
      return {
        type: 'streaming',
        from,
        videoId,
        playing: raw.playing === true,
        position,
        control: raw.control === 'anyone' ? 'anyone' : 'owner',
        rev:
          typeof raw.rev === 'number' && Number.isFinite(raw.rev)
            ? raw.rev
            : 0,
        sig,
        ts,
        nonce,
      }
    }
    case 'kick': {
      const targetId = peerId(raw.targetId)
      if (!targetId) return null
      const votes = (v: unknown) =>
        Array.isArray(v)
          ? v.filter((x): x is string => typeof x === 'string' && UUID_RE.test(x)).slice(0, 4)
          : []
      return {
        type: 'kick',
        from,
        targetId,
        targetNick: nick(raw.targetNick),
        yes: votes(raw.yes),
        no: votes(raw.no),
        rev: typeof raw.rev === 'number' && Number.isFinite(raw.rev) ? raw.rev : 0,
        sig,
        ts,
        nonce,
      }
    }
    case 'queue': {
      const items = Array.isArray(raw.items)
        ? raw.items
            .filter(
              (i): i is Record<string, unknown> =>
                isRecord(i) &&
                typeof i.id === 'string' &&
                typeof i.videoId === 'string' &&
                /^[A-Za-z0-9_-]{11}$/.test(i.videoId),
            )
            .slice(0, 20)
            .map((i) => ({
              id: String(i.id).slice(0, 40),
              videoId: String(i.videoId),
              nick: nick(i.nick),
            }))
        : []
      const skipVotes = Array.isArray(raw.skipVotes)
        ? raw.skipVotes.filter(
            (v): v is string => typeof v === 'string' && UUID_RE.test(v),
          ).slice(0, 4)
        : []
      return {
        type: 'queue',
        from,
        items,
        skipVotes,
        rev:
          typeof raw.rev === 'number' && Number.isFinite(raw.rev)
            ? raw.rev
            : 0,
        sig,
        ts,
        nonce,
      }
    }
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
      return { type: raw.type, from, to, description: { type: raw.type, sdp }, sig, ts, nonce }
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
        sig,
        ts,
        nonce,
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
