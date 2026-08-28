import { BAKU_CINEMATIC_EVENTS } from '../domain/replay'

interface RaceTimelineProps {
  playheadMs: number
  onSeek: (targetMs: number) => void
}

const MOMENTS = [
  { offsetMs: 0, title: 'Approach' },
  { offsetMs: BAKU_CINEMATIC_EVENTS.braking.offsetMs, title: 'Braking' },
  { offsetMs: BAKU_CINEMATIC_EVENTS['overtake-candidate'].offsetMs, title: 'Apex / pass' },
  { offsetMs: BAKU_CINEMATIC_EVENTS.exit.offsetMs, title: 'Exit' },
  { offsetMs: BAKU_CINEMATIC_EVENTS['return-to-wide'].offsetMs, title: 'Wide view' },
] as const

export function RaceTimeline({ playheadMs, onSeek }: RaceTimelineProps) {
  const selectedIndex = MOMENTS.reduce(
    (latestIndex, { offsetMs }, index) => (offsetMs <= playheadMs ? index : latestIndex),
    0,
  )

  return (
    <nav className="timeline" aria-label="Replay moments">
      <div className="timeline__line" />
      {MOMENTS.map((moment, index) => (
        <button
          key={moment.title}
          className={index === selectedIndex ? 'timeline-event is-selected' : 'timeline-event'}
          onClick={() => onSeek(moment.offsetMs)}
          aria-label={`Jump to ${moment.title === 'Apex / pass' ? 'pass' : moment.title.toLowerCase()}`}
          aria-current={index === selectedIndex ? 'step' : undefined}
        >
          <i />
          <span>{(moment.offsetMs / 1000).toFixed(1)}s</span>
          <strong>{moment.title}</strong>
        </button>
      ))}
    </nav>
  )
}
