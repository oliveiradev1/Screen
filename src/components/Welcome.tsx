import { useEffect } from 'react'
import { L } from '../lib/i18n'

interface Props {
  onDone: () => void
}

/* Boas-vindas do app: veu quente sobre a interface, a fenix renasce
   em particulas de fogo no centro (efeito Phoenix Revive do
   ParticleFX Studio, licenca livre), o titulo entra apos a explosao
   das asas e tudo sai desfocando. */
export function Welcome({ onDone }: Props) {
  useEffect(() => {
    const timer = window.setTimeout(onDone, 4400)
    return () => window.clearTimeout(timer)
  }, [onDone])

  return (
    <div
      className="welcome"
      role="presentation"
      onClick={onDone}
      aria-label={L('Bem-vindo ao Screen', 'Welcome to Screen')}
    >
      <div className="welcome-veil" aria-hidden />
      <div className="welcome-flames" aria-hidden />
      <div className="welcome-center">
        <img className="welcome-phoenix-img" src="/phoenix-revive.webp" alt="" aria-hidden />
        <h1>
          <span>{L('Bem-vindo ao', 'Welcome to')}</span>
          <strong>Screen</strong>
        </h1>
      </div>
    </div>
  )
}
