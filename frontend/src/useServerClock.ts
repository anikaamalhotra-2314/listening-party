import { useCallback, useEffect, useState } from 'react'
import { fetchServerTime } from './api'

const SAMPLES = 5

// Everyone's computer clock is a little off, sometimes by seconds. Sync messages say
// "position Y as of *server* time Z", so each browser needs to know how far its clock
// is from the server's. This is a mini version of how NTP does it:
//   ask the server the time, and assume the answer was true halfway through the round trip.
// Take a few samples and trust the one with the quickest round trip (the least network noise).
async function measureOffset(): Promise<number> {
  let best = { rtt: Infinity, offset: 0 }
  for (let i = 0; i < SAMPLES; i++) {
    const sentAt = Date.now()
    const serverTime = await fetchServerTime()
    const receivedAt = Date.now()
    const rtt = receivedAt - sentAt
    if (rtt < best.rtt) best = { rtt, offset: serverTime - (sentAt + rtt / 2) }
  }
  return best.offset
}

// Returns serverNow(): the current time on the server's clock, in epoch ms.
export function useServerClock() {
  const [offset, setOffset] = useState(0)

  useEffect(() => {
    measureOffset().then(setOffset).catch((e) => console.error('Clock sync failed', e))
  }, [])

  return useCallback(() => Date.now() + offset, [offset])
}
