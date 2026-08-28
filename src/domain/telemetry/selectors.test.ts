import { describe, expect, it } from 'vitest'
import bakuReplayPack from '../../../data-packs/2024-azerbaijan-piastri-leclerc-lap-20/replay-pack.json'
import {
  selectSynchronizedDriverMetrics,
  selectVerifiedOvertakeSummary,
  type NormalizedReplay,
  type NormalizedReplayDriver,
} from './index'

const telemetrySample = (
  offsetMs: number,
  speedKph: number,
  overrides: Partial<NormalizedReplayDriver['telemetry'][number]> = {},
) => ({
  offsetMs,
  speedKph,
  throttlePercent: 100,
  brakePercent: 0,
  drs: 0,
  gear: 8,
  rpm: 11_000,
  ...overrides,
})

const driver = (
  number: number,
  telemetry: NormalizedReplayDriver['telemetry'],
  overrides: Partial<NormalizedReplayDriver> = {},
): NormalizedReplayDriver => ({
  number,
  role: number === 81 ? 'attacker' : 'defender',
  name: number === 81 ? 'Oscar PIASTRI' : 'Charles LECLERC',
  acronym: number === 81 ? 'PIA' : 'LEC',
  tyre: { compound: 'HARD', ageInLaps: number === 81 ? 4 : 3 },
  telemetry,
  positions: [
    { offsetMs: 0, position: number === 81 ? 2 : 1 },
    { offsetMs: 500, position: number === 81 ? 1 : 2 },
  ],
  intervals: [
    { offsetMs: 0, gapToLeader: number === 81 ? 0.5 : 0, intervalToAhead: number === 81 ? 0.5 : 0 },
    { offsetMs: 500, gapToLeader: number === 81 ? 0 : 0.1, intervalToAhead: number === 81 ? 0 : 0.1 },
  ],
  ...overrides,
})

describe('selectSynchronizedDriverMetrics', () => {
  it('synchronizes continuous and discrete metrics without mutating samples', () => {
    const drivers = [
      driver(81, [
        telemetrySample(0, 300, { throttlePercent: 80, gear: 7, rpm: 10_000 }),
        telemetrySample(500, 320, { throttlePercent: 100, brakePercent: 100, drs: 12, rpm: 12_000 }),
      ]),
      driver(16, [
        telemetrySample(0, 300, { throttlePercent: 90, gear: 8, rpm: 10_500 }),
        telemetrySample(500, 310, { throttlePercent: 100, gear: 7, rpm: 11_500 }),
      ]),
    ] as const
    const original = structuredClone(drivers)

    const result = selectSynchronizedDriverMetrics(drivers, 250)

    expect(result.attacker.metrics.speedKph).toEqual(expect.objectContaining({
      value: 310,
      availability: 'available',
      sampleKind: 'interpolated',
      sourceOffsetsMs: [0, 500],
    }))
    expect(result.attacker.metrics.gear.value).toBe(7)
    expect(result.attacker.metrics.brakePercent.value).toBe(0)
    expect(result.attacker.metrics.drs.value).toEqual({ code: 0, state: 'off' })
    expect(result.deltas.speedKph).toEqual(expect.objectContaining({ value: 5, availability: 'available' }))
    expect(result.deltas.throttlePercentagePoints.value).toBe(-5)
    expect(drivers).toEqual(original)
  })

  it('allows interpolation at the maximum gap and flags larger gaps as sparse', () => {
    const atBoundary = selectSynchronizedDriverMetrics([
      driver(81, [telemetrySample(0, 300), telemetrySample(750, 330)]),
      driver(16, [telemetrySample(0, 290), telemetrySample(750, 320)]),
    ], 375)
    const beyondBoundary = selectSynchronizedDriverMetrics([
      driver(81, [telemetrySample(0, 300), telemetrySample(751, 330)]),
      driver(16, [telemetrySample(0, 290), telemetrySample(751, 320)]),
    ], 375)

    expect(atBoundary.attacker.metrics.speedKph.value).toBe(315)
    expect(beyondBoundary.attacker.metrics.speedKph).toEqual(expect.objectContaining({
      value: null,
      availability: 'sparse',
      sourceOffsetsMs: [0, 751],
    }))
    expect(beyondBoundary.deltas.speedKph.availability).toBe('sparse')
  })

  it('carries discrete telemetry only from the past for at most 500ms', () => {
    const drivers = [
      driver(81, [
        telemetrySample(0, 300, { brakePercent: 0, drs: 3, gear: 7 }),
        telemetrySample(1_000, 250, { brakePercent: 100, drs: 12, gear: 4 }),
      ]),
      driver(16, [
        telemetrySample(0, 290, { brakePercent: 0, drs: 8, gear: 8 }),
        telemetrySample(1_000, 240, { brakePercent: 100, drs: 10, gear: 5 }),
      ]),
    ]

    const accepted = selectSynchronizedDriverMetrics(drivers, 500)
    const stale = selectSynchronizedDriverMetrics(drivers, 501)

    expect(accepted.attacker.metrics.gear).toEqual(expect.objectContaining({
      value: 7,
      availability: 'available',
      sampleKind: 'carried',
      sourceOffsetsMs: [0],
    }))
    expect(accepted.attacker.metrics.drs.value).toEqual({ code: 3, state: 'unknown' })
    expect(accepted.defender.metrics.drs.value).toEqual({ code: 8, state: 'eligible' })
    expect(selectSynchronizedDriverMetrics(drivers, 1_000).attacker.metrics.drs.value).toEqual({
      code: 12,
      state: 'active',
    })
    expect(stale.attacker.metrics.brakePercent.availability).toBe('sparse')
  })

  it('does not extrapolate before or after the available telemetry range', () => {
    const drivers = [
      driver(81, [telemetrySample(100, 300), telemetrySample(500, 320)]),
      driver(16, [telemetrySample(100, 290), telemetrySample(500, 310)]),
    ]

    const before = selectSynchronizedDriverMetrics(drivers, 99)
    const after = selectSynchronizedDriverMetrics(drivers, 501)

    expect(before.attacker.metrics.speedKph.availability).toBe('unavailable')
    expect(after.defender.metrics.speedKph.availability).toBe('unavailable')
  })

  it('reports missing interval, position, and tyre evidence instead of fabricating values', () => {
    const drivers = [
      driver(81, [telemetrySample(0, 300)], {
        intervals: [],
        positions: [],
        tyre: { compound: null, ageInLaps: null },
      }),
      driver(16, [telemetrySample(0, 290)], {
        intervals: [],
        positions: [],
        tyre: { compound: null, ageInLaps: null },
      }),
    ]

    const result = selectSynchronizedDriverMetrics(drivers, 0)

    expect(result.attacker.context.gapToLeader.availability).toBe('unavailable')
    expect(result.attacker.context.position.value).toBeNull()
    expect(result.attacker.tyre.compound.availability).toBe('unavailable')
    expect(result.deltas.position.availability).toBe('unavailable')
    expect(result.deltas.tyreAgeLaps.availability).toBe('unavailable')
  })

  it('uses bounded nearest samples for slow interval streams', () => {
    const result = selectSynchronizedDriverMetrics([
      driver(81, [telemetrySample(0, 300)], {
        intervals: [{ offsetMs: 2_000, gapToLeader: 0.3, intervalToAhead: 0.3 }],
      }),
      driver(16, [telemetrySample(0, 290)], {
        intervals: [{ offsetMs: 2_000, gapToLeader: 0, intervalToAhead: null }],
      }),
    ], 0)

    expect(result.attacker.context.gapToLeader).toEqual(expect.objectContaining({
      value: 0.3,
      availability: 'available',
      sampleKind: 'nearest',
    }))
    expect(result.defender.context.intervalToAhead.value).toBeNull()
  })

  it('preserves textual intervals and does not create numeric deltas from them', () => {
    const result = selectSynchronizedDriverMetrics([
      driver(81, [telemetrySample(0, 300)], {
        intervals: [{ offsetMs: 0, gapToLeader: '+1 LAP', intervalToAhead: '+1 LAP' }],
      }),
      driver(16, [telemetrySample(0, 290)], {
        intervals: [{ offsetMs: 0, gapToLeader: 0, intervalToAhead: null }],
      }),
    ], 0)

    expect(result.attacker.context.gapToLeader.value).toBe('+1 LAP')
    expect(result.deltas.gapToLeaderSeconds).toEqual({
      value: null,
      availability: 'unavailable',
      unit: 'seconds',
    })
  })

  it('synchronizes the committed Baku fixture at the overtake timestamp', () => {
    const replay = bakuReplayPack as unknown as NormalizedReplay

    const result = selectSynchronizedDriverMetrics(replay.drivers, replay.event.offsetMs)

    expect(result.attacker.metrics.speedKph.value).toBeCloseTo(108.88, 5)
    expect(result.defender.metrics.speedKph.value).toBeCloseTo(89.92, 5)
    expect(result.attacker.metrics.gear.value).toBe(2)
    expect(result.defender.metrics.gear.value).toBe(3)
    expect(result.attacker.context.gapToLeader.value).toBe(0)
    expect(result.defender.context.gapToLeader.value).toBe(0.046)
    expect(result.attacker.context.position.value).toBe(1)
    expect(result.defender.context.position.value).toBe(2)
    expect(result.attacker.tyre.ageInLaps.value).toBe(4)
    expect(result.defender.tyre.ageInLaps.value).toBe(3)
  })

  it('rejects invalid timestamps and missing requested drivers', () => {
    const drivers = [driver(81, [telemetrySample(0, 300)])]

    expect(() => selectSynchronizedDriverMetrics(drivers, Number.NaN)).toThrow(/finite replay offset/i)
    expect(() => selectSynchronizedDriverMetrics(drivers, 0)).toThrow(/driver 16/i)
  })
})

describe('selectVerifiedOvertakeSummary', () => {
  const bakuReplay = bakuReplayPack as unknown as NormalizedReplay

  it('returns only the supported Baku overtake claims', () => {
    const summary = selectVerifiedOvertakeSummary(bakuReplay)

    expect(summary.status).toBe('verified')
    expect(summary.facts.approachSpeed).toEqual({
      attackerKph: 341,
      defenderKph: 322,
      deltaKph: 19,
      availability: 'available',
    })
    expect(summary.facts.firstRegisteredBrake).toEqual({
      attackerOffsetMs: 14_215,
      defenderOffsetMs: 14_215,
      sameTimestamp: true,
      availability: 'available',
    })
    expect(summary.facts.positionChange).toEqual({
      attackerFrom: 2,
      attackerTo: 1,
      defenderFrom: 1,
      defenderTo: 2,
      availability: 'available',
    })
    expect(summary.claims.map(({ id }) => id)).toEqual([
      'higher-approach-speed',
      'same-first-registered-brake',
      'position-change-to-p1',
    ])
  })

  it('explicitly flags a later-braking-distance claim as unsupported', () => {
    const summary = selectVerifiedOvertakeSummary(bakuReplay)

    expect(summary.unsupportedClaims).toContainEqual(expect.objectContaining({
      id: 'later-braking-distance',
      example: 'braked 12m later',
      status: 'unsupported',
    }))
    expect(summary.claims.map(({ statement }) => statement).join(' ')).not.toMatch(/12m later/i)
  })

  it('withholds claims when the candidate has not been corroborated', () => {
    const unverifiedReplay: NormalizedReplay = {
      ...bakuReplay,
      validation: { ...bakuReplay.validation, positionSwapConfirmed: false },
    }

    const summary = selectVerifiedOvertakeSummary(unverifiedReplay)

    expect(summary.status).toBe('insufficient-evidence')
    expect(summary.claims).toEqual([])
    expect(summary.limitations).toContain('The position swap has not been corroborated.')
  })

  it.each([
    ['sourceOvertakeMatched', 'The source overtake record has not been matched.'],
    ['noPitEventInWindow', 'Pit-lane context overlaps the candidate window.'],
    ['bothDriversHaveTelemetry', 'Both drivers do not have telemetry coverage.'],
  ] as const)('withholds claims when %s is false', (validationKey, limitation) => {
    const unverifiedReplay: NormalizedReplay = {
      ...bakuReplay,
      validation: { ...bakuReplay.validation, [validationKey]: false },
    }

    const summary = selectVerifiedOvertakeSummary(unverifiedReplay)

    expect(summary.status).toBe('insufficient-evidence')
    expect(summary.claims).toEqual([])
    expect(summary.limitations).toContain(limitation)
  })

  it('withholds brake and speed claims when brake telemetry is missing', () => {
    const replayWithoutBrake: NormalizedReplay = {
      ...bakuReplay,
      drivers: bakuReplay.drivers.map((candidate) => ({
        ...candidate,
        telemetry: candidate.telemetry.map((sample) => ({ ...sample, brakePercent: 0 })),
      })),
    }

    const summary = selectVerifiedOvertakeSummary(replayWithoutBrake)

    expect(summary.status).toBe('verified')
    expect(summary.facts.firstRegisteredBrake.availability).toBe('unavailable')
    expect(summary.facts.approachSpeed.availability).toBe('unavailable')
    expect(summary.claims.map(({ id }) => id)).toEqual(['position-change-to-p1'])
  })

  it('does not trust a telemetry validation flag when a driver stream is empty', () => {
    const replayWithEmptyTelemetry: NormalizedReplay = {
      ...bakuReplay,
      drivers: bakuReplay.drivers.map((candidate) => candidate.number === 81
        ? { ...candidate, telemetry: [] }
        : candidate),
    }

    const summary = selectVerifiedOvertakeSummary(replayWithEmptyTelemetry)

    expect(summary.status).toBe('insufficient-evidence')
    expect(summary.claims).toEqual([])
  })
})
