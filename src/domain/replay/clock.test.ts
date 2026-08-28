import { describe, expect, it } from 'vitest'
import {
  BAKU_REPLAY_WINDOW,
  createReplayClock,
  getEffectivePlayhead,
  replayClockReducer,
} from './clock'
import type { PlaybackRate } from './types'

describe('replay clock', () => {
  it('starts paused at the beginning of the bounded Baku window', () => {
    const state = createReplayClock()

    expect(state).toMatchObject({
      window: BAKU_REPLAY_WINDOW,
      playheadMs: 0,
      rate: 1,
      status: 'paused',
    })
  })

  it.each([
    [0.25, 250],
    [0.5, 500],
    [1, 1_000],
    [2, 2_000],
  ] satisfies readonly [PlaybackRate, number][])('advances deterministically at %sx', (rate, expectedMs) => {
    const initial = createReplayClock({ rate })
    const playing = replayClockReducer(initial, { type: 'play', nowMs: 10_000 })
    const ticked = replayClockReducer(playing, { type: 'tick', nowMs: 11_000 })

    expect(ticked.playheadMs).toBe(expectedMs)
    expect(getEffectivePlayhead(playing, 11_000)).toBe(expectedMs)
  })

  it('pauses and resumes without resetting or accumulating timer drift', () => {
    const initial = createReplayClock()
    const playing = replayClockReducer(initial, { type: 'play', nowMs: 100 })
    const paused = replayClockReducer(playing, { type: 'pause', nowMs: 1_100 })
    const resumed = replayClockReducer(paused, { type: 'play', nowMs: 5_000 })
    const ticked = replayClockReducer(resumed, { type: 'tick', nowMs: 5_500 })

    expect(paused.playheadMs).toBe(1_000)
    expect(ticked.playheadMs).toBe(1_500)
  })

  it('reanchors a running replay when its speed changes', () => {
    const playing = replayClockReducer(createReplayClock(), { type: 'play', nowMs: 0 })
    const faster = replayClockReducer(playing, { type: 'set-rate', rate: 2, nowMs: 1_000 })
    const ticked = replayClockReducer(faster, { type: 'tick', nowMs: 2_000 })

    expect(faster.playheadMs).toBe(1_000)
    expect(ticked.playheadMs).toBe(3_000)
  })

  it('clamps seeks to the replay window and preserves playback when requested', () => {
    const playing = replayClockReducer(createReplayClock(), { type: 'play', nowMs: 0 })
    const sought = replayClockReducer(playing, {
      type: 'seek',
      targetMs: 12_000,
      nowMs: 500,
      preservePlayback: true,
    })
    const beforeStart = replayClockReducer(sought, {
      type: 'seek',
      targetMs: -1,
      nowMs: 600,
      preservePlayback: false,
    })

    expect(sought).toMatchObject({ playheadMs: 12_000, status: 'playing' })
    expect(beforeStart).toMatchObject({ playheadMs: 0, status: 'paused' })
  })

  it('jumps to named events and records the destination without mutating the prior state', () => {
    const initial = createReplayClock()
    const jumped = replayClockReducer(initial, {
      type: 'jump-to-event',
      event: { name: 'overtake-candidate', offsetMs: 16_619 },
      nowMs: 0,
      preservePlayback: false,
    })

    expect(jumped).toMatchObject({
      playheadMs: 16_619,
      lastJumpedEventName: 'overtake-candidate',
      status: 'paused',
    })
    expect(initial).toMatchObject({ playheadMs: 0, lastJumpedEventName: null })
  })

  it('retains the final frame and restarts from the beginning when played again', () => {
    const nearEnd = replayClockReducer(createReplayClock(), {
      type: 'seek',
      targetMs: 39_500,
      nowMs: 0,
      preservePlayback: false,
    })
    const playing = replayClockReducer(nearEnd, { type: 'play', nowMs: 10 })
    const ended = replayClockReducer(playing, { type: 'tick', nowMs: 1_010 })
    const replaying = replayClockReducer(ended, { type: 'play', nowMs: 2_000 })

    expect(ended).toMatchObject({ playheadMs: 40_000, status: 'ended' })
    expect(replaying).toMatchObject({ playheadMs: 0, status: 'playing' })
  })

  it('enters the ended state when a rate change materializes beyond the window end', () => {
    const nearEnd = replayClockReducer(createReplayClock(), {
      type: 'seek',
      targetMs: 39_500,
      nowMs: 0,
      preservePlayback: false,
    })
    const playing = replayClockReducer(nearEnd, { type: 'play', nowMs: 0 })
    const ended = replayClockReducer(playing, { type: 'set-rate', rate: 2, nowMs: 1_000 })

    expect(ended).toMatchObject({
      playheadMs: 40_000,
      status: 'ended',
      anchorWallTimeMs: null,
      anchorPlayheadMs: null,
    })
  })

  it('restarts into a paused state and validates custom windows', () => {
    const sought = replayClockReducer(createReplayClock(), {
      type: 'seek',
      targetMs: 20_000,
      nowMs: 0,
      preservePlayback: false,
    })

    expect(replayClockReducer(sought, { type: 'restart' })).toMatchObject({
      playheadMs: 0,
      status: 'paused',
    })
    expect(() => createReplayClock({ window: { startMs: 4_000, endMs: 4_000 } })).toThrow(
      /positive replay window/i,
    )
  })
})
