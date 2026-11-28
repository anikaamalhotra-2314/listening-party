import { useEffect, useRef } from 'react'
import type { Tile } from './useLiveRoom'

// Just the picture from one video track, for pages that draw their own frame around it
export function LiveVideo({ tile, className }: { tile: Tile; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    tile.track.attach(el)
    return () => {
      tile.track.detach(el)
    }
  }, [tile.track])
  return (
    <video
      ref={ref}
      className={className}
      autoPlay
      playsInline
      muted={tile.isLocal}
      style={tile.isLocal ? { transform: 'scaleX(-1)' } : undefined} // mirror your own preview
    />
  )
}

// Plays one remote audio track (the host's voice)
export function AudioTrack({ tile }: { tile: Tile }) {
  const ref = useRef<HTMLAudioElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    tile.track.attach(el)
    return () => {
      tile.track.detach(el)
    }
  }, [tile.track])
  return <audio ref={ref} autoPlay />
}
