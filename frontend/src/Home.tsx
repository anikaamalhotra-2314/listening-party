import { useState } from 'react'
import './Home.css'

const TAGLINE =
  'LET’S LISTEN TOGETHER, LET’S SIT TOGETHER, LET’S HEAR THE MUSIC, LET’S LEARN TOGETHER, ' +
  'LET’S CELEBRATE TOGETHER, LET’S SHARE TOGETHER'

// One line of text scrolling left forever. The track holds the text twice and slides
// left by exactly one copy, then jumps back to the start, so the loop has no visible seam.
// `offset` starts the second line partway through, so the two lines don't match.
function Ticker({ offset = false }: { offset?: boolean }) {
  return (
    <div className="ticker" aria-hidden="true">
      <div className={offset ? 'ticker-track ticker-track--offset' : 'ticker-track'}>
        <span>{TAGLINE},&nbsp;</span>
        <span>{TAGLINE},&nbsp;</span>
      </div>
    </div>
  )
}

// The waveform's peaks: x position and how far above (-) or below (+) the middle line each one sits
const WAVE_POINTS: [number, number][] = [
  [22, 0], [28, -10], [34, 12], [42, -25], [50, 25], [58, -55],
  [68, 55], [78, -40], [88, 30], [96, -10], [104, 8], [110, 0],
]

// Builds the wave's outline, with each peak's height multiplied by its own scale
function wavePath(scales: number[]): string {
  const peaks = WAVE_POINTS.map(([x, y], i) => `L${x} ${(60 + y * scales[i]).toFixed(1)}`)
  return `M0 60 H22 ${peaks.join(' ')} H150`
}

// The resting shape, plus a loop of shapes where every peak grows and shrinks on its own beat
const WAVE_REST = wavePath(WAVE_POINTS.map(() => 1))
const WAVE_FRAMES = Array.from({ length: 6 }, (_, frame) =>
  wavePath(WAVE_POINTS.map((_, i) => 0.25 + 0.95 * Math.abs(Math.sin(frame * 1.1 + i * 0.8)))),
)
const WAVE_LOOP = [...WAVE_FRAMES, WAVE_FRAMES[0]].join(';')

function SoundWave({ moving }: { moving: boolean }) {
  return (
    <svg width="150" height="120" viewBox="0 0 150 120" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
      <path d={WAVE_REST}>
        {/* Only exists while hovered; when it's removed the wave settles back to its resting shape */}
        {moving && <animate attributeName="d" values={WAVE_LOOP} dur="1.2s" repeatCount="indefinite" />}
      </path>
    </svg>
  )
}

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// The opening page: the waveform means "host", the record means "listen"
export default function Home({ navigate }: { navigate: (path: string) => void }) {
  const [waveMoving, setWaveMoving] = useState(false)
  const startWave = () => setWaveMoving(!prefersReducedMotion())
  const stopWave = () => setWaveMoving(false)

  return (
    <div className="home">
      <div className="home-tagline" aria-label={TAGLINE}>
        <Ticker />
        <Ticker offset />
      </div>

      <div className="home-choices">
        <button
          className="home-icon"
          onClick={() => navigate('/host')}
          onMouseEnter={startWave}
          onMouseLeave={stopWave}
          onFocus={startWave}
          onBlur={stopWave}
          aria-label="Host a party"
        >
          <SoundWave moving={waveMoving} />
          <span>HOST</span>
        </button>

        <button className="home-icon" onClick={() => navigate('/join')} aria-label="Join as a listener">
          <svg className="home-record" width="126" height="126" viewBox="0 0 126 126" fill="none" stroke="currentColor" strokeWidth="1.5">
            <circle cx="63" cy="63" r="61" />
            <circle cx="63" cy="63" r="57" />
            <circle cx="63" cy="63" r="19" />
            <circle cx="63" cy="63" r="15" />
            <circle cx="63" cy="63" r="9" />
            {/* A shine mark between the rings, so you can see the record turning */}
            <path d="M63 12 A51 51 0 0 1 103 31" strokeLinecap="round" opacity="0.7" />
            <path d="M63 26 A37 37 0 0 1 89 37" strokeLinecap="round" opacity="0.4" />
          </svg>
          <span>LISTEN</span>
        </button>
      </div>

      <h1 className="home-title">
        <span>LISTENING</span>
        <span>HOURS</span>
      </h1>
    </div>
  )
}
