import { useEffect } from 'react'
import { L } from '../lib/i18n'

interface Props {
  onDone: () => void
}

const EMBERS = [
  { left: '18%', delay: '0.1s', size: 5 },
  { left: '28%', delay: '0.7s', size: 4 },
  { left: '38%', delay: '0.3s', size: 6 },
  { left: '47%', delay: '0.9s', size: 4 },
  { left: '55%', delay: '0.2s', size: 5 },
  { left: '63%', delay: '0.6s', size: 4 },
  { left: '72%', delay: '0.4s', size: 6 },
  { left: '82%', delay: '0.8s', size: 4 },
]

/* Boas-vindas do app: veu quente sobre a interface, fenix de fogo
   abrindo as asas no centro, titulo assentando e saida desfocando.
   Arte propria em SVG, no ritmo da abertura que o Oliveira pediu. */
export function Welcome({ onDone }: Props) {
  useEffect(() => {
    const timer = window.setTimeout(onDone, 3900)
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
      {EMBERS.map((ember, index) => (
        <span
          key={index}
          className="welcome-ember"
          aria-hidden
          style={{
            left: ember.left,
            width: ember.size,
            height: ember.size,
            animationDelay: ember.delay,
          }}
        />
      ))}
      <div className="welcome-center">
        <svg className="welcome-phoenix" viewBox="0 0 520 340" aria-hidden>
          <defs>
            <linearGradient id="phoenix-fire" x1="0" y1="1" x2="0" y2="0">
              <stop offset="0%" stopColor="#c41f12" />
              <stop offset="55%" stopColor="#ff4a2d" />
              <stop offset="100%" stopColor="#ffb03a" />
            </linearGradient>
            <linearGradient id="phoenix-wing" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ffb03a" />
              <stop offset="55%" stopColor="#ff6a3d" />
              <stop offset="100%" stopColor="#d92c14" />
            </linearGradient>
          </defs>
          <g className="phoenix-wing wing-left" fill="url(#phoenix-wing)">
            <path d="M258 190 C190 120 110 70 18 58 C70 108 96 150 104 196 C70 168 38 156 8 158 C58 198 92 232 128 252 C104 244 82 244 62 252 C122 282 196 282 252 240 Z" />
            <path d="M252 205 C196 150 132 118 66 112 C112 148 140 184 150 220 C120 198 92 190 66 194 C116 228 184 244 240 232 Z" opacity="0.75" />
          </g>
          <g className="phoenix-wing wing-right" fill="url(#phoenix-wing)">
            <path d="M262 190 C330 120 410 70 502 58 C450 108 424 150 416 196 C450 168 482 156 512 158 C462 198 428 232 392 252 C416 244 438 244 458 252 C398 282 324 282 268 240 Z" />
            <path d="M268 205 C324 150 388 118 454 112 C408 148 380 184 370 220 C400 198 428 190 454 194 C404 228 336 244 280 232 Z" opacity="0.75" />
          </g>
          <g fill="url(#phoenix-fire)">
            <path d="M260 96 C246 130 240 168 244 214 C246 248 252 276 260 302 C268 276 274 248 276 214 C280 168 274 130 260 96 Z" />
            <path d="M260 78 C252 58 254 40 266 24 C264 44 270 58 282 68 C272 66 264 70 260 78 Z" />
            <path d="M244 286 C228 306 206 320 180 328 C206 330 232 322 250 304 Z" />
            <path d="M276 286 C292 306 314 320 340 328 C314 330 288 322 270 304 Z" />
            <path d="M260 300 C252 318 252 332 260 340 C268 332 268 318 260 300 Z" />
          </g>
          <circle cx="260" cy="92" r="17" fill="url(#phoenix-fire)" />
          <path d="M274 88 L298 96 L275 104 Z" fill="#ffb03a" />
          <circle cx="265" cy="88" r="3.4" fill="#2a0a06" />
        </svg>
        <h1>
          <span>{L('Bem-vindo ao', 'Welcome to')}</span>
          <strong>Screen</strong>
        </h1>
      </div>
    </div>
  )
}
