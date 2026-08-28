import { ArrowLeft } from 'lucide-react'

const moments = [
  { number: 1, label: 'Approach', time: '−16.6s', detail: 'Recorded approach', offsetMs: 0 },
  { number: 2, label: 'Braking', time: '−2.4s', detail: 'Speed advantage', offsetMs: 14_215 },
  { number: 3, label: 'Apex / pass', time: '0.0s', detail: 'Position changes', offsetMs: 16_619 },
  { number: 4, label: 'Exit', time: '+1.4s', detail: 'Lead secured', offsetMs: 18_000 },
  { number: 5, label: 'Wide view', time: '+6.4s', detail: 'Race context', offsetMs: 23_000 },
] as const

interface SidebarProps {
  readonly playheadMs: number
  readonly onSeek: (targetMs: number) => void
}

export function Sidebar({ playheadMs, onSeek }: SidebarProps) {
  const activeMoment = moments.reduce((selected, moment) => (
    playheadMs >= moment.offsetMs ? moment : selected
  ), moments[0])

  return (
    <aside className="sidebar">
      <a className="brand" href="#top" aria-label="Overtake Detective home">
        <span>OVERTAKE</span><strong>DETECTIVE</strong>
      </a>
      <p className="moment-strip__label">Moment</p>
      <nav className="moment-strip" aria-label="Overtake moments">
        {moments.map((moment) => (
          <button
            key={moment.label}
            type="button"
            className={activeMoment.number === moment.number ? 'moment-card is-active' : 'moment-card'}
            aria-current={activeMoment.number === moment.number ? 'step' : undefined}
            onClick={() => onSeek(moment.offsetMs)}
          >
            <span className="moment-card__title"><i>{moment.number}</i>{moment.label}</span>
            <span className="moment-card__time">{moment.time}</span>
            <span className="moment-card__detail">{moment.detail}</span>
          </button>
        ))}
      </nav>
      <div className="sidebar__footer">
        <p>Recorded moment · 40s</p>
        <button type="button" className="back-button" onClick={() => onSeek(0)}><ArrowLeft size={15} />Back to replay</button>
      </div>
    </aside>
  )
}
