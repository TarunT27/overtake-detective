import { z } from 'zod'

const OPEN_F1_BASE_URL = 'https://api.openf1.org/v1'
const DEFAULT_RETRY_DELAY_MS = 500

const dateStringSchema = z.string().refine((value) => Number.isFinite(Date.parse(value)), {
  message: 'Expected an ISO-8601 date string'
})

const configSchema = z.object({
  id: z.string().min(1),
  meetingKey: z.number().int().positive(),
  sessionKey: z.number().int().positive(),
  eventTimestamp: dateStringSchema,
  windowStart: dateStringSchema,
  windowEnd: dateStringSchema,
  lapNumber: z.number().int().positive(),
  corner: z.string().min(1),
  circuit: z.string().min(1),
  meetingName: z.string().min(1),
  attackingDriverNumber: z.number().int().positive(),
  defendingDriverNumber: z.number().int().positive()
})

const overtakeSchema = z.object({
  date: dateStringSchema,
  meeting_key: z.number().int().positive(),
  overtaken_driver_number: z.number().int().positive(),
  overtaking_driver_number: z.number().int().positive(),
  position: z.number().int().positive(),
  session_key: z.number().int().positive()
}).passthrough()

const driverSchema = z.object({
  driver_number: z.number().int().positive(),
  full_name: z.string().min(1),
  name_acronym: z.string().min(1),
  team_name: z.string().min(1),
  team_colour: z.string().min(1),
  meeting_key: z.number().int().positive(),
  session_key: z.number().int().positive()
}).passthrough()

const lapSchema = z.object({
  date_start: dateStringSchema,
  driver_number: z.number().int().positive(),
  lap_number: z.number().int().positive(),
  lap_duration: z.number().nullable().optional(),
  meeting_key: z.number().int().positive(),
  session_key: z.number().int().positive()
}).passthrough()

const stintSchema = z.object({
  compound: z.string().nullable(),
  driver_number: z.number().int().positive(),
  lap_start: z.number().int().positive(),
  lap_end: z.number().int().positive().nullable(),
  meeting_key: z.number().int().positive(),
  session_key: z.number().int().positive(),
  stint_number: z.number().int().positive(),
  tyre_age_at_start: z.number().int().nonnegative().nullable()
}).passthrough()

const telemetrySchema = z.object({
  brake: z.number(),
  date: dateStringSchema,
  driver_number: z.number().int().positive(),
  drs: z.number().int(),
  meeting_key: z.number().int().positive(),
  n_gear: z.number().int(),
  rpm: z.number(),
  session_key: z.number().int().positive(),
  speed: z.number(),
  throttle: z.number()
}).passthrough()

const locationSchema = z.object({
  date: dateStringSchema,
  driver_number: z.number().int().positive(),
  meeting_key: z.number().int().positive(),
  session_key: z.number().int().positive(),
  x: z.number(),
  y: z.number(),
  z: z.number()
}).passthrough()

const positionSchema = z.object({
  date: dateStringSchema,
  driver_number: z.number().int().positive(),
  meeting_key: z.number().int().positive(),
  position: z.number().int().positive(),
  session_key: z.number().int().positive()
}).passthrough()

const intervalValueSchema = z.union([z.number(), z.string(), z.null()])
const intervalSchema = z.object({
  date: dateStringSchema,
  driver_number: z.number().int().positive(),
  gap_to_leader: intervalValueSchema,
  interval: intervalValueSchema,
  meeting_key: z.number().int().positive(),
  session_key: z.number().int().positive()
}).passthrough()

const timedRecordSchema = z.object({ date: dateStringSchema }).passthrough()

const rawResponsesSchema = z.object({
  overtakes: z.array(overtakeSchema),
  drivers: z.array(driverSchema),
  laps: z.array(lapSchema),
  stints: z.array(stintSchema),
  carData: z.array(telemetrySchema),
  location: z.array(locationSchema),
  position: z.array(positionSchema),
  intervals: z.array(intervalSchema),
  pit: z.array(timedRecordSchema),
  raceControl: z.array(timedRecordSchema)
})

const replayPackSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string().min(1),
  generatedAt: dateStringSchema,
  source: z.object({
    provider: z.literal('OpenF1'),
    sessionKey: z.number().int().positive(),
    meetingKey: z.number().int().positive(),
    requests: z.array(z.object({ name: z.string(), url: z.string().url() }))
  }),
  meeting: z.object({ name: z.string(), circuit: z.string() }),
  window: z.object({
    start: dateStringSchema,
    end: dateStringSchema,
    durationMs: z.number().int().positive()
  }),
  event: z.object({
    timestamp: dateStringSchema,
    offsetMs: z.number().int().nonnegative(),
    lapNumber: z.number().int().positive(),
    corner: z.string(),
    attackingDriverNumber: z.number().int().positive(),
    defendingDriverNumber: z.number().int().positive(),
    positionAfter: z.number().int().positive(),
    classification: z.enum(['likely-on-track', 'needs-review'])
  }),
  drivers: z.array(z.object({
    number: z.number().int().positive(),
    role: z.enum(['attacker', 'defender']),
    name: z.string(),
    acronym: z.string(),
    team: z.string(),
    teamColour: z.string(),
    lap: z.record(z.string(), z.unknown()),
    tyre: z.object({
      compound: z.string().nullable(),
      ageInLaps: z.number().int().nonnegative().nullable()
    }),
    telemetry: z.array(z.record(z.string(), z.unknown())).min(1),
    telemetrySummary: z.object({
      maximumSpeedKph: z.number().nonnegative(),
      firstBrakeOffsetMs: z.number().int().nonnegative().nullable()
    }),
    locations: z.array(z.record(z.string(), z.unknown())).min(1),
    positions: z.array(z.record(z.string(), z.unknown())),
    intervals: z.array(z.record(z.string(), z.unknown()))
  })).length(2),
  raceControl: z.array(z.record(z.string(), z.unknown())),
  context: z.object({
    positionBefore: z.record(z.string(), z.number().int().positive()),
    positionAfter: z.record(z.string(), z.number().int().positive())
  }),
  validation: z.object({
    sourceOvertakeMatched: z.boolean(),
    noPitEventInWindow: z.boolean(),
    bothDriversHaveTelemetry: z.boolean(),
    bothDriversHaveLocation: z.boolean(),
    positionSwapConfirmed: z.boolean()
  })
})

function appendDriverFilters(params, config) {
  params.append('driver_number', String(config.attackingDriverNumber))
  params.append('driver_number', String(config.defendingDriverNumber))
}

function buildRequestUrl(endpoint, params, dateRange) {
  const queryParts = [params.toString()]
  if (dateRange) {
    queryParts.push(`date%3E${encodeURIComponent(dateRange.start)}`)
    queryParts.push(`date%3C${encodeURIComponent(dateRange.end)}`)
  }
  return `${OPEN_F1_BASE_URL}/${endpoint}?${queryParts.filter(Boolean).join('&')}`
}

function buildDriverRequest(endpoint, config, additions = {}, includeWindow = false) {
  const params = new URLSearchParams({ session_key: String(config.sessionKey) })
  appendDriverFilters(params, config)
  for (const [name, value] of Object.entries(additions)) {
    params.append(name, String(value))
  }
  const dateRange = includeWindow ? { start: config.windowStart, end: config.windowEnd } : undefined
  return buildRequestUrl(endpoint, params, dateRange)
}

export function buildOpenF1Requests(input) {
  const config = configSchema.parse(input)
  const overtakeParams = new URLSearchParams({
    session_key: String(config.sessionKey),
    overtaking_driver_number: String(config.attackingDriverNumber),
    overtaken_driver_number: String(config.defendingDriverNumber)
  })
  const raceControlParams = new URLSearchParams({ session_key: String(config.sessionKey) })

  return [
    { name: 'overtakes', url: buildRequestUrl('overtakes', overtakeParams) },
    { name: 'drivers', url: buildDriverRequest('drivers', config) },
    { name: 'laps', url: buildDriverRequest('laps', config, { lap_number: config.lapNumber }) },
    { name: 'stints', url: buildDriverRequest('stints', config) },
    { name: 'carData', url: buildDriverRequest('car_data', config, {}, true) },
    { name: 'location', url: buildDriverRequest('location', config, {}, true) },
    { name: 'position', url: buildDriverRequest('position', config) },
    { name: 'intervals', url: buildDriverRequest('intervals', config, {}, true) },
    { name: 'pit', url: buildDriverRequest('pit', config) },
    { name: 'raceControl', url: buildRequestUrl('race_control', raceControlParams) }
  ]
}

export async function fetchJsonWithRetry(url, options = {}) {
  const fetcher = options.fetcher ?? fetch
  const maxRetries = options.maxRetries ?? 2
  const sleep = options.sleep ?? ((milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)))

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const response = await fetcher(url, { signal: AbortSignal.timeout(15_000) })
    if (response.ok) {
      return response.json()
    }

    if (response.status === 404 && options.notFoundAsEmpty === true) {
      return []
    }

    const isRetryable = response.status === 429 || response.status >= 500
    if (!isRetryable || attempt === maxRetries) {
      throw new Error(`OpenF1 request failed with HTTP ${response.status}: ${url}`)
    }

    await sleep(DEFAULT_RETRY_DELAY_MS * (attempt + 1))
  }

  throw new Error(`OpenF1 request failed: ${url}`)
}

export async function fetchRawResponses(inputConfig, options = {}) {
  const requests = buildOpenF1Requests(inputConfig)
  const requestDelayMs = options.requestDelayMs ?? 400
  const sleep = options.sleep ?? ((milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)))
  const entries = []

  for (const [index, request] of requests.entries()) {
    const payload = await fetchJsonWithRetry(request.url, {
      fetcher: options.fetcher,
      maxRetries: options.maxRetries,
      notFoundAsEmpty: request.name === 'pit' || request.name === 'raceControl',
      sleep
    })
    entries.push([request.name, payload])

    if (index < requests.length - 1) {
      await sleep(requestDelayMs)
    }
  }

  return Object.fromEntries(entries)
}

function offsetFromWindow(date, windowStartMs) {
  return Math.round(Date.parse(date) - windowStartMs)
}

function normalizeTimedRows(rows, windowStartMs, windowEndMs, mapper) {
  return rows
    .map((row) => ({ offsetMs: offsetFromWindow(row.date, windowStartMs), ...mapper(row) }))
    .filter(({ offsetMs }) => offsetMs >= 0 && offsetMs <= windowEndMs - windowStartMs)
    .toSorted((left, right) => left.offsetMs - right.offsetMs)
}

function getDriverTyre(stints, driverNumber, lapNumber) {
  const stint = stints.find((candidate) => (
    candidate.driver_number === driverNumber
      && candidate.lap_start <= lapNumber
      && (candidate.lap_end === null || candidate.lap_end >= lapNumber)
  ))

  if (!stint) {
    return { compound: null, ageInLaps: null }
  }

  const ageAtStart = stint.tyre_age_at_start
  return {
    compound: stint.compound,
    ageInLaps: ageAtStart === null ? null : ageAtStart + lapNumber - stint.lap_start
  }
}

function normalizeDriver(config, raw, driverNumber, role, windowStartMs, windowEndMs) {
  const identity = raw.drivers.find((driver) => driver.driver_number === driverNumber)
  const lap = raw.laps.find((candidate) => (
    candidate.driver_number === driverNumber && candidate.lap_number === config.lapNumber
  ))

  if (!identity || !lap) {
    throw new Error(`OpenF1 data is missing identity or lap data for driver ${driverNumber}.`)
  }

  const telemetry = normalizeTimedRows(
    raw.carData.filter((row) => row.driver_number === driverNumber),
    windowStartMs,
    windowEndMs,
    (row) => ({
      speedKph: row.speed,
      throttlePercent: row.throttle,
      brakePercent: row.brake,
      drs: row.drs,
      gear: row.n_gear,
      rpm: row.rpm
    })
  )
  const firstBrakeSample = telemetry.find((sample) => sample.brakePercent > 0)

  return {
    number: driverNumber,
    role,
    name: identity.full_name,
    acronym: identity.name_acronym,
    team: identity.team_name,
    teamColour: `#${identity.team_colour.replace(/^#/, '')}`,
    lap: {
      number: lap.lap_number,
      startedAt: lap.date_start,
      durationSeconds: lap.lap_duration ?? null
    },
    tyre: getDriverTyre(raw.stints, driverNumber, config.lapNumber),
    telemetry,
    telemetrySummary: {
      maximumSpeedKph: Math.max(...telemetry.map((sample) => sample.speedKph)),
      firstBrakeOffsetMs: firstBrakeSample?.offsetMs ?? null
    },
    locations: normalizeTimedRows(
      raw.location.filter((row) => row.driver_number === driverNumber),
      windowStartMs,
      windowEndMs,
      (row) => ({ x: row.x, y: row.y, z: row.z })
    ),
    positions: normalizeTimedRows(
      raw.position.filter((row) => row.driver_number === driverNumber),
      windowStartMs,
      windowEndMs,
      (row) => ({ position: row.position })
    ),
    intervals: normalizeTimedRows(
      raw.intervals.filter((row) => row.driver_number === driverNumber),
      windowStartMs,
      windowEndMs,
      (row) => ({ gapToLeader: row.gap_to_leader, intervalToAhead: row.interval })
    )
  }
}

function findPosition(rawPositions, driverNumber, eventTimeMs, direction) {
  const matching = rawPositions
    .filter((row) => (
      row.driver_number === driverNumber
        && (direction === 'before' ? Date.parse(row.date) < eventTimeMs : Date.parse(row.date) >= eventTimeMs)
    ))
    .toSorted((left, right) => Date.parse(left.date) - Date.parse(right.date))
  const selected = direction === 'before' ? matching.at(-1) : matching[0]
  return selected?.position
}

export function createReplayPack(inputConfig, inputRawResponses, generatedAt = new Date().toISOString()) {
  const config = configSchema.parse(inputConfig)
  const raw = rawResponsesSchema.parse(inputRawResponses)
  const windowStartMs = Date.parse(config.windowStart)
  const windowEndMs = Date.parse(config.windowEnd)
  const eventTimeMs = Date.parse(config.eventTimestamp)

  if (windowEndMs <= windowStartMs || eventTimeMs < windowStartMs || eventTimeMs > windowEndMs) {
    throw new Error('The selected overtake timestamp must fall inside a positive replay window.')
  }

  const selectedOvertake = raw.overtakes.find((overtake) => (
    overtake.session_key === config.sessionKey
      && overtake.overtaking_driver_number === config.attackingDriverNumber
      && overtake.overtaken_driver_number === config.defendingDriverNumber
      && Math.abs(Date.parse(overtake.date) - eventTimeMs) <= 1_000
  ))

  if (!selectedOvertake) {
    throw new Error('OpenF1 did not return the selected overtake record.')
  }

  const drivers = [
    normalizeDriver(config, raw, config.attackingDriverNumber, 'attacker', windowStartMs, windowEndMs),
    normalizeDriver(config, raw, config.defendingDriverNumber, 'defender', windowStartMs, windowEndMs)
  ]
  const attackerKey = String(config.attackingDriverNumber)
  const defenderKey = String(config.defendingDriverNumber)
  const positionBefore = {
    [attackerKey]: findPosition(raw.position, config.attackingDriverNumber, eventTimeMs, 'before'),
    [defenderKey]: findPosition(raw.position, config.defendingDriverNumber, eventTimeMs, 'before')
  }
  const positionAfter = {
    [attackerKey]: findPosition(raw.position, config.attackingDriverNumber, eventTimeMs, 'after'),
    [defenderKey]: findPosition(raw.position, config.defendingDriverNumber, eventTimeMs, 'after')
  }
  const hasPitEventInWindow = raw.pit.some((row) => {
    const timestamp = Date.parse(row.date)
    return timestamp >= windowStartMs && timestamp <= windowEndMs
  })
  const validation = {
    sourceOvertakeMatched: true,
    noPitEventInWindow: !hasPitEventInWindow,
    bothDriversHaveTelemetry: drivers.every((driver) => driver.telemetry.length > 0),
    bothDriversHaveLocation: drivers.every((driver) => driver.locations.length > 0),
    positionSwapConfirmed: positionBefore[attackerKey] === selectedOvertake.position + 1
      && positionBefore[defenderKey] === selectedOvertake.position
      && positionAfter[attackerKey] === selectedOvertake.position
      && positionAfter[defenderKey] === selectedOvertake.position + 1
  }
  const classification = Object.values(validation).every(Boolean) ? 'likely-on-track' : 'needs-review'

  return validateReplayPack({
    schemaVersion: 1,
    id: config.id,
    generatedAt,
    source: {
      provider: 'OpenF1',
      sessionKey: config.sessionKey,
      meetingKey: config.meetingKey,
      requests: buildOpenF1Requests(config)
    },
    meeting: { name: config.meetingName, circuit: config.circuit },
    window: {
      start: config.windowStart,
      end: config.windowEnd,
      durationMs: windowEndMs - windowStartMs
    },
    event: {
      timestamp: config.eventTimestamp,
      offsetMs: eventTimeMs - windowStartMs,
      lapNumber: config.lapNumber,
      corner: config.corner,
      attackingDriverNumber: config.attackingDriverNumber,
      defendingDriverNumber: config.defendingDriverNumber,
      positionAfter: selectedOvertake.position,
      classification
    },
    drivers,
    raceControl: normalizeTimedRows(
      raw.raceControl,
      windowStartMs,
      windowEndMs,
      (row) => Object.fromEntries(Object.entries(row).filter(([key]) => key !== 'date'))
    ),
    context: { positionBefore, positionAfter },
    validation
  })
}

export function validateReplayPack(pack) {
  return replayPackSchema.parse(pack)
}
