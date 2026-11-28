import { useRef, useState } from 'react'
import type { Track } from './api'

type Drag = { from: number; over: number } // over = where it would land, counted without the dragged row

// Drag-to-reorder for a vertical list, using a grip handle on each row. Works with a mouse or
// a finger (pointer events, not HTML drag-and-drop, which doesn't work on phones), and with
// the keyboard: focus a handle and press ↑/↓.
//
// onMove(from, to): take the item at `from` out and put it back at index `to`.
export function useDragReorder(count: number, onMove: (from: number, to: number) => void) {
  const [drag, setDrag] = useState<Drag | null>(null)
  const dragRef = useRef<Drag | null>(null)
  const rows = useRef<(HTMLElement | null)[]>([])

  function update(next: Drag | null) {
    dragRef.current = next
    setDrag(next)
  }

  // How many of the other rows sit above the pointer = where the dragged row would go
  function landingIndex(from: number, y: number): number {
    let n = 0
    rows.current.slice(0, count).forEach((el, j) => {
      if (!el || j === from) return
      const r = el.getBoundingClientRect()
      if (r.top + r.height / 2 < y) n++
    })
    return n
  }

  function rowRef(i: number) {
    return (el: HTMLElement | null) => {
      rows.current[i] = el
    }
  }

  function handleProps(i: number, label: string) {
    return {
      'aria-label': `Reorder ${label}: drag, or use the arrow keys`,
      title: 'drag to reorder',
      onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
        if (e.button !== 0) return
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        update({ from: i, over: i })
      },
      onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
        const d = dragRef.current
        if (!d || d.from !== i) return
        const over = landingIndex(i, e.clientY)
        if (over !== d.over) update({ from: i, over })
      },
      onPointerUp: () => {
        const d = dragRef.current
        update(null)
        if (d && d.over !== d.from) onMove(d.from, d.over)
      },
      onPointerCancel: () => update(null),
      onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
        if (e.key === 'ArrowUp' && i > 0) {
          e.preventDefault()
          onMove(i, i - 1)
        } else if (e.key === 'ArrowDown' && i < count - 1) {
          e.preventDefault()
          onMove(i, i + 1)
        }
      },
    }
  }

  // Extra classes for row i: the row being dragged fades, and a line shows where it will land
  function rowClass(i: number): string {
    if (!drag || drag.over === drag.from) return i === drag?.from ? 'is-dragging' : ''
    if (i === drag.from) return 'is-dragging'
    const others = Array.from({ length: count }, (_, j) => j).filter((j) => j !== drag.from)
    if (drag.over < others.length) return others[drag.over] === i ? 'drop-before' : ''
    return others[others.length - 1] === i ? 'drop-after' : ''
  }

  return { rowRef, handleProps, rowClass, dragging: drag !== null }
}

// Takes the item at `from` out and puts it back at `to`
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  const next = [...list]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

// React keys that follow a song when it moves (so keyboard focus stays on it), even if the
// same song is in the list twice
export function trackKeys(tracks: Track[]): string[] {
  const seen = new Map<string, number>()
  return tracks.map((t) => {
    const n = seen.get(t.uri) ?? 0
    seen.set(t.uri, n + 1)
    return `${t.uri}#${n}`
  })
}
