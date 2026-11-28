// the parts of Spotify's /me response that you use. Spotify sends more
// than one fields... we want TS to ignore the rest
export type SpotifyProfile = {
    id: string
    display_name: string 
    product: string // meaning "premium" or "free"
    images?: { url: string }[] // profile pictures, biggest first (may be empty)
    external_urls?: { spotify?: string } // link to this profile on open.spotify.com
}

// function that returns the logged-in user's profile or null if not logged in 
export async function fetchProfile(): Promise<SpotifyProfile | null> {
    const res = await fetch('/api/auth/me'); 
    if (res.status === 401) return null; 
    if (!res.ok) throw new Error (`/api/auth/me failed: ${res.status}`);
    return res.json();
}

// function that gets a valid access token from the backend, 
// which refreshed it if needed 
// Thrown when the backend says you're logged out (e.g. Spotify revoked the refresh token)
export class NotLoggedInError extends Error {}

export async function fetchAccessToken(): Promise<string> {
    const res = await fetch('/api/auth/token')
    if (res.status === 401) throw new NotLoggedInError('Your Spotify login expired. Please log in again.')
    if (!res.ok) throw new Error(`/api/auth/token failed: ${res.status}`)
    const body: { accessToken: string } = await res.json()
    return body.accessToken
}

export async function logout(): Promise<void> {
  await fetch('/api/auth/logout', { method: 'POST' })
}

// ---- Rooms ----

export type Participant = {
  id: string
  roomId: string
  spotifyUserId: string
  displayName: string
  role: 'HOST' | 'LISTENER'
}

// One song in a room's tracklist (just enough to show it without asking Spotify)
export type Track = {
  uri: string
  name: string
  artists: string
  albumArtUrl: string | null
  durationMs: number
}

// What listeners can do in chat (the host can always type unless it's OFF)
export type ChatMode = 'OPEN' | 'REACTIONS' | 'QA' | 'OFF'
export const CHAT_MODE_LABELS: Record<ChatMode, string> = {
  OPEN: 'open chat',
  REACTIONS: 'reactions only',
  QA: 'q&a only',
  OFF: 'chat off',
}
// The emoji listeners can send in "reactions only" rooms. Keep in sync with ChatService.REACTIONS.
export const REACTIONS = ['❤️', '✨', '😊', '🔥', '😭', '🙌', '👏', '😍', '💀', '🎶']

export type Room = {
  id: string
  hostId: string
  name: string | null
  description: string | null
  startsAt: string | null // ISO time; null means "start now"
  tracks: Track[]
  hasCover: boolean
  capacity: number // most listeners allowed; 0 means no limit
  chatMode: ChatMode
  hideTracklist: boolean // listeners get no songs from the server until the party ends
  openedAt: string | null // when the host let everyone in from the waiting room
  firstPlayedAt: string | null // when the host first pressed play
  endedAt: string | null
  closingNote: string | null // the host's goodbye message
}

// What anyone with the invite link can see (logged in or not): for the invite page and the recap.
// yourRole is null unless you're logged in and already in the room.
export type RoomPreview = {
  id: string
  name: string | null
  description: string | null
  hostName: string
  startsAt: string | null
  hasCover: boolean
  tracks: Track[] // empty while the host keeps the tracklist hidden
  tracklistHidden: boolean
  trackCount: number // known even when the list is hidden
  totalDurationMs: number
  capacity: number
  listenerCount: number
  chatMode: ChatMode
  openedAt: string | null
  firstPlayedAt: string | null
  endedAt: string | null
  closingNote: string | null
  yourRole: 'HOST' | 'LISTENER' | null
}

export async function getRoomPreview(roomId: string): Promise<RoomPreview> {
  const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/preview`)
  if (res.status === 404) {
    // A missing room says "Room not found". Any other 404 means the backend doesn't have this
    // endpoint, which happens when it's still running older code and needs a restart.
    const body = await res.json().catch(() => null)
    if (body?.message === 'Room not found') throw new RoomNotFoundError()
    throw new Error('The server is running an older version of the app. Restart the backend and try again.')
  }
  if (!res.ok) throw new Error(`Loading the party failed: ${res.status}`)
  return res.json()
}

// What the host fills in on the create screen. coverImage is a data URL, or null for the default cover.
export type CreateRoomInput = {
  name: string
  description: string
  startsAt: string | null
  coverImage: string | null
  tracks: Track[]
  capacity: number
  chatMode: ChatMode
  hideTracklist: boolean
}

export const coverUrl = (roomId: string) => `/api/rooms/${encodeURIComponent(roomId)}/cover`

export type RoomDetails = {
  room: Room
  participants: Participant[]
}

// Thrown when the backend says the room doesn't exist, so the UI can say so nicely
export class RoomNotFoundError extends Error {}
// Thrown when the room exists but its party is over
export class RoomEndedError extends Error {}
// Thrown when the room already has as many listeners as the host allowed
export class RoomFullError extends Error {}

export async function createRoom(input: CreateRoomInput): Promise<Room> {
  const res = await fetch('/api/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  if (!res.ok) {
    // The server explains what's wrong (e.g. "Give your room a name") in `message`
    const body = await res.json().catch(() => null)
    throw new Error(body?.message ?? `Creating a room failed: ${res.status}`)
  }
  const body: { room: Room } = await res.json()
  return body.room
}

// React's StrictMode runs effects twice in development. Remembering the
// in-flight request means both runs share one join instead of racing.
const pendingJoins = new Map<string, Promise<Participant>>()

export function joinRoom(roomId: string): Promise<Participant> {
  let pending = pendingJoins.get(roomId)
  if (!pending) {
    pending = (async () => {
      const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/join`, { method: 'POST' })
      if (res.status === 404) throw new RoomNotFoundError()
      if (res.status === 410) throw new RoomEndedError()
      if (res.status === 409) throw new RoomFullError()
      if (!res.ok) throw new Error(`Joining the room failed: ${res.status}`)
      return res.json()
    })()
    pendingJoins.set(roomId, pending)
    pending.finally(() => pendingJoins.delete(roomId)).catch(() => {})
  }
  return pending
}

// Host only: replace the room's setlist (add, remove or reorder songs during the party)
export async function updateTracks(roomId: string, tracks: Track[]): Promise<Track[]> {
  const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/tracks`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(tracks),
  })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw new Error(body?.message ?? `Saving the setlist failed: ${res.status}`)
  }
  return res.json()
}

export async function getRoom(roomId: string): Promise<RoomDetails> {
  const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}`)
  if (res.status === 404) throw new RoomNotFoundError()
  if (!res.ok) throw new Error(`Loading the room failed: ${res.status}`)
  return res.json()
}


// ---- Real-time messages (WebSocket) ----

// Server → everyone. If playing, the track should be at
// positionMs + (serverNow - serverTimeMs) right now.
export type SyncMessage = {
  trackUri: string | null
  positionMs: number
  playing: boolean
  serverTimeMs: number
}

// Host → server
export type ControlMessage =
  | { action: 'PLAY'; trackUri?: string; positionMs?: number }
  | { action: 'PAUSE' }
  | { action: 'SEEK'; positionMs: number }

export type ChatMessage = {
  id: string
  roomId: string
  spotifyUserId: string
  senderName: string
  text: string
  sentAtMs: number
  // MESSAGE: normal chat · REACTION: one emoji · QUESTION: a listener's Q&A question (host + asker only)
  // ANSWER: the host's reply, with a copy of the question in replyTo*
  kind: 'MESSAGE' | 'REACTION' | 'QUESTION' | 'ANSWER'
  answered: boolean
  replyToId: string | null
  replyToText: string | null
  replyToName: string | null
  replyToSpotifyUserId: string | null // who asked the question being answered
}

// Sends a chat message. Returns the saved message, or throws with the server's reason (e.g. "Chat is off").
export async function sendChatMessage(roomId: string, text: string, replyToId?: string): Promise<ChatMessage> {
  const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, replyToId: replyToId ?? null }),
  })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw new Error(body?.message ?? `Sending failed: ${res.status}`)
  }
  return res.json()
}

export async function fetchChatHistory(roomId: string): Promise<ChatMessage[]> {
  const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/messages`)
  if (!res.ok) throw new Error(`Loading chat failed: ${res.status}`)
  return res.json()
}

export async function fetchServerTime(): Promise<number> {
  const res = await fetch('/api/time', { cache: 'no-store' })
  const body: { serverTimeMs: number } = await res.json()
  return body.serverTimeMs
}

// Server → everyone: room-level news
export type RoomStatusMessage = {
  hostAway: boolean // host disconnected; playback is paused until they're back
  ended: boolean
  opened: boolean // the host opened the room: the waiting room lets everyone in
}

// Host only: hide or show the tracklist to listeners
export async function setTracklistHidden(roomId: string, hidden: boolean): Promise<void> {
  const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/tracklist-hidden`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hidden }),
  })
  if (!res.ok) throw new Error(`Changing the tracklist failed: ${res.status}`)
}

// Host only: open the room at showtime (no music needed), moving everyone out of the waiting room
export async function openRoom(roomId: string): Promise<void> {
  const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/open`, { method: 'POST' })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw new Error(body?.message ?? `Opening the room failed: ${res.status}`)
  }
}

// Ends the party for everyone. The optional note shows on everyone's recap screen.
export async function endRoom(roomId: string, note?: string): Promise<void> {
  const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/end`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ note: note ?? null }),
  })
  if (!res.ok) throw new Error(`Ending the party failed: ${res.status}`)
}

// ---- Live video/voice (LiveKit) ----

export type LiveKitJoinInfo = { url: string; token: string; canPublish: boolean }

// null when the server has no LiveKit configured, so the room works without it
export async function fetchLiveKitJoin(roomId: string): Promise<LiveKitJoinInfo | null> {
  const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/livekit`)
  if (res.status === 503) return null
  if (!res.ok) throw new Error(`Getting a LiveKit token failed: ${res.status}`)
  return res.json()
}


// ---- Spotify search ----

type SpotifySearchResponse = {
  tracks: {
    items: {
      uri: string
      name: string
      duration_ms: number
      artists: { name: string }[]
      album: { images: { url: string; width: number }[] }
    }[]
  }
}

// Asks Spotify for songs matching `query`, using this user's own login
export async function searchTracks(query: string, signal?: AbortSignal): Promise<Track[]> {
  const token = await fetchAccessToken()
  const params = new URLSearchParams({ q: query, type: 'track', limit: '8' })
  const res = await fetch(`https://api.spotify.com/v1/search?${params}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal,
  })
  if (!res.ok) throw new Error(`Spotify search failed: ${res.status}`)
  const body: SpotifySearchResponse = await res.json()
  return body.tracks.items.map((t) => {
    // Album art comes biggest first; the smallest one that's at least 64px is plenty for a list
    const images = [...t.album.images].sort((a, b) => a.width - b.width)
    const art = images.find((i) => i.width >= 64) ?? images[images.length - 1]
    return {
      uri: t.uri,
      name: t.name,
      artists: t.artists.map((a) => a.name).join(', '),
      albumArtUrl: art?.url ?? null,
      durationMs: t.duration_ms,
    }
  })
}

// Shows milliseconds as m:ss
export function formatDuration(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000)
  return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, '0')}`
}

// "starts now", or a friendly date like "starts Sat, Dec 6, 8:00 PM"
export function startsLabel(startsAt: string | null): string {
  if (!startsAt) return 'starts now'
  const when = new Date(startsAt).toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
  return `starts ${when}`
}

// A countdown like "02:14:08", "04:59", or "2d 04:12:08" for far-off parties
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const days = Math.floor(total / 86400)
  const h = Math.floor((total % 86400) / 3600)
  const m = Math.floor((total % 3600) / 60)
  const sec = total % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  const clock = h > 0 || days > 0 ? `${pad(h)}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`
  return days > 0 ? `${days}d ${clock}` : clock
}

// How long something lasted, like "13:31" or "1:02:45"
export function formatLength(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const sec = String(total % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}

// A Spotify track URI → its page on open.spotify.com
export const spotifyTrackUrl = (uri: string) => `https://open.spotify.com/track/${uri.split(':').pop()}`
