export type PlaybackRate = 0.25 | 0.5 | 1 | 2

export type ReplayStatus = 'paused' | 'playing' | 'ended'

export interface ReplayWindow {
  readonly startMs: number
  readonly endMs: number
}

export interface NamedReplayEvent {
  readonly name: string
  readonly offsetMs: number
}

export interface ReplayClockState {
  readonly window: ReplayWindow
  readonly playheadMs: number
  readonly rate: PlaybackRate
  readonly status: ReplayStatus
  readonly anchorWallTimeMs: number | null
  readonly anchorPlayheadMs: number | null
  readonly lastJumpedEventName: string | null
}

export type ReplayClockAction =
  | { readonly type: 'play'; readonly nowMs: number }
  | { readonly type: 'pause'; readonly nowMs: number }
  | { readonly type: 'tick'; readonly nowMs: number }
  | {
      readonly type: 'seek'
      readonly targetMs: number
      readonly nowMs: number
      readonly preservePlayback: boolean
    }
  | {
      readonly type: 'jump-to-event'
      readonly event: NamedReplayEvent
      readonly nowMs: number
      readonly preservePlayback: boolean
    }
  | {
      readonly type: 'set-rate'
      readonly rate: PlaybackRate
      readonly nowMs: number
    }
  | { readonly type: 'restart' }

export interface TimedSample {
  readonly offsetMs: number
}

export interface LocationSample extends TimedSample {
  readonly x: number
  readonly y: number
  readonly z: number
}

export interface LocationSeries {
  readonly samples: readonly LocationSample[]
}

export type SampleFreshness = 'missing' | 'fresh' | 'stale'

export interface LatestKnownSample<T extends TimedSample> {
  readonly sample: T | null
  readonly ageMs: number | null
  readonly freshness: SampleFreshness
}

export type LocationSampleSource = 'exact' | 'interpolated' | 'held'

export interface InterpolatedLocation extends LocationSample {
  readonly source: LocationSampleSource
  readonly beforeOffsetMs: number
  readonly afterOffsetMs: number
  readonly stale: boolean
}

export type CinematicPhase =
  | 'wide-tracking'
  | 'battle-detected'
  | 'zoom-focus'
  | 'slow-motion-spotlight'
  | 'braking'
  | 'apex'
  | 'exit'
  | 'return-to-wide'

export type CameraFraming = 'wide' | 'battle-pair' | 'attacker-focus'
export type CameraTransition = 'cut' | 'ease'

export interface CameraIntent {
  readonly framing: CameraFraming
  readonly focusDriverNumber: number | null
  readonly zoom: number
  readonly pitchDegrees: number
  readonly bearingOffsetDegrees: number
  readonly followStrength: number
  readonly transition: CameraTransition
  readonly transitionMs: number
  readonly motionAmount: number
}

export interface CinematicSegment {
  readonly phase: CinematicPhase
  readonly startMs: number
  readonly endMs: number
  readonly playbackRateIntent: PlaybackRate
  readonly camera: CameraIntent
}

export interface CinematicDirectorState {
  readonly phase: CinematicPhase
  readonly phaseStartMs: number
  readonly phaseEndMs: number
  readonly phaseProgress: number
  readonly playbackRateIntent: PlaybackRate
  readonly camera: CameraIntent
}
