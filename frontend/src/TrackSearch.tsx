import { useEffect, useState } from 'react'
import { formatDuration, searchTracks, type Track } from './api'

// Search box: type a song, pick a result to add it to the list
export default function TrackSearch({ onAdd }: { onAdd: (t: Track) => void }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Track[]>([])
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Search shortly after you stop typing; a newer search cancels the older one
  useEffect(() => {
    const q = query.trim()
    if (!q) return // the results list is hidden while the box is empty
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setSearching(true)
      setError(null)
      try {
        setResults(await searchTracks(q, controller.signal))
      } catch (e) {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : String(e))
      } finally {
        if (!controller.signal.aborted) setSearching(false)
      }
    }, 300)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query])

  function pick(t: Track) {
    onAdd(t)
    setQuery('')
    setResults([])
  }

  return (
    <div className="host-search">
      <input
        className="host-input host-search-input"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && results[0]) pick(results[0])
          if (e.key === 'Escape') setQuery('')
        }}
        placeholder="add a song…"
        aria-label="Search Spotify for a song"
      />
      {query.trim() && (
        <ul className="host-results">
          {searching && results.length === 0 && <li className="host-results-note">searching…</li>}
          {error && <li className="host-results-note host-error">{error}</li>}
          {!searching && !error && results.length === 0 && <li className="host-results-note">no matches</li>}
          {results.map((t) => (
            <li key={t.uri}>
              <button onClick={() => pick(t)}>
                {t.albumArtUrl ? <img src={t.albumArtUrl} alt="" /> : <span className="host-track-art" />}
                <span className="host-track-text">
                  <span className="host-track-name">{t.name}</span>
                  <span className="host-track-artist">{t.artists}</span>
                </span>
                <span className="host-track-time">{formatDuration(t.durationMs)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
