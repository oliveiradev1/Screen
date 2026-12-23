import { useEffect } from 'react'
import { L } from '../lib/i18n'

interface Props {
  onDone: () => void
}

/* Animacao de boas-vindas do app: os cantos de captura se desenham,
   o brilho vermelho abre atras do simbolo e o nome sobe. Some
   sozinha, e qualquer clique pula. */
export function Welcome({ onDone }: Props) {
  useEffect(() => {
    const timer = window.setTimeout(onDone, 3400)
    return () => window.clearTimeout(timer)
  }, [onDone])

  return (
    <div
      className="welcome"
      role="presentation"
      onClick={onDone}
      aria-label={L('Bem-vindo ao Screen', 'Welcome to Screen')}
    >
      <div className="welcome-glow" aria-hidden />
      <svg className="welcome-corners" viewBox="0 0 320 220" aria-hidden>
        <path d="M70 30H30v40" />
        <path d="M250 30h40v40" />
        <path d="M290 150v40h-40" />
        <path d="M70 190H30v-40" />
      </svg>
      <div className="welcome-center">
        <span className="welcome-mark" aria-hidden>
          <svg viewBox="0 0 64 64">
            <path
              d="M10 22V10h12M42 10h12v12M54 42v12H42M22 54H10V42"
              fill="none"
              stroke="currentColor"
              strokeWidth="6"
            />
            <circle cx="32" cy="32" r="7" fill="#ff4a2d" />
          </svg>
        </span>
        <h1>
          {L('Bem-vindo ao', 'Welcome to')} <strong>Screen</strong>
        </h1>
        <p>{L('Sua tela, direto para a outra pessoa.', 'Your screen, straight to the other person.')}</p>
      </div>
    </div>
  )
}
