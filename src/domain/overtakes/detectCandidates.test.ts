import { describe, expect, it } from 'vitest'
import { detectOvertakeCandidates } from './detectCandidates'
import type { PositionFrame } from './detectCandidates'

const frame = (
  lapNumber: number,
  timestamp: string,
  positions: PositionFrame['positions']
): PositionFrame => ({ lapNumber, timestamp, positions })

describe('detectOvertakeCandidates', () => {
  it('detects an on-track pass when one driver crosses ahead between frames', () => {
    const candidates = detectOvertakeCandidates([
      frame(46, '2026-08-22T14:31:00Z', [
        { driverNumber: 63, position: 2, intervalToAheadSeconds: 0.8 },
        { driverNumber: 16, position: 3, intervalToAheadSeconds: 0.3 }
      ]),
      frame(47, '2026-08-22T14:32:00Z', [
        { driverNumber: 16, position: 2, intervalToAheadSeconds: 0.4 },
        { driverNumber: 63, position: 3, intervalToAheadSeconds: 0.6 }
      ])
    ])

    expect(candidates).toEqual([
      expect.objectContaining({
        attackerDriverNumber: 16,
        defenderDriverNumber: 63,
        lapNumber: 47,
        positionGained: 1,
        classification: 'Likely on-track overtake',
        confidence: 'high'
      })
    ])
    expect(candidates[0]?.evidence).toContain('Attacker was within 0.3s before the move')
  })

  it('classifies passes around pit lane events as pit cycle position changes', () => {
    const candidates = detectOvertakeCandidates([
      frame(40, '2026-08-22T14:20:00Z', [
        { driverNumber: 81, position: 1, intervalToAheadSeconds: null },
        { driverNumber: 4, position: 2, intervalToAheadSeconds: 1.8 }
      ]),
      frame(41, '2026-08-22T14:21:00Z', [
        { driverNumber: 4, position: 1, intervalToAheadSeconds: null },
        { driverNumber: 81, position: 2, intervalToAheadSeconds: 22.1, inPit: true }
      ])
    ])

    expect(candidates).toEqual([
      expect.objectContaining({
        attackerDriverNumber: 4,
        defenderDriverNumber: 81,
        classification: 'Pit cycle position change',
        confidence: 'low',
        score: 0.35
      })
    ])
  })

  it('returns no candidates when order does not change', () => {
    const candidates = detectOvertakeCandidates([
      frame(10, '2026-08-22T14:10:00Z', [
        { driverNumber: 1, position: 1 },
        { driverNumber: 44, position: 2 }
      ]),
      frame(11, '2026-08-22T14:11:00Z', [
        { driverNumber: 1, position: 1 },
        { driverNumber: 44, position: 2 }
      ])
    ])

    expect(candidates).toEqual([])
  })
})
