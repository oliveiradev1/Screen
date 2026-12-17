/* Streaming de YouTube sincronizado: cada pessoa carrega o player
   oficial no próprio navegador; o Screen só sincroniza o estado. */

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/

export function parseYouTubeId(raw: string): string | null {
  const text = raw.trim()
  if (VIDEO_ID.test(text)) return text
  let url: URL
  try {
    url = new URL(text)
  } catch {
    return null
  }
  const host = url.hostname.replace(/^www\.|^m\./, '')
  if (host === 'youtu.be') {
    const id = url.pathname.slice(1).split('/')[0]
    return VIDEO_ID.test(id) ? id : null
  }
  if (host !== 'youtube.com' && host !== 'youtube-nocookie.com') return null
  const v = url.searchParams.get('v')
  if (v && VIDEO_ID.test(v)) return v
  const parts = url.pathname.split('/').filter(Boolean)
  if (
    (parts[0] === 'live' || parts[0] === 'shorts' || parts[0] === 'embed') &&
    parts[1] &&
    VIDEO_ID.test(parts[1])
  ) {
    return parts[1]
  }
  return null
}

export function isValidVideoId(value: unknown): value is string {
  return typeof value === 'string' && VIDEO_ID.test(value)
}

