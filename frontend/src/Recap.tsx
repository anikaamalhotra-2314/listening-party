import {
  coverUrl,
  formatDuration,
  formatLength,
  spotifyTrackUrl,
  type ChatMessage,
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
  messages: ChatMessage[] // the room's chat, if you were in it (for your own stats)
  navigate: (path: string) => void
  onLogout?: () => void
}

// After the party: the host's goodbye note, a few stats, and the setlist to take with you
export default function Recap({ preview, profile, messages, navigate, onLogout }: Props) {
  const isHost = preview.yourRole === 'HOST'
  const wasThere = preview.yourRole !== null
  const me = profile?.id

  const ended = preview.endedAt ? new Date(preview.endedAt) : null
  const listenedMs =
    preview.firstPlayedAt && ended ? ended.getTime() - new Date(preview.firstPlayedAt).getTime() : null
  const date = ended ? ended.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : ''

  const askedQuestion = messages.some((m) => m.kind === 'QUESTION' && m.spotifyUserId === me)
  const myAnswered = messages.some((m) => m.kind === 'ANSWER' && m.replyToSpotifyUserId === me)

  // Second stat: your question (Q&A rooms), how many listened (host), or the number of tracks
  const third =
    isHost
      ? { label: 'listeners', value: String(preview.listenerCount) }
      : preview.chatMode === 'QA' && wasThere
        ? {
            label: 'your question',
            value: myAnswered ? 'answered ✓' : askedQuestion ? 'not answered' : 'none asked',
            red: myAnswered,
          }
        : { label: 'tracks', value: String(preview.tracks.length) }

  return (
    <div className="party">
      <PartyHeader profile={profile} onHome={() => navigate('/')} onLogout={onLogout} />

      <div className="invite">
        <div>
          <div className="invite-cover">
            {preview.hasCover ? <img src={coverUrl(preview.id)} alt="" /> : <DefaultCover />}
          </div>
          <p className="party-note recap-date">
            {isHost ? 'you hosted' : wasThere ? 'you were there' : 'this party ended'}
            {date && ` · ${date}`}
          </p>
        </div>

        <div className="invite-info">
          <p className="party-note">party’s over · {preview.name || 'listening party'}</p>
          <h1 className="invite-title">{isHost ? 'that’s a wrap on your party' : 'thanks for listening with us'}</h1>

          {preview.closingNote && (
            <div className="recap-note">
              <span className="invite-avatar" aria-hidden="true">
                {preview.hostName.slice(0, 1).toUpperCase()}
              </span>
              <div>
                <p>“{preview.closingNote}”</p>
                <p className="party-note">— {preview.hostName}</p>
              </div>
            </div>
          )}

          <div className="party-stats party-stats--two">
            <div>
              <span>listened</span>
              <b>{listenedMs !== null ? formatLength(listenedMs) : '—'}</b>
            </div>
            <div>
              <span>{third.label}</span>
              <b className={third.red ? 'is-red' : undefined}>{third.value}</b>
            </div>
          </div>

          {preview.tracks.length > 0 && (
            <section className="recap-setlist">
              <div className="recap-setlist-head">
                <span aria-hidden="true">✦</span>
                <h2>TAKE THE SETLIST WITH YOU</h2>
              </div>
              <ol>
                {preview.tracks.map((t, i) => (
                  <li key={`${t.uri}-${i}`}>
                    <a href={spotifyTrackUrl(t.uri)} target="_blank" rel="noopener noreferrer">
                      <span className="recap-num">{String(i + 1).padStart(2, '0')}</span>
                      <span className="recap-name">
                        {t.name} <em>· {t.artists}</em>
                      </span>
                      <span className="recap-time">{formatDuration(t.durationMs)} ↗</span>
                    </a>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <div className="recap-buttons">
            <button className="party-cta" onClick={() => navigate('/')}>
              back home
            </button>
            <button className="recap-outline" onClick={() => navigate('/host')}>
              host your own party
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
