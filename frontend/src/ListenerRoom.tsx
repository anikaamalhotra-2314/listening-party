import { useEffect, useRef, useState } from 'react'
import {
  coverUrl,
  formatCountdown,
  formatDuration,
  sendChatMessage,
  startsLabel,
  type ChatMessage,
  type ChatMode,
  type Participant,
  type RoomDetails,
  type RoomStatusMessage,
  type SpotifyProfile,
  type SyncMessage,
} from './api'
import DefaultCover from './DefaultCover'
import { AudioTrack, LiveVideo } from './LiveMedia'
import { ChatSidebar, FloatingReactions, PartyHeader, type ChatTab } from './PartyShared'
import { nameColor, playTestChime, REACTION_BUTTONS } from './partyUtils'
import { useLiveRoom } from './useLiveRoom'
import { useSpotifyPlayer } from './useSpotifyPlayer'
import { expectedPosition, useSyncedPlayback } from './useSyncedPlayback'
import './HostHome.css' // shared header pieces (profile circles, LOG OUT) and track rows
import './HostRoom.css'

// How quiet the music gets while the host is talking (1 = full volume)
const DUCKED_VOLUME = 0.25

type Props = {
  roomId: string
  details: RoomDetails
  me: Participant
  profile: SpotifyProfile
  sync: SyncMessage | null
  serverNow: () => number
  connected: boolean
  status: RoomStatusMessage
  messages: ChatMessage[]
  onChatSent: (m: ChatMessage) => void
  onLogout: () => void
  navigate: (path: string) => void
}

// A listener's view of the party: what's playing (in sync, no skipping), the host when they're
// on mic or camera, reaction buttons, the setlist, and the chat.
export default function ListenerRoom(props: Props) {
  const { roomId, details, me, profile, sync, serverNow, connected, status, messages } = props
  const { room, participants } = details
  const tracks = room.tracks ?? []
  const chatMode: ChatMode = room.chatMode ?? 'OPEN'
  const hostName = participants.find((p) => p.role === 'HOST')?.displayName ?? 'the host'
  const listenerCount = participants.filter((p) => p.role === 'LISTENER').length

  const [chatTab, setChatTab] = useState<ChatTab>('chat')
  const [reactionError, setReactionError] = useState<string | null>(null)
  const chatInput = useRef<HTMLInputElement>(null)

  // Ticks four times a second: moves the progress bar and the floating reactions
  const [now, setNow] = useState(() => serverNow())
  useEffect(() => {
    const id = setInterval(() => setNow(serverNow()), 250)
    return () => clearInterval(id)
  }, [serverNow])

  // ---- Music, in sync with the room ----
  const { player, deviceId, state, error: playerError } = useSpotifyPlayer()
  const [tunedIn, setTunedIn] = useState(false)
  const [syncError, setSyncError] = useState<string | null>(null)
  useSyncedPlayback({ player, deviceId, sync, serverNow, enabled: tunedIn, onError: setSyncError })

  // ---- The host's camera and mic ----
  const live = useLiveRoom(roomId)
  const hostVideo = live.tiles.videos.find((t) => !t.isLocal && !t.muted)
  const hostTalking = live.tiles.audios.some((t) => !t.muted)
  const hostLive = !!hostVideo || hostTalking

  // Browsers block audio until you click something. One click starts both the music and the host's voice.
  function tuneIn() {
    player?.activateElement()
    live.startAudio()
    setTunedIn(true)
    setSyncError(null)
  }

  // Lower the music while the host talks, and bring it back up when they stop
  useEffect(() => {
    if (!player || !tunedIn) return
    player.setVolume(hostTalking ? DUCKED_VOLUME : 1).catch(() => {})
  }, [player, tunedIn, hostTalking])

  const index = sync?.trackUri ? tracks.findIndex((t) => t.uri === sync.trackUri) : -1
  const current = index >= 0 ? tracks[index] : null
  const next = index >= 0 ? tracks[index + 1] : undefined
  const spotifyTrack = state?.track_window.current_track
  const songName = current?.name ?? (sync?.trackUri ? spotifyTrack?.name : undefined)
  const art = spotifyTrack?.album.images[0]?.url ?? current?.albumArtUrl ?? null
  const duration = current?.durationMs ?? state?.duration ?? 0
  const position = sync ? Math.min(expectedPosition(sync, now), duration || Infinity) : 0
  const progress = duration ? Math.min(100, (position / duration) * 100) : 0
  const scheduled = room.startsAt && new Date(room.startsAt).getTime() > now
  // Scheduled parties open in a waiting room, until the host opens the room or presses play
  const waiting = !!room.startsAt && !room.openedAt && !status.opened && !sync?.trackUri && !room.firstPlayedAt
  const hostId = participants.find((p) => p.role === 'HOST')?.spotifyUserId

  const hidden = room.hideTracklist // the server sends no songs while it's hidden
  const statusBits = [
    !connected ? 'connecting…' : scheduled ? startsLabel(room.startsAt) : 'live',
    `${listenerCount} listening`,
    ...(hidden
      ? []
      : [index >= 0 ? `track ${index + 1} of ${tracks.length}` : `${tracks.length} ${tracks.length === 1 ? 'track' : 'tracks'}`]),
  ]

  const tag = status.hostAway
    ? `${hostName} disconnected — music paused until they’re back`
    : !songName
      ? `waiting for ${hostName} to start the music`
      : !sync?.playing
        ? `paused by ${hostName}`
        : next
          ? `up next — ${next.name}`
          : hidden
            ? 'now playing'
            : 'last song in the setlist'

  async function react(emoji: string) {
    setReactionError(null)
    try {
      props.onChatSent(await sendChatMessage(roomId, emoji))
    } catch (e) {
      setReactionError(e instanceof Error ? e.message : String(e))
    }
  }

  function askHost() {
    setChatTab('chat')
    chatInput.current?.focus()
  }

  return (
    <div className="party">
      <PartyHeader profile={profile} onHome={() => props.navigate('/')} onLogout={props.onLogout}>
        <button className="host-logout" onClick={() => props.navigate('/')}>
          LEAVE
        </button>
      </PartyHeader>

      {profile.product !== 'premium' && (
        <p className="party-warning">Listening needs Spotify Premium. This account is “{profile.product}”.</p>
      )}

      {/* The host's voice. Always mounted so it plays even when the talking panel isn't showing. */}
      {live.tiles.audios.map((t) => (
        <AudioTrack key={t.key} tile={t} />
      ))}

      <div className="party-body">
        {waiting ? (
          <WaitingRoom
            details={details}
            me={me}
            hostName={hostName}
            now={now}
            audioReady={tunedIn}
            onTestAudio={() => {
              tuneIn()
              playTestChime()
            }}
            chatMode={chatMode}
            onAsk={askHost}
          />
        ) : (
        <main className="party-main">
          {/* ---- What's playing ---- */}
          <section className="party-hero">
            <div className="party-cover">
              {art ? (
                <img src={art} alt="" />
              ) : room.hasCover ? (
                <img src={coverUrl(roomId)} alt="" />
              ) : (
                <DefaultCover />
              )}
              <FloatingReactions messages={messages} now={now} />
              {/* One click turns on the sound (browsers require it). It sits on the cover, where you'd press play. */}
              {!tunedIn && deviceId && !playerError && (
                <button className="party-cover-listen" onClick={tuneIn}>
                  <span className="party-cover-play" aria-hidden="true">
                    ▶
                  </span>
                  <span>start listening</span>
                </button>
              )}
            </div>

            <div className="party-info">
              <p className="party-status">
                <span className="party-status-dot" aria-hidden="true" />
                {statusBits.join(' · ')}
              </p>
              <h1 className="party-title">{songName ?? room.name ?? 'Listening party'}</h1>
              <p className="party-tag">{tag}</p>

              {sync?.trackUri && (
                <>
                  <div
                    className="party-progress-static"
                    role="progressbar"
                    aria-label="Song position"
                    aria-valuemin={0}
                    aria-valuemax={duration}
                    aria-valuenow={Math.round(position)}
                    aria-valuetext={`${formatDuration(position)} of ${formatDuration(duration)}`}
                  >
                    <div className="party-progress-fill" style={{ width: `${progress}%` }} />
                    <div className="party-progress-thumb" style={{ left: `${progress}%` }} />
                  </div>
                  <div className="party-times">
                    <span>{formatDuration(position)}</span>
                    <span>synced with the room · you can’t skip</span>
                    <span>{formatDuration(duration)}</span>
                  </div>
                </>
              )}

              {!deviceId && !playerError && <p className="party-note">connecting to spotify…</p>}
              {playerError && (
                <p className="host-error">
                  Spotify player error: {playerError}{' '}
                  {playerError.startsWith('Auth') && (
                    <a href={`/api/auth/login?returnTo=${encodeURIComponent(window.location.pathname)}`}>log in again</a>
                  )}
                </p>
              )}
              {syncError && <p className="host-error">{syncError}</p>}
            </div>
          </section>

          {/* ---- The host, when they're on mic or camera ---- */}
          {hostLive && (
            <section className="party-stage is-live">
              <div className="party-stage-head">
                <span className="party-stage-dot" aria-hidden="true" />
                <h2>{hostName.toUpperCase()} {hostTalking ? 'IS TALKING' : 'IS LIVE'}</h2>
              </div>
              <div className={hostVideo ? 'party-stage-body' : 'party-stage-body party-stage-body--audio'}>
                {hostVideo && (
                  <div className="party-stage-video">
                    <LiveVideo tile={hostVideo} />
                    <span className="party-stage-badge">● live</span>
                  </div>
                )}
                <div className="party-stage-listen">
                  {!hostVideo && (
                    <div className="party-stage-avatar is-talking party-stage-initial" aria-hidden="true">
                      {hostName.slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <p className="party-stage-meta">
                      <span className="party-wave" aria-hidden="true">
                        {[0.4, 0.8, 0.5, 1, 0.6, 0.9, 0.45].map((h, i) => (
                          <i key={i} style={{ height: `${h * 100}%`, animationDelay: `${i * 0.11}s` }} />
                        ))}
                      </span>
                      {hostTalking ? (tunedIn ? 'music lowered' : `${hostName} is talking`) : `${hostName}’s camera is on`}
                    </p>
                    {(!tunedIn || !live.canPlayAudio) && hostTalking && (
                      <button className="party-stage-btn" onClick={tuneIn}>
                        🔊 tap to hear {hostName}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* ---- Reactions ---- */}
          <div className="party-controls">
            <div className="party-buttons">
              {REACTION_BUTTONS.map((r) => (
                <button key={r.emoji} onClick={() => react(r.emoji)} disabled={chatMode === 'OFF'} aria-label={r.label} title={r.label.toLowerCase()}>
                  {r.glyph}
                </button>
              ))}
            </div>
          </div>
          {reactionError && <p className="host-error">{reactionError}</p>}

          {/* ---- Setlist ---- */}
          <section className="party-setlist">
            <div className="party-setlist-head">
              <h2>SETLIST</h2>
            </div>
            {hidden ? (
              <p className="party-note">{hostName} is keeping the tracklist a surprise. it’s revealed when the party ends.</p>
            ) : tracks.length === 0 ? (
              <p className="party-note">{hostName} hasn’t added songs to the setlist yet.</p>
            ) : (
              <ol className="host-tracks">
                {tracks.map((t, i) => (
                  <li key={`${t.uri}-${i}`} className={i === index ? 'host-track is-current' : 'host-track'}>
                    <span className="host-track-num">{String(i + 1).padStart(2, '0')}</span>
                    {t.albumArtUrl ? <img src={t.albumArtUrl} alt="" /> : <span className="host-track-art" />}
                    <span className="host-track-text">
                      <span className="host-track-name">{t.name}</span>
                      <span className="host-track-artist">
                        {i === index ? 'now playing · ' : ''}
                        {t.artists}
                      </span>
                    </span>
                    <span className="host-track-time">{formatDuration(t.durationMs)}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </main>
        )}

        <ChatSidebar
          roomId={roomId}
          chatMode={chatMode}
          isHost={false}
          hostName={hostName}
          messages={messages}
          mySpotifyUserId={me.spotifyUserId}
          tab={chatTab}
          onTab={setChatTab}
          onSent={props.onChatSent}
          inputRef={chatInput}
          hostSpotifyUserId={hostId}
          chatLabel={waiting ? 'lobby chat' : 'chat'}
        />
      </div>
    </div>
  )
}

// ---- Waiting room: before a scheduled party starts ----

function WaitingRoom(props: {
  details: RoomDetails
  me: Participant
  hostName: string
  now: number
  audioReady: boolean
  onTestAudio: () => void
  chatMode: ChatMode
  onAsk: () => void
}) {
  const { details, me, hostName, now, audioReady, chatMode } = props
  const { room } = details
  const listeners = details.participants.filter((p) => p.role === 'LISTENER')
  const seat = listeners.findIndex((p) => p.id === me.id) + 1
  const startsAt = room.startsAt ? new Date(room.startsAt).getTime() : now
  const left = startsAt - now
  const shown = listeners.slice(0, 4)

  return (
    <main className="party-main waiting">
      <p className="party-note">
        you’re in{seat > 0 && ` · seat ${seat}${room.capacity > 0 ? ` of ${room.capacity}` : ''}`}
      </p>

      <div className="waiting-cover">
        {room.hasCover ? <img src={coverUrl(room.id)} alt="" /> : <div className="waiting-cover-blank" />}
        <div className="waiting-ring">
          <span className="waiting-count" role="timer" aria-label={left > 0 ? `starts in ${formatCountdown(left)}` : 'starting any moment'}>
            {formatCountdown(left)}
          </span>
        </div>
      </div>

      <h1 className="waiting-title">{left > 0 ? 'doors open soon' : 'starting any moment'}</h1>
      <p className="waiting-sub">
        {hostName} will press play for everyone at the same time.
        <br />
        grab headphones, settle in.
      </p>

      <div className="waiting-people">
        <span className="waiting-faces" aria-hidden="true">
          {shown.map((p) => (
            <span key={p.id} style={{ borderColor: nameColor(p.spotifyUserId), color: nameColor(p.spotifyUserId) }}>
              {p.displayName.slice(0, 2).toUpperCase()}
            </span>
          ))}
          {listeners.length > shown.length && <span>+{listeners.length - shown.length}</span>}
        </span>
        {listeners.length} {listeners.length === 1 ? 'person' : 'people'} waiting
      </div>

      <div className="waiting-buttons">
        <button className={audioReady ? 'is-done' : undefined} onClick={props.onTestAudio}>
          {audioReady ? '✓ audio’s on — you’re set' : '♪ test my audio'}
        </button>
        {chatMode === 'QA' ? (
          <button onClick={props.onAsk}>submit a question early</button>
        ) : chatMode !== 'OFF' ? (
          <button onClick={props.onAsk}>say hi in the lobby</button>
        ) : null}
      </div>
    </main>
  )
}
