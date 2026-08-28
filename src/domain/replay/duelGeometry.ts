import {
  BAKU_CIRCUIT,
  getBakuRouteHeadingAtDistance,
  type BakuRouteHeading,
} from '../../data/circuits/baku'
import type {
  NormalizedReplayPack,
  ReplayTelemetrySample,
} from '../../data/replayPack/replayPackLoader'

const EVENT_OFFSET_MS = 16_619
const PASS_LEAD_METERS = 7
const TURN_ONE_DISTANCE_METERS = BAKU_CIRCUIT.cornerLabels[0].distanceMeters
const FALLBACK_ATTACKER_SPEED_METERS_PER_SECOND = 84
const FALLBACK_DEFENDER_SPEED_METERS_PER_SECOND = 80
const CLOSE_DUEL_READABLE_START_MS = 12_000
const CLOSE_DUEL_READABLE_FULL_MS = 14_215
const CLOSE_DUEL_READABLE_HOLD_END_MS = 18_000
const CLOSE_DUEL_READABLE_END_MS = 23_000

export const CINEMATIC_DUEL_MAX_GAP_METERS = 22
export const CINEMATIC_DUEL_TARGET_PASS_GAP_METERS = 16

const CINEMATIC_DUEL_GAP_RESPONSE_METERS = PASS_LEAD_METERS / Math.atanh(
  CINEMATIC_DUEL_TARGET_PASS_GAP_METERS / CINEMATIC_DUEL_MAX_GAP_METERS,
)

export interface CinematicDuelCarPlacement {
  readonly coordinate: BakuRouteHeading['coordinate']
  readonly distanceMeters: number
  readonly headingDegrees: number
}

export interface CinematicDuelPlacement {
  readonly attacker: CinematicDuelCarPlacement
  readonly defender: CinematicDuelCarPlacement
  readonly rawGapMeters: number
  readonly visualGapMeters: number
  readonly rawPairCenterDistanceMeters: number
  readonly visualPairCenterDistanceMeters: number
}

function integrateTravelDistance(
  samples: readonly ReplayTelemetrySample[],
  startMs: number,
  endMs: number,
) {
  if (startMs === endMs || samples.length === 0) return 0
  const direction = endMs >= startMs ? 1 : -1
  const minimumMs = Math.min(startMs, endMs)
  const maximumMs = Math.max(startMs, endMs)
  const inside = samples.filter(({ offsetMs }) => offsetMs >= minimumMs && offsetMs <= maximumMs)
  const preceding = [...samples].reverse().find(({ offsetMs }) => offsetMs <= minimumMs) ?? samples[0]
  const following = samples.find(({ offsetMs }) => offsetMs >= maximumMs) ?? samples.at(-1) ?? preceding
  const points = [
    { ...preceding, offsetMs: minimumMs },
    ...inside.filter(({ offsetMs }) => offsetMs > minimumMs && offsetMs < maximumMs),
    { ...following, offsetMs: maximumMs },
  ]

  const distanceMeters = points.slice(1).reduce((total, point, index) => {
    const previous = points[index]
    const elapsedSeconds = (point.offsetMs - previous.offsetMs) / 1000
    const averageMetersPerSecond = ((previous.speedKph + point.speedKph) / 2) / 3.6
    return total + elapsedSeconds * averageMetersPerSecond
  }, 0)

  return distanceMeters * direction
}

function clampCinematicGap(rawGapMeters: number) {
  return Math.min(Math.max(rawGapMeters, -CINEMATIC_DUEL_MAX_GAP_METERS), CINEMATIC_DUEL_MAX_GAP_METERS)
}

function smoothStep(progress: number) {
  const boundedProgress = Math.min(Math.max(progress, 0), 1)
  return boundedProgress * boundedProgress * (3 - 2 * boundedProgress)
}

function closeDuelReadabilityWeight(playheadMs: number) {
  if (playheadMs <= CLOSE_DUEL_READABLE_START_MS || playheadMs >= CLOSE_DUEL_READABLE_END_MS) {
    return 0
  }
  if (playheadMs < CLOSE_DUEL_READABLE_FULL_MS) {
    return smoothStep(
      (playheadMs - CLOSE_DUEL_READABLE_START_MS)
      / (CLOSE_DUEL_READABLE_FULL_MS - CLOSE_DUEL_READABLE_START_MS),
    )
  }
  if (playheadMs <= CLOSE_DUEL_READABLE_HOLD_END_MS) return 1

  return 1 - smoothStep(
    (playheadMs - CLOSE_DUEL_READABLE_HOLD_END_MS)
    / (CLOSE_DUEL_READABLE_END_MS - CLOSE_DUEL_READABLE_HOLD_END_MS),
  )
}

function getReadableCinematicGap(rawGapMeters: number, playheadMs: number) {
  const clampedGap = clampCinematicGap(rawGapMeters)
  const readabilityWeight = closeDuelReadabilityWeight(playheadMs)
  const expandedGap = CINEMATIC_DUEL_MAX_GAP_METERS * Math.tanh(
    clampedGap / CINEMATIC_DUEL_GAP_RESPONSE_METERS,
  )

  return clampedGap + (expandedGap - clampedGap) * readabilityWeight
}

function createCarPlacement(distanceMeters: number): CinematicDuelCarPlacement {
  const routePlacement = getBakuRouteHeadingAtDistance(distanceMeters)

  return Object.freeze({
    coordinate: routePlacement.coordinate,
    distanceMeters,
    headingDegrees: routePlacement.bearingDegrees,
  })
}

/**
 * Reconstructs the recorded duel on the canonical Baku centreline. The raw pair
 * travel remains intact, while an explicit display envelope prevents a
 * fixed-pixel map marker from turning one overtake into two disconnected shots.
 */
export function getCinematicDuelPlacement(
  playheadMs: number,
  replay?: NormalizedReplayPack,
): CinematicDuelPlacement {
  if (!Number.isFinite(playheadMs)) {
    throw new RangeError('Replay position must be a finite number.')
  }

  const attacker = replay?.drivers.find(({ number }) => number === 81)
  const defender = replay?.drivers.find(({ number }) => number === 16)
  const secondsFromPass = (playheadMs - EVENT_OFFSET_MS) / 1000
  const attackerTravel = attacker
    ? integrateTravelDistance(attacker.telemetry, EVENT_OFFSET_MS, playheadMs)
    : secondsFromPass * FALLBACK_ATTACKER_SPEED_METERS_PER_SECOND
  const defenderTravel = defender
    ? integrateTravelDistance(defender.telemetry, EVENT_OFFSET_MS, playheadMs)
    : secondsFromPass * FALLBACK_DEFENDER_SPEED_METERS_PER_SECOND
  const rawAttackerDistance = TURN_ONE_DISTANCE_METERS + PASS_LEAD_METERS + attackerTravel
  const rawDefenderDistance = TURN_ONE_DISTANCE_METERS + defenderTravel
  const rawPairCenterDistanceMeters = (rawAttackerDistance + rawDefenderDistance) / 2
  const rawGapMeters = rawAttackerDistance - rawDefenderDistance
  const visualGapMeters = getReadableCinematicGap(rawGapMeters, playheadMs)
  const visualAttackerDistance = rawPairCenterDistanceMeters + visualGapMeters / 2
  const visualDefenderDistance = rawPairCenterDistanceMeters - visualGapMeters / 2

  return Object.freeze({
    attacker: createCarPlacement(visualAttackerDistance),
    defender: createCarPlacement(visualDefenderDistance),
    rawGapMeters,
    visualGapMeters,
    rawPairCenterDistanceMeters,
    visualPairCenterDistanceMeters: rawPairCenterDistanceMeters,
  })
}
