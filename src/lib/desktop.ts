/* Ponte com o app desktop (Tauri). No navegador tudo aqui vira
   comportamento comum da web; nada disso roda fora do app. */

export const isDesktopApp =
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window

/* Origem publica: links de convite e a API de TURN precisam apontar
   para o site, porque dentro do app a origem e local. */
export const publicOrigin = isDesktopApp
  ? 'https://usescreen.vercel.app'
  : window.location.origin

export async function openExternal(url: string): Promise<void> {
  if (!isDesktopApp) {
    window.open(url, '_blank', 'noopener,noreferrer')
    return
  }
  const { openUrl } = await import('@tauri-apps/plugin-opener')
  await openUrl(url)
}

/* Links externos abrem no navegador padrao, nunca dentro da janela
   do app (senao a sala some atras de uma pagina sem volta). */
export function interceptExternalLinks(): () => void {
  if (!isDesktopApp) return () => {}
  function onClick(event: MouseEvent) {
    const anchor = (event.target as HTMLElement).closest('a')
    if (!anchor) return
    const href = anchor.getAttribute('href') ?? ''
    if (/^https?:\/\//.test(href) && !href.startsWith(publicOrigin)) {
      event.preventDefault()
      void openExternal(href)
    }
  }
  document.addEventListener('click', onClick)
  return () => document.removeEventListener('click', onClick)
}

/* screen://s/CODIGO abre a sala direto no app. */
export async function listenDeepLinks(
  onRoomCode: (code: string) => void,
  onAuthCode?: (code: string | null) => void,
): Promise<() => void> {
  if (!isDesktopApp) return () => {}
  const { getCurrent, onOpenUrl } = await import('@tauri-apps/plugin-deep-link')
  const handle = (urls: string[] | null) => {
    for (const raw of urls ?? []) {
      const match = raw.match(/^screen:\/\/s\/([A-Za-z0-9-]+)/)
      if (match) onRoomCode(match[1])
      if (raw.startsWith('screen://auth')) {
        const code = new URL(raw).searchParams.get('code')
        onAuthCode?.(code)
      }
    }
  }
  handle(await getCurrent())
  const unlisten = await onOpenUrl(handle)
  return unlisten
}

/* Atualizacao automatica: o app consulta a release mais recente no
   GitHub, baixa o instalador novo, confere a assinatura e reinicia.
   A chave publica fica no tauri.conf.json; a privada, so no CI. */
export async function checkForUpdate(): Promise<string | null> {
  if (!isDesktopApp) return null
  try {
    const { check } = await import('@tauri-apps/plugin-updater')
    const update = await check()
    return update ? update.version : null
  } catch {
    return null
  }
}

export async function installUpdate(): Promise<boolean> {
  if (!isDesktopApp) return false
  try {
    const { check } = await import('@tauri-apps/plugin-updater')
    const update = await check()
    if (!update) return false
    await update.downloadAndInstall()
    const { relaunch } = await import('@tauri-apps/plugin-process')
    await relaunch()
    return true
  } catch {
    return false
  }
}

/* Controles da barra de titulo propria do app (estilo Discord). */
export async function windowAction(action: 'minimize' | 'toggleMaximize' | 'close'): Promise<void> {
  if (!isDesktopApp) return
  const { getCurrentWindow } = await import('@tauri-apps/api/window')
  const win = getCurrentWindow()
  if (action === 'minimize') await win.minimize()
  else if (action === 'toggleMaximize') await win.toggleMaximize()
  else if (closeToTrayEnabled()) await win.close()
  else {
    const { exit } = await import('@tauri-apps/plugin-process')
    await exit(0)
  }
}

/* Configuracoes do app, guardadas no proprio computador. */
export function closeToTrayEnabled(): boolean {
  try {
    return localStorage.getItem('screen:close-to-tray') !== '0'
  } catch {
    return true
  }
}

export async function setCloseToTray(enabled: boolean): Promise<void> {
  try {
    localStorage.setItem('screen:close-to-tray', enabled ? '1' : '0')
  } catch { /* sem armazenamento, vale so nesta sessao */ }
  if (!isDesktopApp) return
  try {
    const { invoke } = await import('@tauri-apps/api/core')
    await invoke('set_close_to_tray', { enabled })
  } catch { /* o botao X respeita a escolha mesmo sem o comando */ }
}

export async function syncDesktopSettings(): Promise<void> {
  await setCloseToTray(closeToTrayEnabled())
}

export async function autostartEnabled(): Promise<boolean> {
  if (!isDesktopApp) return false
  try {
    const { isEnabled } = await import('@tauri-apps/plugin-autostart')
    return await isEnabled()
  } catch {
    return false
  }
}

export async function setAutostart(enabled: boolean): Promise<boolean> {
  if (!isDesktopApp) return false
  try {
    const { enable, disable } = await import('@tauri-apps/plugin-autostart')
    if (enabled) await enable()
    else await disable()
    return true
  } catch {
    return false
  }
}

export async function currentVersion(): Promise<string | null> {
  if (!isDesktopApp) return null
  try {
    const { getVersion } = await import('@tauri-apps/api/app')
    return await getVersion()
  } catch {
    return null
  }
}
