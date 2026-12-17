import { createClient, type SupabaseClient } from '@supabase/supabase-js'

export const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined
export const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as
  | string
  | undefined

export const isConfigured = Boolean(supabaseUrl && supabaseKey)

let client: SupabaseClient | null = null

export function getSupabase(): SupabaseClient {
  if (!supabaseUrl || !supabaseKey) {
    throw new Error('Supabase não configurado.')
  }
  if (!client) {
    client = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: true, autoRefreshToken: true },
      realtime: { params: { eventsPerSecond: 20 } },
    })
  }
  return client
}

/* Código de sala: 16 símbolos de um alfabeto de 32 (sem 0/O/1/I/L),
   ou seja, cerca de 80 bits. Difícil de adivinhar, fácil de ditar. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

export function generateRoomCode(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  const chars = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length])
  return [0, 4, 8, 12].map((i) => chars.slice(i, i + 4).join('')).join('-')
}

export function normalizeRoomCode(raw: string): string {
  const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (clean.length !== 16) return clean
  return [0, 4, 8, 12].map((i) => clean.slice(i, i + 4)).join('-')
}

export function isValidRoomCode(code: string): boolean {
  return /^[A-HJ-KM-NP-Z2-9]{4}(-[A-HJ-KM-NP-Z2-9]{4}){3}$/.test(code)
}

export type QualityId = '720p' | '1080p' | '1440p' | '2160p'

export interface Quality {
  id: QualityId
  label: string
  width: number
  height: number
  maxBitrate: number
}

export const QUALITIES: Quality[] = [
  { id: '720p', label: '720p', width: 1280, height: 720, maxBitrate: 4_000_000 },
  { id: '1080p', label: '1080p', width: 1920, height: 1080, maxBitrate: 8_000_000 },
  { id: '1440p', label: '1440p', width: 2560, height: 1440, maxBitrate: 14_000_000 },
  { id: '2160p', label: '2160p · 4K', width: 3840, height: 2160, maxBitrate: 24_000_000 },
]

export function qualityById(id: QualityId): Quality {
  return QUALITIES.find((q) => q.id === id) ?? QUALITIES[1]
}

export function iceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    {
      urls: [
        'stun:stun.l.google.com:19302',
        'stun:stun1.l.google.com:19302',
        'stun:stun.cloudflare.com:3478',
      ],
    },
  ]
  const turnUrl = import.meta.env.VITE_TURN_URL as string | undefined
  const turnUser = import.meta.env.VITE_TURN_USERNAME as string | undefined
  const turnCredential = import.meta.env.VITE_TURN_CREDENTIAL as string | undefined
  if (turnUrl && turnUser && turnCredential) {
    servers.push({ urls: turnUrl, username: turnUser, credential: turnCredential })
  }
  return servers
}

export function formatBitrate(bps: number | null): string {
  if (bps === null || !Number.isFinite(bps)) return '—'
  if (bps >= 1_000_000) return `${(bps / 1_000_000).toFixed(1).replace('.', ',')} Mb/s`
  return `${Math.round(bps / 1000)} kb/s`
}
