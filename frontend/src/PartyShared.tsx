import { useEffect, useRef, useState } from 'react'
import { REACTIONS, sendChatMessage, type ChatMessage, type ChatMode, type SpotifyProfile } from './api'
import { hash, nameColor, openQuestions } from './partyUtils'

// Pieces shared by the host's party screen (HostRoom) and the listeners' (ListenerRoom)

// ---- Header: logo on the left; buttons, LOG OUT and your profile circles on the right ----

export function PartyHeader(props: {
  profile: SpotifyProfile | null // null when logged out: just the logo
  onHome: () => void
  onLogout?: () => void
  children?: React.ReactNode // extra buttons before LOG OUT (END PARTY, LEAVE, ...)
}) {
  const { profile } = props
  if (!profile) {
    return (
      <header className="party-header">
        <button className="party-logo" onClick={props.onHome} aria-label="Go to the home page">
          <span className="party-logo-mark" aria-hidden="true" />
          LISTENINGHOURS
        </button>
      </header>
    )
  }
  const avatar = profile.images?.[0]?.url
  return (
    <header className="party-header">
      <button className="party-logo" onClick={props.onHome} aria-label="Leave the party page">
        <span className="party-logo-mark" aria-hidden="true" />
        LISTENINGHOURS
      </button>
      <div className="party-account">
        {props.children}
        <button className="host-logout" onClick={props.onLogout}>
          LOG OUT
        </button>
        {/* Same profile picture + two circles as the create screen, linking to your Spotify profile */}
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

// ---- Reactions floating up over the album cover ----

const FLOAT_MS = 4000

export function FloatingReactions({ messages, now }: { messages: ChatMessage[]; now: number }) {
  const reactions = messages.filter((m) => m.kind === 'REACTION')
  const recent = reactions.filter((m) => now - m.sentAtMs < FLOAT_MS)
  const lastMinute = reactions.filter((m) => now - m.sentAtMs < 60_000).length
  return (
    <div className="party-reactions" aria-hidden="true">
      {recent.map((m) => (
        // Spread them across the cover, based on the message id so each stays put while it floats
        <span key={m.id} className="party-reaction" style={{ left: `${15 + (hash(m.id) % 70)}%` }}>
          {m.text}
        </span>
      ))}
      {lastMinute > 0 && <span className="party-reaction-count">+{lastMinute}</span>}
    </div>
  )
}

// ---- Chat sidebar ----
//
// What each person can do depends on the chat mode the host picked:
//   open chat       everyone types
//   reactions only  listeners pick emoji instead of typing; the host can still type
//   q&a only        listeners ask the host privately; the host answers for everyone to see
//   off             no chat

export type ChatTab = 'chat' | 'questions'

export function ChatSidebar(props: {
  roomId: string
  chatMode: ChatMode
  isHost: boolean
  hostName: string
  messages: ChatMessage[]
  mySpotifyUserId: string
  tab: ChatTab
  onTab: (tab: ChatTab) => void
  onSent: (m: ChatMessage) => void
  inputRef?: React.RefObject<HTMLInputElement | null> // lets the page focus the box (e.g. "ask the host")
  hostSpotifyUserId?: string // the host's messages get a box of their own
  chatLabel?: string // the first tab's name, e.g. "lobby chat" before the party starts
  top?: React.ReactNode // something above the tabs, e.g. the host's invite button
}) {
  const { roomId, chatMode, isHost, hostName, messages, mySpotifyUserId, tab, onTab, onSent } = props
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [answering, setAnswering] = useState<ChatMessage | null>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const feed = messages.filter((m) => m.kind !== 'QUESTION')
  const waiting = openQuestions(messages) // host: everyone's; listener: only their own (the server sends no others)
  const qa = chatMode === 'QA'
  const showingQuestions = qa && tab === 'questions'
  const listenerAsking = !isHost && qa
  const listenerReactionsOnly = !isHost && chatMode === 'REACTIONS'

  // Keep the newest message in view
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
  }, [feed.length, waiting.length, showingQuestions])

  async function send(text: string) {
    const trimmed = text.trim()
    if (!trimmed || sending) return
    setSending(true)
    setError(null)
    try {
      onSent(await sendChatMessage(roomId, trimmed, answering?.id))
      setDraft('')
      setAnswering(null)
      if (listenerAsking) onTab('questions') // show them their question, waiting for an answer
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSending(false)
    }
  }

  const who = (m: ChatMessage) => (m.spotifyUserId === mySpotifyUserId ? 'you' : m.senderName)
  const placeholder = answering ? 'type your answer…' : listenerAsking ? `ask ${hostName} a question…` : 'say something…'

  return (
    <aside className="party-chat">
      {props.top}
      <div className="party-tabs" role="tablist">
        <button role="tab" aria-selected={!showingQuestions} className={!showingQuestions ? 'is-active' : undefined} onClick={() => onTab('chat')}>
          {/* In Q&A rooms this tab holds answers, not open chat, so don't call it "chat" */}
          {qa ? 'q&a' : (props.chatLabel ?? 'chat')}
        </button>
        {qa && (
          <button role="tab" aria-selected={showingQuestions} className={showingQuestions ? 'is-active' : undefined} onClick={() => onTab('questions')}>
            {isHost ? 'questions' : 'my questions'} · {waiting.length}
          </button>
        )}
      </div>

      <div className="party-chat-list" ref={listRef}>
        {chatMode === 'OFF' ? (
          <p className="party-note">chat is off for this party.</p>
        ) : showingQuestions ? (
          waiting.length === 0 ? (
            <p className="party-note">
              {isHost
                ? 'no questions waiting. listeners’ questions land here, only you can see them.'
                : `questions you ask go privately to ${hostName}. their answers show up in the chat for everyone.`}
            </p>
          ) : (
            waiting.map((q) => (
              <div key={q.id} className="party-question">
                <p>
                  <b style={{ color: nameColor(q.spotifyUserId) }}>{who(q)}</b> {q.text}
                </p>
                {isHost ? (
                  <button
                    onClick={() => {
                      setAnswering(q)
                      onTab('chat')
                      props.inputRef?.current?.focus()
                    }}
                  >
                    answer →
                  </button>
                ) : (
                  <p className="party-note">waiting for {hostName}…</p>
                )}
              </div>
            ))
          )
        ) : (
          <>
            {feed.length === 0 && <p className="party-note">no messages yet.</p>}
            {feed.map((m) =>
              m.kind === 'ANSWER' ? (
                <div key={m.id} className="party-answer">
                  <p className="party-answer-q">
                    q from {m.replyToName}: “{m.replyToText}”
                  </p>
                  <p>
                    <b style={{ color: nameColor(m.spotifyUserId) }}>{who(m)}</b> {m.text}
                  </p>
                </div>
              ) : m.kind === 'MESSAGE' && m.spotifyUserId === props.hostSpotifyUserId ? (
                <div key={m.id} className="party-host-msg">
                  <p className="party-note">
                    {m.senderName} · host
                  </p>
                  <p>{m.text}</p>
                </div>
              ) : (
                <p key={m.id} className={m.kind === 'REACTION' ? 'party-msg is-reaction' : 'party-msg'}>
                  <b style={{ color: nameColor(m.spotifyUserId) }}>{who(m)}</b> {m.text}
                </p>
              ),
            )}
          </>
        )}
      </div>

      {chatMode !== 'OFF' &&
        (listenerReactionsOnly ? (
          // Reactions-only rooms: listeners pick an emoji instead of typing
          <div className="party-chat-form">
            <p className="party-note">reactions only</p>
            <div className="party-emoji-row">
              {REACTIONS.map((emoji) => (
                <button key={emoji} onClick={() => send(emoji)} disabled={sending} aria-label={`Send ${emoji}`}>
                  {emoji}
                </button>
              ))}
            </div>
            {error && <p className="host-error">{error}</p>}
          </div>
        ) : (
          <form
            className="party-chat-form"
            onSubmit={(e) => {
              e.preventDefault()
              send(draft)
            }}
          >
            {answering && (
              <p className="party-answering">
                answering {answering.senderName}: “{answering.text}”{' '}
                <button type="button" onClick={() => setAnswering(null)}>
                  cancel
                </button>
              </p>
            )}
            {error && <p className="host-error">{error}</p>}
            <input
              ref={props.inputRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={placeholder}
              maxLength={500}
              aria-label={answering ? 'Your answer' : listenerAsking ? `Ask ${hostName} a question` : 'Chat message'}
              disabled={sending}
            />
          </form>
        ))}
    </aside>
  )
}
