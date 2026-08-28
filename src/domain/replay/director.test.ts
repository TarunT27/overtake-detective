import { describe, expect, it } from 'vitest'
import {
  BAKU_CINEMATIC_EVENTS,
  BAKU_CINEMATIC_PLAN,
  getCinematicDirectorState,
} from './director'

describe('Baku cinematic director', () => {
  it('transitions through the approved narrative in deterministic order', () => {
    const checkpoints = [
      [0, 'wide-tracking'],
      [10_000, 'battle-detected'],
      [12_000, 'zoom-focus'],
      [13_600, 'slow-motion-spotlight'],
      [14_215, 'braking'],
      [16_619, 'apex'],
      [18_000, 'exit'],
      [23_000, 'return-to-wide'],
      [28_000, 'wide-tracking'],
    ] as const

    expect(checkpoints.map(([playheadMs]) => getCinematicDirectorState(playheadMs).phase)).toEqual(
      checkpoints.map(([, phase]) => phase),
    )
  })

  it('publishes stable named event jumps for the replay clock', () => {
    expect(BAKU_CINEMATIC_EVENTS.braking.offsetMs).toBe(14_215)
    expect(BAKU_CINEMATIC_EVENTS['overtake-candidate']).toEqual({
      name: 'overtake-candidate',
      offsetMs: 16_619,
    })
    expect(BAKU_CINEMATIC_EVENTS.exit.offsetMs).toBe(18_000)
    expect(BAKU_CINEMATIC_EVENTS['return-to-wide'].offsetMs).toBe(23_000)
    expect(BAKU_CINEMATIC_PLAN.at(-1)?.endMs).toBe(40_000)
  })

  it('exposes cinematic camera and playback intent without rendering concerns', () => {
    const spotlight = getCinematicDirectorState(13_800)
    const exit = getCinematicDirectorState(19_000)

    expect(spotlight).toMatchObject({
      phase: 'slow-motion-spotlight',
      playbackRateIntent: 0.25,
      camera: {
        framing: 'attacker-focus',
        focusDriverNumber: 81,
        transition: 'ease',
      },
    })
    expect(exit).toMatchObject({
      phase: 'exit',
      camera: { framing: 'battle-pair', focusDriverNumber: null },
    })
  })

  it('zooms in progressively and monotonically through braking into the apex close-up', () => {
    const zooms = [
      0,
      5_000,
      10_000,
      11_000,
      12_000,
      12_800,
      13_600,
      13_900,
      14_215,
      15_400,
      16_619,
    ].map((playheadMs) => getCinematicDirectorState(playheadMs).camera.zoom)

    expect(zooms.every((zoom, index) => index === 0 || zoom >= zooms[index - 1])).toBe(true)
    expect(getCinematicDirectorState(16_619).camera.zoom).toBeGreaterThan(2.3)
    expect(getCinematicDirectorState(17_500).camera.zoom).toBeLessThan(
      getCinematicDirectorState(16_619).camera.zoom,
    )
  })

  it('interpolates camera values continuously inside every cinematic phase', () => {
    const battleSegment = BAKU_CINEMATIC_PLAN[1]
    const startCamera = getCinematicDirectorState(battleSegment.startMs).camera
    const middleCamera = getCinematicDirectorState(
      battleSegment.startMs + (battleSegment.endMs - battleSegment.startMs) / 2,
    ).camera
    const nextCamera = getCinematicDirectorState(battleSegment.endMs).camera

    expect(middleCamera).not.toBe(startCamera)
    expect(middleCamera.zoom).toBeGreaterThan(startCamera.zoom)
    expect(middleCamera.zoom).toBeLessThan(nextCamera.zoom)
    expect(middleCamera.pitchDegrees).toBeGreaterThan(startCamera.pitchDegrees)
    expect(Object.isFrozen(middleCamera)).toBe(true)
  })

  it('keeps interpolated camera values continuous at phase boundaries', () => {
    for (const segment of BAKU_CINEMATIC_PLAN.slice(0, -1)) {
      const beforeBoundary = getCinematicDirectorState(segment.endMs - 0.001).camera
      const atBoundary = getCinematicDirectorState(segment.endMs).camera

      expect(beforeBoundary.zoom).toBeCloseTo(atBoundary.zoom, 4)
      expect(beforeBoundary.pitchDegrees).toBeCloseTo(atBoundary.pitchDegrees, 4)
      expect(beforeBoundary.bearingOffsetDegrees).toBeCloseTo(
        atBoundary.bearingOffsetDegrees,
        4,
      )
    }
  })

  it('publishes smooth exit and return-wide targets for MapLibre easing', () => {
    const apex = getCinematicDirectorState(16_619)
    const exit = getCinematicDirectorState(18_000)
    const returnWide = getCinematicDirectorState(23_000)
    const wide = getCinematicDirectorState(28_000)

    expect(apex.camera).toMatchObject({ zoom: 2.4, transition: 'ease', transitionMs: 1_400 })
    expect(exit.camera).toMatchObject({ zoom: 1.8, transition: 'ease', transitionMs: 2_000 })
    expect(returnWide.camera).toMatchObject({ zoom: 1.28, transition: 'ease', transitionMs: 4_000 })
    expect(apex.camera.zoom).toBeGreaterThan(exit.camera.zoom)
    expect(exit.camera.zoom).toBeGreaterThan(returnWide.camera.zoom)
    expect(returnWide.camera.zoom).toBeGreaterThan(wide.camera.zoom)
    expect(wide.camera).toMatchObject({ framing: 'wide', zoom: 1 })
  })

  it('keeps visible transition durations within each phase wall-time budget', () => {
    BAKU_CINEMATIC_PLAN.forEach((segment) => {
      const wallDurationMs = (segment.endMs - segment.startMs) / segment.playbackRateIntent

      expect(segment.camera.transitionMs).toBeGreaterThanOrEqual(800)
      expect(segment.camera.transitionMs).toBeLessThanOrEqual(wallDurationMs)
    })
  })

  it('publishes the intended cinematic playback-rate sequence at verified timestamps', () => {
    expect([
      0,
      10_000,
      12_000,
      13_600,
      14_215,
      16_619,
      18_000,
      23_000,
      28_000,
    ].map((playheadMs) => getCinematicDirectorState(playheadMs).playbackRateIntent)).toEqual([
      1,
      1,
      0.5,
      0.25,
      0.5,
      0.5,
      1,
      1,
      1,
    ])
  })

  it('removes automatic motion and speed variation for reduced-motion users', () => {
    const normalState = getCinematicDirectorState(13_800)
    const state = getCinematicDirectorState(13_800, { reducedMotion: true })
    const laterInSamePhase = getCinematicDirectorState(14_000, { reducedMotion: true })

    expect(state.phase).toBe('slow-motion-spotlight')
    expect(state.playbackRateIntent).toBe(1)
    expect(state.camera).toMatchObject({
      framing: 'attacker-focus',
      focusDriverNumber: 81,
      followStrength: 0,
      transition: 'cut',
      transitionMs: 0,
      motionAmount: 0,
    })
    expect(state.camera).toMatchObject({
      framing: normalState.camera.framing,
      focusDriverNumber: normalState.camera.focusDriverNumber,
      zoom: normalState.camera.zoom,
      pitchDegrees: normalState.camera.pitchDegrees,
      bearingOffsetDegrees: normalState.camera.bearingOffsetDegrees,
    })
    expect(laterInSamePhase.camera).not.toBe(state.camera)
    expect(laterInSamePhase.camera.zoom).not.toBe(state.camera.zoom)
  })

  it('preserves every phase target while cutting safely throughout reduced motion', () => {
    BAKU_CINEMATIC_PLAN.forEach((segment) => {
      const normal = getCinematicDirectorState(segment.startMs)
      const reduced = getCinematicDirectorState(segment.startMs, { reducedMotion: true })

      expect(reduced).toMatchObject({
        phase: segment.phase,
        playbackRateIntent: 1,
        camera: {
          framing: normal.camera.framing,
          focusDriverNumber: normal.camera.focusDriverNumber,
          zoom: normal.camera.zoom,
          pitchDegrees: normal.camera.pitchDegrees,
          bearingOffsetDegrees: normal.camera.bearingOffsetDegrees,
          followStrength: 0,
          transition: 'cut',
          transitionMs: 0,
          motionAmount: 0,
        },
      })
      expect(reduced.camera).not.toBe(normal.camera)
    })
  })

  it('clamps director lookup and phase progress to the replay window', () => {
    expect(getCinematicDirectorState(-500)).toMatchObject({ phase: 'wide-tracking', phaseProgress: 0 })
    expect(getCinematicDirectorState(50_000)).toMatchObject({
      phase: 'wide-tracking',
      phaseProgress: 1,
    })
  })
})
