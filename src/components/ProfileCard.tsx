import { useEffect } from 'react'
import { X } from 'lucide-react'
import type { DiscordProfile } from '../lib/discord'
import { L } from '../lib/i18n'

interface Props {
  nick: string
  profile: DiscordProfile | null
  live: boolean
  isSelf?: boolean
  onClose: () => void
  onKick?: () => void
}

/* Cartão de perfil de quem está na sala. Os dados vêm só da presença
   efêmera e já chegam validados: imagem só do CDN do Discord e texto
   escapado pelo React. Quem entrou só com nick vê o cartão simples. */
export function ProfileCard({ nick, profile, live, isSelf, onClose, onKick }: Props) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const displayName = profile?.displayName ?? nick

  return (
    <div
      className="profile-overlay"
      role="presentation"
      onClick={onClose}
    >
      <div
        className="profile-card"
        role="dialog"
        aria-modal="true"
        aria-label={`${L('Perfil de', 'Profile of')} ${displayName}`}
        onClick={(event) => event.stopPropagation()}
      >
        <div
          className="profile-banner"
          style={
            !profile?.bannerUrl && profile?.accentColor
              ? { background: profile.accentColor }
              : undefined
          }
        >
          {profile?.bannerUrl && (
            <img
              src={profile.bannerUrl}
              alt=""
              referrerPolicy="no-referrer"
            />
          )}
          <button
            type="button"
            className="profile-close"
            aria-label={L(L('Fechar perfil', 'Close profile'), 'Close profile')}
            onClick={onClose}
            autoFocus
          >
            <X size={17} aria-hidden />
          </button>
        </div>

        <div className="profile-body">
          <span className="profile-avatar-wrap">
            {profile?.avatarUrl ? (
              <img
                className="profile-avatar"
                src={profile.avatarUrl}
                alt=""
                width={76}
                height={76}
                referrerPolicy="no-referrer"
              />
            ) : (
              <span className="profile-avatar profile-avatar-empty" aria-hidden>
                {displayName.slice(0, 1).toUpperCase()}
              </span>
            )}
            {profile?.decorationUrl && (
              <img
                className="profile-decoration"
                src={profile.decorationUrl}
                alt=""
                referrerPolicy="no-referrer"
              />
            )}
          </span>
          <h2 className={profile?.nameplateUrl ? 'profile-nameplate' : undefined}>
            {profile?.nameplateUrl && (
              <video
                className="nameplate-video"
                src={profile.nameplateUrl}
                autoPlay
                muted
                loop
                playsInline
                aria-hidden
              />
            )}
            <span>
              {displayName}
              {isSelf ? ` (${L('você', 'you')})` : ''}
            </span>
          </h2>
          {profile?.username && <p className="profile-username">@{profile.username}</p>}
          <p className="hud">{live ? L('Ao vivo agora', 'Live now') : L('Na sala', 'In the room')}</p>
          {profile ? (
            <p className="profile-note">
{L('Perfil do Discord, mostrado só enquanto a pessoa está na sala. Nada fica salvo.', 'Discord profile, shown only while the person is in the room. Nothing is saved.')}
            </p>
          ) : (
            <p className="profile-note">
              {L('Entrou só com nick, sem conectar o Discord.', 'Joined with a nick only, without connecting Discord.')}
            </p>
          )}
          {onKick && (
            <button type="button" className="btn ghost wide kick-start" onClick={onKick}>
              Votar para expulsar
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
