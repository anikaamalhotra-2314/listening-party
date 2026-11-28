import { useState } from 'react'
import type { SpotifyProfile } from './api'
import HostHeader from './HostHeader'
import './HostHome.css'
import './HostRoom.css'

// Accepts a full room link (https://…/room/abc123) or just the code (abc123)
function toRoomId(input: string): string | null {
  const trimmed = input.trim()
  const fromLink = trimmed.match(/\/room\/([A-Za-z0-9]+)/)
  if (fromLink) return fromLink[1]
  return /^[A-Za-z0-9]+$/.test(trimmed) ? trimmed : null
}

type Props = {
  navigate: (path: string) => void
  profile: SpotifyProfile
  onLogout: () => void
}

// The listener's starting screen: paste the invite link (or code) to join a party
export default function ListenerHome({ navigate, profile, onLogout }: Props) {
  const [joinInput, setJoinInput] = useState('')
  const [error, setError] = useState<string | null>(null)

  function handleJoin(e: React.FormEvent) {
    e.preventDefault()
    const roomId = toRoomId(joinInput)
    if (!roomId) return setError('that doesn’t look like a room link or code.')
    navigate(`/room/${roomId}`)
  }

  return (
    <div className="party join-page">
      {/* Same header as the create page: back arrow, big title, LOG OUT, profile circles */}
      <HostHeader title="JOIN A LISTENING PARTY" profile={profile} onLogout={onLogout} onBack={() => navigate('/')} />

      <main className="party-center">
        <form className="join-form" onSubmit={handleJoin}>
          <label className="host-label" htmlFor="join-input">
            room link or code
          </label>
          <div className="join-row">
            <input
              id="join-input"
              className="host-input join-input"
              value={joinInput}
              onChange={(e) => {
                setJoinInput(e.target.value)
                setError(null)
              }}
              placeholder="e.g. https://…/room/abc123"
              autoFocus
              autoComplete="off"
              spellCheck={false}
            />
            <button type="submit" className="party-cta" disabled={!joinInput.trim()}>
              join →
            </button>
          </div>
          {error && <p className="host-error">{error}</p>}
        </form>

        <button className="party-edit-link" onClick={() => navigate('/host')}>
          hosting instead? create a party →
        </button>
      </main>
    </div>
  )
}
