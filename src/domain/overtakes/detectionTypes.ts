export type DetectionClassification =
  | 'likely_on_track'
  | 'pit_cycle'
  | 'penalty_or_admin'
  | 'retirement'
  | 'uncertain'

export type DetectionStream =
  | 'positions'
  | 'intervals'
  | 'laps'
  | 'raceControl'
  | 'openF1Candidates'

export type StreamStatus = 'observed' | 'partial' | 'unavailable'

export interface ObservationSource {
  readonly provider: 'OpenF1' | 'normalized'
  readonly stream: DetectionStream
  readonly recordId?: string
}

export interface PositionObservation {
  readonly timestamp: string
  readonly driverNumber: number
  readonly position: number
  readonly lapNumber?: number
  readonly turn?: string
  readonly source?: ObservationSource
}

export interface IntervalObservation {
  readonly timestamp: string
  readonly driverNumber: number
  readonly gapToLeaderSeconds: number | null
  readonly intervalToAheadSeconds: number | null
  readonly source?: ObservationSource
}

export type LapStatus = 'racing' | 'pit' | 'retired' | 'unknown'

export interface LapObservation {
  readonly timestamp: string
  readonly driverNumber: number
  readonly lapNumber: number
  readonly durationSeconds: number | null
  readonly isPitOutLap?: boolean
  readonly status?: LapStatus
  readonly source?: ObservationSource
}

export type RaceControlKind =
  | 'penalty'
  | 'administrative'
  | 'retirement'
  | 'safety_car_started'
  | 'safety_car_ended'
  | 'virtual_safety_car_started'
  | 'virtual_safety_car_ended'
  | 'red_flag'
  | 'other'

export interface RaceControlObservation {
  readonly timestamp: string
  readonly kind: RaceControlKind
  readonly driverNumber?: number
  readonly message: string
  readonly source?: ObservationSource
}

export interface OpenF1OvertakeCandidate {
  readonly timestamp: string
  readonly overtakingDriverNumber: number
  readonly overtakenDriverNumber: number
  readonly positionAfter: number
  readonly lapNumber?: number
  readonly turn?: string
  readonly recordId?: string
  readonly source?: ObservationSource
}

export interface DetectionInput {
  readonly meetingKey: number
  readonly sessionKey: number
  readonly streamStatus: Readonly<Record<DetectionStream, StreamStatus>>
  readonly positions: readonly PositionObservation[]
  readonly intervals: readonly IntervalObservation[]
  readonly laps: readonly LapObservation[]
  readonly raceControl: readonly RaceControlObservation[]
  readonly openF1Candidates: readonly OpenF1OvertakeCandidate[]
}

export type EvidenceKind =
  | 'position_inversion'
  | 'openf1_candidate'
  | 'pre_swap_gap'
  | 'same_lap_context'
  | 'post_swap_persistence'
  | 'race_control_clear'
  | 'pit_context'
  | 'retirement_context'
  | 'penalty_or_admin_context'
  | 'safety_car_state'
  | 'timing_glitch'
  | 'unknown_context'

export interface DetectionEvidence {
  readonly id: string
  readonly kind: EvidenceKind
  readonly status: 'supports' | 'contradicts' | 'unknown'
  readonly weight: number
  readonly summary: string
  readonly observedAt?: string
  readonly toleranceMs?: number
  readonly measurements?: Readonly<Record<string, number | string | boolean | null>>
  readonly provenance: readonly ObservationSource[]
}

export interface CandidateOrigin {
  readonly kind: 'position_order' | 'openf1_overtake'
  readonly status: 'candidate' | 'corroborated'
  readonly timestamp: string
  readonly source: ObservationSource
}

export interface PositionChange {
  readonly attackerBefore: number
  readonly attackerAfter: number
  readonly defenderBefore: number
  readonly defenderAfter: number
}

export interface DetectionConfidence {
  readonly score: number
  readonly band: 'low' | 'medium' | 'high'
  readonly method: 'rule_weight_v1'
}

export interface DetectedOvertakeEvent {
  readonly id: string
  readonly meetingKey: number
  readonly sessionKey: number
  readonly occurredAt: string
  readonly lapNumber: number | null
  readonly turn: string | null
  readonly attackerDriverNumber: number
  readonly defenderDriverNumber: number
  readonly positionChange: PositionChange | null
  readonly candidateOrigins: readonly CandidateOrigin[]
  readonly status: 'candidate' | 'corroborated'
  readonly classification: DetectionClassification
  readonly confidence: DetectionConfidence
  readonly evidence: readonly DetectionEvidence[]
  readonly unknownContext: readonly Exclude<DetectionStream, 'openF1Candidates'>[]
}

export interface DetectionConfig {
  readonly positionBatchToleranceMs: number
  readonly candidateFusionToleranceMs: number
  readonly proximityLookbackMs: number
  readonly proximityThresholdSeconds: number
  readonly persistenceMs: number
  readonly timingGlitchMs: number
  readonly raceContextToleranceMs: number
}

