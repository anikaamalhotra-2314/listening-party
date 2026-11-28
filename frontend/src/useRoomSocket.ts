import { Client } from '@stomp/stompjs'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChatMessage, ControlMessage, RoomStatusMessage, SyncMessage } from './api'

type Handlers = {
  onSync: (msg: SyncMessage) => void
  onChat: (msg: ChatMessage) => void
  onStatus: (msg: RoomStatusMessage) => void
}

// One WebSocket connection per room page, speaking STOMP (a simple pub/sub protocol on top).
// `enabled` should be false until you've joined: the server refuses subscriptions from non-members.
// Hosts also hear listeners' Q&A questions, which the server only lets the host subscribe to.
// Chat is *sent* over HTTP (sendChatMessage in api.ts) so the sender hears back if it's refused.
export function useRoomSocket(roomId: string, enabled: boolean, isHost: boolean, handlers: Handlers) {
  const [connected, setConnected] = useState(false)
  const clientRef = useRef<Client | null>(null)

  // Keep the latest handlers in a ref so the connection doesn't restart every render
  const handlersRef = useRef(handlers)
  useEffect(() => {
    handlersRef.current = handlers
  })

  useEffect(() => {
    if (!enabled) return
    const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws'
    const client = new Client({
      brokerURL: `${protocol}://${window.location.host}/ws`,
      reconnectDelay: 2000, // if the connection drops, keep retrying every 2s

      onConnect: () => {
        setConnected(true)
        client.subscribe(`/topic/rooms/${roomId}/sync`, (m) => handlersRef.current.onSync(JSON.parse(m.body)))
        client.subscribe(`/topic/rooms/${roomId}/chat`, (m) => handlersRef.current.onChat(JSON.parse(m.body)))
        client.subscribe(`/topic/rooms/${roomId}/status`, (m) => handlersRef.current.onStatus(JSON.parse(m.body)))
        if (isHost) {
          client.subscribe(`/topic/rooms/${roomId}/questions`, (m) => handlersRef.current.onChat(JSON.parse(m.body)))
        }
        // One-off replies with the room's current state, so joining mid-song (or reconnecting) catches up
        client.subscribe(`/app/rooms/${roomId}/state`, (m) => handlersRef.current.onSync(JSON.parse(m.body)))
        client.subscribe(`/app/rooms/${roomId}/status`, (m) => handlersRef.current.onStatus(JSON.parse(m.body)))
      },
      onWebSocketClose: () => setConnected(false),
      onStompError: (frame) => console.error('STOMP error', frame.headers.message, frame.body),
    })

    client.activate()
    clientRef.current = client
    return () => {
      clientRef.current = null
      setConnected(false)
      client.deactivate()
    }
  }, [roomId, enabled, isHost])

  const send = useCallback((destination: string, body: unknown) => {
    const client = clientRef.current
    if (!client?.connected) return false
    client.publish({ destination, body: JSON.stringify(body) })
    return true
  }, [])

  const sendControl = useCallback(
    (msg: ControlMessage) => send(`/app/rooms/${roomId}/control`, msg),
    [send, roomId],
  )
  return { connected, sendControl }
}
