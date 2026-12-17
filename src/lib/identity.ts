/* Identidade da sinalização.
   O peerId é o UUID autenticado do Supabase. Além disso, cada
   participante gera um par de chaves ECDSA por sessão, registra a
   chave pública no banco vinculada ao próprio auth.uid() (RPC
   register_peer_key) e assina cada evento de sinalização. Quem
   recebe confere a assinatura contra a chave registrada para aquele
   UUID: um membro não consegue falsificar hello/offer/ice/bye de
   outro, porque não tem a chave privada dele. */

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function base64UrlDecode(text: string): Uint8Array {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4))
  return Uint8Array.from(binary, (c) => c.charCodeAt(0))
}

/* Forma canônica assinada: JSON com chaves ordenadas, sem a assinatura. */
export function canonicalSignal(signal: Record<string, unknown>): string {
  const { sig: _sig, ...rest } = signal
  const sort = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(sort)
    if (value && typeof value === 'object') {
      return Object.fromEntries(
        Object.entries(value as Record<string, unknown>)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([k, v]) => [k, sort(v)]),
      )
    }
    return value
  }
  return JSON.stringify(sort(rest))
}

export interface PeerIdentity {
  publicKeyJwk: JsonWebKey
  sign(signal: Record<string, unknown>): Promise<string>
}

export async function createPeerIdentity(): Promise<PeerIdentity> {
  const pair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  )
  const publicKeyJwk = await crypto.subtle.exportKey('jwk', pair.publicKey)
  return {
    publicKeyJwk,
    async sign(signal) {
      const data = new TextEncoder().encode(canonicalSignal(signal))
      const signature = await crypto.subtle.sign(
        { name: 'ECDSA', hash: 'SHA-256' },
        pair.privateKey,
        data,
      )
      return base64UrlEncode(new Uint8Array(signature))
    },
  }
}

const keyCache = new Map<string, CryptoKey>()

export async function verifySignalSignature(
  signal: Record<string, unknown>,
  publicKeyJwk: JsonWebKey,
): Promise<boolean> {
  const sig = signal.sig
  if (typeof sig !== 'string' || sig.length === 0 || sig.length > 512) {
    return false
  }
  try {
    const cacheKey = `${publicKeyJwk.x}.${publicKeyJwk.y}`
    let key = keyCache.get(cacheKey)
    if (!key) {
      key = await crypto.subtle.importKey(
        'jwk',
        publicKeyJwk,
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['verify'],
      )
      keyCache.set(cacheKey, key)
    }
    const data = new TextEncoder().encode(canonicalSignal(signal))
    return await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      base64UrlDecode(sig) as BufferSource,
      data,
    )
  } catch {
    return false
  }
}

/* Anti-replay: evento assinado carrega timestamp e nonce. Janela de
   5 minutos absorve relógio torto entre participantes; nonce repetido
   do mesmo remetente é descartado. */
export class ReplayGuard {
  private seen = new Map<string, number>()
  private windowMs: number

  constructor(windowMs = 5 * 60 * 1000) {
    this.windowMs = windowMs
  }

  accept(
    from: string,
    ts: number | undefined,
    nonce: string | undefined,
    now = Date.now(),
  ): boolean {
    if (ts === undefined || nonce === undefined) return false
    if (Math.abs(now - ts) > this.windowMs) return false
    const key = `${from}:${nonce}`
    if (this.seen.has(key)) return false
    this.seen.set(key, now)
    if (this.seen.size > 2000) {
      for (const [k, t] of this.seen) {
        if (now - t > this.windowMs) this.seen.delete(k)
      }
    }
    return true
  }
}
