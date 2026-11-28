import { useEffect, useRef, useState } from 'react'
import {
  formatDuration,
  startsLabel,
  updateTracks,
  type ChatMessage,
  type ChatMode,
  type ControlMessage,
  type Participant,
  type RoomDetails,
  type SpotifyProfile,
  type SyncMessage,
  type Track,
  coverUrl,
  formatCountdown,
  openRoom,
  setTracklistHidden,
} from './api'
import DefaultCover from './DefaultCover'
import { ChatSidebar, FloatingReactions, PartyHeader, type ChatTab } from './PartyShared'
import { LiveVideo } from './LiveMedia'
import { useLiveRoom } from './useLiveRoom'
import TrackSearch from './TrackSearch'
import { moveItem, trackKeys, useDragReorder } from './useDragReorder'
import { useSpotifyPlayer } from './useSpotifyPlayer'
import { expectedPosition, useSyncedPlayback } from './useSyncedPlayback'
import './HostHome.css' // track rows and the song search box
import './HostRoom.css'

type Props = {
  roomId: string
  details: RoomDetails
  me: Participant
  profile: SpotifyProfile
  sync: SyncMessage | null
  sendControl: (msg: ControlMessage) => boolean
  serverNow: () => number
  connected: boolean
  messages: ChatMessage[]
  onChatSent: (m: ChatMessage) => void
  onTracksChanged: (tracks: Track[]) => void
  onTracklistHiddenChanged: (hidden: boolean) => void
  onEnd: (note?: string) => void
  onLogout: () => void
  navigate: (path: string) => void
}

// The host's view of a running party: what's playing, your mic, playback controls and the
// setlist on the left; chat (and Q&A questions) on the right.
export default function HostRoom(props: Props) {
  const { roomId, details, me, profile, sync, sendControl, serverNow, connected, messages } = props
  const { room, participants } = details
  const tracks = room.tracks ?? []
  const chatMode: ChatMode = room.chatMode ?? 'OPEN'
  const listenerCount = participants.filter((p) => p.role === 'LISTENER').length

  const [copied, setCopied] = useState(false)
  const [editingSetlist, setEditingSetlist] = useState(false)
  const [setlistError, setSetlistError] = useState<string | null>(null)
  const [chatTab, setChatTab] = useState<ChatTab>('chat')
  const [ending, setEnding] = useState(false)
  const chatInput = useRef<HTMLInputElement>(null)

  // Ticks four times a second: moves the progress bar and the floating reactions
  const [now, setNow] = useState(() => serverNow())
  useEffect(() => {
    const id = setInterval(() => setNow(serverNow()), 250)
    return () => clearInterval(id)
  }, [serverNow])

  const playback = useHostPlayback({ tracks, sync, sendControl, serverNow, now })
  const { index, current, next, prev } = playback

  // Scheduled parties: nothing can play until showtime (the server enforces this too)
  const startsAtMs = room.startsAt ? new Date(room.startsAt).getTime() : null
  const beforeShow = startsAtMs !== null && startsAtMs > now
  const scheduled = beforeShow
  const showtime = startsAtMs
    ? new Date(startsAtMs).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : ''
  const lockedTitle = beforeShow ? `available at showtime (${showtime})` : undefined

  // Opening the room lets everyone out of the waiting room, with or without music
  const [openedNow, setOpenedNow] = useState(false)
  const [opening, setOpening] = useState(false)
  const [openError, setOpenError] = useState<string | null>(null)
  const opened = !!room.openedAt || openedNow || !!sync?.trackUri || !!room.firstPlayedAt
  async function handleOpen() {
    setOpening(true)
    setOpenError(null)
    try {
      await openRoom(roomId)
      setOpenedNow(true)
    } catch (e) {
      setOpenError(e instanceof Error ? e.message : String(e))
    } finally {
      setOpening(false)
    }
  }

  async function copyLink() {
    await navigator.clipboard.writeText(`${window.location.origin}/room/${roomId}`)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  // Show the change right away, then save it; put it back if saving fails
  async function saveTracks(nextTracks: Track[]) {
    const before = tracks
    setSetlistError(null)
    props.onTracksChanged(nextTracks)
    try {
      props.onTracksChanged(await updateTracks(roomId, nextTracks))
    } catch (e) {
      props.onTracksChanged(before)
      setSetlistError(e instanceof Error ? e.message : String(e))
    }
  }

  // Hide or show the setlist to listeners (they pick up the change on their next refresh)
  async function toggleHidden() {
    const next = !room.hideTracklist
    props.onTracklistHiddenChanged(next)
    try {
      await setTracklistHidden(roomId, next)
    } catch (e) {
      props.onTracklistHiddenChanged(!next)
      setSetlistError(e instanceof Error ? e.message : String(e))
    }
  }

  const reorder = useDragReorder(tracks.length, (from, to) => saveTracks(moveItem(tracks, from, to)))
  const keys = trackKeys(tracks)

  const statusBits = [
    !connected ? 'connecting…' : scheduled ? startsLabel(room.startsAt) : 'live',
    `${listenerCount} listening`,
    index >= 0 ? `track ${index + 1} of ${tracks.length}` : `${tracks.length} ${tracks.length === 1 ? 'track' : 'tracks'}`,
  ]

  return (
    <div className="party">
      <PartyHeader profile={profile} onHome={() => props.navigate('/')} onLogout={props.onLogout}>
        <button className="host-logout party-end" onClick={() => setEnding(true)}>
          END PARTY
        </button>
      </PartyHeader>

      {profile.product !== 'premium' && (
        <p className="party-warning">Playback needs Spotify Premium. This account is “{profile.product}”.</p>
      )}

      <div className="party-body">
        <main className="party-main">
          {/* ---- What's playing ---- */}
          <section className="party-hero">
            <div className="party-cover">
              {current?.albumArtUrl || playback.art ? (
                <img src={playback.art ?? current?.albumArtUrl ?? undefined} alt="" />
              ) : room.hasCover ? (
                <img src={coverUrl(roomId)} alt="" />
              ) : (
                <DefaultCover />
              )}
              <FloatingReactions messages={messages} now={now} />
              {/* Before showtime, the countdown sits on the cover (like the listeners' waiting room) */}
              {beforeShow && startsAtMs !== null && (
                <div className="party-cover-countdown" role="timer" aria-label={`showtime in ${formatCountdown(startsAtMs - now)}`}>
                  <div className="party-cover-ring">
                    <b>{formatCountdown(startsAtMs - now)}</b>
                    <span>showtime in</span>
                  </div>
                </div>
              )}
            </div>

            <div className="party-info">
              <p className="party-status">
                <span className="party-status-dot" aria-hidden="true" />
                {statusBits.join(' · ')}
              </p>
              <h1 className="party-title">{playback.name ?? room.name ?? 'Listening party'}</h1>
              {beforeShow ? (
                <p className="party-tag">
                  playback unlocks at {showtime} — set up your mic, setlist and chat in the meantime
                </p>
              ) : startsAtMs !== null && !opened ? (
                <>
                  <p className="party-tag">it’s showtime — open the room to let everyone in, or press ▶ to start with music</p>
                  <button className="party-open" onClick={handleOpen} disabled={opening}>
                    {opening ? 'opening…' : 'open room →'}
                  </button>
                  {openError && <p className="host-error">{openError}</p>}
                </>
              ) : startsAtMs !== null && !sync?.trackUri ? (
                <p className="party-tag">the room’s open — everyone’s in. press ▶ whenever you’re ready</p>
              ) : playback.name ? (
                <p className="party-tag">
                  {!sync?.playing ? 'paused for everyone' : next ? `up next — ${next.name}` : 'last song in the setlist'}
                </p>
              ) : (
                <p className="party-tag">nothing playing yet — pick a song below</p>
              )}

              {sync?.trackUri && (
                <>
                  <input
                    type="range"
                    className="party-progress"
                    min={0}
                    max={playback.duration || 1}
                    value={playback.position}
                    onChange={(e) => playback.setDragPosition(Number(e.target.value))}
                    onPointerUp={playback.commitSeek}
                    onKeyUp={playback.commitSeek}
                    style={{ '--fill': `${playback.progress}%` } as React.CSSProperties}
                    aria-label="Song position"
                    aria-valuetext={`${formatDuration(playback.position)} of ${formatDuration(playback.duration)}`}
                  />
                  <div className="party-times">
                    <span>{formatDuration(playback.position)}</span>
                    <span>synced with the room · drag to jump</span>
                    <span>{formatDuration(playback.duration)}</span>
                  </div>
                </>
              )}

              {/* ---- Playback controls ---- */}
              <div className="party-controls">
                <div className="party-buttons">
                  <button onClick={() => prev && playback.play(prev)} disabled={!prev || beforeShow} aria-label="Previous song" title={lockedTitle ?? 'previous'}>⏮</button>
                  <button onClick={() => playback.seekBy(-15000)} disabled={!sync?.trackUri || beforeShow} aria-label="Back 15 seconds" title={lockedTitle ?? 'back 15s'}>−15</button>
                  <button
                    className="is-primary"
                    onClick={() =>
                      sync?.trackUri
                        ? playback.control({ action: sync.playing ? 'PAUSE' : 'PLAY' })
                        : tracks[0] && playback.play(tracks[0])
                    }
                    disabled={(!sync?.trackUri && !tracks[0]) || beforeShow}
                    aria-label={sync?.playing ? 'Pause for everyone' : 'Play for everyone'}
                    title={lockedTitle}
                  >
                    {sync?.playing ? '❚❚' : '▶'}
                  </button>
                  <button onClick={() => playback.seekBy(15000)} disabled={!sync?.trackUri || beforeShow} aria-label="Forward 15 seconds" title={lockedTitle ?? 'forward 15s'}>+15</button>
                  <button onClick={() => next && playback.play(next)} disabled={!next || beforeShow} aria-label="Next song" title={lockedTitle ?? 'next'}>⏭</button>
                </div>
              </div>
              {playback.messages}
            </div>
          </section>

          {/* ---- Your camera and mic ---- */}
          <HostStage profile={profile} roomId={roomId} />

          {/* ---- Setlist ---- */}
          <section className="party-setlist">
            <div className="party-setlist-head">
              <h2>SETLIST</h2>
              <div className="party-setlist-actions">
                <button
                  className="party-edit-link"
                  onClick={toggleHidden}
                  aria-pressed={room.hideTracklist}
                  title={room.hideTracklist ? 'listeners can’t see the songs until the party ends' : 'listeners can see the setlist'}
                >
                  {room.hideTracklist ? 'hidden from listeners · show' : 'visible to listeners · hide'}
                </button>
                <button className="party-edit-link" onClick={() => setEditingSetlist((v) => !v)} aria-expanded={editingSetlist}>
                  {editingSetlist ? 'done' : '+ add songs'}
                </button>
              </div>
            </div>
            {editingSetlist && <TrackSearch onAdd={(t) => saveTracks([...tracks, t])} />}
            {setlistError && <p className="host-error">{setlistError}</p>}
            {tracks.length === 0 ? (
              <p className="party-note">no songs yet. use “+ add songs” to build the setlist.</p>
            ) : (
              <ol className={reorder.dragging ? 'host-tracks is-sorting' : 'host-tracks'}>
                {tracks.map((t, i) => (
                  <li
                    key={keys[i]}
                    ref={reorder.rowRef(i)}
                    className={['host-track', i === index && 'is-current', reorder.rowClass(i)].filter(Boolean).join(' ')}
                  >
                    <button className="track-grip" {...reorder.handleProps(i, t.name)}>
                      ⋮⋮
                    </button>
                    <button
                      className="party-play"
                      onClick={() => playback.play(t)}
                      disabled={beforeShow}
                      aria-label={`Play ${t.name} for everyone`}
                      title={lockedTitle ?? 'play for everyone'}
                    >
                      {i === index && sync?.playing ? '♪' : '▶'}
                    </button>
                    {t.albumArtUrl ? <img src={t.albumArtUrl} alt="" /> : <span className="host-track-art" />}
                    <span className="host-track-text">
                      <span className="host-track-name">{t.name}</span>
                      <span className="host-track-artist">{i === index ? 'now playing · ' : ''}{t.artists}</span>
                    </span>
                    <span className="host-track-time">{formatDuration(t.durationMs)}</span>
                    <span className="host-track-actions">
                      <button onClick={() => saveTracks(tracks.filter((_, j) => j !== i))} aria-label={`Remove ${t.name}`}>×</button>
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </main>

        <ChatSidebar
          roomId={roomId}
          chatMode={chatMode}
          isHost
          hostName={profile.display_name}
          messages={messages}
          mySpotifyUserId={me.spotifyUserId}
          tab={chatTab}
          onTab={setChatTab}
          onSent={props.onChatSent}
          inputRef={chatInput}
          top={
            <button className="party-cta party-invite" onClick={copyLink}>
              {copied ? 'invite link copied!' : '↗ invite listeners'}
            </button>
          }
        />
      </div>

      {ending && <EndPartyDialog onCancel={() => setEnding(false)} onEnd={props.onEnd} />}
    </div>
  )
}

// ---- Playback ----

// Everything the host's playback controls need. The buttons ask the server, and the server's
// broadcast moves every player in the room, the host's included. When a song ends, the next
// one in the setlist starts by itself.
function useHostPlayback(opts: {
  tracks: Track[]
  sync: SyncMessage | null
  sendControl: (msg: ControlMessage) => boolean
  serverNow: () => number
  now: number
}) {
  const { tracks, sync, sendControl, serverNow, now } = opts
  const { player, deviceId, state, error } = useSpotifyPlayer()
  const [tunedIn, setTunedIn] = useState(false)
  const [syncError, setSyncError] = useState<string | null>(null)
  const [dragPosition, setDragPosition] = useState<number | null>(null)
  // A jump the host just made. The server's confirmation takes a moment (longer through a tunnel),
  // so until it arrives the bar shows where you jumped to instead of snapping back.
  const [pendingSeek, setPendingSeek] = useState<{ positionMs: number; at: number; basedOn?: number } | null>(null)

  useSyncedPlayback({ player, deviceId, sync, serverNow, enabled: tunedIn, onError: setSyncError })

  const index = sync?.trackUri ? tracks.findIndex((t) => t.uri === sync.trackUri) : -1
  const current = index >= 0 ? tracks[index] : null
  const next = index >= 0 ? tracks[index + 1] : undefined
  const prev = index > 0 ? tracks[index - 1] : undefined
  const spotifyTrack = state?.track_window.current_track
  const duration = current?.durationMs ?? state?.duration ?? 0
  const waitingForServer = !!pendingSeek && sync?.serverTimeMs === pendingSeek.basedOn && now - pendingSeek.at < 3000
  const livePosition = waitingForServer
    ? pendingSeek.positionMs + (sync?.playing ? Math.max(0, now - pendingSeek.at) : 0)
    : sync
      ? expectedPosition(sync, now)
      : 0
  const position = dragPosition ?? Math.min(livePosition, duration || Infinity)

  // Browsers block audio until you click something on the page. There's no "tune in" button
  // for the host: their first click anywhere on the page (or any playback control) turns it on.
  function tuneIn() {
    player?.activateElement()
    setTunedIn(true)
    setSyncError(null)
  }
  const tuneInRef = useRef(tuneIn)
  useEffect(() => {
    tuneInRef.current = tuneIn
  })
  useEffect(() => {
    if (!deviceId || tunedIn) return
    const onFirstClick = () => tuneInRef.current()
    window.addEventListener('pointerdown', onFirstClick, { once: true })
    window.addEventListener('keydown', onFirstClick, { once: true })
    return () => {
      window.removeEventListener('pointerdown', onFirstClick)
      window.removeEventListener('keydown', onFirstClick)
    }
  }, [deviceId, tunedIn])

  function control(msg: ControlMessage) {
    if (!tunedIn) tuneIn()
    if (!sendControl(msg)) setSyncError('Not connected to the room yet. Try again in a second.')
  }

  const play = (t: Track) => control({ action: 'PLAY', trackUri: t.uri, positionMs: 0 })

  // Jump everyone to positionMs, and show it on the bar right away
  function seek(positionMs: number) {
    const target = Math.max(0, Math.round(positionMs))
    setPendingSeek({ positionMs: target, at: serverNow(), basedOn: sync?.serverTimeMs })
    control({ action: 'SEEK', positionMs: target })
  }

  function seekBy(deltaMs: number) {
    if (sync) seek(livePosition + deltaMs)
  }

  function commitSeek() {
    if (dragPosition === null) return
    seek(dragPosition)
    setDragPosition(null)
  }

  // Start the next setlist song when this one ends (or pause after the last one)
  const advanced = useRef<string | null>(null)
  useEffect(() => {
    if (!sync?.playing || !sync.trackUri || index < 0 || !duration) return
    const key = `${sync.trackUri}@${sync.serverTimeMs}`
    const remaining = duration - expectedPosition(sync, serverNow())
    const timer = setTimeout(() => {
      if (advanced.current === key) return
      advanced.current = key
      if (next) sendControl({ action: 'PLAY', trackUri: next.uri, positionMs: 0 })
      else sendControl({ action: 'PAUSE' })
    }, Math.max(0, remaining + 300))
    return () => clearTimeout(timer)
  }, [sync, index, duration, next, sendControl, serverNow])

  const messages = (
    <>
      {error && (
        <p className="host-error">
          Spotify player error: {error}{' '}
          {error.startsWith('Auth') && (
            <a href={`/api/auth/login?returnTo=${encodeURIComponent(window.location.pathname)}`}>log in again</a>
          )}
        </p>
      )}
      {!error && !deviceId && <p className="party-note">connecting to spotify…</p>}
      {syncError && <p className="host-error">{syncError}</p>}
    </>
  )

  return {
    index,
    current,
    next,
    prev,
    name: current?.name ?? (sync?.trackUri ? spotifyTrack?.name : undefined),
    art: spotifyTrack?.album.images[0]?.url ?? null,
    duration,
    position,
    progress: duration ? Math.min(100, (position / duration) * 100) : 0,
    setDragPosition,
    commitSeek,
    control,
    play,
    seekBy,
    messages,
  }
}

// ---- The host's stage: live video, plus the mic for jumping in with commentary ----

function HostStage({ roomId, profile }: { roomId: string; profile: SpotifyProfile }) {
  const live = useLiveRoom(roomId)
  const { status, error, micOn, camOn } = live
  const [micLatched, setMicLatched] = useState(false) // "keep mic on" vs. hold-to-talk
  const holding = useRef(false)
  const avatar = profile.images?.[0]?.url
  const myVideo = live.tiles.videos.find((t) => t.isLocal && !t.muted)
  const ready = status === 'connected'

  // Hold to talk: mic on while the button is held, off when you let go (unless "keep mic on")
  function startTalking() {
    if (!ready || holding.current) return
    holding.current = true
    if (!micOn) live.setMic(true)
  }
  function stopTalking() {
    if (!holding.current) return
    holding.current = false
    if (!micLatched) live.setMic(false)
  }

  function toggleLatch() {
    const next = !micLatched
    setMicLatched(next)
    live.setMic(next)
  }

  const title = camOn && micOn ? 'LIVE — VIDEO + MIC' : camOn ? 'LIVE — VIDEO' : micOn ? 'YOU’RE TALKING' : 'OFF AIR'

  return (
    <section className={camOn || micOn ? 'party-stage is-live' : 'party-stage'}>
      <div className="party-stage-head">
        <span className="party-stage-dot" aria-hidden="true" />
        <h2>{title}</h2>
      </div>

      <div className="party-stage-body">
        <div className="party-stage-video">
          {myVideo ? (
            <LiveVideo tile={myVideo} />
          ) : (
            <div className="party-stage-off">
              <div className={micOn ? 'party-stage-avatar is-talking' : 'party-stage-avatar'}>
                {avatar && <img src={avatar} alt="" />}
              </div>
              <span>{micOn ? 'audio only' : 'camera off'}</span>
            </div>
          )}
          {camOn && <span className="party-stage-badge">● live</span>}
        </div>

        <div className="party-stage-controls">
          {status === 'unavailable' ? (
            <p className="party-note">
              live video and voice aren’t set up on this server yet. add your LiveKit details (LIVEKIT_URL) to the
              backend to turn them on.
            </p>
          ) : (
            <>
              <button className="party-stage-btn" onClick={() => live.setCam(!camOn)} disabled={!ready}>
                {camOn ? '■ stop video' : '● start video'}
              </button>

              <button
                className={micOn && !micLatched ? 'party-stage-talk is-held' : 'party-stage-talk'}
                disabled={!ready || micLatched}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId)
                  startTalking()
                }}
                onPointerUp={stopTalking}
                onPointerCancel={stopTalking}
                onKeyDown={(e) => {
                  if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
                    e.preventDefault()
                    startTalking()
                  }
                }}
                onKeyUp={(e) => {
                  if (e.key === ' ' || e.key === 'Enter') stopTalking()
                }}
                onBlur={stopTalking}
              >
                {micLatched ? 'mic is on' : micOn ? 'talking… let go to stop' : '🎙 hold to talk'}
              </button>

              <label className="party-stage-latch">
                <input type="checkbox" checked={micLatched} onChange={toggleLatch} disabled={!ready} />
                keep mic on
              </label>

              <p className="party-stage-meta">
                <span className="party-wave" aria-hidden="true">
                  {[0.4, 0.8, 0.5, 1, 0.6, 0.9, 0.45].map((h, i) => (
                    <i key={i} style={{ height: `${h * 100}%`, animationDelay: `${i * 0.11}s` }} />
                  ))}
                </span>
                {micOn ? 'listeners hear you over the music' : 'jump in anytime to add commentary'}
              </p>
              {status === 'connecting' && <p className="party-note">connecting to live video…</p>}
              {error && <p className="host-error">{error}</p>}
              <p className="party-note">wear headphones, or your mic will pick up the music and everyone hears it twice.</p>
            </>
          )}
        </div>
      </div>
    </section>
  )
}

// ---- "End the party?" with an optional goodbye note for everyone's recap ----

function EndPartyDialog({ onCancel, onEnd }: { onCancel: () => void; onEnd: (note?: string) => void }) {
  const [note, setNote] = useState('')
  const [ending, setEnding] = useState(false)

  // Escape closes it
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCancel()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])

  return (
    <div className="party-dialog-backdrop" onClick={onCancel}>
      <div className="party-dialog" role="dialog" aria-modal="true" aria-labelledby="end-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="end-title">END THE PARTY?</h2>
        <p className="party-note">the music stops for everyone and they’ll see the recap.</p>
        <label className="host-label" htmlFor="end-note">
          leave a goodbye note (optional)
        </label>
        <textarea
          id="end-note"
          className="host-input host-textarea"
          value={note}
          maxLength={280}
          onChange={(e) => setNote(e.target.value)}
          placeholder="you made this feel like my living room. see you at the next one."
          autoFocus
        />
        <div className="party-dialog-buttons">
          <button className="recap-outline" onClick={onCancel}>
            keep partying
          </button>
          <button
            className="party-dialog-end"
            disabled={ending}
            onClick={() => {
              setEnding(true)
              onEnd(note.trim() || undefined)
            }}
          >
            {ending ? 'ending…' : 'end party for everyone'}
          </button>
        </div>
      </div>
    </div>
  )
}
