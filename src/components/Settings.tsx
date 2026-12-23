import { useEffect, useState } from 'react'
import { Coffee, Settings as SettingsIcon, X } from 'lucide-react'
import { L } from '../lib/i18n'
import {
  autostartEnabled,
  closeToTrayEnabled,
  openExternal,
  setAutostart,
  setCloseToTray,
} from '../lib/desktop'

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
  const [section, setSection] = useState<'geral' | 'colabore'>('geral')
  const [tray, setTray] = useState(closeToTrayEnabled)
  const [autostart, setAutostartState] = useState(false)

  useEffect(() => {
    void autostartEnabled().then(setAutostartState)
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
          {section === 'geral' ? (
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
          ) : (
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
