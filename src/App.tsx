import { useCallback, useEffect, useMemo, useReducer, useState } from 'react'
import rawReplayPack from '../data-packs/2024-azerbaijan-piastri-leclerc-lap-20/replay-pack.json'
import { AnalysisPanel } from './components/AnalysisPanel'
import { RaceTimeline } from './components/RaceTimeline'
import { Sidebar } from './components/Sidebar'
import { TrackReplay } from './components/TrackReplay'
import { validateReplayPack } from './data/replayPack/replayPackLoader'
import {
  createReplayClock,
  getCinematicDirectorState,
  replayClockReducer,
} from './domain/replay'
import { selectSynchronizedDriverMetrics } from './domain/telemetry'
import type { NormalizedReplayDriver } from './domain/telemetry'
import './styles.css'

function useReducedMotion() {
  const [reducedMotion, setReducedMotion] = useState(() => (
    typeof window !== 'undefined'
      && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ))

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const updatePreference = () => setReducedMotion(query.matches)
    query.addEventListener?.('change', updatePreference)
    return () => query.removeEventListener?.('change', updatePreference)
  }, [])

  return reducedMotion
}

export function App() {
  const [clock, dispatch] = useReducer(replayClockReducer, undefined, () => createReplayClock())
  const reducedMotion = useReducedMotion()
  const replayResult = useMemo(() => validateReplayPack(structuredClone(rawReplayPack)), [])
  const director = useMemo(
    () => getCinematicDirectorState(clock.playheadMs, { reducedMotion }),
    [clock.playheadMs, reducedMotion],
  )

  useEffect(() => {
    if (clock.status !== 'playing') return
    let animationFrame = 0
    const advanceReplay = (nowMs: number) => {
      dispatch({ type: 'tick', nowMs })
      animationFrame = window.requestAnimationFrame(advanceReplay)
    }
    animationFrame = window.requestAnimationFrame(advanceReplay)
    return () => window.cancelAnimationFrame(animationFrame)
  }, [clock.status])

  useEffect(() => {
    if (clock.status !== 'playing' || clock.rate === director.playbackRateIntent) return
    dispatch({
      type: 'set-rate',
      rate: director.playbackRateIntent,
      nowMs: performance.now(),
    })
  }, [clock.rate, clock.status, director.playbackRateIntent])

  const toggleReplay = useCallback(() => {
    dispatch({
      type: clock.status === 'playing' ? 'pause' : 'play',
      nowMs: performance.now(),
    })
  }, [clock.status])

  const seekReplay = useCallback((targetMs: number) => {
    dispatch({
      type: 'seek',
      targetMs,
      nowMs: performance.now(),
      preservePlayback: clock.status === 'playing',
    })
  }, [clock.status])

  const replayFromStart = useCallback(() => {
    const nowMs = performance.now()
    dispatch({ type: 'restart' })
    dispatch({ type: 'play', nowMs })
  }, [])

  if (!replayResult.ok) {
    return (
      <main className="replay-error" role="alert">
        <p className="eyebrow">Replay unavailable</p>
        <h1>We couldn’t open the Baku evidence pack.</h1>
        <p>{replayResult.error.message}</p>
      </main>
    )
  }

  const replay = replayResult.data
  const progress = (clock.playheadMs / replay.clock.durationMs) * 100
  const telemetryDrivers: readonly NormalizedReplayDriver[] = replay.drivers.map((driver) => ({
    number: driver.number,
    role: driver.role,
    name: driver.name,
    acronym: driver.acronym,
    tyre: driver.tyreAtEvent,
    telemetry: driver.telemetry,
    positions: driver.positions,
    intervals: driver.intervals,
  }))
  const telemetry = selectSynchronizedDriverMetrics(telemetryDrivers, clock.playheadMs)

  return (
    <div className="app-shell" id="top">
      <Sidebar playheadMs={clock.playheadMs} onSeek={seekReplay} />
      <main className="workspace">
        <TrackReplay
          isPlaying={clock.status === 'playing'}
          progress={progress}
          playheadMs={clock.playheadMs}
          durationMs={replay.clock.durationMs}
          phase={director.phase}
          cameraIntent={director.camera}
          reducedMotion={reducedMotion}
          replay={replay}
          telemetry={telemetry}
          onSeek={seekReplay}
          onTogglePlayback={toggleReplay}
        />
        <RaceTimeline playheadMs={clock.playheadMs} onSeek={seekReplay} />
      </main>
      <AnalysisPanel
        replay={replay}
        isPlaying={clock.status === 'playing'}
        onReplay={clock.status === 'playing' ? toggleReplay : replayFromStart}
      />
    </div>
  )
}
