import { useCallback, useEffect, useRef, useState } from 'react'
import {
  endRoom,
  fetchChatHistory,
  getRoom,
  getRoomPreview,
  joinRoom,
  RoomEndedError,
  RoomFullError,
  RoomNotFoundError,
  type ChatMessage,
  type Participant,
  type RoomDetails,
  type RoomPreview,
  type RoomStatusMessage,
  type SpotifyProfile,
  type SyncMessage,
  type Track,
} from './api'
import HostRoom from './HostRoom'
import InvitePage from './InvitePage'
import Recap from './Recap'
import ListenerRoom from './ListenerRoom'
import './HostHome.css'
import './HostRoom.css'
import { useRoomSocket } from './useRoomSocket'
import { useServerClock } from './useServerClock'

// How often to re-fetch the participant list (music, chat and status come over the WebSocket)
const REFRESH_MS = 3000

type Props = {
  roomId: string
  navigate: (path: string) => void
  profile: SpotifyProfile | null // null when logged out: they see the invite page, then log in
  onLogout: () => void
}

// A party link. Depending on where the party's at and who you are:
//   it's over            → the recap
//   you're not in it yet → the invite page ("join the party →")
//   you're in            → the party itself (host or listener view; scheduled parties
//                          open in a waiting room for listeners)
export default function RoomPage({ roomId, navigate, profile, onLogout }: Props) {
  const [preview, setPreview] = useState<RoomPreview | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [joinClicked, setJoinClicked] = useState(false)
  const [recapMessages, setRecapMessages] = useState<ChatMessage[]>([])
  // Coming back from Spotify login with ?join=1 means they already clicked "join the party"
  const [wantsJoin] = useState(() => new URLSearchParams(window.location.search).has('join'))

  const loadPreview = useCallback(() => {
    getRoomPreview(roomId)
      .then(setPreview)
      .catch((e) => (e instanceof RoomNotFoundError ? setNotFound(true) : setLoadError(String(e))))
  }, [roomId])

  useEffect(() => {
    loadPreview()
  }, [loadPreview])

  const ended = !!preview?.endedAt
  // A scheduled party the host hasn't started yet: skip the invite page and go straight to the
  // waiting room (no join button). It switches to the live party by itself when the host presses play.
  const notStartedYet = !!preview?.startsAt && !preview.openedAt && !preview.firstPlayedAt
  const inRoom =
    !!profile && !!preview && !ended && (joinClicked || wantsJoin || notStartedYet || preview.yourRole !== null)

  // Tidy the address bar once the ?join=1 has done its job
  useEffect(() => {
    if (inRoom && window.location.search) window.history.replaceState(null, '', window.location.pathname)
  }, [inRoom])

  // The recap shows your own stats, which come from the chat (only if you were in the room)
  useEffect(() => {
    if (!ended || !preview?.yourRole) return
    fetchChatHistory(roomId).then(setRecapMessages).catch(() => {})
  }, [ended, preview?.yourRole, roomId])

  if (notFound) return <PartyMessage title="NO PARTY HERE" text={`there’s no listening party with the code ${roomId}.`} navigate={navigate} />
  if (loadError) return <PartyMessage title="SOMETHING WENT WRONG" text={loadError} navigate={navigate} />
  if (!preview) return <PartyMessage title="LOADING…" text="finding the party." navigate={navigate} showHome={false} />

  if (ended) {
    return <Recap preview={preview} profile={profile} messages={recapMessages} navigate={navigate} onLogout={profile ? onLogout : undefined} />
  }

  if (!inRoom || !profile) {
    return (
      <InvitePage
        preview={preview}
        profile={profile}
        joining={false}
        onHome={() => navigate('/')}
        onLogout={profile ? onLogout : undefined}
        onJoin={() => {
          if (profile) setJoinClicked(true)
          else window.location.href = `/api/auth/login?returnTo=${encodeURIComponent(`/room/${roomId}?join=1`)}`
        }}
      />
    )
  }

  return (
    <InRoom
      roomId={roomId}
      navigate={navigate}
      profile={profile}
      onLogout={onLogout}
      onEnded={(messages) => {
        // Keep the chat we already have for the recap's stats, then load the ended party
        setRecapMessages(messages)
        loadPreview()
      }}
    />
  )
}

// A full-page message in the party style, with a way back home
function PartyMessage(props: { title: string; text: string; navigate: (path: string) => void; showHome?: boolean }) {
  return (
    <div className="party party-message">
      <h1>{props.title}</h1>
      <p>{props.text}</p>
      {props.showHome !== false && (
        <button className="party-cta" onClick={() => props.navigate('/')}>
          back home
        </button>
      )}
    </div>
  )
}

// The party itself, once you've joined: keeps the room, music, chat and status live.
// The host gets HostRoom; listeners get ListenerRoom.
function InRoom({
  roomId,
  navigate,
  profile,
  onLogout,
  onEnded,
}: {
  roomId: string
  navigate: (path: string) => void
  profile: SpotifyProfile
  onLogout: () => void
  onEnded: (messages: ChatMessage[]) => void
}) {
  const [me, setMe] = useState<Participant | null>(null)
  const [details, setDetails] = useState<RoomDetails | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sync, setSync] = useState<SyncMessage | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [status, setStatus] = useState<RoomStatusMessage>({ hostAway: false, ended: false, opened: false })
  const [joinedEndedRoom, setJoinedEndedRoom] = useState(false)
  const [full, setFull] = useState(false)

  const serverNow = useServerClock()

  // Add messages by id, so one that arrives both live and in the history isn't shown twice
  const addMessages = useCallback((incoming: ChatMessage[]) => {
    setMessages((prev) => {
      const seen = new Set(prev.map((m) => m.id))
      const merged = [...prev, ...incoming.filter((m) => !seen.has(m.id))]
      return merged.sort((a, b) => a.sentAtMs - b.sentAtMs)
    })
  }, [])

  const { connected, sendControl } = useRoomSocket(roomId, !!me, me?.role === 'HOST', {
    onSync: setSync,
    onChat: (m) => addMessages([m]),
    onStatus: setStatus,
  })

  // Load chat history once you're in the room
  useEffect(() => {
    if (!me) return
    fetchChatHistory(roomId).then(addMessages).catch((e) => console.error(e))
  }, [me, roomId, addMessages])

  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setInterval> | undefined

    function handleError(e: unknown) {
      if (cancelled) return
      if (e instanceof RoomNotFoundError) setNotFound(true)
      else if (e instanceof RoomEndedError) setJoinedEndedRoom(true)
      else if (e instanceof RoomFullError) setFull(true)
      else setError(String(e))
    }

    async function refresh() {
      try {
        const d = await getRoom(roomId)
        if (!cancelled) setDetails(d)
      } catch (e) {
        handleError(e)
      }
    }

    // Join first (does nothing if you're already in), then keep the list fresh
    joinRoom(roomId)
      .then((p) => {
        if (cancelled) return
        setMe(p)
        refresh()
        timer = setInterval(refresh, REFRESH_MS)
      })
      .catch(handleError)

    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [roomId])

  // When the party ends (the host ended it, or it was already over), hand over to the recap
  const partyOver = joinedEndedRoom || status.ended
  const messagesRef = useRef(messages)
  useEffect(() => {
    messagesRef.current = messages
  })
  useEffect(() => {
    if (partyOver) onEnded(messagesRef.current)
  }, [partyOver, onEnded])

  const message = (title: string, text: string, showHome = true) => (
    <PartyMessage title={title} text={text} navigate={navigate} showHome={showHome} />
  )

  if (notFound) return message('NO PARTY HERE', `there’s no listening party with the code ${roomId}.`)
  if (full) return message('THIS PARTY IS FULL', 'the host set a limit on listeners, and every spot is taken.')
  if (partyOver) return message('THAT’S A WRAP', 'loading the recap…', false)
  if (error) return message('SOMETHING WENT WRONG', error)
  if (!me || !details) return message('JOINING…', 'getting you into the room.', false)

  const isHost = me.role === 'HOST'

  async function handleEnd(note?: string) {
    try {
      await endRoom(roomId, note)
    } catch (e) {
      setError(String(e))
    }
  }

  if (isHost) {
    return (
      <HostRoom
        roomId={roomId}
        details={details}
        me={me}
        profile={profile}
        sync={sync}
        sendControl={sendControl}
        serverNow={serverNow}
        connected={connected}
        messages={messages}
        onChatSent={(m) => addMessages([m])}
        onTracksChanged={(tracks: Track[]) =>
          setDetails((d) => (d ? { ...d, room: { ...d.room, tracks } } : d))
        }
        onTracklistHiddenChanged={(hideTracklist) =>
          setDetails((d) => (d ? { ...d, room: { ...d.room, hideTracklist } } : d))
        }
        onEnd={handleEnd}
        onLogout={onLogout}
        navigate={navigate}
      />
    )
  }

  return (
    <ListenerRoom
      roomId={roomId}
      details={details}
      me={me}
      profile={profile}
      sync={sync}
      serverNow={serverNow}
      connected={connected}
      status={status}
      messages={messages}
      onChatSent={(m) => addMessages([m])}
      onLogout={onLogout}
      navigate={navigate}
    />
  )
}
