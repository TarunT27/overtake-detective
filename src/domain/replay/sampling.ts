import type {
  InterpolatedLocation,
  LatestKnownSample,
  LocationSample,
  LocationSeries,
  TimedSample,
} from './types'

const DEFAULT_MAX_INTERPOLATION_GAP_MS = 1_200
const DEFAULT_STALE_AFTER_MS = 1_000

function assertFinite(value: number, label: string) {
  if (!Number.isFinite(value)) throw new Error(`${label} must be a finite number.`)
}

function upperBound<T extends TimedSample>(samples: readonly T[], playheadMs: number) {
  let low = 0
  let high = samples.length

  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    if (samples[middle].offsetMs <= playheadMs) low = middle + 1
    else high = middle
  }

  return low
}

export function createLocationSeries(samples: readonly LocationSample[]): LocationSeries {
  const ordered = samples
    .map((sample, sourceIndex) => {
      assertFinite(sample.offsetMs, 'Location offset')
      assertFinite(sample.x, 'Location x')
      assertFinite(sample.y, 'Location y')
      assertFinite(sample.z, 'Location z')
      return { sample: { ...sample }, sourceIndex }
    })
    .sort((left, right) => left.sample.offsetMs - right.sample.offsetMs || left.sourceIndex - right.sourceIndex)

  const byOffset = new Map<number, LocationSample>()
  ordered.forEach(({ sample }) => byOffset.set(sample.offsetMs, Object.freeze(sample)))

  return Object.freeze({ samples: Object.freeze([...byOffset.values()]) })
}

interface LatestKnownOptions {
  readonly staleAfterMs?: number
}

export function sampleLatestKnown<T extends TimedSample>(
  samples: readonly T[],
  playheadMs: number,
  options: LatestKnownOptions = {},
): LatestKnownSample<T> {
  assertFinite(playheadMs, 'Replay position')
  const index = upperBound(samples, playheadMs) - 1
  if (index < 0) return { sample: null, ageMs: null, freshness: 'missing' }

  const sample = samples[index]
  const ageMs = playheadMs - sample.offsetMs
  const staleAfterMs = options.staleAfterMs ?? DEFAULT_STALE_AFTER_MS
  return {
    sample,
    ageMs,
    freshness: ageMs > staleAfterMs ? 'stale' : 'fresh',
  }
}

interface InterpolationOptions {
  readonly maxGapMs?: number
}

function heldLocation(
  sample: LocationSample,
  playheadMs: number,
  afterOffsetMs: number,
): InterpolatedLocation {
  return {
    ...sample,
    offsetMs: playheadMs,
    source: 'held',
    beforeOffsetMs: sample.offsetMs,
    afterOffsetMs,
    stale: true,
  }
}

export function interpolateLocation(
  series: LocationSeries,
  playheadMs: number,
  options: InterpolationOptions = {},
): InterpolatedLocation | null {
  assertFinite(playheadMs, 'Replay position')
  const { samples } = series
  const insertionIndex = upperBound(samples, playheadMs)
  const before = samples[insertionIndex - 1]
  const after = samples[insertionIndex]

  if (!before) return null
  if (before.offsetMs === playheadMs) {
    return {
      ...before,
      source: 'exact',
      beforeOffsetMs: before.offsetMs,
      afterOffsetMs: before.offsetMs,
      stale: false,
    }
  }
  if (!after) return heldLocation(before, playheadMs, before.offsetMs)

  const gapMs = after.offsetMs - before.offsetMs
  if (gapMs > (options.maxGapMs ?? DEFAULT_MAX_INTERPOLATION_GAP_MS)) {
    return heldLocation(before, playheadMs, after.offsetMs)
  }

  const ratio = (playheadMs - before.offsetMs) / gapMs
  return {
    offsetMs: playheadMs,
    x: before.x + (after.x - before.x) * ratio,
    y: before.y + (after.y - before.y) * ratio,
    z: before.z + (after.z - before.z) * ratio,
    source: 'interpolated',
    beforeOffsetMs: before.offsetMs,
    afterOffsetMs: after.offsetMs,
    stale: false,
  }
}
