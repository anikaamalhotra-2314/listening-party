import { Room, RoomEvent, Track } from 'livekit-client'
import { useEffect, useState } from 'react'
import { fetchLiveKitJoin } from './api'

// One published track, ready to show (video) or play (audio)
export type Tile = { key: string; track: Track; name: string; isLocal: boolean; muted: boolean }

// Read every track in the LiveKit room, ours included. Re-run whenever something changes;
// rebuilding from scratch is simpler and less bug-prone than patching a list by hand.
function collectTiles(room: Room) {
  const videos: Tile[] = []
  const audios: Tile[] = []
  for (const p of [room.localParticipant, ...room.remoteParticipants.values()]) {
    const isLocal = p === room.localParticipant
    for (const pub of p.trackPublications.values()) {
      if (!pub.track) continue
      const tile = { key: `${p.identity}:${pub.trackSid}`, track: pub.track, name: p.name || p.identity, isLocal, muted: pub.isMuted }
      if (pub.kind === Track.Kind.Video) videos.push(tile)
      // Never play your own mic back to yourself
      else if (pub.kind === Track.Kind.Audio && !isLocal) audios.push(tile)
    }
  }
  return { videos, audios }
}

export type LiveStatus = 'connecting' | 'connected' | 'unavailable' | 'error'

// Connects to the room's LiveKit call (the host's camera + mic, live, on top of the synced music).
// The host publishes; listeners only subscribe (their LiveKit token doesn't allow publishing).
// Status is 'unavailable' when the server has no LiveKit set up; the rest of the room still works.
export function useLiveRoom(roomId: string) {
  const [room, setRoom] = useState<Room | null>(null)
  const [status, setStatus] = useState<LiveStatus>('connecting')
  const [error, setError] = useState<string | null>(null)
  const [tiles, setTiles] = useState<{ videos: Tile[]; audios: Tile[] }>({ videos: [], audios: [] })
  const [canPlayAudio, setCanPlayAudio] = useState(true)
  const [micOn, setMicOn] = useState(false)
  const [camOn, setCamOn] = useState(false)

  useEffect(() => {
    let cancelled = false
    const lk = new Room({ adaptiveStream: true, dynacast: true })

    const refresh = () => {
      if (cancelled) return
      setTiles(collectTiles(lk))
      setCanPlayAudio(lk.canPlaybackAudio)
      setMicOn(lk.localParticipant.isMicrophoneEnabled)
      setCamOn(lk.localParticipant.isCameraEnabled)
    }
    const events = [
      RoomEvent.TrackSubscribed,
      RoomEvent.TrackUnsubscribed,
      RoomEvent.TrackMuted,
      RoomEvent.TrackUnmuted,
      RoomEvent.LocalTrackPublished,
      RoomEvent.LocalTrackUnpublished,
      RoomEvent.ParticipantConnected,
      RoomEvent.ParticipantDisconnected,
      RoomEvent.AudioPlaybackStatusChanged,
      RoomEvent.Reconnected,
    ] as const
    for (const e of events) lk.on(e, refresh)
    lk.on(RoomEvent.Disconnected, () => !cancelled && setStatus('error'))

    fetchLiveKitJoin(roomId)
      .then(async (info) => {
        if (cancelled) return
        if (!info) return setStatus('unavailable')
        await lk.connect(info.url, info.token)
        if (cancelled) return lk.disconnect()
        setRoom(lk)
        setStatus('connected')
        refresh()
      })
      .catch((e) => {
        if (cancelled) return
        setStatus('error')
        setError(String(e))
      })

    return () => {
      cancelled = true
      lk.disconnect()
    }
  }, [roomId])

  // Turn the mic or camera on/off. Most failures are the browser's permission being denied.
  async function setDevice(kind: 'mic' | 'cam', on: boolean) {
    if (!room) return
    setError(null)
    try {
      if (kind === 'mic') await room.localParticipant.setMicrophoneEnabled(on)
      else await room.localParticipant.setCameraEnabled(on)
    } catch (e) {
      setError(String(e))
    }
  }

  return {
    room,
    status,
    error,
    tiles,
    canPlayAudio,
    micOn,
    camOn,
    setMic: (on: boolean) => setDevice('mic', on),
    setCam: (on: boolean) => setDevice('cam', on),
    startAudio: () => room?.startAudio(),
  }
}
