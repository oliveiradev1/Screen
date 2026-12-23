import { useEffect, useState } from 'react'
import { Coffee, Download, Languages, Play, RefreshCw, Settings as SettingsIcon, X } from 'lucide-react'
import { L } from '../lib/i18n'
import {
  autostartEnabled,
  checkForUpdate,
  closeToTrayEnabled,
  currentVersion,
  installUpdate,
  openExternal,
  setAutostart,
  setCloseToTray,
} from '../lib/desktop'
import { initialLang } from '../lib/i18n'

interface Props {
  onClose: () => void
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (value: boolean) => void
  label: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`settings-toggle${checked ? ' on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  )
}

/* Configuracoes do app em pop-up, no estilo do Discord: secoes a
   esquerda, opcoes a direita. So existe dentro do app desktop. */
export function Settings({ onClose }: Props) {
  const [section, setSection] = useState<'geral' | 'idioma' | 'atualizacoes' | 'colabore'>('geral')
  const [lang, setLang] = useState(initialLang)
  const [version, setVersion] = useState<string | null>(null)
  const [update, setUpdate] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const [checked, setChecked] = useState(false)
  const [installing, setInstalling] = useState(false)
  const [tray, setTray] = useState(closeToTrayEnabled)
  const [autostart, setAutostartState] = useState(false)

  useEffect(() => {
    void autostartEnabled().then(setAutostartState)
    void currentVersion().then(setVersion)
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="settings-overlay" role="dialog" aria-modal="true" aria-label={L('Configurações', 'Settings')}>
      <div className="settings-box">
        <aside className="settings-side">
          <p className="hud">{L('Configurações', 'Settings')}</p>
          <button
            type="button"
            className={section === 'geral' ? 'on' : ''}
            onClick={() => setSection('geral')}
          >
            <SettingsIcon size={15} aria-hidden />
            {L('Geral', 'General')}
          </button>
          <button
            type="button"
            className={section === 'idioma' ? 'on' : ''}
            onClick={() => setSection('idioma')}
          >
            <Languages size={15} aria-hidden />
            {L('Idioma', 'Language')}
          </button>
          <button
            type="button"
            className={section === 'atualizacoes' ? 'on' : ''}
            onClick={() => setSection('atualizacoes')}
          >
            <RefreshCw size={15} aria-hidden />
            {L('Atualizações', 'Updates')}
          </button>
          <button
            type="button"
            className={section === 'colabore' ? 'on' : ''}
            onClick={() => setSection('colabore')}
          >
            <Coffee size={15} aria-hidden />
            {L('Colabore', 'Support')}
          </button>
        </aside>
        <div className="settings-main">
          <button
            type="button"
            className="settings-close"
            onClick={onClose}
            aria-label={L('Fechar configurações', 'Close settings')}
          >
            <X size={17} aria-hidden />
          </button>
          {section === 'geral' && (
            <>
              <h2>{L('Geral', 'General')}</h2>
              <div className="settings-row">
                <div>
                  <strong>{L('Fechar para a bandeja do sistema', 'Close to the system tray')}</strong>
                  <p>
                    {L(
                      'Clicar no X esconde o Screen perto do relógio em vez de fechá-lo completamente. A sala continua aberta.',
                      'Clicking X hides Screen near the clock instead of closing it completely. The room stays open.',
                    )}
                  </p>
                </div>
                <Toggle
                  checked={tray}
                  label={L('Fechar para a bandeja', 'Close to tray')}
                  onChange={(value) => {
                    setTray(value)
                    void setCloseToTray(value)
                  }}
                />
              </div>
              <div className="settings-row">
                <div>
                  <strong>{L('Animação de boas-vindas', 'Welcome animation')}</strong>
                  <p>
                    {L(
                      'Reveja a abertura que aparece na primeira vez que o app abre.',
                      'Replay the opening that plays the first time the app opens.',
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => window.dispatchEvent(new Event('screen:replay-welcome'))}
                >
                  <Play size={15} aria-hidden />
                  {L('Rever', 'Replay')}
                </button>
              </div>
              <div className="settings-row">
                <div>
                  <strong>{L('Abrir o Screen quando o computador iniciar', 'Open Screen when the computer starts')}</strong>
                  <p>
                    {L(
                      'O app abre sozinho junto com o Windows, pronto para criar a sala.',
                      'The app opens by itself with Windows, ready to create a room.',
                    )}
                  </p>
                </div>
                <Toggle
                  checked={autostart}
                  label={L('Abrir com o Windows', 'Open with Windows')}
                  onChange={(value) => {
                    setAutostartState(value)
                    void setAutostart(value).then((ok) => {
                      if (!ok) setAutostartState(!value)
                    })
                  }}
                />
              </div>
            </>
          )}
          {section === 'idioma' && (
            <>
              <h2>{L('Idioma', 'Language')}</h2>
              <p className="settings-text">
                {L('Escolha o idioma que você quer que o Screen exiba.', 'Choose the language Screen should display.')}
              </p>
              {([
                ['pt', 'Português do Brasil'],
                ['en', 'English'],
              ] as const).map(([value, name]) => (
                <button
                  key={value}
                  type="button"
                  className={`settings-lang${lang === value ? ' on' : ''}`}
                  onClick={() => {
                    if (lang === value) return
                    setLang(value)
                    localStorage.setItem('screen:lang', value)
                    window.location.reload()
                  }}
                >
                  <span className="settings-radio" aria-hidden />
                  {name}
                </button>
              ))}
            </>
          )}
          {section === 'atualizacoes' && (
            <>
              <h2>{L('Atualizações', 'Updates')}</h2>
              <div className="settings-row">
                <div>
                  <strong>Screen{version ? ` ${version}` : ''}</strong>
                  <p>
                    {update
                      ? L(`Versão ${update} disponível. A atualização é conferida pela assinatura antes de instalar.`, `Version ${update} is available. The update signature is verified before installing.`)
                      : checked
                        ? L('Você já está na versão mais recente.', 'You are already on the latest version.')
                        : L('O app também procura atualização sozinho ao abrir.', 'The app also checks for updates by itself on launch.')}
                  </p>
                </div>
                {update ? (
                  <button
                    type="button"
                    className="btn"
                    disabled={installing}
                    onClick={() => {
                      setInstalling(true)
                      void installUpdate().then((ok) => {
                        if (!ok) setInstalling(false)
                      })
                    }}
                  >
                    <Download size={15} aria-hidden />
                    {installing ? L('Atualizando…', 'Updating…') : L(`Atualizar para ${update}`, `Update to ${update}`)}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn ghost"
                    disabled={checking}
                    onClick={() => {
                      setChecking(true)
                      void checkForUpdate().then((found) => {
                        setUpdate(found)
                        setChecked(true)
                        setChecking(false)
                      })
                    }}
                  >
                    <RefreshCw size={15} aria-hidden />
                    {checking ? L('Procurando…', 'Checking…') : L('Procurar atualização', 'Check for updates')}
                  </button>
                )}
              </div>
            </>
          )}
          {section === 'colabore' && (
            <>
              <h2>{L('Colabore', 'Support')}</h2>
              <p className="settings-text">
                {L(
                  'O Screen é gratuito, sem anúncios e de código aberto. Quem mantém o projeto paga a hospedagem, o relay de conexão e o tempo de desenvolvimento do próprio bolso. Se o Screen te ajuda a mostrar sua tela sem depender do compartilhamento do Discord, um café ajuda a manter tudo no ar.',
                  'Screen is free, ad-free and open source. Hosting, the connection relay and development time come out of pocket. If Screen helps you share your screen without relying on Discord sharing, a coffee helps keep it all running.',
                )}
              </p>
              <button
                type="button"
                className="btn settings-coffee"
                onClick={() => void openExternal('https://www.buymeacoffee.com/oliveiradev1')}
              >
                <Coffee size={16} aria-hidden />
                {L('Apoiar no Buy Me a Coffee', 'Support on Buy Me a Coffee')}
              </button>
              <p className="settings-text">
                {L(
                  'Não pode apoiar agora? Compartilhar o Screen com quem joga contigo e deixar uma estrela no GitHub também ajuda demais.',
                  'Cannot support right now? Sharing Screen with your friends and starring it on GitHub helps a lot too.',
                )}
              </p>
              <button
                type="button"
                className="btn ghost"
                onClick={() => void openExternal('https://github.com/oliveiradev1/Screen')}
              >
                GitHub
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
