export type EvidenceAvailability = 'available' | 'sparse' | 'unavailable'
export type EvidenceSampleKind = 'observed' | 'interpolated' | 'carried' | 'nearest' | 'static' | 'missing'
export type DrsState = 'off' | 'eligible' | 'active' | 'unknown'
export type IntervalValue = number | string | null

export interface EvidenceValue<T> {
  readonly value: T | null
  readonly availability: EvidenceAvailability
  readonly sampleKind: EvidenceSampleKind
  readonly sourceOffsetsMs: readonly number[]
  readonly reason?: string
}

export interface NormalizedTelemetrySample {
  readonly offsetMs: number
  readonly speedKph: number
  readonly throttlePercent: number
  readonly brakePercent: number
  readonly drs: number
  readonly gear: number
  readonly rpm: number
}

export interface NormalizedPositionSample {
  readonly offsetMs: number
  readonly position: number
}

export interface NormalizedIntervalSample {
  readonly offsetMs: number
  readonly gapToLeader: IntervalValue
  readonly intervalToAhead: IntervalValue
}

export interface NormalizedReplayDriver {
  readonly number: number
  readonly role: 'attacker' | 'defender'
  readonly name: string
  readonly acronym: string
  readonly tyre: {
    readonly compound: string | null
    readonly ageInLaps: number | null
  }
  readonly telemetry: readonly NormalizedTelemetrySample[]
  readonly positions: readonly NormalizedPositionSample[]
  readonly intervals: readonly NormalizedIntervalSample[]
}

export interface NormalizedReplay {
  readonly event: {
    readonly offsetMs: number
    readonly attackingDriverNumber: number
    readonly defendingDriverNumber: number
    readonly positionAfter: number
    readonly classification: string
  }
  readonly drivers: readonly NormalizedReplayDriver[]
  readonly context: {
    readonly positionBefore: Readonly<Record<string, number>>
    readonly positionAfter: Readonly<Record<string, number>>
  }
  readonly validation: {
    readonly sourceOvertakeMatched: boolean
    readonly noPitEventInWindow: boolean
    readonly bothDriversHaveTelemetry: boolean
    readonly bothDriversHaveLocation: boolean
    readonly positionSwapConfirmed: boolean
  }
}

export interface DriverPair {
  readonly attackerDriverNumber: number
  readonly defenderDriverNumber: number
}

export interface DrsEvidence {
  readonly code: number
  readonly state: DrsState
}

export interface SynchronizedDriverMetrics {
  readonly driverNumber: number
  readonly role: 'attacker' | 'defender'
  readonly metrics: {
    readonly speedKph: EvidenceValue<number>
    readonly throttlePercent: EvidenceValue<number>
    readonly brakePercent: EvidenceValue<number>
    readonly gear: EvidenceValue<number>
    readonly rpm: EvidenceValue<number>
    readonly drs: EvidenceValue<DrsEvidence>
  }
  readonly context: {
    readonly gapToLeader: EvidenceValue<IntervalValue>
    readonly intervalToAhead: EvidenceValue<IntervalValue>
    readonly position: EvidenceValue<number>
  }
  readonly tyre: {
    readonly compound: EvidenceValue<string>
    readonly ageInLaps: EvidenceValue<number>
  }
}

export interface MetricDelta {
  readonly value: number | null
  readonly availability: EvidenceAvailability
  readonly unit: 'km/h' | 'percentage-points' | 'gear' | 'rpm' | 'seconds' | 'laps' | 'position'
}

export interface SynchronizedComparison {
  readonly replayOffsetMs: number
  readonly attacker: SynchronizedDriverMetrics
  readonly defender: SynchronizedDriverMetrics
  readonly deltas: {
    readonly speedKph: MetricDelta
    readonly throttlePercentagePoints: MetricDelta
    readonly brakePercentagePoints: MetricDelta
    readonly gear: MetricDelta
    readonly rpm: MetricDelta
    readonly gapToLeaderSeconds: MetricDelta
    readonly intervalToAheadSeconds: MetricDelta
    readonly tyreAgeLaps: MetricDelta
    readonly position: MetricDelta
  }
}

export type SupportedClaimId =
  | 'higher-approach-speed'
  | 'same-first-registered-brake'
  | 'position-change-to-p1'

export interface SupportedOvertakeClaim {
  readonly id: SupportedClaimId
  readonly statement: string
  readonly evidence: readonly string[]
}

export interface UnsupportedOvertakeClaim {
  readonly id: 'later-braking-distance'
  readonly example: 'braked 12m later'
  readonly status: 'unsupported'
  readonly reason: string
}

export type ApproachSpeedFact = {
  readonly attackerKph: number
  readonly defenderKph: number
  readonly deltaKph: number
  readonly availability: 'available'
} | {
  readonly availability: 'unavailable'
  readonly reason: string
}

export type FirstRegisteredBrakeFact = {
  readonly attackerOffsetMs: number
  readonly defenderOffsetMs: number
  readonly sameTimestamp: boolean
  readonly availability: 'available'
} | {
  readonly availability: 'unavailable'
  readonly reason: string
}

export type PositionChangeFact = {
  readonly attackerFrom: number
  readonly attackerTo: number
  readonly defenderFrom: number
  readonly defenderTo: number
  readonly availability: 'available'
} | {
  readonly availability: 'unavailable'
  readonly reason: string
}

export interface VerifiedOvertakeSummary {
  readonly status: 'verified' | 'insufficient-evidence'
  readonly attackerDriverNumber: number
  readonly defenderDriverNumber: number
  readonly facts: {
    readonly approachSpeed: ApproachSpeedFact
    readonly firstRegisteredBrake: FirstRegisteredBrakeFact
    readonly positionChange: PositionChangeFact
  }
  readonly claims: readonly SupportedOvertakeClaim[]
  readonly unsupportedClaims: readonly UnsupportedOvertakeClaim[]
  readonly limitations: readonly string[]
}
