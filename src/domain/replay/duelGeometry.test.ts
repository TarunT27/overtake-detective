import { describe, expect, it } from 'vitest'
import rawReplayPack from '../../../data-packs/2024-azerbaijan-piastri-leclerc-lap-20/replay-pack.json'
import { getBakuDistanceAlongRoute } from '../../data/circuits/baku'
import { validateReplayPack } from '../../data/replayPack/replayPackLoader'
import {
  CINEMATIC_DUEL_MAX_GAP_METERS,
  CINEMATIC_DUEL_TARGET_PASS_GAP_METERS,
  getCinematicDuelPlacement,
} from './duelGeometry'

const replayResult = validateReplayPack(structuredClone(rawReplayPack))

if (!replayResult.ok) throw replayResult.error

const replay = replayResult.data

describe('cinematic duel geometry', () => {
  it('keeps the recorded battle road-snapped and close enough to read as one duel', () => {
    const checkpoints = [0, 10_000, 12_000, 14_215, 16_619, 18_000, 23_000] as const

    for (const playheadMs of checkpoints) {
      const placement = getCinematicDuelPlacement(playheadMs, replay)

      expect(Math.abs(placement.visualGapMeters)).toBeLessThanOrEqual(
        CINEMATIC_DUEL_MAX_GAP_METERS,
      )
      expect(getBakuDistanceAlongRoute(placement.attacker.coordinate).crossTrackMeters)
        .toBeLessThan(0.01)
      expect(getBakuDistanceAlongRoute(placement.defender.coordinate).crossTrackMeters)
        .toBeLessThan(0.01)
    }
  })

  it('preserves the pair centre and the correct order through the recorded pass', () => {
    const braking = getCinematicDuelPlacement(14_215, replay)
    const pass = getCinematicDuelPlacement(16_619, replay)
    const exit = getCinematicDuelPlacement(18_000, replay)

    expect(braking.visualGapMeters).toBeLessThan(0)
    expect(Math.abs(braking.visualGapMeters)).toBeGreaterThanOrEqual(16)
    expect(pass.visualGapMeters).toBeCloseTo(CINEMATIC_DUEL_TARGET_PASS_GAP_METERS, 6)
    expect(exit.visualGapMeters).toBeGreaterThan(0)
    expect(pass.visualPairCenterDistanceMeters).toBeCloseTo(pass.rawPairCenterDistanceMeters, 8)
  })

  it('moves continuously through the position swap instead of teleporting the cars', () => {
    let previous = getCinematicDuelPlacement(14_000, replay)

    for (let playheadMs = 14_025; playheadMs <= 23_000; playheadMs += 25) {
      const current = getCinematicDuelPlacement(playheadMs, replay)

      expect(Math.abs(current.attacker.distanceMeters - previous.attacker.distanceMeters))
        .toBeLessThan(5)
      expect(Math.abs(current.defender.distanceMeters - previous.defender.distanceMeters))
        .toBeLessThan(5)
      previous = current
    }
  })

  it('falls back safely without replay data and rejects non-finite time', () => {
    const placement = getCinematicDuelPlacement(16_619)

    expect(placement.rawGapMeters).toBeCloseTo(7, 6)
    expect(placement.visualGapMeters).toBeCloseTo(CINEMATIC_DUEL_TARGET_PASS_GAP_METERS, 6)
    expect(placement.attacker.headingDegrees).toEqual(expect.any(Number))
    expect(placement.defender.headingDegrees).toEqual(expect.any(Number))
    expect(() => getCinematicDuelPlacement(Number.NaN, replay)).toThrow(RangeError)
  })
})
