import { describe, expect, it } from 'vitest'
import { detectOvertakes } from './detectOvertakes'
import type { DetectionInput } from './detectionTypes'

const EVENT_TIME = '2024-09-15T11:39:01.619Z'

const observedStreams = {
  positions: 'observed',
  intervals: 'observed',
  laps: 'observed',
  raceControl: 'observed',
  openF1Candidates: 'observed'
} as const

const bakuInput: DetectionInput = {
  meetingKey: 1245,
  sessionKey: 9598,
  streamStatus: observedStreams,
  positions: [
    { timestamp: '2024-09-15T11:35:25.312Z', driverNumber: 16, position: 1 },
    { timestamp: '2024-09-15T11:35:26.583Z', driverNumber: 81, position: 2 },
    { timestamp: EVENT_TIME, driverNumber: 16, position: 2 },
    { timestamp: EVENT_TIME, driverNumber: 81, position: 1 }
  ],
  intervals: [
    { timestamp: '2024-09-15T11:38:47.524Z', driverNumber: 81, gapToLeaderSeconds: 0.706, intervalToAheadSeconds: 0.706 },
    { timestamp: '2024-09-15T11:38:54.187Z', driverNumber: 81, gapToLeaderSeconds: 0.549, intervalToAheadSeconds: 0.549 },
    { timestamp: '2024-09-15T11:38:57.620Z', driverNumber: 81, gapToLeaderSeconds: 0.347, intervalToAheadSeconds: 0.347 },
    { timestamp: EVENT_TIME, driverNumber: 81, gapToLeaderSeconds: 0, intervalToAheadSeconds: 0 },
    { timestamp: '2024-09-15T11:39:01.739Z', driverNumber: 16, gapToLeaderSeconds: 0.046, intervalToAheadSeconds: 0.046 },
    { timestamp: '2024-09-15T11:39:12.749Z', driverNumber: 16, gapToLeaderSeconds: 0.367, intervalToAheadSeconds: 0.367 },
    { timestamp: '2024-09-15T11:39:23.551Z', driverNumber: 16, gapToLeaderSeconds: 0.299, intervalToAheadSeconds: 0.299 }
  ],
  laps: [
    {
      timestamp: '2024-09-15T11:38:57.777Z',
      driverNumber: 16,
      lapNumber: 20,
      durationSeconds: 109.643,
      isPitOutLap: false,
      status: 'racing'
    },
    {
      timestamp: '2024-09-15T11:38:57.880Z',
      driverNumber: 81,
      lapNumber: 20,
      durationSeconds: 108.866,
      isPitOutLap: false,
      status: 'racing'
    }
  ],
  raceControl: [],
  openF1Candidates: [{
    timestamp: EVENT_TIME,
    overtakingDriverNumber: 81,
    overtakenDriverNumber: 16,
    positionAfter: 1,
    lapNumber: 20,
    turn: 'Turn 1',
    recordId: 'openf1-overtake-81-16-20240915T113901619Z'
  }]
}

const withContext = (overrides: Partial<DetectionInput>): DetectionInput => ({
  ...bakuInput,
  ...overrides
})

describe('detectOvertakes', () => {
  it('corroborates the real Baku lap 20 lead change without inventing braking evidence', () => {
    const events = detectOvertakes(bakuInput)

    expect(events).toHaveLength(1)
    expect(events[0]).toEqual(expect.objectContaining({
      meetingKey: 1245,
      sessionKey: 9598,
      lapNumber: 20,
      turn: 'Turn 1',
      attackerDriverNumber: 81,
      defenderDriverNumber: 16,
      classification: 'likely_on_track',
      status: 'corroborated',
      positionChange: {
        attackerBefore: 2,
        attackerAfter: 1,
        defenderBefore: 1,
        defenderAfter: 2
      },
      confidence: expect.objectContaining({ band: 'high' })
    }))
    expect(events[0]?.candidateOrigins.map(({ kind }) => kind)).toEqual([
      'position_order',
      'openf1_overtake'
    ])
    expect(events[0]?.evidence.map(({ kind }) => kind)).toEqual(expect.arrayContaining([
      'position_inversion',
      'openf1_candidate',
      'pre_swap_gap',
      'same_lap_context',
      'post_swap_persistence',
      'race_control_clear'
    ]))
    expect(events[0]?.evidence.map(({ summary }) => summary).join(' ')).not.toMatch(/brak/i)
  })

  it('keeps an OpenF1-only record as an uncertain candidate', () => {
    const events = detectOvertakes(withContext({
      streamStatus: {
        ...observedStreams,
        positions: 'unavailable',
        intervals: 'unavailable',
        laps: 'unavailable',
        raceControl: 'unavailable'
      },
      positions: [],
      intervals: [],
      laps: [],
      raceControl: []
    }))

    expect(events).toEqual([
      expect.objectContaining({
        classification: 'uncertain',
        status: 'candidate',
        turn: 'Turn 1',
        unknownContext: ['positions', 'intervals', 'laps', 'raceControl']
      })
    ])
    expect(events[0]?.candidateOrigins).toEqual([
      expect.objectContaining({ kind: 'openf1_overtake', status: 'candidate' })
    ])
  })

  it('can corroborate the position change without an OpenF1 candidate', () => {
    const [event] = detectOvertakes(withContext({ openF1Candidates: [] }))

    expect(event).toEqual(expect.objectContaining({
      lapNumber: 20,
      turn: null,
      classification: 'likely_on_track',
      status: 'corroborated'
    }))
    expect(event?.candidateOrigins).toEqual([
      expect.objectContaining({ kind: 'position_order', status: 'corroborated' })
    ])
  })

  it.each([
    {
      name: 'pit cycle',
      expected: 'pit_cycle',
      laps: bakuInput.laps.map((lap) => lap.driverNumber === 16
        ? { ...lap, isPitOutLap: true, status: 'pit' as const }
        : lap),
      raceControl: []
    },
    {
      name: 'retirement',
      expected: 'retirement',
      laps: bakuInput.laps,
      raceControl: [{
        timestamp: EVENT_TIME,
        kind: 'retirement' as const,
        driverNumber: 16,
        message: 'CAR 16 STOPPED'
      }]
    },
    {
      name: 'penalty or administrative change',
      expected: 'penalty_or_admin',
      laps: bakuInput.laps,
      raceControl: [{
        timestamp: EVENT_TIME,
        kind: 'penalty' as const,
        driverNumber: 16,
        message: 'FIVE SECOND TIME PENALTY FOR CAR 16'
      }]
    }
  ])('filters a $name from the on-track classification', ({ expected, laps, raceControl }) => {
    const [event] = detectOvertakes(withContext({ laps, raceControl }))

    expect(event?.classification).toBe(expected)
    expect(event?.status).toBe('corroborated')
    expect(event?.confidence.band).toBe('high')
  })

  it('leaves a swap uncertain while safety-car state is active', () => {
    const [event] = detectOvertakes(withContext({
      raceControl: [{
        timestamp: '2024-09-15T11:38:30.000Z',
        kind: 'safety_car_started',
        message: 'SAFETY CAR DEPLOYED'
      }]
    }))

    expect(event).toEqual(expect.objectContaining({
      classification: 'uncertain',
      status: 'candidate'
    }))
    expect(event?.evidence).toContainEqual(expect.objectContaining({
      kind: 'safety_car_state',
      status: 'contradicts'
    }))
  })

  it('collapses a rapid reversal into one uncertain timing-glitch event', () => {
    const [event, ...remaining] = detectOvertakes(withContext({
      positions: [
        ...bakuInput.positions,
        { timestamp: '2024-09-15T11:39:04.000Z', driverNumber: 16, position: 1 },
        { timestamp: '2024-09-15T11:39:04.000Z', driverNumber: 81, position: 2 }
      ]
    }))

    expect(remaining).toEqual([])
    expect(event).toEqual(expect.objectContaining({
      classification: 'uncertain',
      status: 'candidate'
    }))
    expect(event?.evidence).toContainEqual(expect.objectContaining({ kind: 'timing_glitch' }))
  })

  it('surfaces unavailable context instead of guessing likely on-track', () => {
    const [event] = detectOvertakes(withContext({
      streamStatus: { ...observedStreams, intervals: 'unavailable' },
      intervals: []
    }))

    expect(event).toEqual(expect.objectContaining({
      classification: 'uncertain',
      status: 'candidate',
      unknownContext: ['intervals']
    }))
    expect(event?.evidence).toContainEqual(expect.objectContaining({
      kind: 'unknown_context',
      status: 'unknown'
    }))
  })

  it('is immutable and deterministic for duplicated, out-of-order input', () => {
    const noisyInput = {
      ...bakuInput,
      positions: Object.freeze([
        ...[...bakuInput.positions].reverse(),
        { ...bakuInput.positions[2] }
      ]),
      intervals: Object.freeze([...bakuInput.intervals].reverse()),
      laps: Object.freeze([...bakuInput.laps].reverse())
    } satisfies DetectionInput
    const before = structuredClone(noisyInput)

    expect(detectOvertakes(noisyInput)).toEqual(detectOvertakes(bakuInput))
    expect(noisyInput).toEqual(before)
  })

  it('does not reuse an interval-to-ahead reading for a nonadjacent crossed driver', () => {
    const events = detectOvertakes(withContext({
      positions: [
        { timestamp: '2024-09-15T11:38:50.000Z', driverNumber: 16, position: 1 },
        { timestamp: '2024-09-15T11:38:50.000Z', driverNumber: 4, position: 2 },
        { timestamp: '2024-09-15T11:38:50.000Z', driverNumber: 81, position: 3 },
        { timestamp: EVENT_TIME, driverNumber: 81, position: 1 },
        { timestamp: EVENT_TIME, driverNumber: 16, position: 2 },
        { timestamp: EVENT_TIME, driverNumber: 4, position: 3 }
      ],
      intervals: [{
        timestamp: '2024-09-15T11:38:57.620Z',
        driverNumber: 81,
        gapToLeaderSeconds: 0.3,
        intervalToAheadSeconds: 0.3
      }],
      laps: [],
      openF1Candidates: []
    }))
    const adjacentCase = events.find(({ defenderDriverNumber }) => defenderDriverNumber === 4)
    const nonadjacentCase = events.find(({ defenderDriverNumber }) => defenderDriverNumber === 16)

    expect(adjacentCase?.evidence).toContainEqual(expect.objectContaining({ kind: 'pre_swap_gap' }))
    expect(nonadjacentCase?.evidence).not.toContainEqual(expect.objectContaining({ kind: 'pre_swap_gap' }))
  })

  it('returns no event when neither positions nor OpenF1 show a candidate', () => {
    expect(detectOvertakes(withContext({
      positions: bakuInput.positions.slice(0, 2),
      openF1Candidates: []
    }))).toEqual([])
  })
})
