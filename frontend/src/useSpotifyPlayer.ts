import { useEffect, useState } from 'react'
import { fetchAccessToken, NotLoggedInError } from './api'

// Load Spotify's script only once, even if this hook runs more than once.
let sdkReady: Promise<void> | null = null
function loadSpotifySdk(): Promise<void> {
  if (!sdkReady) {
    sdkReady = new Promise((resolve) => {
      window.onSpotifyWebPlaybackSDKReady = () => resolve()
      const script = document.createElement('script')
      script.src = 'https://sdk.scdn.co/spotify-player.js'
      script.async = true
      document.body.appendChild(script)
    })
  }
  return sdkReady
}

export function useSpotifyPlayer() {
  const [player, setPlayer] = useState<Spotify.Player | null>(null)
  const [deviceId, setDeviceId] = useState<string | null>(null)
  const [state, setState] = useState<Spotify.PlaybackState | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    let created: Spotify.Player | null = null

    loadSpotifySdk().then(() => {
      if (cancelled) return

      created = new window.Spotify.Player({
        name: 'Listening Party',
        volume: 0.5,
        // The SDK calls this whenever it needs a token; you get one from your backend.
        getOAuthToken: (callback) => {
          fetchAccessToken()
            .then(callback)
            .catch((e) => setError(e instanceof NotLoggedInError ? `Auth: ${e.message}` : String(e)))
        },
      })

      created.addListener('ready', ({ device_id }) => setDeviceId(device_id))
      created.addListener('not_ready', () => setDeviceId(null))
      created.addListener('player_state_changed', (s) => setState(s))

      created.addListener('initialization_error', ({ message }) => setError(`Init: ${message}`))
      created.addListener('authentication_error', ({ message }) => setError(`Auth: ${message}`))
      created.addListener('account_error', ({ message }) => setError(`Account (Premium needed?): ${message}`))
      created.addListener('playback_error', ({ message }) => setError(`Playback: ${message}`))

      created.connect()
      setPlayer(created)
    })

    // Cleanup: runs when the component goes away; disconnect so you don't leave ghost devices.
    return () => {
      cancelled = true
      created?.disconnect()
    }
  }, [])

  // The SDK only reports state when something changes, so check the position
  // every second to keep the progress bar moving while a song plays.
  useEffect(() => {
    if (!player) return
    const id = setInterval(async () => {
      const s = await player.getCurrentState()
      if (s) setState(s)
    }, 1000)
    return () => clearInterval(id)
  }, [player])

  return { player, deviceId, state, error }
}
