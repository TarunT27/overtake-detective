import type {
  PlaybackRate,
  ReplayClockAction,
  ReplayClockState,
  ReplayWindow,
} from './types'

export const BAKU_REPLAY_WINDOW: ReplayWindow = Object.freeze({ startMs: 0, endMs: 40_000 })

const PLAYBACK_RATES: readonly PlaybackRate[] = [0.25, 0.5, 1, 2]

interface CreateReplayClockOptions {
  readonly window?: ReplayWindow
  readonly initialPlayheadMs?: number
  readonly rate?: PlaybackRate
}

function assertFinite(value: number, label: string) {
  if (!Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number.`)
  }
}

function validateWindow(window: ReplayWindow) {
  assertFinite(window.startMs, 'Replay window start')
  assertFinite(window.endMs, 'Replay window end')
  if (window.endMs <= window.startMs) {
    throw new Error('Expected a positive replay window.')
  }
}

function validateRate(rate: PlaybackRate) {
  if (!PLAYBACK_RATES.includes(rate)) {
    throw new Error(`Unsupported playback rate: ${rate}`)
  }
}

function clampToWindow(value: number, window: ReplayWindow) {
  assertFinite(value, 'Replay position')
  return Math.min(Math.max(value, window.startMs), window.endMs)
}

function endOrPause(playheadMs: number, window: ReplayWindow) {
  return playheadMs >= window.endMs ? 'ended' as const : 'paused' as const
}

export function createReplayClock(options: CreateReplayClockOptions = {}): ReplayClockState {
  const window = options.window ?? BAKU_REPLAY_WINDOW
  const rate = options.rate ?? 1
  validateWindow(window)
  validateRate(rate)

  return {
    window: { ...window },
    playheadMs: clampToWindow(options.initialPlayheadMs ?? window.startMs, window),
    rate,
    status: 'paused',
    anchorWallTimeMs: null,
    anchorPlayheadMs: null,
    lastJumpedEventName: null,
  }
}

export function getEffectivePlayhead(state: ReplayClockState, nowMs: number) {
  assertFinite(nowMs, 'Clock timestamp')
  if (
    state.status !== 'playing'
    || state.anchorWallTimeMs === null
    || state.anchorPlayheadMs === null
  ) {
    return state.playheadMs
  }

  const elapsedMs = Math.max(0, nowMs - state.anchorWallTimeMs)
  return clampToWindow(
    state.anchorPlayheadMs + elapsedMs * state.rate,
    state.window,
  )
}

function seek(
  state: ReplayClockState,
  targetMs: number,
  nowMs: number,
  preservePlayback: boolean,
): ReplayClockState {
  assertFinite(nowMs, 'Clock timestamp')
  const playheadMs = clampToWindow(targetMs, state.window)
  const remainsPlaying = preservePlayback
    && state.status === 'playing'
    && playheadMs < state.window.endMs

  return {
    ...state,
    playheadMs,
    status: remainsPlaying ? 'playing' : endOrPause(playheadMs, state.window),
    anchorWallTimeMs: remainsPlaying ? nowMs : null,
    anchorPlayheadMs: remainsPlaying ? playheadMs : null,
    lastJumpedEventName: null,
  }
}

export function replayClockReducer(
  state: ReplayClockState,
  action: ReplayClockAction,
): ReplayClockState {
  switch (action.type) {
    case 'play': {
      assertFinite(action.nowMs, 'Clock timestamp')
      const playheadMs = state.status === 'ended' ? state.window.startMs : getEffectivePlayhead(state, action.nowMs)
      return {
        ...state,
        playheadMs,
        status: 'playing',
        anchorWallTimeMs: action.nowMs,
        anchorPlayheadMs: playheadMs,
      }
    }
    case 'pause': {
      const playheadMs = getEffectivePlayhead(state, action.nowMs)
      return {
        ...state,
        playheadMs,
        status: state.status === 'playing' ? endOrPause(playheadMs, state.window) : state.status,
        anchorWallTimeMs: null,
        anchorPlayheadMs: null,
      }
    }
    case 'tick': {
      if (state.status !== 'playing') return { ...state }
      const playheadMs = getEffectivePlayhead(state, action.nowMs)
      const hasEnded = playheadMs >= state.window.endMs
      return {
        ...state,
        playheadMs,
        status: hasEnded ? 'ended' : 'playing',
        anchorWallTimeMs: hasEnded ? null : state.anchorWallTimeMs,
        anchorPlayheadMs: hasEnded ? null : state.anchorPlayheadMs,
      }
    }
    case 'seek':
      return seek(state, action.targetMs, action.nowMs, action.preservePlayback)
    case 'jump-to-event': {
      const jumped = seek(state, action.event.offsetMs, action.nowMs, action.preservePlayback)
      return { ...jumped, lastJumpedEventName: action.event.name }
    }
    case 'set-rate': {
      validateRate(action.rate)
      const playheadMs = getEffectivePlayhead(state, action.nowMs)
      const remainsPlaying = state.status === 'playing' && playheadMs < state.window.endMs
      return {
        ...state,
        playheadMs,
        rate: action.rate,
        status: remainsPlaying ? 'playing' : endOrPause(playheadMs, state.window),
        anchorWallTimeMs: remainsPlaying ? action.nowMs : null,
        anchorPlayheadMs: remainsPlaying ? playheadMs : null,
      }
    }
    case 'restart':
      return {
        ...state,
        playheadMs: state.window.startMs,
        status: 'paused',
        anchorWallTimeMs: null,
        anchorPlayheadMs: null,
        lastJumpedEventName: null,
      }
  }
}
