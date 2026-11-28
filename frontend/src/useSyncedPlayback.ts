import { useEffect, useRef } from 'react'
import { fetchAccessToken, type SyncMessage } from './api'

// How far off (ms) we let the local player drift before seeking. Seeking isn't instant
// (Spotify has to buffer), so a too-small number makes it seek over and over.
const DRIFT_TOLERANCE_MS = 1000
// How often to re-check drift between sync messages
const CHECK_EVERY_MS = 2000
// After asking Spotify to start a song, give it this long to show up before asking again
const START_GRACE_MS = 5000

// Where the room's song should be right now, according to the latest sync message
export function expectedPosition(sync: SyncMessage, serverNow: number): number {
  return sync.playing ? sync.positionMs + (serverNow - sync.serverTimeMs) : sync.positionMs
}

// Spotify sometimes swaps a track for a regional copy with a different URI ("relinking");
// linked_from holds the URI that was asked for.
function isSameTrack(state: Spotify.PlaybackState | null, uri: string): boolean {
  const t = state?.track_window.current_track
  return !!t && (t.uri === uri || t.linked_from?.uri === uri)
}

async function startOnDevice(deviceId: string, uri: string, positionMs: number) {
  const token = await fetchAccessToken()
  const res = await fetch(`https://api.spotify.com/v1/me/player/play?device_id=${deviceId}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ uris: [uri], position_ms: Math.max(0, Math.round(positionMs)) }),
  })
  if (!res.ok) throw new Error(`Spotify said ${res.status}: ${await res.text()}`)
}

// Makes this tab's Spotify player follow the room. Runs when a sync message arrives,
// and every couple of seconds in between to catch drift.
export function useSyncedPlayback(opts: {
  player: Spotify.Player | null
  deviceId: string | null
  sync: SyncMessage | null
  serverNow: () => number
  enabled: boolean // false until the user clicks "Tune in" (browsers block audio before a click)
  onError: (message: string) => void
}) {
  const { player, deviceId, sync, serverNow, enabled, onError } = opts
  const busy = useRef(false) // don't start a correction while the last one is still going
  const lastStart = useRef<{ uri: string; at: number } | null>(null)
  const onErrorRef = useRef(onError)
  useEffect(() => {
    onErrorRef.current = onError
  })

  useEffect(() => {
    if (!player || !deviceId || !sync || !enabled) return
    const p = player
    const device = deviceId
    const s = sync

    async function reconcile() {
      if (busy.current || !s.trackUri) return
      busy.current = true
      try {
        const state = await p.getCurrentState()
        const target = expectedPosition(s, serverNow())

        if (!isSameTrack(state, s.trackUri)) {
          // Wrong (or no) song loaded. Only load it if the room is actually playing.
          if (s.playing) {
            const recent = lastStart.current
            if (recent?.uri === s.trackUri && Date.now() - recent.at < START_GRACE_MS) return
            lastStart.current = { uri: s.trackUri, at: Date.now() }
            await startOnDevice(device, s.trackUri, target)
          }
          else if (state && !state.paused) await p.pause()
          return
        }

        // Right song: fix play/pause, then fix position if it's drifted too far.
        // Skip position fixes past the end of the song, or we'd keep trying to seek beyond it.
        if (!state) return
        if (s.playing && state.paused) await p.resume()
        if (!s.playing && !state.paused) await p.pause()
        if (target < state.duration - DRIFT_TOLERANCE_MS && Math.abs(state.position - target) > DRIFT_TOLERANCE_MS) {
          await p.seek(Math.max(0, Math.round(target)))
        }
      } catch (e) {
        onErrorRef.current(String(e))
      } finally {
        busy.current = false
      }
    }

    reconcile()
    const id = setInterval(reconcile, CHECK_EVERY_MS)
    return () => clearInterval(id)
  }, [player, deviceId, sync, serverNow, enabled])
}
