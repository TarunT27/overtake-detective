import { describe, expect, it } from 'vitest'
import {
  createLocationSeries,
  interpolateLocation,
  sampleLatestKnown,
} from './sampling'

describe('replay stream sampling', () => {
  it('linearly interpolates location between adjacent samples', () => {
    const series = createLocationSeries([
      { offsetMs: 0, x: 0, y: 10, z: -2 },
      { offsetMs: 1_000, x: 20, y: 30, z: 2 },
    ])

    expect(interpolateLocation(series, 250)).toEqual({
      offsetMs: 250,
      x: 5,
      y: 15,
      z: -1,
      source: 'interpolated',
      beforeOffsetMs: 0,
      afterOffsetMs: 1_000,
      stale: false,
    })
  })

  it('returns exact samples and does not extrapolate before the first location', () => {
    const series = createLocationSeries([
      { offsetMs: 100, x: 1, y: 2, z: 3 },
      { offsetMs: 200, x: 4, y: 5, z: 6 },
    ])

    expect(interpolateLocation(series, 100)?.source).toBe('exact')
    expect(interpolateLocation(series, 99)).toBeNull()
  })

  it('holds the previous point as stale instead of interpolating across an oversized gap', () => {
    const series = createLocationSeries([
      { offsetMs: 0, x: 1, y: 2, z: 3 },
      { offsetMs: 2_000, x: 9, y: 10, z: 11 },
    ])

    expect(interpolateLocation(series, 1_000, { maxGapMs: 1_200 })).toMatchObject({
      offsetMs: 1_000,
      x: 1,
      y: 2,
      z: 3,
      source: 'held',
      stale: true,
    })
  })

  it('sorts and de-duplicates locations without mutating caller data', () => {
    const input = [
      { offsetMs: 200, x: 2, y: 2, z: 2 },
      { offsetMs: 100, x: 1, y: 1, z: 1 },
      { offsetMs: 200, x: 3, y: 3, z: 3 },
    ] as const
    const before = structuredClone(input)
    const series = createLocationSeries(input)

    expect(series.samples).toEqual([
      { offsetMs: 100, x: 1, y: 1, z: 1 },
      { offsetMs: 200, x: 3, y: 3, z: 3 },
    ])
    expect(input).toEqual(before)
  })

  it('samples telemetry from the latest known value without future look-ahead', () => {
    const samples = [
      { offsetMs: 100, speedKph: 300 },
      { offsetMs: 200, speedKph: 310 },
    ] as const

    expect(sampleLatestKnown(samples, 99)).toEqual({
      sample: null,
      ageMs: null,
      freshness: 'missing',
    })
    expect(sampleLatestKnown(samples, 150)).toEqual({
      sample: samples[0],
      ageMs: 50,
      freshness: 'fresh',
    })
    expect(sampleLatestKnown(samples, 1_500, { staleAfterMs: 1_000 })).toEqual({
      sample: samples[1],
      ageMs: 1_300,
      freshness: 'stale',
    })
  })
})
