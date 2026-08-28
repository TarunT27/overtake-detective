import type {
  ApproachSpeedFact,
  FirstRegisteredBrakeFact,
  NormalizedReplay,
  NormalizedReplayDriver,
  PositionChangeFact,
  SupportedOvertakeClaim,
  UnsupportedOvertakeClaim,
  VerifiedOvertakeSummary,
} from './types'

function findDriver(replay: NormalizedReplay, driverNumber: number) {
  return replay.drivers.find(({ number }) => number === driverNumber)
}

function findFirstRegisteredBrake(driver: NormalizedReplayDriver | undefined) {
  return driver
    ? [...driver.telemetry]
        .sort((left, right) => left.offsetMs - right.offsetMs)
        .find(({ brakePercent }) => brakePercent > 0)?.offsetMs
    : undefined
}

function selectFirstBrakeFact(
  attacker: NormalizedReplayDriver | undefined,
  defender: NormalizedReplayDriver | undefined,
): FirstRegisteredBrakeFact {
  const attackerOffsetMs = findFirstRegisteredBrake(attacker)
  const defenderOffsetMs = findFirstRegisteredBrake(defender)
  if (attackerOffsetMs === undefined || defenderOffsetMs === undefined) {
    return { availability: 'unavailable', reason: 'Both drivers need a registered brake sample.' }
  }

  return {
    attackerOffsetMs,
    defenderOffsetMs,
    sameTimestamp: attackerOffsetMs === defenderOffsetMs,
    availability: 'available',
  }
}

function maximumSpeedThrough(driver: NormalizedReplayDriver, endOffsetMs: number) {
  const speeds = driver.telemetry
    .filter(({ offsetMs }) => offsetMs <= endOffsetMs)
    .map(({ speedKph }) => speedKph)
  return speeds.length === 0 ? undefined : Math.max(...speeds)
}

function selectApproachSpeedFact(
  attacker: NormalizedReplayDriver | undefined,
  defender: NormalizedReplayDriver | undefined,
  brakeFact: FirstRegisteredBrakeFact,
): ApproachSpeedFact {
  if (!attacker || !defender || brakeFact.availability !== 'available') {
    return { availability: 'unavailable', reason: 'Approach speed requires both drivers and their brake onset.' }
  }

  const attackerKph = maximumSpeedThrough(attacker, brakeFact.attackerOffsetMs)
  const defenderKph = maximumSpeedThrough(defender, brakeFact.defenderOffsetMs)
  if (attackerKph === undefined || defenderKph === undefined) {
    return { availability: 'unavailable', reason: 'No approach telemetry is available before braking.' }
  }

  return {
    attackerKph,
    defenderKph,
    deltaKph: attackerKph - defenderKph,
    availability: 'available',
  }
}

function selectPositionChangeFact(replay: NormalizedReplay): PositionChangeFact {
  const attackerKey = String(replay.event.attackingDriverNumber)
  const defenderKey = String(replay.event.defendingDriverNumber)
  const attackerFrom = replay.context.positionBefore[attackerKey]
  const attackerTo = replay.context.positionAfter[attackerKey]
  const defenderFrom = replay.context.positionBefore[defenderKey]
  const defenderTo = replay.context.positionAfter[defenderKey]

  if ([attackerFrom, attackerTo, defenderFrom, defenderTo].some((position) => position === undefined)) {
    return { availability: 'unavailable', reason: 'Before-and-after positions are incomplete.' }
  }

  return { attackerFrom, attackerTo, defenderFrom, defenderTo, availability: 'available' }
}

function selectLimitations(replay: NormalizedReplay) {
  const attacker = findDriver(replay, replay.event.attackingDriverNumber)
  const defender = findDriver(replay, replay.event.defendingDriverNumber)
  const hasActualTelemetry = (attacker?.telemetry.length ?? 0) > 0 && (defender?.telemetry.length ?? 0) > 0
  return [
    ...(!replay.validation.sourceOvertakeMatched ? ['The source overtake record has not been matched.'] : []),
    ...(!replay.validation.positionSwapConfirmed ? ['The position swap has not been corroborated.'] : []),
    ...(!replay.validation.noPitEventInWindow ? ['Pit-lane context overlaps the candidate window.'] : []),
    ...(!replay.validation.bothDriversHaveTelemetry ? ['Both drivers do not have telemetry coverage.'] : []),
    ...(!hasActualTelemetry ? ['Both driver telemetry streams must contain samples.'] : []),
  ]
}

function isCorroborated(replay: NormalizedReplay) {
  const attacker = findDriver(replay, replay.event.attackingDriverNumber)
  const defender = findDriver(replay, replay.event.defendingDriverNumber)
  return replay.validation.sourceOvertakeMatched
    && replay.validation.positionSwapConfirmed
    && replay.validation.noPitEventInWindow
    && replay.validation.bothDriversHaveTelemetry
    && (attacker?.telemetry.length ?? 0) > 0
    && (defender?.telemetry.length ?? 0) > 0
}

function selectSupportedClaims(
  replay: NormalizedReplay,
  approachSpeed: ApproachSpeedFact,
  firstBrake: FirstRegisteredBrakeFact,
  positionChange: PositionChangeFact,
): readonly SupportedOvertakeClaim[] {
  if (!isCorroborated(replay)) return []

  const speedClaim: readonly SupportedOvertakeClaim[] = approachSpeed.availability === 'available'
    && approachSpeed.deltaKph > 0
    ? [{
        id: 'higher-approach-speed',
        statement: `Car ${replay.event.attackingDriverNumber} reached ${approachSpeed.attackerKph} km/h versus Car ${replay.event.defendingDriverNumber} at ${approachSpeed.defenderKph} km/h before braking.`,
        evidence: ['maximum observed speed through the first registered brake sample'],
      }]
    : []
  const brakeClaim: readonly SupportedOvertakeClaim[] = firstBrake.availability === 'available'
    && firstBrake.sameTimestamp
    ? [{
        id: 'same-first-registered-brake',
        statement: `Both drivers first registered braking at ${firstBrake.attackerOffsetMs} ms.`,
        evidence: ['first observed brake-active telemetry sample for each driver'],
      }]
    : []
  const positionClaim: readonly SupportedOvertakeClaim[] = positionChange.availability === 'available'
    && positionChange.attackerTo === 1
    && positionChange.defenderFrom === 1
    && positionChange.defenderTo === 2
    ? [{
        id: 'position-change-to-p1',
        statement: `Car ${replay.event.attackingDriverNumber} changed from P${positionChange.attackerFrom} to P1.`,
        evidence: ['corroborated before-and-after position records'],
      }]
    : []

  return [...speedClaim, ...brakeClaim, ...positionClaim]
}

function unsupportedBrakingClaim(firstBrake: FirstRegisteredBrakeFact): UnsupportedOvertakeClaim {
  const reason = firstBrake.availability === 'available' && firstBrake.sameTimestamp
    ? 'The drivers first registered braking at the same timestamp, and no distance-along-track braking evidence is available.'
    : 'No distance-along-track braking evidence is available.'
  return {
    id: 'later-braking-distance',
    example: 'braked 12m later',
    status: 'unsupported',
    reason,
  }
}

export function selectVerifiedOvertakeSummary(replay: NormalizedReplay): VerifiedOvertakeSummary {
  const attacker = findDriver(replay, replay.event.attackingDriverNumber)
  const defender = findDriver(replay, replay.event.defendingDriverNumber)
  const firstRegisteredBrake = selectFirstBrakeFact(attacker, defender)
  const approachSpeed = selectApproachSpeedFact(attacker, defender, firstRegisteredBrake)
  const positionChange = selectPositionChangeFact(replay)
  const limitations = [
    ...selectLimitations(replay),
    ...(!attacker ? [`Driver ${replay.event.attackingDriverNumber} telemetry is missing.`] : []),
    ...(!defender ? [`Driver ${replay.event.defendingDriverNumber} telemetry is missing.`] : []),
  ]

  return {
    status: isCorroborated(replay) && attacker !== undefined && defender !== undefined
      ? 'verified'
      : 'insufficient-evidence',
    attackerDriverNumber: replay.event.attackingDriverNumber,
    defenderDriverNumber: replay.event.defendingDriverNumber,
    facts: { approachSpeed, firstRegisteredBrake, positionChange },
    claims: selectSupportedClaims(replay, approachSpeed, firstRegisteredBrake, positionChange),
    unsupportedClaims: [unsupportedBrakingClaim(firstRegisteredBrake)],
    limitations,
  }
}
