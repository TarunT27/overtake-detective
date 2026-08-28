import type {
  NormalizedReplayPack,
  ReplayDriver,
  ReplayTelemetrySample,
} from '../../data/replayPack/replayPackLoader'

const STANDARD_GRAVITY_METERS_PER_SECOND_SQUARED = 9.80665
const MAX_SCORED_SPEED_GAP_KPH = 30
const SPEED_COMPONENT_MAX_POINTS = 60
const CONFIRMED_SWAP_POINTS = 40

export type LapTimeDeltaInsight = {
  readonly status: 'available'
  readonly attackerMinusDefenderSeconds: number
  readonly absoluteSeconds: number
  readonly fasterDriverNumber: number | null
} | {
  readonly status: 'unavailable'
  readonly reason: 'Both finite lap durations are required.'
}

export type EstimatedPeakDeceleration = {
  readonly status: 'available'
  readonly driverNumber: number
  readonly estimatedPeakG: number
  readonly fromOffsetMs: number
  readonly toOffsetMs: number
  readonly method: 'adjacent-speed-finite-difference'
} | {
  readonly status: 'unavailable'
  readonly driverNumber: number
  readonly reason: 'At least one adjacent finite speed pair with a positive time delta is required.'
  readonly method: 'adjacent-speed-finite-difference'
}

export type BrakePointInsight = {
  readonly status: 'aligned' | 'offset'
  readonly evidence: 'first-recorded-brake-sample'
  readonly attackerOffsetMs: number
  readonly defenderOffsetMs: number
  readonly attackerMinusDefenderMs: number
  readonly sameTimestamp: boolean
} | {
  readonly status: 'unavailable'
  readonly reason: 'Both drivers need a finite first recorded brake sample.'
}

export type EvidenceBasedDifficultyLabel = 'low' | 'medium' | 'high'

export interface EvidenceBasedDifficultyInsight {
  readonly kind: 'deterministic-evidence-score'
  readonly formulaVersion: 'speed-gap-and-swap-v1'
  readonly score: number
  readonly label: EvidenceBasedDifficultyLabel
  readonly evidenceCompleteness: 'complete' | 'partial'
  readonly inputs: {
    readonly observedPeakSpeedDeltaKph: number | null
    readonly positionSwapConfirmed: boolean
  }
  readonly basis: readonly string[]
}

export interface CinematicInsights {
  readonly attackerDriverNumber: number
  readonly defenderDriverNumber: number
  readonly lapTimeDelta: LapTimeDeltaInsight
  readonly estimatedPeakLongitudinalDecelerationG: {
    readonly attacker: EstimatedPeakDeceleration
    readonly defender: EstimatedPeakDeceleration
  }
  readonly brakePoint: BrakePointInsight
  readonly evidenceBasedDifficulty: EvidenceBasedDifficultyInsight
}

export type CinematicInsightsSource = NormalizedReplayPack | readonly ReplayDriver[]

function roundTo(value: number, decimalPlaces: number) {
  const factor = 10 ** decimalPlaces
  return Math.round((value + Number.EPSILON) * factor) / factor
}

function deepFreeze<T>(value: T): T {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value

  for (const property of Reflect.ownKeys(value)) {
    deepFreeze(Reflect.get(value, property))
  }
  return Object.freeze(value)
}

function isReplayPack(source: CinematicInsightsSource): source is NormalizedReplayPack {
  return !Array.isArray(source)
}

function selectDrivers(source: CinematicInsightsSource) {
  const drivers = isReplayPack(source) ? source.drivers : source
  if (drivers.length !== 2) {
    throw new Error('Cinematic insights require exactly two drivers.')
  }

  const attacker = drivers.find(({ role }) => role === 'attacker')
  const defender = drivers.find(({ role }) => role === 'defender')
  if (!attacker || !defender) {
    throw new Error('Cinematic insights require one attacker and one defender.')
  }

  return { attacker, defender }
}

function deriveLapTimeDelta(attacker: ReplayDriver, defender: ReplayDriver): LapTimeDeltaInsight {
  const attackerDuration = attacker.lap.durationSeconds
  const defenderDuration = defender.lap.durationSeconds
  const hasFiniteDurations = attackerDuration !== null
    && defenderDuration !== null
    && Number.isFinite(attackerDuration)
    && Number.isFinite(defenderDuration)
    && attackerDuration > 0
    && defenderDuration > 0

  if (!hasFiniteDurations) {
    return { status: 'unavailable', reason: 'Both finite lap durations are required.' }
  }

  const attackerMinusDefenderSeconds = roundTo(attackerDuration - defenderDuration, 3)
  const fasterDriverNumber = attackerMinusDefenderSeconds === 0
    ? null
    : attackerMinusDefenderSeconds < 0 ? attacker.number : defender.number

  return {
    status: 'available',
    attackerMinusDefenderSeconds,
    absoluteSeconds: Math.abs(attackerMinusDefenderSeconds),
    fasterDriverNumber,
  }
}

function estimatePeakLongitudinalDeceleration(
  driver: ReplayDriver,
): EstimatedPeakDeceleration {
  const orderedSamples = [...driver.telemetry]
    .filter(({ offsetMs }) => Number.isFinite(offsetMs))
    .sort((left, right) => left.offsetMs - right.offsetMs)
  let peak: { estimatedPeakG: number; fromOffsetMs: number; toOffsetMs: number } | null = null
  let previous = orderedSamples[0]

  for (let index = 1; index < orderedSamples.length; index += 1) {
    const current = orderedSamples[index]
    if (!previous) {
      previous = current
      continue
    }
    const deltaTimeMs = current.offsetMs - previous.offsetMs
    const hasValidPair = Number.isFinite(deltaTimeMs)
      && deltaTimeMs > 0
      && isFiniteNonNegativeSpeed(previous)
      && isFiniteNonNegativeSpeed(current)
    if (!hasValidPair) {
      // A duplicate timestamp cannot define acceleration and does not displace the
      // preceding unique sample. Invalid speeds do form a gap and are not bridged.
      if (deltaTimeMs > 0) previous = current
      continue
    }

    const deltaTimeSeconds = deltaTimeMs / 1_000
    const speedDropMetersPerSecond = (previous.speedKph - current.speedKph) / 3.6
    const estimatedG = Math.max(
      0,
      speedDropMetersPerSecond
        / deltaTimeSeconds
        / STANDARD_GRAVITY_METERS_PER_SECOND_SQUARED,
    )
    if (!Number.isFinite(estimatedG)) continue

    if (peak === null || estimatedG > peak.estimatedPeakG) {
      peak = {
        estimatedPeakG: estimatedG,
        fromOffsetMs: previous.offsetMs,
        toOffsetMs: current.offsetMs,
      }
    }
    previous = current
  }

  if (peak === null) {
    return {
      status: 'unavailable',
      driverNumber: driver.number,
      reason: 'At least one adjacent finite speed pair with a positive time delta is required.',
      method: 'adjacent-speed-finite-difference',
    }
  }

  return {
    status: 'available',
    driverNumber: driver.number,
    estimatedPeakG: roundTo(peak.estimatedPeakG, 4),
    fromOffsetMs: peak.fromOffsetMs,
    toOffsetMs: peak.toOffsetMs,
    method: 'adjacent-speed-finite-difference',
  }
}

function isFiniteNonNegativeSpeed(sample: ReplayTelemetrySample) {
  return Number.isFinite(sample.speedKph) && sample.speedKph >= 0
}

function selectFirstRecordedBrakeOffset(driver: ReplayDriver) {
  const firstBrake = [...driver.telemetry]
    .filter(({ offsetMs, brakePercent }) => (
      Number.isFinite(offsetMs)
      && Number.isFinite(brakePercent)
      && brakePercent > 0
    ))
    .sort((left, right) => left.offsetMs - right.offsetMs)[0]
  return firstBrake?.offsetMs
}

function deriveBrakePoint(attacker: ReplayDriver, defender: ReplayDriver): BrakePointInsight {
  const attackerOffsetMs = selectFirstRecordedBrakeOffset(attacker)
  const defenderOffsetMs = selectFirstRecordedBrakeOffset(defender)
  if (attackerOffsetMs === undefined || defenderOffsetMs === undefined) {
    return {
      status: 'unavailable',
      reason: 'Both drivers need a finite first recorded brake sample.',
    }
  }

  const sameTimestamp = attackerOffsetMs === defenderOffsetMs
  return {
    status: sameTimestamp ? 'aligned' : 'offset',
    evidence: 'first-recorded-brake-sample',
    attackerOffsetMs,
    defenderOffsetMs,
    attackerMinusDefenderMs: attackerOffsetMs - defenderOffsetMs,
    sameTimestamp,
  }
}

function maximumObservedSpeed(driver: ReplayDriver) {
  const finiteSpeeds = driver.telemetry
    .map(({ speedKph }) => speedKph)
    .filter((speedKph) => Number.isFinite(speedKph) && speedKph >= 0)
  return finiteSpeeds.length > 0 ? Math.max(...finiteSpeeds) : null
}

function inferPositionSwap(attacker: ReplayDriver, defender: ReplayDriver) {
  const orderedPositions = (driver: ReplayDriver) => [...driver.positions]
    .filter(({ offsetMs, position }) => Number.isFinite(offsetMs) && Number.isFinite(position))
    .sort((left, right) => left.offsetMs - right.offsetMs)
  const attackerPositions = orderedPositions(attacker)
  const defenderPositions = orderedPositions(defender)
  const attackerFirst = attackerPositions[0]?.position
  const attackerLast = attackerPositions.at(-1)?.position
  const defenderFirst = defenderPositions[0]?.position
  const defenderLast = defenderPositions.at(-1)?.position

  if (
    attackerFirst === undefined
    || attackerLast === undefined
    || defenderFirst === undefined
    || defenderLast === undefined
  ) return false

  return attackerFirst > defenderFirst && attackerLast < defenderLast
}

function difficultyLabel(score: number): EvidenceBasedDifficultyLabel {
  if (score >= 70) return 'high'
  if (score >= 35) return 'medium'
  return 'low'
}

function deriveEvidenceBasedDifficulty(
  attacker: ReplayDriver,
  defender: ReplayDriver,
  positionSwapConfirmed: boolean,
): EvidenceBasedDifficultyInsight {
  const attackerPeakSpeed = maximumObservedSpeed(attacker)
  const defenderPeakSpeed = maximumObservedSpeed(defender)
  const speedDeltaKph = attackerPeakSpeed === null || defenderPeakSpeed === null
    ? null
    : roundTo(attackerPeakSpeed - defenderPeakSpeed, 3)

  /*
   * Transparent descriptive formula, not an AI prediction or certainty claim:
   * - up to 60 points from |observed attacker peak - defender peak|, capped at 30 km/h;
   * - 40 points only when the recorded evidence confirms a position-order reversal.
   * Labels: low 0-34, medium 35-69, high 70-100.
   */
  const speedPoints = speedDeltaKph === null
    ? 0
    : Math.round(
        Math.min(Math.abs(speedDeltaKph), MAX_SCORED_SPEED_GAP_KPH)
          / MAX_SCORED_SPEED_GAP_KPH
          * SPEED_COMPONENT_MAX_POINTS,
      )
  const swapPoints = positionSwapConfirmed ? CONFIRMED_SWAP_POINTS : 0
  const score = speedPoints + swapPoints
  const speedBasis = speedDeltaKph === null
    ? 'No speed-gap points awarded because finite telemetry speeds are unavailable.'
    : `Observed peak-speed gap contributed ${speedPoints} of 60 points.`
  const swapBasis = positionSwapConfirmed
    ? 'Confirmed position swap contributed 40 of 40 points.'
    : 'No points awarded because the position swap is not confirmed.'

  return {
    kind: 'deterministic-evidence-score',
    formulaVersion: 'speed-gap-and-swap-v1',
    score,
    label: difficultyLabel(score),
    evidenceCompleteness: speedDeltaKph !== null && positionSwapConfirmed ? 'complete' : 'partial',
    inputs: {
      observedPeakSpeedDeltaKph: speedDeltaKph,
      positionSwapConfirmed,
    },
    basis: [speedBasis, swapBasis],
  }
}

export function deriveCinematicInsights(source: CinematicInsightsSource): CinematicInsights {
  const { attacker, defender } = selectDrivers(source)
  const positionSwapConfirmed = isReplayPack(source)
    ? source.event.corroboration.positionSwapConfirmed
    : inferPositionSwap(attacker, defender)

  return deepFreeze({
    attackerDriverNumber: attacker.number,
    defenderDriverNumber: defender.number,
    lapTimeDelta: deriveLapTimeDelta(attacker, defender),
    estimatedPeakLongitudinalDecelerationG: {
      attacker: estimatePeakLongitudinalDeceleration(attacker),
      defender: estimatePeakLongitudinalDeceleration(defender),
    },
    brakePoint: deriveBrakePoint(attacker, defender),
    evidenceBasedDifficulty: deriveEvidenceBasedDifficulty(
      attacker,
      defender,
      positionSwapConfirmed,
    ),
  })
}
