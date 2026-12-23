import type { Session, User } from '@supabase/supabase-js'
import { getSupabase, supabaseKey, supabaseUrl } from './screen'
import { isDesktopApp, openExternal } from './desktop'

/* Perfil público do Discord que viaja só na presença efêmera da sala.
   Nada disto é gravado em tabela nenhuma: quando a pessoa sai, some.
   O token do Discord nunca entra aqui nem é enviado aos outros. */
export interface DiscordProfile {
  displayName: string
  username: string | null
  avatarUrl: string | null
  bannerUrl: string | null
  accentColor: string | null
  decorationUrl: string | null
  nameplateUrl: string | null
}

const CDN = 'https://cdn.discordapp.com'

function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim().slice(0, max)
  return text ? text : null
}

/* Presença de outra pessoa é dado não confiável: só aceita imagem do
   CDN do Discord, nos formatos de avatar, banner e avatar padrão. */
function cleanDiscordImage(value: unknown, kind: 'avatars' | 'banners'): string | null {
  if (typeof value !== 'string' || value.length > 300) return null
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.hostname !== 'cdn.discordapp.com') return null
  const path = url.pathname
  const userImage = new RegExp(
    `^/${kind}/\\d{5,25}/[A-Za-z0-9_]+\\.(png|jpg|jpeg|webp|gif)$`,
  )
  const defaultAvatar = /^\/embed\/avatars\/[0-5]\.png$/
  if (!userImage.test(path) && !(kind === 'avatars' && defaultAvatar.test(path))) {
    return null
  }
  const size = url.searchParams.get('size')
  const cleanSize =
    size && /^(16|32|64|128|256|512|1024|2048|4096)$/.test(size) ? `?size=${size}` : ''
  return `${CDN}${path}${cleanSize}`
}

/* Decoracao do avatar e barrinha do nome (nameplate) tambem so
   aceitam caminho do CDN do Discord, nos formatos conhecidos. */
function cleanDecoration(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 300) return null
  let url: URL
  try { url = new URL(value) } catch { return null }
  if (url.protocol !== 'https:' || url.hostname !== 'cdn.discordapp.com') return null
  if (!/^\/avatar-decoration-presets\/[A-Za-z0-9_]+\.png$/.test(url.pathname)) return null
  return `${CDN}${url.pathname}?size=240&passthrough=true`
}

function cleanNameplate(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 300) return null
  let url: URL
  try { url = new URL(value) } catch { return null }
  if (url.protocol !== 'https:' || url.hostname !== 'cdn.discordapp.com') return null
  if (!/^\/assets\/collectibles\/[A-Za-z0-9_\/-]+\/asset\.webm$/.test(url.pathname)) return null
  return `${CDN}${url.pathname}`
}

function decorationFromAsset(asset: unknown): string | null {
  if (typeof asset !== 'string' || !/^[A-Za-z0-9_]+$/.test(asset)) return null
  return `${CDN}/avatar-decoration-presets/${asset}.png?size=240&passthrough=true`
}

function nameplateFromAsset(asset: unknown): string | null {
  if (typeof asset !== 'string') return null
  const clean = asset.replace(/^\/+|\/+$/g, '')
  if (!/^[A-Za-z0-9_\/-]+$/.test(clean) || clean.includes('..')) return null
  return `${CDN}/assets/collectibles/${clean}/asset.webm`
}

function collectibleUrls(source: Record<string, unknown>): {
  decorationUrl: string | null
  nameplateUrl: string | null
} {
  const decoration = asRecord(source.avatar_decoration_data)
  const collectibles = asRecord(source.collectibles)
  const nameplate = asRecord(collectibles.nameplate)
  return {
    decorationUrl: decorationFromAsset(decoration.asset),
    nameplateUrl: nameplateFromAsset(nameplate.asset),
  }
}

function cleanAccentColor(value: unknown): string | null {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 0xffffff) {
    return `#${value.toString(16).padStart(6, '0')}`
  }
  if (typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim())) {
    return value.trim().toLowerCase()
  }
  return null
}

/* Valida um perfil vindo da presença ou da sinalização de outra pessoa. */
export function sanitizeDiscordProfile(raw: unknown): DiscordProfile | null {
  if (!raw || typeof raw !== 'object') return null
  const data = raw as Record<string, unknown>
  const displayName = cleanText(data.displayName, 64)
  if (!displayName) return null
  return {
    displayName,
    username: cleanText(data.username, 64),
    avatarUrl: cleanDiscordImage(data.avatarUrl, 'avatars'),
    bannerUrl: cleanDiscordImage(data.bannerUrl, 'banners'),
    accentColor: cleanAccentColor(data.accentColor),
    decorationUrl: cleanDecoration(data.decorationUrl),
    nameplateUrl: cleanNameplate(data.nameplateUrl),
  }
}

function imageFromHash(
  kind: 'avatars' | 'banners',
  userId: string | null,
  hash: unknown,
  size: number,
): string | null {
  if (!userId || !/^\d{5,25}$/.test(userId)) return null
  if (typeof hash !== 'string' || !/^[A-Za-z0-9_]+$/.test(hash)) return null
  const ext = hash.startsWith('a_') ? 'gif' : 'png'
  return `${CDN}/${kind}/${userId}/${hash}.${ext}?size=${size}`
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
}

export function isDiscordUser(user: User | null | undefined): boolean {
  if (!user || user.is_anonymous) return false
  const app = asRecord(user.app_metadata)
  if (app.provider === 'discord') return true
  if (Array.isArray(app.providers) && app.providers.includes('discord')) return true
  return Boolean(user.identities?.some((identity) => identity.provider === 'discord'))
}

/* O Supabase entrega nome e avatar nos metadados. Banner e cor podem
   vir nos claims da identidade ou só na API do Discord; lemos os dois
   lugares sem presumir um formato único. */
export function profileFromUser(user: User): DiscordProfile | null {
  const meta = asRecord(user.user_metadata)
  const identity = user.identities?.find((item) => item.provider === 'discord')
  const identityData = asRecord(identity?.identity_data)
  const customClaims = asRecord(meta.custom_claims ?? identityData.custom_claims)
  const sources = [meta, identityData, customClaims]

  const pick = (...keys: string[]): unknown => {
    for (const source of sources) {
      for (const key of keys) {
        if (source[key] != null && source[key] !== '') return source[key]
      }
    }
    return null
  }

  const discordId = cleanText(
    pick('provider_id', 'sub') ?? identity?.id ?? null,
    25,
  )
  const displayName = cleanText(
    pick('global_name', 'full_name', 'name', 'display_name', 'user_name', 'preferred_username', 'username'),
    64,
  )
  if (!displayName) return null

  const avatarUrl =
    cleanDiscordImage(pick('avatar_url', 'picture'), 'avatars') ??
    imageFromHash('avatars', discordId, pick('avatar'), 256)
  const bannerUrl =
    cleanDiscordImage(pick('banner_url'), 'banners') ??
    imageFromHash('banners', discordId, pick('banner'), 512)

  const collectibles = sources
    .map((source) => collectibleUrls(source))
    .find((urls) => urls.decorationUrl || urls.nameplateUrl)
  return sanitizeDiscordProfile({
    displayName,
    username: cleanText(pick('username', 'user_name', 'preferred_username'), 64),
    avatarUrl,
    bannerUrl,
    accentColor: cleanAccentColor(pick('accent_color', 'accentColor', 'banner_color')),
    decorationUrl: collectibles?.decorationUrl ?? null,
    nameplateUrl: collectibles?.nameplateUrl ?? null,
  })
}

/* Busca banner e cor atuais direto no Discord com o token da própria
   pessoa. O token vai só para discord.com, fica em memória e nunca é
   transmitido para a sala nem gravado por código nosso. */
export async function fetchDiscordProfile(
  providerToken: string,
): Promise<DiscordProfile | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const controller = new AbortController()
      const timer = window.setTimeout(() => controller.abort(), 5000)
      const res = await fetch('https://discord.com/api/users/@me', {
        headers: { Authorization: `Bearer ${providerToken}` },
        signal: controller.signal,
      }).finally(() => window.clearTimeout(timer))
      if (!res.ok) {
        if (res.status >= 500 && attempt === 0) continue
        return null
      }
    const data = asRecord(await res.json())
    const id = cleanText(data.id, 25)
    const displayName = cleanText(data.global_name ?? data.username, 64)
    if (!displayName) return null
      return sanitizeDiscordProfile({
        displayName,
        username: cleanText(data.username, 64),
        avatarUrl: imageFromHash('avatars', id, data.avatar, 256),
        bannerUrl: imageFromHash('banners', id, data.banner, 512),
        accentColor: cleanAccentColor(data.accent_color ?? data.banner_color),
        ...collectibleUrls(data),
      })
    } catch {
      /* timeout ou rede: uma nova tentativa antes de desistir;
         o perfil básico dos metadados continua valendo */
      if (attempt === 1) return null
    }
  }
  return null
}

export function mergeProfiles(
  base: DiscordProfile | null,
  fresh: DiscordProfile | null,
): DiscordProfile | null {
  if (!fresh) return base
  if (!base) return fresh
  return {
    displayName: fresh.displayName || base.displayName,
    username: fresh.username ?? base.username,
    avatarUrl: fresh.avatarUrl ?? base.avatarUrl,
    bannerUrl: fresh.bannerUrl ?? base.bannerUrl,
    accentColor: fresh.accentColor ?? base.accentColor,
    decorationUrl: fresh.decorationUrl ?? base.decorationUrl,
    nameplateUrl: fresh.nameplateUrl ?? base.nameplateUrl,
  }
}

/* O endpoint público de configurações diz quais provedores estão
   ligados. Sem isto, clicar com o provedor desligado jogaria a pessoa
   numa página de erro do Supabase em vez de avisar aqui. */
export async function isDiscordProviderEnabled(): Promise<boolean> {
  if (!supabaseUrl || !supabaseKey) return false
  try {
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), 5000)
    const res = await fetch(`${supabaseUrl}/auth/v1/settings`, {
      headers: { apikey: supabaseKey },
      signal: controller.signal,
    }).finally(() => window.clearTimeout(timer))
    if (!res.ok) return false
    const settings = asRecord(await res.json())
    const external = asRecord(settings.external)
    return external.discord === true
  } catch {
    return false
  }
}

export async function signInWithDiscord(redirectTo: string): Promise<string | null> {
  const supabase = getSupabase()
  if (isDesktopApp) {
    /* No app o login abre no navegador padrão (onde a pessoa já está
       logada no Discord) e volta pelo deep link screen://auth com o
       código PKCE. Nunca navega dentro da janela do app. */
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'discord',
      options: { redirectTo: 'screen://auth', scopes: 'identify', skipBrowserRedirect: true },
    })
    if (error || !data.url) return error ? error.message : 'sem url'
    await openExternal(data.url)
    return null
  }
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'discord',
    options: {
      redirectTo,
      /* escopo mínimo: só identificação pública do perfil */
      scopes: 'identify',
    },
  })
  return error ? error.message : null
}

export async function signOutDiscord(): Promise<void> {
  await getSupabase().auth.signOut()
}

/* A biblioteca do Supabase salva a sessão inteira no navegador,
   incluindo o token do Discord. Como ele só serve para buscar o
   perfil uma vez, removemos só esses dois campos da cópia salva.
   A sessão do Screen continua válida sem eles. */
export function stripDiscordTokensFromStorage(): void {
  if (!supabaseUrl) return
  try {
    const ref = new URL(supabaseUrl).hostname.split('.')[0]
    const key = `sb-${ref}-auth-token`
    const raw = localStorage.getItem(key)
    if (!raw) return
    const stored = JSON.parse(raw) as Record<string, unknown>
    if (!('provider_token' in stored) && !('provider_refresh_token' in stored)) return
    delete stored.provider_token
    delete stored.provider_refresh_token
    localStorage.setItem(key, JSON.stringify(stored))
  } catch {
    /* se o formato mudar, a sessão segue como a biblioteca salvou */
  }
}

export type { Session }
