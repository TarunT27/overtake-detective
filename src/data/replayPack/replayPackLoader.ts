import { z } from 'zod'

export const BAKU_REPLAY_PACK_URL = new URL(
  '../../../data-packs/2024-azerbaijan-piastri-leclerc-lap-20/replay-pack.json',
  import.meta.url,
).href

const isoInstantSchema = z.string().refine((value) => Number.isFinite(Date.parse(value)), {
  message: 'Expected an ISO-8601 timestamp.',
})
const offsetMsSchema = z.number().int().nonnegative()
const intervalValueSchema = z.union([z.number(), z.string(), z.null()])

const telemetrySampleSchema = z.object({
  offsetMs: offsetMsSchema,
  speedKph: z.number().nonnegative(),
  throttlePercent: z.number().min(0).max(100),
  brakePercent: z.number().min(0).max(100),
  drs: z.number().int().nonnegative(),
  gear: z.number().int().min(0).max(8),
  rpm: z.number().nonnegative(),
}).passthrough()

const locationSampleSchema = z.object({
  offsetMs: offsetMsSchema,
  x: z.number(),
  y: z.number(),
  z: z.number(),
}).passthrough()

const positionSampleSchema = z.object({
  offsetMs: offsetMsSchema,
  position: z.number().int().positive(),
}).passthrough()

const intervalSampleSchema = z.object({
  offsetMs: offsetMsSchema,
  gapToLeader: intervalValueSchema,
  intervalToAhead: intervalValueSchema,
}).passthrough()

const raceControlSchema = z.object({
  offsetMs: offsetMsSchema,
  category: z.string().nullable().optional(),
  message: z.string().nullable().optional(),
  driver_number: z.number().int().positive().nullable().optional(),
  lap_number: z.number().int().positive().nullable().optional(),
  flag: z.string().nullable().optional(),
  scope: z.string().nullable().optional(),
  sector: z.number().int().positive().nullable().optional(),
  qualifying_phase: z.number().int().positive().nullable().optional(),
}).passthrough()

const driverSchema = z.object({
  number: z.number().int().positive(),
  role: z.enum(['attacker', 'defender']),
  name: z.string().min(1),
  acronym: z.string().min(1),
  team: z.string().min(1),
  teamColour: z.string().regex(/^#[0-9a-f]{6}$/i),
  lap: z.object({
    number: z.number().int().positive(),
    startedAt: isoInstantSchema,
    durationSeconds: z.number().positive().nullable(),
  }).passthrough(),
  tyre: z.object({
    compound: z.string().nullable(),
    ageInLaps: z.number().int().nonnegative().nullable(),
  }).passthrough(),
  telemetry: z.array(telemetrySampleSchema).min(1),
  telemetrySummary: z.object({
    maximumSpeedKph: z.number().nonnegative(),
    firstBrakeOffsetMs: offsetMsSchema.nullable(),
  }).passthrough(),
  locations: z.array(locationSampleSchema).min(1),
  positions: z.array(positionSampleSchema),
  intervals: z.array(intervalSampleSchema),
}).passthrough()

const replayPackSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string().min(1),
  generatedAt: isoInstantSchema,
  source: z.object({
    provider: z.literal('OpenF1'),
    sessionKey: z.number().int().positive(),
    meetingKey: z.number().int().positive(),
    requests: z.array(z.object({
      name: z.string().min(1),
      url: z.string().url(),
    }).passthrough()),
  }).passthrough(),
  meeting: z.object({
    name: z.string().min(1),
    circuit: z.string().min(1),
  }).passthrough(),
  window: z.object({
    start: isoInstantSchema,
    end: isoInstantSchema,
    durationMs: z.number().int().positive(),
  }).passthrough(),
  event: z.object({
    timestamp: isoInstantSchema,
    offsetMs: offsetMsSchema,
    lapNumber: z.number().int().positive(),
    corner: z.string().min(1),
    attackingDriverNumber: z.number().int().positive(),
    defendingDriverNumber: z.number().int().positive(),
    positionAfter: z.number().int().positive(),
    classification: z.enum(['likely-on-track', 'needs-review']),
  }).passthrough(),
  drivers: z.array(driverSchema).length(2),
  raceControl: z.array(raceControlSchema),
  context: z.object({
    positionBefore: z.record(z.string(), z.number().int().positive()),
    positionAfter: z.record(z.string(), z.number().int().positive()),
  }).passthrough(),
  validation: z.object({
    sourceOvertakeMatched: z.boolean(),
    noPitEventInWindow: z.boolean(),
    bothDriversHaveTelemetry: z.boolean(),
    bothDriversHaveLocation: z.boolean(),
    positionSwapConfirmed: z.boolean(),
  }).passthrough(),
}).passthrough().superRefine((pack, context) => {
  const windowStart = Date.parse(pack.window.start)
  const windowEnd = Date.parse(pack.window.end)
  const eventTimestamp = Date.parse(pack.event.timestamp)

  if (windowEnd - windowStart !== pack.window.durationMs) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'Replay window duration is inconsistent.' })
  }
  if (eventTimestamp - windowStart !== pack.event.offsetMs) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'Replay event offset is inconsistent.' })
  }
  if (pack.event.offsetMs > pack.window.durationMs) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'Replay event is outside the window.' })
  }

  const attacker = pack.drivers.find(({ role }) => role === 'attacker')
  const defender = pack.drivers.find(({ role }) => role === 'defender')
  if (attacker?.number !== pack.event.attackingDriverNumber) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'Replay attacker is inconsistent.' })
  }
  if (defender?.number !== pack.event.defendingDriverNumber) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'Replay defender is inconsistent.' })
  }

  const timedRows = [
    ...pack.drivers.flatMap((driver) => [
      ...driver.telemetry,
      ...driver.locations,
      ...driver.positions,
      ...driver.intervals,
    ]),
    ...pack.raceControl,
  ]
  if (timedRows.some(({ offsetMs }) => offsetMs > pack.window.durationMs)) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'Replay sample is outside the window.' })
  }
})

type RawReplayPack = z.infer<typeof replayPackSchema>

export interface ReplayTelemetrySample {
  readonly offsetMs: number
  readonly speedKph: number
  readonly throttlePercent: number
  readonly brakePercent: number
  readonly drs: number
  readonly gear: number
  readonly rpm: number
}

export interface ReplayLocationSample {
  readonly offsetMs: number
  readonly x: number
  readonly y: number
  readonly z: number
}

export interface ReplayPositionSample {
  readonly offsetMs: number
  readonly position: number
}

export interface ReplayIntervalSample {
  readonly offsetMs: number
  readonly gapToLeader: number | string | null
  readonly intervalToAhead: number | string | null
}

export interface ReplayRaceControlEvent {
  readonly offsetMs: number
  readonly category: string | null
  readonly message: string | null
  readonly driverNumber: number | null
  readonly lapNumber: number | null
  readonly flag: string | null
  readonly scope: string | null
  readonly sector: number | null
  readonly qualifyingPhase: number | null
}

export interface ReplayStint {
  readonly driverNumber: number
  readonly number: number
  readonly lapStart: number
  readonly lapEnd: number | null
  readonly compound: string | null
  readonly tyreAgeAtStartLaps: number | null
}

export interface ReplayPitStop {
  readonly driverNumber: number
  readonly offsetMs: number
  readonly lapNumber: number
  readonly laneDurationSeconds: number | null
  readonly stationaryDurationSeconds: number | null
}

export interface ReplayWeatherSample {
  readonly offsetMs: number
  readonly airTemperatureCelsius: number
  readonly trackTemperatureCelsius: number
  readonly humidityPercent: number
  readonly pressureMbar: number
  readonly rainfall: boolean
  readonly windDirectionDegrees: number
  readonly windSpeedMetersPerSecond: number
}

export interface ReplayDriver {
  readonly number: number
  readonly role: 'attacker' | 'defender'
  readonly name: string
  readonly acronym: string
  readonly team: string
  readonly teamColour: string
  readonly lap: {
    readonly number: number
    readonly startedAt: string
    readonly durationSeconds: number | null
  }
  readonly tyreAtEvent: {
    readonly compound: string | null
    readonly ageInLaps: number | null
  }
  readonly telemetry: readonly ReplayTelemetrySample[]
  readonly telemetrySummary: {
    readonly maximumSpeedKph: number
    readonly firstBrakeOffsetMs: number | null
  }
  readonly locations: readonly ReplayLocationSample[]
  readonly positions: readonly ReplayPositionSample[]
  readonly intervals: readonly ReplayIntervalSample[]
}

export type ReplayStreamStatus =
  | 'available'
  | 'verified-empty'
  | 'summary-only'
  | 'not-recorded'

export interface ReplayStream<T> {
  readonly status: ReplayStreamStatus
  readonly data: readonly T[]
}

export interface NormalizedReplayPack {
  readonly id: string
  readonly schemaVersion: 1
  readonly generatedAt: string
  readonly source: {
    readonly provider: 'OpenF1'
    readonly sessionKey: number
    readonly meetingKey: number
    readonly requests: readonly { readonly name: string; readonly url: string }[]
  }
  readonly meeting: { readonly name: string; readonly circuit: string }
  readonly clock: {
    readonly startMs: 0
    readonly endMs: number
    readonly durationMs: number
    readonly eventOffsetMs: number
    readonly sourceStartsAt: string
    readonly sourceEndsAt: string
  }
  readonly event: {
    readonly lapNumber: number
    readonly corner: string
    readonly sourceCandidate: {
      readonly kind: 'openf1-overtake-candidate'
      readonly status: 'uncorroborated'
      readonly at: string
      readonly attackerDriverNumber: number
      readonly defenderDriverNumber: number
      readonly attackerPositionAfter: number
    }
    readonly corroboration: {
      readonly status: 'supported' | 'needs-review'
      readonly sourceOvertakeMatched: boolean
      readonly noPitEventInWindow: boolean
      readonly bothDriversHaveTelemetry: boolean
      readonly bothDriversHaveLocation: boolean
      readonly positionSwapConfirmed: boolean
    }
  }
  readonly drivers: readonly ReplayDriver[]
  readonly positionContext: {
    readonly before: Readonly<Record<string, number>>
    readonly after: Readonly<Record<string, number>>
  }
  readonly stints: ReplayStream<ReplayStint>
  readonly pitStops: ReplayStream<ReplayPitStop>
  readonly raceControl: ReplayStream<ReplayRaceControlEvent>
  readonly weather: ReplayStream<ReplayWeatherSample>
}

export interface ReplayPackError {
  readonly code: 'missing-pack' | 'invalid-pack' | 'unavailable'
  readonly message: string
  readonly retryable: boolean
}

export type ReplayPackResult =
  | { readonly ok: true; readonly data: NormalizedReplayPack }
  | { readonly ok: false; readonly error: ReplayPackError }

export type ReplayPackSourceResult =
  | { readonly status: 'found'; readonly payload: unknown }
  | { readonly status: 'missing' }
  | { readonly status: 'invalid' }
  | { readonly status: 'unavailable' }

export type ReplayPackSource = () => Promise<ReplayPackSourceResult>

const errors = Object.freeze({
  missing: Object.freeze({
    code: 'missing-pack',
    message: 'The recorded race replay could not be found.',
    retryable: false,
  }),
  invalid: Object.freeze({
    code: 'invalid-pack',
    message: 'The recorded race replay is unavailable because its data is invalid.',
    retryable: false,
  }),
  unavailable: Object.freeze({
    code: 'unavailable',
    message: 'The recorded race replay is temporarily unavailable.',
    retryable: true,
  }),
} as const satisfies Record<string, ReplayPackError>)

function byOffset<T extends { readonly offsetMs: number }>(left: T, right: T) {
  return left.offsetMs - right.offsetMs
}

function sortByOffset<T extends { readonly offsetMs: number }>(items: readonly T[]) {
  return [...items].sort(byOffset)
}

function normalizeDriver(driver: RawReplayPack['drivers'][number]): ReplayDriver {
  return {
    number: driver.number,
    role: driver.role,
    name: driver.name,
    acronym: driver.acronym,
    team: driver.team,
    teamColour: driver.teamColour,
    lap: {
      number: driver.lap.number,
      startedAt: driver.lap.startedAt,
      durationSeconds: driver.lap.durationSeconds,
    },
    tyreAtEvent: {
      compound: driver.tyre.compound,
      ageInLaps: driver.tyre.ageInLaps,
    },
    telemetry: sortByOffset(driver.telemetry.map((sample) => ({
      offsetMs: sample.offsetMs,
      speedKph: sample.speedKph,
      throttlePercent: sample.throttlePercent,
      brakePercent: sample.brakePercent,
      drs: sample.drs,
      gear: sample.gear,
      rpm: sample.rpm,
    }))),
    telemetrySummary: {
      maximumSpeedKph: driver.telemetrySummary.maximumSpeedKph,
      firstBrakeOffsetMs: driver.telemetrySummary.firstBrakeOffsetMs,
    },
    locations: sortByOffset(driver.locations.map((sample) => ({
      offsetMs: sample.offsetMs,
      x: sample.x,
      y: sample.y,
      z: sample.z,
    }))),
    positions: sortByOffset(driver.positions.map((sample) => ({
      offsetMs: sample.offsetMs,
      position: sample.position,
    }))),
    intervals: sortByOffset(driver.intervals.map((sample) => ({
      offsetMs: sample.offsetMs,
      gapToLeader: sample.gapToLeader,
      intervalToAhead: sample.intervalToAhead,
    }))),
  }
}

function getCorroborationStatus(validation: RawReplayPack['validation']) {
  const isSupported = validation.sourceOvertakeMatched
    && validation.noPitEventInWindow
    && validation.bothDriversHaveTelemetry
    && validation.bothDriversHaveLocation
    && validation.positionSwapConfirmed
  return isSupported ? 'supported' as const : 'needs-review' as const
}

function normalizePack(pack: RawReplayPack): NormalizedReplayPack {
  const drivers = pack.drivers
    .map(normalizeDriver)
  const orderedDrivers = [...drivers].sort((left, right) => (
    left.role === right.role ? 0 : left.role === 'attacker' ? -1 : 1
  ))
  const raceControl = sortByOffset(pack.raceControl.map((event) => ({
    offsetMs: event.offsetMs,
    category: event.category ?? null,
    message: event.message ?? null,
    driverNumber: event.driver_number ?? null,
    lapNumber: event.lap_number ?? null,
    flag: event.flag ?? null,
    scope: event.scope ?? null,
    sector: event.sector ?? null,
    qualifyingPhase: event.qualifying_phase ?? null,
  })))

  return {
    id: pack.id,
    schemaVersion: pack.schemaVersion,
    generatedAt: pack.generatedAt,
    source: {
      provider: pack.source.provider,
      sessionKey: pack.source.sessionKey,
      meetingKey: pack.source.meetingKey,
      requests: pack.source.requests.map(({ name, url }) => ({ name, url })),
    },
    meeting: { name: pack.meeting.name, circuit: pack.meeting.circuit },
    clock: {
      startMs: 0,
      endMs: pack.window.durationMs,
      durationMs: pack.window.durationMs,
      eventOffsetMs: pack.event.offsetMs,
      sourceStartsAt: pack.window.start,
      sourceEndsAt: pack.window.end,
    },
    event: {
      lapNumber: pack.event.lapNumber,
      corner: pack.event.corner,
      sourceCandidate: {
        kind: 'openf1-overtake-candidate',
        status: 'uncorroborated',
        at: pack.event.timestamp,
        attackerDriverNumber: pack.event.attackingDriverNumber,
        defenderDriverNumber: pack.event.defendingDriverNumber,
        attackerPositionAfter: pack.event.positionAfter,
      },
      corroboration: {
        status: getCorroborationStatus(pack.validation),
        ...pack.validation,
      },
    },
    drivers: orderedDrivers,
    positionContext: {
      before: { ...pack.context.positionBefore },
      after: { ...pack.context.positionAfter },
    },
    stints: { status: 'summary-only', data: [] },
    pitStops: {
      status: pack.validation.noPitEventInWindow ? 'verified-empty' : 'not-recorded',
      data: [],
    },
    raceControl: {
      status: raceControl.length > 0 ? 'available' : 'verified-empty',
      data: raceControl,
    },
    weather: { status: 'not-recorded', data: [] },
  }
}

function deepFreeze<T>(value: T): T {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value

  for (const property of Reflect.ownKeys(value)) {
    deepFreeze(Reflect.get(value, property))
  }
  return Object.freeze(value)
}

export function validateReplayPack(payload: unknown): ReplayPackResult {
  const parsed = replayPackSchema.safeParse(payload)
  if (!parsed.success) return { ok: false, error: errors.invalid }
  return { ok: true, data: deepFreeze(normalizePack(parsed.data)) }
}

export async function loadReplayPack(source: ReplayPackSource): Promise<ReplayPackResult> {
  let result: ReplayPackSourceResult
  try {
    result = await source()
  } catch {
    return { ok: false, error: errors.unavailable }
  }

  if (result.status === 'missing') return { ok: false, error: errors.missing }
  if (result.status === 'invalid') return { ok: false, error: errors.invalid }
  if (result.status === 'unavailable') return { ok: false, error: errors.unavailable }
  return validateReplayPack(result.payload)
}

export interface LoadBakuReplayPackOptions {
  readonly fetcher?: typeof fetch
  readonly signal?: AbortSignal
  readonly timeoutMs?: number
}

const DEFAULT_LOAD_TIMEOUT_MS = 10_000

function createRequestSignal(callerSignal: AbortSignal | undefined, timeoutMs: number) {
  const controller = new AbortController()
  const abortFromCaller = () => controller.abort(callerSignal?.reason)

  if (callerSignal?.aborted) {
    abortFromCaller()
  } else {
    callerSignal?.addEventListener('abort', abortFromCaller, { once: true })
  }

  const timeout = globalThis.setTimeout(
    () => controller.abort(new DOMException('Replay pack request timed out.', 'TimeoutError')),
    timeoutMs,
  )

  return {
    signal: controller.signal,
    dispose() {
      globalThis.clearTimeout(timeout)
      callerSignal?.removeEventListener('abort', abortFromCaller)
    },
  }
}

export async function loadBakuReplayPack(
  options: LoadBakuReplayPackOptions = {},
): Promise<ReplayPackResult> {
  const fetcher = options.fetcher ?? fetch

  return loadReplayPack(async () => {
    const requestSignal = createRequestSignal(
      options.signal,
      options.timeoutMs ?? DEFAULT_LOAD_TIMEOUT_MS,
    )
    let response: Response
    try {
      response = await fetcher(BAKU_REPLAY_PACK_URL, {
        headers: { Accept: 'application/json' },
        signal: requestSignal.signal,
      })
    } catch {
      return { status: 'unavailable' }
    } finally {
      requestSignal.dispose()
    }

    if (response.status === 404) return { status: 'missing' }
    if (!response.ok) return { status: 'unavailable' }

    try {
      return { status: 'found', payload: await response.json() }
    } catch {
      return { status: 'invalid' }
    }
  })
}
