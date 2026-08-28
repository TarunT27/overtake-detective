import type {
  DriverPair,
  DrsEvidence,
  DrsState,
  EvidenceAvailability,
  EvidenceValue,
  IntervalValue,
  MetricDelta,
  NormalizedIntervalSample,
  NormalizedPositionSample,
  NormalizedReplayDriver,
  NormalizedTelemetrySample,
  SynchronizedComparison,
  SynchronizedDriverMetrics,
} from './types'

const MAX_TELEMETRY_GAP_MS = 750
const MAX_DISCRETE_CARRY_MS = 500
const MAX_CONTEXT_DISTANCE_MS = 3_000
const DEFAULT_DRIVER_PAIR: DriverPair = {
  attackerDriverNumber: 81,
  defenderDriverNumber: 16,
}

const byOffset = <T extends { readonly offsetMs: number }>(left: T, right: T) => (
  left.offsetMs - right.offsetMs
)

const unavailable = <T>(reason: string): EvidenceValue<T> => ({
  value: null,
  availability: 'unavailable',
  sampleKind: 'missing',
  sourceOffsetsMs: [],
  reason,
})

const sparse = <T>(sourceOffsetsMs: readonly number[], reason: string): EvidenceValue<T> => ({
  value: null,
  availability: 'sparse',
  sampleKind: 'missing',
  sourceOffsetsMs,
  reason,
})

function selectContinuous(
  samples: readonly NormalizedTelemetrySample[],
  replayOffsetMs: number,
  readValue: (sample: NormalizedTelemetrySample) => number,
): EvidenceValue<number> {
  const ordered = [...samples].sort(byOffset)
  const exact = ordered.find(({ offsetMs }) => offsetMs === replayOffsetMs)
  if (exact) {
    return {
      value: readValue(exact),
      availability: 'available',
      sampleKind: 'observed',
      sourceOffsetsMs: [exact.offsetMs],
    }
  }

  const afterIndex = ordered.findIndex(({ offsetMs }) => offsetMs > replayOffsetMs)
  if (afterIndex <= 0) {
    return unavailable('The replay offset is outside the available telemetry range.')
  }

  const before = ordered[afterIndex - 1]
  const after = ordered[afterIndex]
  const gapMs = after.offsetMs - before.offsetMs
  if (gapMs > MAX_TELEMETRY_GAP_MS) {
    return sparse([before.offsetMs, after.offsetMs], 'The bracketing telemetry samples are too far apart.')
  }

  const progress = (replayOffsetMs - before.offsetMs) / gapMs
  const beforeValue = readValue(before)
  const value = beforeValue + (readValue(after) - beforeValue) * progress
  return {
    value,
    availability: 'available',
    sampleKind: 'interpolated',
    sourceOffsetsMs: [before.offsetMs, after.offsetMs],
  }
}

function selectDiscrete<T>(
  samples: readonly NormalizedTelemetrySample[],
  replayOffsetMs: number,
  readValue: (sample: NormalizedTelemetrySample) => T,
): EvidenceValue<T> {
  const ordered = [...samples].sort(byOffset)
  const selected = ordered.filter(({ offsetMs }) => offsetMs <= replayOffsetMs).at(-1)
  if (!selected) {
    return unavailable('No prior telemetry state is available at the replay offset.')
  }
  if (selected.offsetMs === replayOffsetMs) {
    return {
      value: readValue(selected),
      availability: 'available',
      sampleKind: 'observed',
      sourceOffsetsMs: [selected.offsetMs],
    }
  }
  if (replayOffsetMs - selected.offsetMs > MAX_DISCRETE_CARRY_MS) {
    return sparse([selected.offsetMs], 'The prior telemetry state is stale.')
  }

  return {
    value: readValue(selected),
    availability: 'available',
    sampleKind: 'carried',
    sourceOffsetsMs: [selected.offsetMs],
  }
}

function selectCausalContext<T extends { readonly offsetMs: number }, V>(
  samples: readonly T[],
  replayOffsetMs: number,
  readValue: (sample: T) => V,
): EvidenceValue<V> {
  const selected = [...samples]
    .filter(({ offsetMs }) => offsetMs <= replayOffsetMs)
    .sort(byOffset)
    .at(-1)
  if (!selected) return unavailable('No prior context sample is available.')
  if (replayOffsetMs - selected.offsetMs > MAX_CONTEXT_DISTANCE_MS) {
    return sparse([selected.offsetMs], 'The prior context sample is stale.')
  }
  return {
    value: readValue(selected),
    availability: 'available',
    sampleKind: selected.offsetMs === replayOffsetMs ? 'observed' : 'nearest',
    sourceOffsetsMs: [selected.offsetMs],
  }
}

function selectNearestContext<T extends { readonly offsetMs: number }, V>(
  samples: readonly T[],
  replayOffsetMs: number,
  readValue: (sample: T) => V,
): EvidenceValue<V> {
  const selected = [...samples]
    .sort((left, right) => {
      const distanceDifference = Math.abs(left.offsetMs - replayOffsetMs) - Math.abs(right.offsetMs - replayOffsetMs)
      return distanceDifference === 0 ? byOffset(left, right) : distanceDifference
    })[0]

  if (!selected) return unavailable('No context sample is available.')
  if (Math.abs(selected.offsetMs - replayOffsetMs) > MAX_CONTEXT_DISTANCE_MS) {
    return sparse([selected.offsetMs], 'The nearest context sample is too far from the replay offset.')
  }

  return {
    value: readValue(selected),
    availability: 'available',
    sampleKind: selected.offsetMs === replayOffsetMs ? 'observed' : 'nearest',
    sourceOffsetsMs: [selected.offsetMs],
  }
}

function decodeDrs(code: number): DrsEvidence {
  const stateByCode: Readonly<Record<number, DrsState>> = {
    0: 'off',
    1: 'off',
    8: 'eligible',
    10: 'active',
    12: 'active',
    14: 'active',
  }
  return { code, state: stateByCode[code] ?? 'unknown' }
}

function selectTyreValue<T>(value: T | null, label: string): EvidenceValue<T> {
  return value === null
    ? unavailable(`No ${label} evidence is available.`)
    : {
        value,
        availability: 'available',
        sampleKind: 'static',
        sourceOffsetsMs: [],
      }
}

function selectDriverMetrics(driver: NormalizedReplayDriver, replayOffsetMs: number): SynchronizedDriverMetrics {
  return {
    driverNumber: driver.number,
    role: driver.role,
    metrics: {
      speedKph: selectContinuous(driver.telemetry, replayOffsetMs, ({ speedKph }) => speedKph),
      throttlePercent: selectContinuous(driver.telemetry, replayOffsetMs, ({ throttlePercent }) => throttlePercent),
      brakePercent: selectDiscrete(driver.telemetry, replayOffsetMs, ({ brakePercent }) => brakePercent),
      gear: selectDiscrete(driver.telemetry, replayOffsetMs, ({ gear }) => gear),
      rpm: selectContinuous(driver.telemetry, replayOffsetMs, ({ rpm }) => rpm),
      drs: selectDiscrete(driver.telemetry, replayOffsetMs, ({ drs }) => decodeDrs(drs)),
    },
    context: {
      gapToLeader: selectNearestContext<NormalizedIntervalSample, IntervalValue>(
        driver.intervals,
        replayOffsetMs,
        ({ gapToLeader }) => gapToLeader,
      ),
      intervalToAhead: selectNearestContext<NormalizedIntervalSample, IntervalValue>(
        driver.intervals,
        replayOffsetMs,
        ({ intervalToAhead }) => intervalToAhead,
      ),
      position: selectCausalContext<NormalizedPositionSample, number>(
        driver.positions,
        replayOffsetMs,
        ({ position }) => position,
      ),
    },
    tyre: {
      compound: selectTyreValue(driver.tyre.compound, 'tyre compound'),
      ageInLaps: selectTyreValue(driver.tyre.ageInLaps, 'tyre age'),
    },
  }
}

function deltaAvailability(left: EvidenceAvailability, right: EvidenceAvailability): EvidenceAvailability {
  if (left === 'sparse' || right === 'sparse') return 'sparse'
  return left === 'available' && right === 'available' ? 'available' : 'unavailable'
}

function selectDelta(
  attacker: EvidenceValue<unknown>,
  defender: EvidenceValue<unknown>,
  unit: MetricDelta['unit'],
): MetricDelta {
  const availability = deltaAvailability(attacker.availability, defender.availability)
  const hasNumericValues = typeof attacker.value === 'number' && typeof defender.value === 'number'
  return {
    value: availability === 'available' && hasNumericValues ? attacker.value - defender.value : null,
    availability: availability === 'available' && !hasNumericValues ? 'unavailable' : availability,
    unit,
  }
}

function findDriver(drivers: readonly NormalizedReplayDriver[], driverNumber: number) {
  const driver = drivers.find(({ number }) => number === driverNumber)
  if (!driver) throw new Error(`Normalized replay data is missing driver ${driverNumber}.`)
  return driver
}

export function selectSynchronizedDriverMetrics(
  drivers: readonly NormalizedReplayDriver[],
  replayOffsetMs: number,
  pair: DriverPair = DEFAULT_DRIVER_PAIR,
): SynchronizedComparison {
  if (!Number.isFinite(replayOffsetMs)) {
    throw new TypeError('Expected a finite replay offset in milliseconds.')
  }

  const attacker = selectDriverMetrics(findDriver(drivers, pair.attackerDriverNumber), replayOffsetMs)
  const defender = selectDriverMetrics(findDriver(drivers, pair.defenderDriverNumber), replayOffsetMs)

  return {
    replayOffsetMs,
    attacker,
    defender,
    deltas: {
      speedKph: selectDelta(attacker.metrics.speedKph, defender.metrics.speedKph, 'km/h'),
      throttlePercentagePoints: selectDelta(
        attacker.metrics.throttlePercent,
        defender.metrics.throttlePercent,
        'percentage-points',
      ),
      brakePercentagePoints: selectDelta(
        attacker.metrics.brakePercent,
        defender.metrics.brakePercent,
        'percentage-points',
      ),
      gear: selectDelta(attacker.metrics.gear, defender.metrics.gear, 'gear'),
      rpm: selectDelta(attacker.metrics.rpm, defender.metrics.rpm, 'rpm'),
      gapToLeaderSeconds: selectDelta(attacker.context.gapToLeader, defender.context.gapToLeader, 'seconds'),
      intervalToAheadSeconds: selectDelta(
        attacker.context.intervalToAhead,
        defender.context.intervalToAhead,
        'seconds',
      ),
      tyreAgeLaps: selectDelta(attacker.tyre.ageInLaps, defender.tyre.ageInLaps, 'laps'),
      position: selectDelta(attacker.context.position, defender.context.position, 'position'),
    },
  }
}
