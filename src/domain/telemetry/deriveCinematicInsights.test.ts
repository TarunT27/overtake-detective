import { describe, expect, it } from 'vitest'
import type {
  NormalizedReplayPack,
  ReplayDriver,
  ReplayTelemetrySample,
} from '../../data/replayPack/replayPackLoader'
import { deriveCinematicInsights } from './deriveCinematicInsights'

const telemetrySample = (
  offsetMs: number,
  speedKph: number,
  brakePercent = 0,
): ReplayTelemetrySample => ({
  offsetMs,
  speedKph,
  throttlePercent: brakePercent > 0 ? 0 : 100,
  brakePercent,
  drs: 0,
  gear: 8,
  rpm: 11_000,
})

const driver = (
  role: ReplayDriver['role'],
  telemetry: readonly ReplayTelemetrySample[],
  overrides: Partial<ReplayDriver> = {},
): ReplayDriver => {
  const isAttacker = role === 'attacker'
  return {
    number: isAttacker ? 81 : 16,
    role,
    name: isAttacker ? 'Oscar Piastri' : 'Charles Leclerc',
    acronym: isAttacker ? 'PIA' : 'LEC',
    team: isAttacker ? 'McLaren' : 'Ferrari',
    teamColour: isAttacker ? '#ff8700' : '#e8002d',
    lap: {
      number: 20,
      startedAt: '2024-09-15T11:42:00.000Z',
      durationSeconds: isAttacker ? 80 : 80.5,
    },
    tyreAtEvent: { compound: 'HARD', ageInLaps: isAttacker ? 4 : 3 },
    telemetry,
    telemetrySummary: {
      maximumSpeedKph: Math.max(...telemetry.map(({ speedKph }) => speedKph)),
      firstBrakeOffsetMs: telemetry.find(({ brakePercent }) => brakePercent > 0)?.offsetMs ?? null,
    },
    locations: [{ offsetMs: 0, x: 0, y: 0, z: 0 }],
    positions: [
      { offsetMs: 0, position: isAttacker ? 2 : 1 },
      { offsetMs: 2_000, position: isAttacker ? 1 : 2 },
    ],
    intervals: [],
    ...overrides,
  }
}

const replayPack = (
  drivers: readonly ReplayDriver[],
  positionSwapConfirmed = true,
): NormalizedReplayPack => ({
  id: 'test-replay',
  schemaVersion: 1,
  generatedAt: '2024-09-16T00:00:00.000Z',
  source: {
    provider: 'OpenF1',
    sessionKey: 1,
    meetingKey: 1,
    requests: [],
  },
  meeting: { name: 'Azerbaijan Grand Prix', circuit: 'Baku City Circuit' },
  clock: {
    startMs: 0,
    endMs: 40_000,
    durationMs: 40_000,
    eventOffsetMs: 16_619,
    sourceStartsAt: '2024-09-15T11:42:00.000Z',
    sourceEndsAt: '2024-09-15T11:42:40.000Z',
  },
  event: {
    lapNumber: 20,
    corner: 'Turn 1',
    sourceCandidate: {
      kind: 'openf1-overtake-candidate',
      status: 'uncorroborated',
      at: '2024-09-15T11:42:16.619Z',
      attackerDriverNumber: 81,
      defenderDriverNumber: 16,
      attackerPositionAfter: 1,
    },
    corroboration: {
      status: positionSwapConfirmed ? 'supported' : 'needs-review',
      sourceOvertakeMatched: true,
      noPitEventInWindow: true,
      bothDriversHaveTelemetry: true,
      bothDriversHaveLocation: true,
      positionSwapConfirmed,
    },
  },
  drivers,
  positionContext: {
    before: { '81': 2, '16': 1 },
    after: { '81': 1, '16': 2 },
  },
  stints: { status: 'summary-only', data: [] },
  pitStops: { status: 'verified-empty', data: [] },
  raceControl: { status: 'verified-empty', data: [] },
  weather: { status: 'not-recorded', data: [] },
})

describe('deriveCinematicInsights', () => {
  it('derives immutable, direction-labelled insights from a replay pack', () => {
    const attacker = driver('attacker', [
      telemetrySample(0, 300),
      telemetrySample(1_000, 264, 100),
      telemetrySample(2_000, 250, 100),
    ])
    const defender = driver('defender', [
      telemetrySample(0, 280),
      telemetrySample(1_000, 262, 100),
      telemetrySample(2_000, 250, 100),
    ])
    const input = replayPack([attacker, defender])
    const original = structuredClone(input)

    const result = deriveCinematicInsights(input)

    expect(result.lapTimeDelta).toEqual({
      status: 'available',
      attackerMinusDefenderSeconds: -0.5,
      absoluteSeconds: 0.5,
      fasterDriverNumber: 81,
    })
    expect(result.estimatedPeakLongitudinalDecelerationG.attacker).toEqual({
      status: 'available',
      driverNumber: 81,
      estimatedPeakG: 1.0197,
      fromOffsetMs: 0,
      toOffsetMs: 1_000,
      method: 'adjacent-speed-finite-difference',
    })
    expect(result.estimatedPeakLongitudinalDecelerationG.defender).toEqual(
      expect.objectContaining({ estimatedPeakG: 0.5099 }),
    )
    expect(result.brakePoint).toEqual({
      status: 'aligned',
      evidence: 'first-recorded-brake-sample',
      attackerOffsetMs: 1_000,
      defenderOffsetMs: 1_000,
      attackerMinusDefenderMs: 0,
      sameTimestamp: true,
    })
    expect(result.evidenceBasedDifficulty).toEqual({
      kind: 'deterministic-evidence-score',
      formulaVersion: 'speed-gap-and-swap-v1',
      score: 80,
      label: 'high',
      evidenceCompleteness: 'complete',
      inputs: {
        observedPeakSpeedDeltaKph: 20,
        positionSwapConfirmed: true,
      },
      basis: [
        'Observed peak-speed gap contributed 40 of 60 points.',
        'Confirmed position swap contributed 40 of 40 points.',
      ],
    })
    expect(input).toEqual(original)
    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result.evidenceBasedDifficulty.inputs)).toBe(true)
    expect(Object.isFrozen(result.evidenceBasedDifficulty.basis)).toBe(true)
  })

  it('accepts the two drivers directly and infers a confirmed position-order reversal', () => {
    const attacker = driver('attacker', [
      telemetrySample(0, 310),
      telemetrySample(500, 292, 100),
    ])
    const defender = driver('defender', [
      telemetrySample(0, 300),
      telemetrySample(500, 282, 100),
    ])

    const result = deriveCinematicInsights([defender, attacker])

    expect(result.attackerDriverNumber).toBe(81)
    expect(result.defenderDriverNumber).toBe(16)
    expect(result.evidenceBasedDifficulty.inputs.positionSwapConfirmed).toBe(true)
    expect(result.evidenceBasedDifficulty.inputs.observedPeakSpeedDeltaKph).toBe(10)
  })

  it('withholds lap delta unless both finite lap durations exist', () => {
    const attacker = driver('attacker', [telemetrySample(0, 300)], {
      lap: {
        number: 20,
        startedAt: '2024-09-15T11:42:00.000Z',
        durationSeconds: null,
      },
    })
    const defender = driver('defender', [telemetrySample(0, 290)])

    const result = deriveCinematicInsights([attacker, defender])

    expect(result.lapTimeDelta).toEqual({
      status: 'unavailable',
      reason: 'Both finite lap durations are required.',
    })
  })

  it('ignores non-positive time deltas and non-finite samples in deceleration estimates', () => {
    const telemetry = [
      telemetrySample(1_000, 264, 100),
      telemetrySample(0, 300),
      telemetrySample(0, 250),
      telemetrySample(1_500, Number.NaN, 100),
      telemetrySample(2_000, 246, 100),
    ]
    const attacker = driver('attacker', telemetry)
    const defender = driver('defender', [
      telemetrySample(0, 280),
      telemetrySample(1_000, 280),
    ])
    const originalOffsets = attacker.telemetry.map(({ offsetMs }) => offsetMs)

    const result = deriveCinematicInsights([attacker, defender])

    expect(result.estimatedPeakLongitudinalDecelerationG.attacker).toEqual(
      expect.objectContaining({
        status: 'available',
        estimatedPeakG: 1.0197,
        fromOffsetMs: 0,
        toOffsetMs: 1_000,
      }),
    )
    expect(attacker.telemetry.map(({ offsetMs }) => offsetMs)).toEqual(originalOffsets)
  })

  it('marks the estimate unavailable when no adjacent pair has a finite positive time delta', () => {
    const attacker = driver('attacker', [
      telemetrySample(0, 300),
      telemetrySample(0, 280),
      telemetrySample(1_000, Number.POSITIVE_INFINITY),
    ])
    const defender = driver('defender', [telemetrySample(0, 290)])

    const result = deriveCinematicInsights([attacker, defender])

    expect(result.estimatedPeakLongitudinalDecelerationG.attacker).toEqual({
      status: 'unavailable',
      driverNumber: 81,
      reason: 'At least one adjacent finite speed pair with a positive time delta is required.',
      method: 'adjacent-speed-finite-difference',
    })
    expect(result.estimatedPeakLongitudinalDecelerationG.defender.status).toBe('unavailable')
  })

  it('distinguishes offset and missing first brake samples without claiming braking distance', () => {
    const attacker = driver('attacker', [
      telemetrySample(0, 300),
      telemetrySample(900, 280, 100),
    ])
    const defender = driver('defender', [
      telemetrySample(0, 290),
      telemetrySample(1_100, 270, 100),
    ])

    expect(deriveCinematicInsights([attacker, defender]).brakePoint).toEqual({
      status: 'offset',
      evidence: 'first-recorded-brake-sample',
      attackerOffsetMs: 900,
      defenderOffsetMs: 1_100,
      attackerMinusDefenderMs: -200,
      sameTimestamp: false,
    })

    const withoutDefenderBrake = driver('defender', [telemetrySample(0, 290)])
    expect(deriveCinematicInsights([attacker, withoutDefenderBrake]).brakePoint).toEqual({
      status: 'unavailable',
      reason: 'Both drivers need a finite first recorded brake sample.',
    })
  })

  it('does not award position-swap points when the replay does not confirm the swap', () => {
    const attacker = driver('attacker', [
      telemetrySample(0, 305),
      telemetrySample(1_000, 280, 100),
    ])
    const defender = driver('defender', [
      telemetrySample(0, 295),
      telemetrySample(1_000, 275, 100),
    ])

    const result = deriveCinematicInsights(replayPack([attacker, defender], false))

    expect(result.evidenceBasedDifficulty).toEqual(expect.objectContaining({
      score: 20,
      label: 'low',
      evidenceCompleteness: 'partial',
      inputs: {
        observedPeakSpeedDeltaKph: 10,
        positionSwapConfirmed: false,
      },
      basis: [
        'Observed peak-speed gap contributed 20 of 60 points.',
        'No points awarded because the position swap is not confirmed.',
      ],
    }))
  })

  it('rejects driver inputs that do not contain one attacker and one defender', () => {
    const attacker = driver('attacker', [telemetrySample(0, 300)])

    expect(() => deriveCinematicInsights([attacker])).toThrow(/exactly two drivers/i)
    expect(() => deriveCinematicInsights([attacker, { ...attacker, number: 4 }])).toThrow(
      /one attacker and one defender/i,
    )
  })
})
