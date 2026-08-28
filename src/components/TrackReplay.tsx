import { LocateFixed, Orbit, Pause, Play, Radio } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import type { NormalizedReplayPack } from '../data/replayPack/replayPackLoader'
import { getCinematicDirectorState } from '../domain/replay'
import type { CameraIntent, CinematicPhase } from '../domain/replay'
import type { SynchronizedComparison } from '../domain/telemetry'
import type { DrsState } from '../domain/telemetry'
import { CircuitMap } from './CircuitMap'

export type CameraMode = 'orbit' | 'follow' | 'onboard'

interface TrackReplayProps {
  isPlaying: boolean
  progress: number
  playheadMs?: number
  durationMs?: number
  phase?: CinematicPhase
  cameraIntent?: CameraIntent
  reducedMotion?: boolean
  replay?: NormalizedReplayPack
  telemetry?: SynchronizedComparison
  onSeek?: (targetMs: number) => void
  onTogglePlayback: () => void
}

const PHASE_LABELS: Record<CinematicPhase, string> = {
  'wide-tracking': 'Wide tracking',
  'battle-detected': 'Battle detected',
  'zoom-focus': 'Closing in',
  'slow-motion-spotlight': 'Braking spotlight',
  braking: 'Braking',
  apex: 'Apex · position change',
  exit: 'Exit',
  'return-to-wide': 'Returning wide',
}

const formatTime = (milliseconds: number) => `${(milliseconds / 1000).toFixed(3)}s`
const METRIC_CADENCE_MS = 240
const CONTROL_CADENCE_MS = 120
const CLOCK_CADENCE_MS = 80
const TEAM_LOGOS = {
  mclaren: 'https://commons.wikimedia.org/wiki/Special:Redirect/file/McLaren%20Speedmark.svg',
  ferrari: 'https://commons.wikimedia.org/wiki/Special:Redirect/file/Ferrari%20wordmark%20vector%20HQ.svg',
} as const

function useCadencedValue<T>(value: T, animate: boolean, cadenceMs: number) {
  const [displayedValue, setDisplayedValue] = useState(value)
  const queuedValueRef = useRef(value)
  const timerRef = useRef<number | null>(null)
  queuedValueRef.current = value

  useEffect(() => {
    if (!animate) {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
      timerRef.current = null
      setDisplayedValue(value)
      return
    }
    if (timerRef.current !== null) return

    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      setDisplayedValue(queuedValueRef.current)
    }, cadenceMs)
  }, [animate, cadenceMs, value])

  useEffect(() => () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
  }, [])

  return displayedValue
}

function AnimatedMetric({ value, animate }: { readonly value: number | string; readonly animate: boolean }) {
  const displayedValue = useCadencedValue(value, animate, METRIC_CADENCE_MS)

  return (
    <strong className="metric-value">
      <span key={displayedValue} className="metric-value__number">{displayedValue}</span>
    </strong>
  )
}

const clampPercentage = (value: number | null | undefined) => {
  if (value === null || value === undefined || !Number.isFinite(value)) return null
  return Math.min(Math.max(value, 0), 100)
}

function TelemetryMeter({
  driver,
  metric,
  value,
  animate,
}: {
  readonly driver: string
  readonly metric: 'throttle' | 'brake'
  readonly value: number | null | undefined
  readonly animate: boolean
}) {
  const displayedValue = useCadencedValue(value, animate, CONTROL_CADENCE_MS)
  const clampedValue = clampPercentage(displayedValue)
  const abbreviation = metric === 'throttle' ? 'THR' : 'BRK'

  if (clampedValue === null) {
    return (
      <span className={`telemetry-channel telemetry-channel--${metric}`}>
        <span aria-hidden="true">{abbreviation}</span>
        <span
          className="telemetry-meter telemetry-meter--unavailable"
          aria-label={`${driver} ${metric} unavailable`}
        >
          —
        </span>
      </span>
    )
  }

  return (
    <span className={`telemetry-channel telemetry-channel--${metric}`}>
      <span aria-hidden="true">{abbreviation}</span>
      <span
        className="telemetry-meter"
        role="meter"
        aria-label={`${driver} ${metric}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={clampedValue}
        aria-valuetext={`${Math.round(clampedValue)} percent`}
      >
        <span
          className="telemetry-meter__fill"
          style={{ width: `${clampedValue}%` }}
          aria-hidden="true"
        />
        <span className="telemetry-meter__value" aria-hidden="true">
          {Math.round(clampedValue)}%
        </span>
      </span>
    </span>
  )
}

function DrsStatus({ driver, state }: { readonly driver: string; readonly state: DrsState | null | undefined }) {
  const visibleState = state ?? 'unknown'

  return (
    <span
      className={`telemetry-drs telemetry-drs--${visibleState}`}
      aria-label={`${driver} DRS state: ${visibleState}`}
    >
      DRS {visibleState}
    </span>
  )
}

export function TrackReplay({
  isPlaying,
  progress,
  playheadMs = progress * 400,
  durationMs = 40_000,
  phase,
  cameraIntent,
  reducedMotion = false,
  replay,
  telemetry,
  onSeek,
  onTogglePlayback,
}: TrackReplayProps) {
  const [cameraMode, setCameraMode] = useState<CameraMode>('orbit')
  const fallbackDirector = useMemo(
    () => getCinematicDirectorState(playheadMs, { reducedMotion }),
    [playheadMs, reducedMotion],
  )
  const activePhase = phase ?? fallbackDirector.phase
  const activeCameraIntent = cameraIntent ?? fallbackDirector.camera
  const attackerPeak = replay?.drivers.find(({ number }) => number === 81)?.telemetrySummary.maximumSpeedKph ?? 341
  const defenderPeak = replay?.drivers.find(({ number }) => number === 16)?.telemetrySummary.maximumSpeedKph ?? 322
  const brakeOffset = replay?.drivers.find(({ number }) => number === 81)?.telemetrySummary.firstBrakeOffsetMs ?? 14_215
  const attackerSpeed = telemetry?.attacker.metrics.speedKph.value
  const defenderSpeed = telemetry?.defender.metrics.speedKph.value
  const attackerGear = telemetry?.attacker.metrics.gear.value
  const defenderGear = telemetry?.defender.metrics.gear.value
  const attackerThrottle = telemetry?.attacker.metrics.throttlePercent.value
  const defenderThrottle = telemetry?.defender.metrics.throttlePercent.value
  const attackerBrake = telemetry?.attacker.metrics.brakePercent.value
  const defenderBrake = telemetry?.defender.metrics.brakePercent.value
  const attackerDrsState = telemetry?.attacker.metrics.drs.value?.state
  const defenderDrsState = telemetry?.defender.metrics.drs.value?.state
  const visibleAttackerSpeed = attackerSpeed === null || attackerSpeed === undefined
    ? '—'
    : Math.round(attackerSpeed)
  const visibleDefenderSpeed = defenderSpeed === null || defenderSpeed === undefined
    ? '—'
    : Math.round(defenderSpeed)
  const visiblePlayheadMs = useCadencedValue(playheadMs, isPlaying, CLOCK_CADENCE_MS)
  const telemetryIsVisible = !['wide-tracking', 'return-to-wide'].includes(activePhase)
  const boundedPlayheadMs = Math.min(Math.max(playheadMs, 0), durationMs)
  const replayProgressPercent = durationMs > 0 ? (boundedPlayheadMs / durationMs) * 100 : 0
  const replaySliderStyle = {
    '--replay-progress': `${replayProgressPercent}%`,
  } as CSSProperties

  return (
    <section className="replay" aria-label="Circuit replay">
      <div className="replay__header">
        <div className="replay__title-block">
          <p className="eyebrow">Lap 20 · Turn 1 · Baku City Circuit</p>
          <h1 className="driver-matchup">
            <span className="driver-matchup__driver">
              Piastri #81
              <img
                className="team-logo team-logo--mclaren"
                src={TEAM_LOGOS.mclaren}
                alt=""
                aria-hidden="true"
              />
            </span>
            <span className="driver-matchup__versus">vs</span>
            <span className="driver-matchup__driver">
              Leclerc #16
              <img
                className="team-logo team-logo--ferrari"
                src={TEAM_LOGOS.ferrari}
                alt=""
                aria-hidden="true"
              />
            </span>
          </h1>
          <p className="replay__summary">Piastri takes the lead under braking.</p>
        </div>
        <div className="replay-window-status" aria-label="Replay scope">
          <span>Recorded OpenF1 evidence</span>
          <strong>40-second recorded moment</strong>
          <small>Not a full-race replay</small>
        </div>
      </div>

      <div className={`track-stage track-stage--${activePhase}`} data-cinematic-phase={activePhase}>
        <CircuitMap
          progress={progress}
          playheadMs={playheadMs}
          phase={activePhase}
          cameraIntent={activeCameraIntent}
          cameraMode={cameraMode}
          isPlaying={isPlaying}
          reducedMotion={reducedMotion}
          replay={replay}
        />

        <div
          className="camera-modes"
          role="group"
          aria-label="Replay camera"
          data-camera-mode={cameraMode}
        >
          <span className="camera-modes__selection" data-testid="camera-selection" aria-hidden="true" />
          <button type="button" aria-label="Orbit camera" aria-pressed={cameraMode === 'orbit'} onClick={() => setCameraMode('orbit')}><Orbit size={14} />Orbit</button>
          <button type="button" aria-label="Follow Piastri camera" aria-pressed={cameraMode === 'follow'} onClick={() => setCameraMode('follow')}><LocateFixed size={14} />Follow</button>
          <button type="button" aria-label="Onboard Piastri camera" aria-pressed={cameraMode === 'onboard'} onClick={() => setCameraMode('onboard')}><Radio size={14} />Onboard</button>
        </div>

        <div
          className="telemetry-peek"
          aria-label="Verified approach evidence"
          aria-hidden={!telemetryIsVisible}
          data-motion-tile="approach"
          data-motion-state={telemetryIsVisible ? 'visible' : 'hidden'}
        >
          <div className="telemetry-peek__driver telemetry-peek__driver--piastri">
            <span>PIA · 81</span><strong>{attackerPeak}</strong><small>km/h peak</small>
          </div>
          <div className="telemetry-peek__driver telemetry-peek__driver--leclerc">
            <span>LEC · 16</span><strong>{defenderPeak}</strong><small>km/h peak</small>
          </div>
          <p>Same first brake sample · {formatTime(brakeOffset)}</p>
        </div>

        <div
          className="telemetry-live"
          aria-label="Synchronized telemetry"
          aria-hidden={!telemetryIsVisible}
          data-motion-tile="live"
          data-motion-state={telemetryIsVisible ? 'visible' : 'hidden'}
        >
          <div>
            <span>PIA</span>
            <AnimatedMetric value={visibleAttackerSpeed} animate={isPlaying} />
            <small>km/h · G{attackerGear ?? '—'}</small>
            <small className="telemetry-live__controls" aria-label="PIA control telemetry">
              <TelemetryMeter driver="PIA" metric="throttle" value={attackerThrottle} animate={isPlaying} />
              <TelemetryMeter driver="PIA" metric="brake" value={attackerBrake} animate={isPlaying} />
              <DrsStatus driver="PIA" state={attackerDrsState} />
            </small>
          </div>
          <i aria-hidden="true" />
          <div>
            <span>LEC</span>
            <AnimatedMetric value={visibleDefenderSpeed} animate={isPlaying} />
            <small>km/h · G{defenderGear ?? '—'}</small>
            <small className="telemetry-live__controls" aria-label="LEC control telemetry">
              <TelemetryMeter driver="LEC" metric="throttle" value={defenderThrottle} animate={isPlaying} />
              <TelemetryMeter driver="LEC" metric="brake" value={defenderBrake} animate={isPlaying} />
              <DrsStatus driver="LEC" state={defenderDrsState} />
            </small>
          </div>
        </div>

        <div className="replay-caption" aria-live="polite">
          <span className={isPlaying ? 'pulse' : ''} />
          {isPlaying ? PHASE_LABELS[activePhase] : `Paused · ${PHASE_LABELS[activePhase]}`}
        </div>
      </div>

      <div className="playback">
        <button className="icon-button" onClick={onTogglePlayback} aria-label={isPlaying ? 'Pause track replay' : 'Play track replay'}>
          {isPlaying ? <Pause size={19} fill="currentColor" /> : <Play size={19} fill="currentColor" />}
        </button>
        <time>{formatTime(visiblePlayheadMs)}</time>
        <input
          className="replay-slider"
          type="range"
          min="0"
          max={durationMs}
          step="1"
          value={boundedPlayheadMs}
          style={replaySliderStyle}
          onChange={(event) => onSeek?.(Number(event.currentTarget.value))}
          aria-label="Replay progress"
        />
        <time>{formatTime(durationMs)}</time>
      </div>
    </section>
  )
}
