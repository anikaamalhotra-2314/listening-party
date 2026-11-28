import type { SpotifyProfile } from './api'

// The header on the host's screens: a back arrow, a big title, LOG OUT, and your Spotify
// profile picture (with the two decorative circles) linking to your Spotify profile.
export default function HostHeader(props: {
  title: string
  profile: SpotifyProfile
  onLogout: () => void
  onBack: () => void
  backLabel?: string
  children?: React.ReactNode // extra things before LOG OUT, e.g. a live badge
}) {
  const { title, profile, onLogout, onBack, backLabel = 'Back to home', children } = props
  const avatar = profile.images?.[0]?.url
  return (
    <header className="host-header">
      <button className="host-back" onClick={onBack} aria-label={backLabel}>
        ←
      </button>
      <h1>{title}</h1>
      <div className="host-account">
        {children}
        <button className="host-logout" onClick={onLogout}>
          LOG OUT
        </button>
        <a
          className="host-circles"
          href={profile.external_urls?.spotify ?? `https://open.spotify.com/user/${encodeURIComponent(profile.id)}`}
          target="_blank"
          rel="noopener noreferrer"
          title={`${profile.display_name} on Spotify`}
          aria-label={`Your Spotify profile (${profile.display_name})`}
        >
          {avatar ? <img src={avatar} alt="" /> : <span className="host-avatar-blank" />}
          <span className="host-circle host-circle--filled" />
          <span className="host-circle" />
        </a>
      </div>
    </header>
  )
}
