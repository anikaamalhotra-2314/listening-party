import { useRef, useState } from 'react'
import {
  CHAT_MODE_LABELS,
  createRoom,
  formatDuration,
  startsLabel,
  type ChatMode,
  type SpotifyProfile,
  type Track,
} from './api'
import DefaultCover from './DefaultCover'
import HostHeader from './HostHeader'
import TrackSearch from './TrackSearch'
import { moveItem, trackKeys, useDragReorder } from './useDragReorder'
import './HostHome.css'

// Shrinks a picture to at most 800px and re-saves it as a JPEG, so covers stay small
function shrinkImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      URL.revokeObjectURL(url)
      const scale = Math.min(1, 800 / Math.max(img.width, img.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(img.width * scale)
      canvas.height = Math.round(img.height * scale)
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
      resolve(canvas.toDataURL('image/jpeg', 0.85))
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('That file isn’t an image we can read.'))
    }
    img.src = url
  })
}

// The smallest value a datetime-local input should allow: right now, in local time
function nowForDateInput(): string {
  const d = new Date()
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 16)
}

const MIN_CAPACITY = 1
const MAX_CAPACITY = 200
const CHAT_MODES: ChatMode[] = ['OPEN', 'REACTIONS', 'QA', 'OFF']
const CHAT_MODE_HINTS: Record<ChatMode, string> = {
  OPEN: 'everyone can chat freely',
  REACTIONS: 'listeners can only send emoji reactions, you can still type',
  QA: 'listeners send you questions privately, your answers are shown to everyone',
  OFF: 'no chat in this party',
}

type Props = {
  navigate: (path: string) => void
  profile: SpotifyProfile
  onLogout: () => void
}

// The host's "create a listening party" screen. Everything here is saved with the room.
export default function HostHome({ navigate, profile, onLogout }: Props) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [startLater, setStartLater] = useState(false)
  const [startsAtLocal, setStartsAtLocal] = useState('') // the date input's value, in local time
  const [cover, setCover] = useState<string | null>(null)
  const [tracks, setTracks] = useState<Track[]>([])
  const [capacity, setCapacity] = useState(50)
  const [chatMode, setChatMode] = useState<ChatMode>('OPEN')
  const [hideTracklist, setHideTracklist] = useState(false)
  const [openStep, setOpenStep] = useState<Step | null>(1) // only one step is unfolded at a time
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  const startsAt = startLater && startsAtLocal ? new Date(startsAtLocal).toISOString() : null

  async function handleCover(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = '' // lets you pick the same file again later
    if (!file) return
    try {
      setCover(await shrinkImage(file))
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  function addTrack(track: Track) {
    setTracks((prev) => [...prev, track])
  }

  const reorder = useDragReorder(tracks.length, (from, to) => setTracks((prev) => moveItem(prev, from, to)))
  const keys = trackKeys(tracks)

  function removeTrack(index: number) {
    setTracks((prev) => prev.filter((_, i) => i !== index))
  }

  async function handleCreate() {
    setError(null)
    // Unfold the step that needs fixing, so the host can see what's wrong
    if (!name.trim()) {
      setOpenStep(1)
      return setError('Give your room a name first.')
    }
    if (startLater && !startsAtLocal) {
      setOpenStep(1)
      return setError('Pick a date and time, or choose “start now”.')
    }
    setCreating(true)
    try {
      const room = await createRoom({ name, description, startsAt, coverImage: cover, tracks, capacity, chatMode, hideTracklist })
      navigate(`/room/${room.id}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setCreating(false)
    }
  }

  return (
    <div className="host">
      <HostHeader title="CREATE A LISTENING PARTY" profile={profile} onLogout={onLogout} onBack={() => navigate('/')} />

      {profile.product !== 'premium' && (
        <p className="host-warning">
          Playback needs Spotify Premium. This account is “{profile.product}”.
        </p>
      )}

      <div className="host-body">
        <div className="host-forms">
          {/* 01: room details */}
          <Panel step={1} title="ROOM DETAILS" openStep={openStep} onOpen={setOpenStep}>
            <div className="host-details">
              <div className="host-fields">
                <label className="host-label" htmlFor="room-name">room name</label>
                <input
                  id="room-name"
                  className="host-input"
                  value={name}
                  maxLength={80}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g, 'unreleased album party <3'"
                />

                <label className="host-label" htmlFor="room-desc">description</label>
                <textarea
                  id="room-desc"
                  className="host-input host-textarea"
                  value={description}
                  maxLength={500}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="what are we listening to?"
                />

                <span className="host-label">start time</span>
                <div className="host-start" role="radiogroup" aria-label="Start time">
                  <button
                    role="radio"
                    aria-checked={!startLater}
                    className={!startLater ? 'host-choice is-selected' : 'host-choice'}
                    onClick={() => setStartLater(false)}
                  >
                    {!startLater && '• '}start now
                  </button>
                  <button
                    role="radio"
                    aria-checked={startLater}
                    className={startLater ? 'host-choice is-selected' : 'host-choice'}
                    onClick={() => setStartLater(true)}
                  >
                    {startLater && '• '}choose a date/time
                  </button>
                  {startLater && (
                    <input
                      type="datetime-local"
                      className="host-input"
                      value={startsAtLocal}
                      min={nowForDateInput()}
                      onChange={(e) => setStartsAtLocal(e.target.value)}
                      aria-label="Start date and time"
                    />
                  )}
                </div>
              </div>

              <div className="host-cover-field">
                <span className="host-label">room cover</span>
                <div className="host-cover">
                  {cover ? <img src={cover} alt="Room cover" /> : <DefaultCover />}
                  <button
                    className="host-cover-edit"
                    onClick={() => fileInput.current?.click()}
                    aria-label="Change room cover"
                  >
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <path d="M4 20l1-4L16 5l3 3L8 19z" />
                    </svg>
                  </button>
                  {cover && (
                    <button className="host-cover-reset" onClick={() => setCover(null)}>
                      use default
                    </button>
                  )}
                  <input ref={fileInput} type="file" accept="image/*" hidden onChange={handleCover} />
                </div>
              </div>
            </div>
            <NextButton onClick={() => setOpenStep(2)} />
          </Panel>

          {/* 02: track list */}
          <Panel step={2} title="TRACK LIST" openStep={openStep} onOpen={setOpenStep}>
            <TrackSearch onAdd={addTrack} />

              {tracks.length === 0 ? (
                <div className="host-empty">
                  <svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">
                    <circle cx="32" cy="32" r="31" fill="none" stroke="#888" strokeDasharray="2 3" />
                    <circle cx="32" cy="32" r="5" fill="#d0472d" />
                  </svg>
                  <p>
                    no tracks yet.
                    <br />
                    add tracks to build a setlist to share with your listeners.
                  </p>
                </div>
              ) : (
                <ol className={reorder.dragging ? 'host-tracks is-sorting' : 'host-tracks'}>
                  {tracks.map((t, i) => (
                    <li key={keys[i]} ref={reorder.rowRef(i)} className={`host-track ${reorder.rowClass(i)}`}>
                      <button className="track-grip" {...reorder.handleProps(i, t.name)}>
                        ⋮⋮
                      </button>
                      <span className="host-track-num">{String(i + 1).padStart(2, '0')}</span>
                      {t.albumArtUrl ? <img src={t.albumArtUrl} alt="" /> : <span className="host-track-art" />}
                      <span className="host-track-text">
                        <span className="host-track-name">{t.name}</span>
                        <span className="host-track-artist">{t.artists}</span>
                      </span>
                      <span className="host-track-time">{formatDuration(t.durationMs)}</span>
                      <span className="host-track-actions">
                        <button onClick={() => removeTrack(i)} aria-label={`Remove ${t.name}`}>×</button>
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            <label className="host-hide-toggle">
              <input type="checkbox" checked={hideTracklist} onChange={(e) => setHideTracklist(e.target.checked)} />
              <span>
                hide the tracklist from listeners
                <small>they’ll see each song as it plays, and the full list when the party ends</small>
              </span>
            </label>
            <NextButton onClick={() => setOpenStep(3)} />
          </Panel>

          {/* 03: who can get in, and how they can talk */}
          <Panel step={3} title="ACCESS & CHAT" openStep={openStep} onOpen={setOpenStep}>
            <div className="host-access">
              <label className="host-label" htmlFor="room-capacity">capacity</label>
              <p className="host-hint">how many listeners can join? </p>
              <div className="host-capacity">
                {/* The label rides above the slider's thumb */}
                <span
                  className="host-capacity-value"
                  style={{ left: `${((capacity - MIN_CAPACITY) / (MAX_CAPACITY - MIN_CAPACITY)) * 100}%` }}
                >
                  {capacity} {capacity === 1 ? 'person' : 'people'}
                </span>
                <input
                  id="room-capacity"
                  type="range"
                  className="host-slider"
                  min={MIN_CAPACITY}
                  max={MAX_CAPACITY}
                  value={capacity}
                  onChange={(e) => setCapacity(Number(e.target.value))}
                  style={{ '--fill': `${((capacity - MIN_CAPACITY) / (MAX_CAPACITY - MIN_CAPACITY)) * 100}%` } as React.CSSProperties}
                  aria-valuetext={`${capacity} listeners`}
                />
              </div>

              <span className="host-label">chat</span>
              <div className="host-chat-modes" role="radiogroup" aria-label="Chat">
                {CHAT_MODES.map((mode) => (
                  <button
                    key={mode}
                    role="radio"
                    aria-checked={chatMode === mode}
                    className={chatMode === mode ? 'host-choice is-selected' : 'host-choice'}
                    onClick={() => setChatMode(mode)}
                  >
                    {chatMode === mode && '• '}
                    {CHAT_MODE_LABELS[mode]}
                  </button>
                ))}
              </div>
              <p className="host-hint">{CHAT_MODE_HINTS[chatMode]}</p>
            </div>
          </Panel>
        </div>

        {/* What listeners will see, updating as you type */}
        <aside className="host-preview-col">
          <h2 className="host-preview-title">LISTENERS VIEW</h2>
          <ListenerPreview
            name={name}
            description={description}
            startsAt={startsAt}
            cover={cover}
            tracks={tracks}
            hideTracklist={hideTracklist}
            capacity={capacity}
            chatMode={chatMode}
          />

          {error && <p className="host-error">{error}</p>}
          <button className="host-create" onClick={handleCreate} disabled={creating}>
            {creating ? 'creating…' : startLater ? 'schedule party →' : 'start party →'}
          </button>
        </aside>
      </div>
    </div>
  )
}

type Step = 1 | 2 | 3

// One numbered step. Folded, it's just its header with an "edit" link; unfolded, the same
// corner link says "collapse". Opening one step folds the others.
function Panel(props: {
  step: Step
  title: string
  openStep: Step | null
  onOpen: (step: Step | null) => void
  children: React.ReactNode
}) {
  const { step, title, openStep, onOpen, children } = props
  const open = openStep === step
  const contentId = `host-step-${step}`
  return (
    <section className={open ? 'host-panel is-open' : 'host-panel'}>
      <div className="host-panel-head">
        <span className="host-panel-num">{String(step).padStart(2, '0')}</span>
        <h2>{title}</h2>
        <button
          className="host-panel-toggle"
          onClick={() => onOpen(open ? null : step)}
          aria-expanded={open}
          aria-controls={contentId}
          aria-label={open ? `Collapse ${title.toLowerCase()}` : `Edit ${title.toLowerCase()}`}
        >
          {open ? 'collapse' : 'edit'}
        </button>
      </div>
      {open && (
        <div className="host-panel-content" id={contentId}>
          {children}
        </div>
      )}
    </section>
  )
}

function NextButton({ onClick }: { onClick: () => void }) {
  return (
    <div className="host-next">
      <button onClick={onClick}>next →</button>
    </div>
  )
}

// The card listeners will see: cover, name, when it starts, description and setlist
function ListenerPreview(props: {
  name: string
  description: string
  startsAt: string | null
  cover: string | null
  tracks: Track[]
  hideTracklist: boolean
  capacity: number
  chatMode: ChatMode
}) {
  const { name, description, startsAt, cover, tracks, hideTracklist, capacity, chatMode } = props
  return (
    <div className="host-preview">
      <div className="host-preview-cover">{cover ? <img src={cover} alt="" /> : <DefaultCover />}</div>
      <h3>{name.trim() || 'untitled party'}</h3>
      <p className="host-preview-meta">
        {startsLabel(startsAt)} • {tracks.length} {tracks.length === 1 ? 'track' : 'tracks'}
      </p>
      <p className="host-preview-meta">
        {capacity} spots • {CHAT_MODE_LABELS[chatMode]}
      </p>
      {description.trim() && <p className="host-preview-desc">{description}</p>}
      <hr />
      {hideTracklist ? (
        <p className="host-preview-meta">tracklist hidden · revealed when the party ends</p>
      ) : tracks.length === 0 ? (
        <p className="host-preview-meta">tracklist appears here as you add songs</p>
      ) : (
        <ol className="host-preview-tracks">
          {tracks.map((t, i) => (
            <li key={`${t.uri}-${i}`}>
              <span>{t.name}</span>
              <span className="host-preview-meta">{t.artists}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
