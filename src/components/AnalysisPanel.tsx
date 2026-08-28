import { BarChart3, CircleGauge, GitCompareArrows, Play } from 'lucide-react'
import { memo, useMemo } from 'react'
import type { NormalizedReplayPack, ReplayTelemetrySample } from '../data/replayPack/replayPackLoader'
import { deriveCinematicInsights } from '../domain/telemetry'

interface AnalysisPanelProps {
  replay: NormalizedReplayPack
  isPlaying: boolean
  onReplay: () => void
}

function telemetryPath(samples: readonly ReplayTelemetrySample[]) {
  if (samples.length === 0) return ''
  const minimumSpeed = Math.min(...samples.map(({ speedKph }) => speedKph))
  const maximumSpeed = Math.max(...samples.map(({ speedKph }) => speedKph))
  const speedRange = Math.max(maximumSpeed - minimumSpeed, 1)
  const finalOffset = samples.at(-1)?.offsetMs ?? 1

  return samples.map(({ offsetMs, speedKph }, index) => {
    const x = (offsetMs / finalOffset) * 300
    const y = 96 - ((speedKph - minimumSpeed) / speedRange) * 78
    return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
  }).join(' ')
}

export const AnalysisPanel = memo(function AnalysisPanel({ replay, isPlaying, onReplay }: AnalysisPanelProps) {
  const insights = useMemo(() => deriveCinematicInsights(replay), [replay])
  const attacker = replay.drivers.find(({ role }) => role === 'attacker')
  const defender = replay.drivers.find(({ role }) => role === 'defender')

  if (!attacker || !defender) return null

  const sameBrakeTimestamp = attacker.telemetrySummary.firstBrakeOffsetMs !== null
    && attacker.telemetrySummary.firstBrakeOffsetMs === defender.telemetrySummary.firstBrakeOffsetMs
  const speedDelta = attacker.telemetrySummary.maximumSpeedKph - defender.telemetrySummary.maximumSpeedKph
  const difficulty = insights.evidenceBasedDifficulty
  const lapTimeContext = insights.lapTimeDelta.status === 'available'
    ? insights.lapTimeDelta.fasterDriverNumber === attacker.number
      ? `Piastri ${insights.lapTimeDelta.absoluteSeconds.toFixed(3)}s faster`
      : insights.lapTimeDelta.fasterDriverNumber === defender.number
        ? `Leclerc ${insights.lapTimeDelta.absoluteSeconds.toFixed(3)}s faster`
        : 'Equal recorded lap time'
    : 'Lap-time context unavailable'
  const attackerDeceleration = insights.estimatedPeakLongitudinalDecelerationG.attacker
  const defenderDeceleration = insights.estimatedPeakLongitudinalDecelerationG.defender
  const decelerationContext = attackerDeceleration.status === 'available'
    && defenderDeceleration.status === 'available'
    ? `PIA ${attackerDeceleration.estimatedPeakG.toFixed(2)}g · LEC ${defenderDeceleration.estimatedPeakG.toFixed(2)}g`
    : 'Estimate unavailable'

  return (
    <aside className="analysis-panel">
      <header className="analysis-header">
        <p className="eyebrow">Selected investigation</p>
        <h2>Lap {replay.event.lapNumber} — {replay.event.corner}</h2>
        <div className="driver-versus">
          <span><i className="driver-dot driver-dot--orange" />PIA · 81</span>
          <em>VS</em>
          <span><i className="driver-dot driver-dot--red" />LEC · 16</span>
        </div>
        <p className="analysis-window">Recorded race moment · 00:40</p>
      </header>

      <section className="verdict">
        <div className="verdict__label"><BarChart3 size={15} /> Corroborated evidence</div>
        <h3>Likely on-track overtake</h3>
        <p>
          Piastri arrived with the higher recorded peak speed. Both drivers share the
          <strong> same first registered braking timestamp</strong>; no braking-distance advantage is claimed.
        </p>
        <div className="evidence-stats evidence-stats--baku">
          <div><span>Piastri peak</span><strong>{attacker.telemetrySummary.maximumSpeedKph} km/h</strong><small>recorded</small></div>
          <div><span>Leclerc peak</span><strong>{defender.telemetrySummary.maximumSpeedKph} km/h</strong><small>recorded</small></div>
          <div><span>Speed delta</span><strong>+{speedDelta} km/h</strong><small>approach</small></div>
        </div>
        {sameBrakeTimestamp ? <p className="evidence-note">First brake sample aligned · 14.215s</p> : null}
      </section>

      <section className="breakdown-card" aria-label="Overtake breakdown">
        <div className="trace-title"><span><CircleGauge size={15} /> Overtake breakdown</span><small>derived evidence</small></div>
        <div className="breakdown-summary">
          <div className="difficulty-score">
            <svg viewBox="0 0 44 44" role="img" aria-label={`Evidence difficulty ${difficulty.score} out of 100, ${difficulty.label}`}>
              <circle className="difficulty-score__track" cx="22" cy="22" r="17" pathLength="100" />
              <circle className="difficulty-score__value" cx="22" cy="22" r="17" pathLength="100" strokeDasharray={`${difficulty.score} ${100 - difficulty.score}`} />
              <text x="22" y="25">{difficulty.score}</text>
            </svg>
            <span>Evidence difficulty</span>
            <strong>{difficulty.score} / 100</strong>
            <small>{difficulty.label} · deterministic</small>
          </div>
          <div className="breakdown-metric">
            <span>Lap-time context</span>
            <strong>{lapTimeContext}</strong>
            <small>Lap {replay.event.lapNumber} recorded</small>
          </div>
          <div className="breakdown-metric">
            <span>Decel estimate</span>
            <strong>{decelerationContext}</strong>
            <small>Sample-derived deceleration</small>
          </div>
        </div>
        <p>Derived from adjacent OpenF1 speed samples; not measured lateral G or AI certainty.</p>
      </section>

      <section className="case-queue" aria-label="Detected overtake candidates">
        <div className="trace-title"><span><GitCompareArrows size={15} /> Case queue</span><small>1 corroborated</small></div>
        <article className="case-card">
          <div>
            <strong>Oscar Piastri on Charles Leclerc</strong>
            <span>Lap 20 · OpenF1 session 9598</span>
          </div>
          <b>81</b>
          <p>Piastri moved from P2 to P1; Leclerc moved from P1 to P2.</p>
          <ul>
            <li>Position swap confirmed in the recorded context</li>
            <li>No pit event in the replay window</li>
            <li>Telemetry and location streams verified</li>
          </ul>
        </article>
      </section>

      <section className="trace-card">
        <div className="trace-title"><span><CircleGauge size={15} /> Recorded speed</span><small>40s window · KM/H</small></div>
        <svg viewBox="0 0 300 110" role="img" aria-label="Speed comparison graph">
          <path className="chart-gridline" d="M0 25 H300 M0 55 H300 M0 85 H300" />
          <path className="trace trace--piastri" d={telemetryPath(attacker.telemetry)} />
          <path className="trace trace--leclerc" d={telemetryPath(defender.telemetry)} />
          <path className="turn-guide" d="M124.6 0 V106" />
          <text x="131" y="104">PASS POINT</text>
        </svg>
        <div className="trace-legend"><span className="legend-orange">PIA · 81</span><span className="legend-red">LEC · 16</span></div>
      </section>

      <div className="analysis-actions">
        <button className="primary-button" onClick={onReplay}>
          {isPlaying ? <><span className="button-pulse" /> Pause replay</> : <><Play size={17} fill="currentColor" /> Replay overtake</>}
        </button>
        <button className="secondary-button" disabled title="Full-lap comparison needs a full-lap evidence pack"><GitCompareArrows size={17} /> Compare full laps</button>
      </div>
    </aside>
  )
})
