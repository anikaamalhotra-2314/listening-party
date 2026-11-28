import { useEffect, useState } from 'react'
import {
  CHAT_MODE_LABELS,
  coverUrl,
  formatCountdown,
  formatLength,
  type RoomPreview,
  type SpotifyProfile,
} from './api'
import DefaultCover from './DefaultCover'
import { PartyHeader } from './PartyShared'
import './HostHome.css'
import './HostRoom.css'

type Props = {
  preview: RoomPreview
  profile: SpotifyProfile | null
  onJoin: () => void // logged in: join; logged out: go log in (and come back to join)
  joining: boolean
  onHome: () => void
  onLogout?: () => void
}

// What you see when you open an invite link: what the party is, who's hosting, when it starts,
// the tracklist, and a big "join the party" button.
export default function InvitePage({ preview, profile, onJoin, joining, onHome, onLogout }: Props) {
  // Ticks every second for the countdown
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  const startsAt = preview.startsAt ? new Date(preview.startsAt).getTime() : null
  const started = !!preview.firstPlayedAt || !!preview.openedAt
  const totalMs = preview.totalDurationMs
  const spotsLeft = preview.capacity > 0 ? Math.max(0, preview.capacity - preview.listenerCount) : null
  const full = spotsLeft === 0

  return (
    <div className="party">
      <PartyHeader profile={profile} onHome={onHome} onLogout={onLogout} />

      <div className="invite">
        <div className="invite-cover">
          {preview.hasCover ? <img src={coverUrl(preview.id)} alt="" /> : <DefaultCover />}
        </div>

        <div className="invite-info">
          <p className="party-status">
            <span className="party-status-dot" aria-hidden="true" />
            listening party · you’re invited
          </p>
          <h1 className="invite-title">{preview.name || 'Listening party'}</h1>

          <div className="invite-host">
            <span className="invite-avatar" aria-hidden="true">
              {preview.hostName.slice(0, 1).toUpperCase()}
            </span>
            <div>
              <p className="invite-host-name">hosted by {preview.hostName}</p>
              <p className="party-note">{CHAT_MODE_LABELS[preview.chatMode]}</p>
            </div>
          </div>

          {preview.description && <p className="invite-quote">“{preview.description}”</p>}

          <div className="party-stats">
            <div>
              <span>{started ? 'status' : startsAt && startsAt > now ? 'starts in' : 'starts'}</span>
              <b>{started ? 'live now' : startsAt && startsAt > now ? formatCountdown(startsAt - now) : 'any moment'}</b>
            </div>
            <div>
              <span>tracks</span>
              <b>
                {preview.trackCount}
                {totalMs > 0 && ` · ${formatLength(totalMs)}`}
              </b>
            </div>
            <div>
              <span>{spotsLeft === null ? 'listening' : 'spots left'}</span>
              <b>{spotsLeft === null ? preview.listenerCount : `${spotsLeft} / ${preview.capacity}`}</b>
            </div>
          </div>

          {preview.tracklistHidden && preview.trackCount > 0 && (
            <div className="invite-tracks">
              <p className="party-note">tracklist</p>
              <p className="invite-secret">a surprise, revealed when the party ends</p>
            </div>
          )}
          {preview.tracks.length > 0 && (
            <div className="invite-tracks">
              <p className="party-note">tracklist</p>
              <ol>
                {preview.tracks.map((t, i) => (
                  <li key={`${t.uri}-${i}`}>
                    <span>{String(i + 1).padStart(2, '0')}</span> {t.name} <em>— {t.artists}</em>
                  </li>
                ))}
              </ol>
            </div>
          )}

          <button className="invite-join" onClick={onJoin} disabled={full || joining}>
            {full
              ? 'this party is full'
              : joining
                ? 'joining…'
                : profile
                  ? 'join the party →'
                  : startsAt && !started
                    ? 'log in with spotify to save your seat →'
                    : 'log in with spotify to join →'}
          </button>
          <p className="party-note invite-footnote">
            listening needs spotify premium · {CHAT_MODE_LABELS[preview.chatMode]}
          </p>
        </div>
      </div>
    </div>
  )
}
