import type {
  CandidateOrigin,
  DetectedOvertakeEvent,
  DetectionClassification,
  DetectionConfig,
  DetectionEvidence,
  DetectionInput,
  DetectionStream,
  LapObservation,
  ObservationSource,
  OpenF1OvertakeCandidate,
  PositionChange,
  PositionObservation
} from './detectionTypes'

export const DEFAULT_DETECTION_CONFIG: DetectionConfig = Object.freeze({
  positionBatchToleranceMs: 1_000,
  candidateFusionToleranceMs: 2_000,
  proximityLookbackMs: 10_000,
  proximityThresholdSeconds: 1.5,
  persistenceMs: 10_000,
  timingGlitchMs: 5_000,
  raceContextToleranceMs: 180_000
})

interface Timed<T> {
  readonly timeMs: number
  readonly value: T
}

interface PositionCandidate {
  readonly timeMs: number
  readonly timestamp: string
  readonly attackerDriverNumber: number
  readonly defenderDriverNumber: number
  readonly lapNumber: number | null
  readonly turn: string | null
  readonly positionChange: PositionChange
  readonly sources: readonly ObservationSource[]
  readonly timingGlitch: boolean
}

interface FusedCandidate {
  readonly timeMs: number
  readonly timestamp: string
  readonly attackerDriverNumber: number
  readonly defenderDriverNumber: number
  readonly lapNumber: number | null
  readonly turn: string | null
  readonly positionChange: PositionChange | null
  readonly positionSources: readonly ObservationSource[]
  readonly openF1Candidate: OpenF1OvertakeCandidate | null
  readonly timingGlitch: boolean
}

const ESSENTIAL_CONTEXT = ['positions', 'intervals', 'laps', 'raceControl'] as const

function toTimeMs(timestamp: string) {
  const parsed = Date.parse(timestamp)
  return Number.isFinite(parsed) ? parsed : null
}

function sourceFor(stream: DetectionStream, recordId?: string): ObservationSource {
  return { provider: 'normalized', stream, ...(recordId ? { recordId } : {}) }
}

function observationSource(
  stream: DetectionStream,
  observation: { readonly source?: ObservationSource },
  recordId?: string
) {
  return observation.source ?? sourceFor(stream, recordId)
}

function timedRows<T extends { readonly timestamp: string }>(
  rows: readonly T[],
  key: (row: T, timeMs: number) => string
): readonly Timed<T>[] {
  const validRows = rows.flatMap((value) => {
    const timeMs = toTimeMs(value.timestamp)
    return timeMs === null ? [] : [{ timeMs, value }]
  })
  const uniqueByContent = validRows.reduce<ReadonlyMap<string, Timed<T>>>((records, row) => (
    records.has(key(row.value, row.timeMs))
      ? records
      : new Map([...records, [key(row.value, row.timeMs), row]])
  ), new Map())

  return [...uniqueByContent.values()].sort((left, right) => (
    left.timeMs - right.timeMs || key(left.value, left.timeMs).localeCompare(key(right.value, right.timeMs))
  ))
}

function positionSource(row: PositionObservation) {
  return observationSource('positions', row, `${row.timestamp}:${row.driverNumber}:${row.position}`)
}

function createPositionBatches(rows: readonly Timed<PositionObservation>[], toleranceMs: number) {
  return rows.reduce<readonly (readonly Timed<PositionObservation>[])[]>((batches, row) => {
    const lastBatch = batches.at(-1)
    if (!lastBatch || row.timeMs - lastBatch[0].timeMs > toleranceMs) {
      return [...batches, [row]]
    }
    return [...batches.slice(0, -1), [...lastBatch, row]]
  }, [])
}

function hasConflictingPositions(batch: readonly Timed<PositionObservation>[]) {
  return batch.some((row, index) => batch.some((other, otherIndex) => (
    index !== otherIndex
      && row.value.driverNumber === other.value.driverNumber
      && row.value.position !== other.value.position
  )))
}

function createPositionCandidates(input: DetectionInput, config: DetectionConfig) {
  const rows = timedRows(
    input.positions,
    (row, timeMs) => `${timeMs}:${row.driverNumber}:${row.position}`
  )
  const batches = createPositionBatches(rows, config.positionBatchToleranceMs)
  const result = batches.reduce<{
    readonly state: ReadonlyMap<number, PositionObservation>
    readonly candidates: readonly PositionCandidate[]
  }>((accumulator, batch) => {
    if (hasConflictingPositions(batch)) return accumulator

    const updates = batch.map(({ value }) => value)
    const afterState = new Map([
      ...accumulator.state,
      ...updates.map((row) => [row.driverNumber, row] as const)
    ])
    const timestamp = new Date(batch[0].timeMs).toISOString()
    const candidates = updates.flatMap((attackerAfter) => {
      const attackerBefore = accumulator.state.get(attackerAfter.driverNumber)
      if (!attackerBefore || attackerAfter.position >= attackerBefore.position) return []

      return [...accumulator.state.values()].flatMap((defenderBefore) => {
        const defenderAfter = afterState.get(defenderBefore.driverNumber)
        if (
          defenderBefore.driverNumber === attackerAfter.driverNumber
          || !defenderAfter
          || attackerBefore.position <= defenderBefore.position
          || attackerAfter.position >= defenderAfter.position
        ) return []

        return [{
          timeMs: batch[0].timeMs,
          timestamp,
          attackerDriverNumber: attackerAfter.driverNumber,
          defenderDriverNumber: defenderBefore.driverNumber,
          lapNumber: attackerAfter.lapNumber ?? defenderAfter.lapNumber ?? null,
          turn: attackerAfter.turn ?? defenderAfter.turn ?? null,
          positionChange: {
            attackerBefore: attackerBefore.position,
            attackerAfter: attackerAfter.position,
            defenderBefore: defenderBefore.position,
            defenderAfter: defenderAfter.position
          },
          sources: [positionSource(attackerAfter), positionSource(defenderAfter)],
          timingGlitch: false
        }]
      })
    })

    return {
      state: afterState,
      candidates: [...accumulator.candidates, ...candidates]
    }
  }, { state: new Map(), candidates: [] }).candidates

  return result.flatMap((candidate, index) => {
    const previousReverse = result.slice(0, index).find((other) => (
      candidate.timeMs - other.timeMs <= config.timingGlitchMs
        && other.attackerDriverNumber === candidate.defenderDriverNumber
        && other.defenderDriverNumber === candidate.attackerDriverNumber
    ))
    if (previousReverse) return []

    const laterReverse = result.slice(index + 1).find((other) => (
      other.timeMs - candidate.timeMs <= config.timingGlitchMs
        && other.attackerDriverNumber === candidate.defenderDriverNumber
        && other.defenderDriverNumber === candidate.attackerDriverNumber
    ))
    return [{ ...candidate, timingGlitch: laterReverse !== undefined }]
  })
}

function normalizedOpenF1Candidates(input: DetectionInput) {
  return timedRows(input.openF1Candidates, (row, timeMs) => (
    `${timeMs}:${row.overtakingDriverNumber}:${row.overtakenDriverNumber}:${row.positionAfter}`
  ))
}

function candidatesMatch(
  position: PositionCandidate,
  source: Timed<OpenF1OvertakeCandidate>,
  toleranceMs: number
) {
  return Math.abs(position.timeMs - source.timeMs) <= toleranceMs
    && position.attackerDriverNumber === source.value.overtakingDriverNumber
    && position.defenderDriverNumber === source.value.overtakenDriverNumber
}

function fuseCandidates(input: DetectionInput, config: DetectionConfig): readonly FusedCandidate[] {
  const positionCandidates = createPositionCandidates(input, config)
  const sourceCandidates = normalizedOpenF1Candidates(input)
  const fusedPositions = positionCandidates.map((position) => {
    const source = sourceCandidates.find((candidate) => candidatesMatch(position, candidate, config.candidateFusionToleranceMs))
    return {
      ...position,
      lapNumber: source?.value.lapNumber ?? position.lapNumber,
      turn: source?.value.turn ?? position.turn,
      positionSources: position.sources,
      openF1Candidate: source?.value ?? null
    }
  })
  const unmatchedSources = sourceCandidates.flatMap(({ timeMs, value }) => {
    const matched = positionCandidates.some((position) => candidatesMatch(position, { timeMs, value }, config.candidateFusionToleranceMs))
    if (matched) return []
    return [{
      timeMs,
      timestamp: new Date(timeMs).toISOString(),
      attackerDriverNumber: value.overtakingDriverNumber,
      defenderDriverNumber: value.overtakenDriverNumber,
      lapNumber: value.lapNumber ?? null,
      turn: value.turn ?? null,
      positionChange: null,
      positionSources: [],
      openF1Candidate: value,
      timingGlitch: false
    }]
  })

  return [...fusedPositions, ...unmatchedSources].sort((left, right) => (
    left.timeMs - right.timeMs
      || left.attackerDriverNumber - right.attackerDriverNumber
      || left.defenderDriverNumber - right.defenderDriverNumber
  ))
}

function lapContains(lap: LapObservation, eventTimeMs: number) {
  const startMs = toTimeMs(lap.timestamp)
  if (startMs === null || startMs > eventTimeMs) return false
  return lap.durationSeconds === null || eventTimeMs <= startMs + lap.durationSeconds * 1_000
}

function eventLaps(input: DetectionInput, candidate: FusedCandidate) {
  return input.laps.filter((lap) => (
    (lap.driverNumber === candidate.attackerDriverNumber || lap.driverNumber === candidate.defenderDriverNumber)
      && (candidate.lapNumber === null ? lapContains(lap, candidate.timeMs) : lap.lapNumber === candidate.lapNumber)
  ))
}

function findProximity(input: DetectionInput, candidate: FusedCandidate, config: DetectionConfig) {
  const wasDirectlyBehind = candidate.positionChange !== null
    && candidate.positionChange.attackerBefore === candidate.positionChange.defenderBefore + 1
  if (!wasDirectlyBehind) return null

  return timedRows(input.intervals, (row, timeMs) => (
    `${timeMs}:${row.driverNumber}:${String(row.intervalToAheadSeconds)}`
  )).filter(({ timeMs, value }) => (
    value.driverNumber === candidate.attackerDriverNumber
      && timeMs <= candidate.timeMs
      && candidate.timeMs - timeMs <= config.proximityLookbackMs
      && typeof value.intervalToAheadSeconds === 'number'
      && value.intervalToAheadSeconds <= config.proximityThresholdSeconds
  )).at(-1) ?? null
}

function hasPersistence(input: DetectionInput, candidate: FusedCandidate, config: DetectionConfig) {
  if (!candidate.positionChange || candidate.timingGlitch) return false
  return timedRows(input.intervals, (row, timeMs) => (
    `${timeMs}:${row.driverNumber}:${String(row.intervalToAheadSeconds)}`
  )).some(({ timeMs, value }) => (
    value.driverNumber === candidate.defenderDriverNumber
      && timeMs >= candidate.timeMs + config.persistenceMs
      && typeof value.intervalToAheadSeconds === 'number'
      && value.intervalToAheadSeconds > 0
  ))
}

function nearbyRaceControl(input: DetectionInput, candidate: FusedCandidate, config: DetectionConfig) {
  return timedRows(input.raceControl, (row, timeMs) => (
    `${timeMs}:${row.kind}:${row.driverNumber ?? 'all'}:${row.message}`
  )).filter(({ timeMs, value }) => (
    Math.abs(timeMs - candidate.timeMs) <= config.raceContextToleranceMs
      && (value.driverNumber === undefined
        || value.driverNumber === candidate.attackerDriverNumber
        || value.driverNumber === candidate.defenderDriverNumber)
  ))
}

function isSafetyCarActive(input: DetectionInput, eventTimeMs: number) {
  const stateEvents = timedRows(input.raceControl, (row, timeMs) => `${timeMs}:${row.kind}:${row.message}`)
    .filter(({ timeMs, value }) => timeMs <= eventTimeMs && [
      'safety_car_started',
      'safety_car_ended',
      'virtual_safety_car_started',
      'virtual_safety_car_ended',
      'red_flag'
    ].includes(value.kind))
  const latest = stateEvents.at(-1)?.value.kind
  return latest === 'safety_car_started'
    || latest === 'virtual_safety_car_started'
    || latest === 'red_flag'
}

function evidence(
  candidate: FusedCandidate,
  kind: DetectionEvidence['kind'],
  status: DetectionEvidence['status'],
  weight: number,
  summary: string,
  provenance: readonly ObservationSource[],
  details: Pick<DetectionEvidence, 'observedAt' | 'toleranceMs' | 'measurements'> = {}
): DetectionEvidence {
  return {
    id: `${candidate.timestamp}:${candidate.attackerDriverNumber}:${candidate.defenderDriverNumber}:${kind}`,
    kind,
    status,
    weight,
    summary,
    provenance,
    ...details
  }
}

function unknownContext(input: DetectionInput) {
  return ESSENTIAL_CONTEXT.filter((stream) => input.streamStatus[stream] !== 'observed')
}

function confidence(score: number) {
  const roundedScore = Math.round(Math.max(0, Math.min(1, score)) * 100) / 100
  return {
    score: roundedScore,
    band: roundedScore >= 0.8 ? 'high' as const : roundedScore >= 0.6 ? 'medium' as const : 'low' as const,
    method: 'rule_weight_v1' as const
  }
}

function findLapNumber(input: DetectionInput, candidate: FusedCandidate) {
  return candidate.lapNumber ?? eventLaps(input, candidate).at(0)?.lapNumber ?? null
}

function classifyCandidate(
  input: DetectionInput,
  candidate: FusedCandidate,
  config: DetectionConfig
): DetectedOvertakeEvent {
  const unknown = unknownContext(input)
  const laps = eventLaps(input, candidate)
  const proximity = findProximity(input, candidate, config)
  const persistent = hasPersistence(input, candidate, config)
  const raceControl = nearbyRaceControl(input, candidate, config)
  const retirementSignal = raceControl.find(({ value }) => value.kind === 'retirement')
    ?? (laps.some((lap) => lap.status === 'retired') ? { value: laps.find((lap) => lap.status === 'retired')! } : undefined)
  const penaltySignal = raceControl.find(({ value }) => value.kind === 'penalty' || value.kind === 'administrative')
  const pitSignal = laps.find((lap) => lap.status === 'pit' || lap.isPitOutLap === true)
  const safetyCarActive = isSafetyCarActive(input, candidate.timeMs)
  const sources: CandidateOrigin[] = [
    ...(candidate.positionChange ? [{
      kind: 'position_order' as const,
      status: 'corroborated' as const,
      timestamp: candidate.timestamp,
      source: candidate.positionSources[0] ?? sourceFor('positions')
    }] : []),
    ...(candidate.openF1Candidate ? [{
      kind: 'openf1_overtake' as const,
      status: candidate.positionChange ? 'corroborated' as const : 'candidate' as const,
      timestamp: candidate.openF1Candidate.timestamp,
      source: observationSource(
        'openF1Candidates',
        candidate.openF1Candidate,
        candidate.openF1Candidate.recordId
      )
    }] : [])
  ]
  const positionEvidence = candidate.positionChange
    ? [evidence(
      candidate,
      'position_inversion',
      'supports',
      0.35,
      `Order changed from P${candidate.positionChange.attackerBefore}/P${candidate.positionChange.defenderBefore} to P${candidate.positionChange.attackerAfter}/P${candidate.positionChange.defenderAfter}.`,
      candidate.positionSources,
      { observedAt: candidate.timestamp, toleranceMs: config.positionBatchToleranceMs }
    )]
    : []
  const sourceEvidence = candidate.openF1Candidate
    ? [evidence(
      candidate,
      'openf1_candidate',
      'supports',
      0.1,
      'OpenF1 supplied a candidate record; it is not treated as proof by itself.',
      [sources.find(({ kind }) => kind === 'openf1_overtake')!.source],
      { observedAt: candidate.openF1Candidate.timestamp, toleranceMs: config.candidateFusionToleranceMs }
    )]
    : []
  const proximityEvidence = proximity
    ? [evidence(
      candidate,
      'pre_swap_gap',
      'supports',
      0.2,
      `The attacker was ${proximity.value.intervalToAheadSeconds}s behind shortly before the order change.`,
      [observationSource('intervals', proximity.value)],
      {
        observedAt: proximity.value.timestamp,
        toleranceMs: config.proximityLookbackMs,
        measurements: { intervalToAheadSeconds: proximity.value.intervalToAheadSeconds }
      }
    )]
    : []
  const racingLaps = laps.length >= 2 && laps.every((lap) => lap.status === 'racing' && lap.isPitOutLap !== true)
  const lapEvidence = racingLaps
    ? [evidence(
      candidate,
      'same_lap_context',
      'supports',
      0.1,
      `Both drivers were recorded racing on lap ${findLapNumber(input, candidate)}.`,
      laps.map((lap) => observationSource('laps', lap))
    )]
    : []
  const persistenceEvidence = persistent
    ? [evidence(
      candidate,
      'post_swap_persistence',
      'supports',
      0.2,
      `The new order persisted for at least ${config.persistenceMs / 1_000} seconds.`,
      [],
      { toleranceMs: config.persistenceMs, measurements: { persistenceMs: config.persistenceMs } }
    )]
    : []
  const clearRaceControlEvidence = input.streamStatus.raceControl === 'observed'
    && raceControl.length === 0
    && !safetyCarActive
    ? [evidence(
      candidate,
      'race_control_clear',
      'supports',
      0.05,
      'No relevant race-control cause was present in the configured context window.',
      [],
      { toleranceMs: config.raceContextToleranceMs }
    )]
    : []
  const unknownEvidence = unknown.length > 0
    ? [evidence(
      candidate,
      'unknown_context',
      'unknown',
      0,
      `Context unavailable or partial: ${unknown.join(', ')}.`,
      []
    )]
    : []
  const contextualEvidence = [
    ...(pitSignal ? [evidence(
      candidate,
      'pit_context',
      'contradicts',
      0.85,
      `Pit context for car ${pitSignal.driverNumber} explains the position change.`,
      [observationSource('laps', pitSignal)],
      { observedAt: pitSignal.timestamp }
    )] : []),
    ...(penaltySignal ? [evidence(
      candidate,
      'penalty_or_admin_context',
      'contradicts',
      0.9,
      penaltySignal.value.message,
      [observationSource('raceControl', penaltySignal.value)],
      { observedAt: penaltySignal.value.timestamp, toleranceMs: config.raceContextToleranceMs }
    )] : []),
    ...(retirementSignal ? [evidence(
      candidate,
      'retirement_context',
      'contradicts',
      0.9,
      'Retirement context explains the position change.',
      'timestamp' in retirementSignal.value
        ? [observationSource(
          'kind' in retirementSignal.value ? 'raceControl' : 'laps',
          retirementSignal.value
        )]
        : [],
      'timestamp' in retirementSignal.value ? { observedAt: retirementSignal.value.timestamp } : {}
    )] : []),
    ...(safetyCarActive ? [evidence(
      candidate,
      'safety_car_state',
      'contradicts',
      0,
      'Safety-car or virtual-safety-car state was active, so the swap is not promoted to an on-track pass.',
      raceControl.map(({ value }) => observationSource('raceControl', value))
    )] : []),
    ...(candidate.timingGlitch ? [evidence(
      candidate,
      'timing_glitch',
      'contradicts',
      0,
      `The order reversed again within ${config.timingGlitchMs / 1_000} seconds.`,
      candidate.positionSources,
      { toleranceMs: config.timingGlitchMs }
    )] : [])
  ]
  const allEvidence = [
    ...positionEvidence,
    ...sourceEvidence,
    ...proximityEvidence,
    ...lapEvidence,
    ...persistenceEvidence,
    ...clearRaceControlEvidence,
    ...contextualEvidence,
    ...unknownEvidence
  ]
  const likelyScore = allEvidence
    .filter((item) => item.status === 'supports')
    .reduce((total, item) => total + item.weight, 0)

  let classification: DetectionClassification = 'uncertain'
  let status: DetectedOvertakeEvent['status'] = 'candidate'
  let score = Math.min(likelyScore, 0.49)

  if (retirementSignal && candidate.positionChange) {
    classification = 'retirement'
    status = 'corroborated'
    score = 0.9
  } else if (penaltySignal && candidate.positionChange) {
    classification = 'penalty_or_admin'
    status = 'corroborated'
    score = 0.9
  } else if (pitSignal && candidate.positionChange) {
    classification = 'pit_cycle'
    status = 'corroborated'
    score = 0.85
  } else if (
    candidate.positionChange
    && proximity
    && persistent
    && racingLaps
    && !safetyCarActive
    && !candidate.timingGlitch
    && unknown.length === 0
    && likelyScore >= 0.7
  ) {
    classification = 'likely_on_track'
    status = 'corroborated'
    score = likelyScore
  }

  return {
    id: `${input.sessionKey}:${candidate.attackerDriverNumber}:${candidate.defenderDriverNumber}:${candidate.timestamp}`,
    meetingKey: input.meetingKey,
    sessionKey: input.sessionKey,
    occurredAt: candidate.timestamp,
    lapNumber: findLapNumber(input, candidate),
    turn: candidate.turn,
    attackerDriverNumber: candidate.attackerDriverNumber,
    defenderDriverNumber: candidate.defenderDriverNumber,
    positionChange: candidate.positionChange,
    candidateOrigins: sources,
    status,
    classification,
    confidence: confidence(score),
    evidence: allEvidence,
    unknownContext: unknown
  }
}

export function detectOvertakes(
  input: DetectionInput,
  config: DetectionConfig = DEFAULT_DETECTION_CONFIG
): readonly DetectedOvertakeEvent[] {
  return fuseCandidates(input, config).map((candidate) => classifyCandidate(input, candidate, config))
}

export type {
  DetectedOvertakeEvent,
  DetectionConfig,
  DetectionInput
} from './detectionTypes'
