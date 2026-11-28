import { useEffect, useState } from 'react'
import { fetchProfile, logout, type SpotifyProfile } from './api'
import Home from './Home'
import HostHome from './HostHome'
import ListenerHome from './ListenerHome'
import LoginPrompt from './LoginPrompt'
import RoomPage from './RoomPage'

export default function App() {
  const [profile, setProfile] = useState<SpotifyProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [path, setPath] = useState(window.location.pathname)

  // Tiny router: keep `path` in sync with the browser's back/forward buttons
  useEffect(() => {
    const onPopState = () => setPath(window.location.pathname)
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  function navigate(to: string) {
    window.history.pushState(null, '', to)
    setPath(to)
  }

  const roomId = path.match(/^\/room\/([A-Za-z0-9]+)\/?$/)?.[1]

  // Runs once when the page loads: ask the backend who you are
  useEffect(() => {
    fetchProfile()
      .then(setProfile)
      .catch((err) => console.error(err))
      .finally(() => setLoading(false))
  }, [])

  async function handleLogout() {
    await logout()
    setProfile(null)
  }

  // Spotify login, then back to `to` afterwards (e.g. /host or a room)
  const loginUrl = (to: string) => `/api/auth/login?returnTo=${encodeURIComponent(to)}`

  // Used by the home page: logged in → go straight there; logged out → Spotify login first
  function goOrLogIn(to: string) {
    if (profile) navigate(to)
    else window.location.href = loginUrl(to)
  }

  if (loading) return <p>Loading…</p>

  // The home screen is for everyone, logged in or not, and fills the whole window
  if (!roomId && path !== '/host' && path !== '/join') {
    return <Home navigate={goOrLogIn} />
  }

  // The host's create screen is full-window too, with its own header and log out button
  if (profile && path === '/host') {
    return <HostHome navigate={navigate} profile={profile} onLogout={handleLogout} />
  }

  // The listener's "paste your invite link" screen
  if (profile && path === '/join') {
    return <ListenerHome navigate={navigate} profile={profile} onLogout={handleLogout} />
  }

  // Party links draw their own pages, logged in or not (the invite page asks logged-out people to log in)
  if (roomId) {
    return <RoomPage roomId={roomId} navigate={navigate} profile={profile} onLogout={handleLogout} />
  }

  // Someone opened /host or /join directly without being logged in.
  // returnTo brings them back to this exact page (e.g. the room) after Spotify login.
  return <LoginPrompt invited={false} loginUrl={loginUrl(path)} onHome={() => navigate('/')} />
}
