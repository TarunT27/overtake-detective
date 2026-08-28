import { BAKU_REPLAY_WINDOW } from './clock'
import type {
  CameraIntent,
  CinematicDirectorState,
  CinematicPhase,
  CinematicSegment,
  NamedReplayEvent,
  PlaybackRate,
} from './types'

const ATTACKING_DRIVER_NUMBER = 81

function camera(
  framing: CameraIntent['framing'],
  focusDriverNumber: number | null,
  zoom: number,
  pitchDegrees: number,
  bearingOffsetDegrees: number,
  followStrength: number,
  transitionMs: number,
  motionAmount: number,
): CameraIntent {
  return Object.freeze({
    framing,
    focusDriverNumber,
    zoom,
    pitchDegrees,
    bearingOffsetDegrees,
    followStrength,
    transition: 'ease',
    transitionMs,
    motionAmount,
  })
}

function segment(
  phase: CinematicPhase,
  startMs: number,
  endMs: number,
  playbackRateIntent: PlaybackRate,
  cameraIntent: CameraIntent,
): CinematicSegment {
  return Object.freeze({ phase, startMs, endMs, playbackRateIntent, camera: cameraIntent })
}

export const BAKU_CINEMATIC_EVENTS: Readonly<Record<string, NamedReplayEvent>> = Object.freeze({
  start: Object.freeze({ name: 'start', offsetMs: 0 }),
  'battle-detected': Object.freeze({ name: 'battle-detected', offsetMs: 10_000 }),
  'zoom-focus': Object.freeze({ name: 'zoom-focus', offsetMs: 12_000 }),
  spotlight: Object.freeze({ name: 'spotlight', offsetMs: 13_600 }),
  braking: Object.freeze({ name: 'braking', offsetMs: 14_215 }),
  'overtake-candidate': Object.freeze({ name: 'overtake-candidate', offsetMs: 16_619 }),
  exit: Object.freeze({ name: 'exit', offsetMs: 18_000 }),
  'return-to-wide': Object.freeze({ name: 'return-to-wide', offsetMs: 23_000 }),
  end: Object.freeze({ name: 'end', offsetMs: 40_000 }),
})

export const BAKU_CINEMATIC_PLAN: readonly CinematicSegment[] = Object.freeze([
  segment('wide-tracking', 0, 10_000, 1, camera('wide', null, 1, 40, 0, 0.35, 900, 0.25)),
  segment('battle-detected', 10_000, 12_000, 1, camera('battle-pair', null, 1.28, 47, -1, 0.65, 1_000, 0.45)),
  segment('zoom-focus', 12_000, 13_600, 0.5, camera('attacker-focus', ATTACKING_DRIVER_NUMBER, 1.62, 51, -4, 0.82, 1_400, 0.65)),
  segment('slow-motion-spotlight', 13_600, 14_215, 0.25, camera('attacker-focus', ATTACKING_DRIVER_NUMBER, 1.92, 55, -7, 0.9, 900, 0.8)),
  segment('braking', 14_215, 16_619, 0.5, camera('attacker-focus', ATTACKING_DRIVER_NUMBER, 2.15, 57, -6, 0.96, 1_800, 0.9)),
  segment('apex', 16_619, 18_000, 0.5, camera('attacker-focus', ATTACKING_DRIVER_NUMBER, 2.4, 59, 4, 0.98, 1_400, 0.95)),
  segment('exit', 18_000, 23_000, 1, camera('battle-pair', null, 1.8, 53, 5, 0.82, 2_000, 0.68)),
  segment('return-to-wide', 23_000, 28_000, 1, camera('wide', null, 1.28, 44, 2, 0.52, 4_000, 0.4)),
  segment('wide-tracking', 28_000, 40_000, 1, camera('wide', null, 1, 40, 0, 0.35, 1_600, 0.25)),
])

interface DirectorOptions {
  readonly reducedMotion?: boolean
}

function clampPlayhead(playheadMs: number) {
  if (!Number.isFinite(playheadMs)) throw new Error('Replay position must be a finite number.')
  return Math.min(Math.max(playheadMs, BAKU_REPLAY_WINDOW.startMs), BAKU_REPLAY_WINDOW.endMs)
}

function getSegmentIndex(playheadMs: number) {
  const segmentIndex = BAKU_CINEMATIC_PLAN.findIndex((candidate, index) => (
    playheadMs >= candidate.startMs
      && (playheadMs < candidate.endMs || index === BAKU_CINEMATIC_PLAN.length - 1)
  ))
  return segmentIndex < 0 ? 0 : segmentIndex
}

function smoothCameraProgress(progress: number) {
  const boundedProgress = Math.min(Math.max(progress, 0), 1)
  return boundedProgress ** 3 * (
    boundedProgress * (boundedProgress * 6 - 15) + 10
  )
}

function interpolateNumber(start: number, end: number, progress: number) {
  return start + (end - start) * progress
}

function interpolateCamera(
  start: CameraIntent,
  end: CameraIntent,
  phaseProgress: number,
): CameraIntent {
  const progress = smoothCameraProgress(phaseProgress)

  return Object.freeze({
    ...start,
    zoom: interpolateNumber(start.zoom, end.zoom, progress),
    pitchDegrees: interpolateNumber(start.pitchDegrees, end.pitchDegrees, progress),
    bearingOffsetDegrees: interpolateNumber(
      start.bearingOffsetDegrees,
      end.bearingOffsetDegrees,
      progress,
    ),
    followStrength: interpolateNumber(start.followStrength, end.followStrength, progress),
    motionAmount: interpolateNumber(start.motionAmount, end.motionAmount, progress),
  })
}

const reducedMotionCameraCache = new WeakMap<CameraIntent, CameraIntent>()

function applyReducedMotion(cameraIntent: CameraIntent): CameraIntent {
  const cachedCamera = reducedMotionCameraCache.get(cameraIntent)
  if (cachedCamera) return cachedCamera

  const reducedCamera = Object.freeze({
    ...cameraIntent,
    followStrength: 0,
    transition: 'cut',
    transitionMs: 0,
    motionAmount: 0,
  })
  reducedMotionCameraCache.set(cameraIntent, reducedCamera)
  return reducedCamera
}

export function getCinematicDirectorState(
  playheadMs: number,
  options: DirectorOptions = {},
): CinematicDirectorState {
  const boundedPlayheadMs = clampPlayhead(playheadMs)
  const segmentIndex = getSegmentIndex(boundedPlayheadMs)
  const activeSegment = BAKU_CINEMATIC_PLAN[segmentIndex]
  const durationMs = activeSegment.endMs - activeSegment.startMs
  const phaseProgress = Math.min(
    Math.max((boundedPlayheadMs - activeSegment.startMs) / durationMs, 0),
    1,
  )
  const nextSegment = BAKU_CINEMATIC_PLAN[segmentIndex + 1]
  const interpolatedCamera = nextSegment
    ? interpolateCamera(activeSegment.camera, nextSegment.camera, phaseProgress)
    : activeSegment.camera

  return {
    phase: activeSegment.phase,
    phaseStartMs: activeSegment.startMs,
    phaseEndMs: activeSegment.endMs,
    phaseProgress,
    playbackRateIntent: options.reducedMotion ? 1 : activeSegment.playbackRateIntent,
    camera: options.reducedMotion
      ? applyReducedMotion(interpolatedCamera)
      : interpolatedCamera,
  }
}
