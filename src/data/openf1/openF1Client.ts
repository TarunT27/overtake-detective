import { z } from 'zod'

const openF1DateString = z.string().min(1)

const lapSchema = z.object({
  session_key: z.number().int().positive(),
  driver_number: z.number().int().positive(),
  lap_number: z.number().int().positive(),
  lap_duration: z.number().nullable(),
  date_start: openF1DateString
})

const lapsSchema = z.array(lapSchema)

const positionSchema = z.object({
  date: openF1DateString,
  driver_number: z.number().int().positive(),
  meeting_key: z.number().int().positive(),
  position: z.number().int().positive(),
  session_key: z.number().int().positive()
})

const positionsSchema = z.array(positionSchema)

const overtakeSchema = z.object({
  date: openF1DateString,
  meeting_key: z.number().int().positive(),
  overtaken_driver_number: z.number().int().positive(),
  overtaking_driver_number: z.number().int().positive(),
  position: z.number().int().positive(),
  session_key: z.number().int().positive()
})

const overtakesSchema = z.array(overtakeSchema)

export interface Lap {
  sessionKey: number
  driverNumber: number
  lapNumber: number
  lapDuration: number | null
  dateStart: string
}

export interface GetLapsQuery {
  sessionKey: number
  driverNumber?: number
}

export interface PositionChange {
  date: string
  driverNumber: number
  meetingKey: number
  position: number
  sessionKey: number
}

export interface OvertakeRecord {
  date: string
  meetingKey: number
  overtakenDriverNumber: number
  overtakingDriverNumber: number
  position: number
  sessionKey: number
}

interface OpenF1ClientOptions {
  fetcher?: typeof fetch
  timeoutMs?: number
}

const OPEN_F1_BASE_URL = 'https://api.openf1.org/v1'

function buildLapsUrl(query: GetLapsQuery) {
  return buildUrl('laps', query)
}

function buildUrl(endpoint: 'laps' | 'position' | 'overtakes', query: GetLapsQuery) {
  const params = new URLSearchParams({ session_key: String(query.sessionKey) })
  if (query.driverNumber !== undefined) {
    params.set('driver_number', String(query.driverNumber))
  }
  return `${OPEN_F1_BASE_URL}/${endpoint}?${params.toString()}`
}

async function fetchOpenF1Json(fetcher: typeof fetch, url: string, timeoutMs: number): Promise<unknown> {
  const response = await fetcher(url, {
    signal: AbortSignal.timeout(timeoutMs)
  })

  if (!response.ok) {
    throw new Error('OpenF1 is temporarily unavailable. Please try again shortly.')
  }

  return response.json()
}

export function createOpenF1Client(options: OpenF1ClientOptions = {}) {
  const fetcher = options.fetcher ?? fetch
  const timeoutMs = options.timeoutMs ?? 8_000

  return {
    async getLaps(query: GetLapsQuery): Promise<Lap[]> {
      const payload: unknown = await fetchOpenF1Json(fetcher, buildLapsUrl(query), timeoutMs)
      const parsed = lapsSchema.safeParse(payload)
      if (!parsed.success) {
        throw new Error('OpenF1 returned data in an unexpected format.')
      }

      return parsed.data.map((lap) => ({
        sessionKey: lap.session_key,
        driverNumber: lap.driver_number,
        lapNumber: lap.lap_number,
        lapDuration: lap.lap_duration,
        dateStart: lap.date_start
      }))
    },

    async getPositions(query: GetLapsQuery): Promise<PositionChange[]> {
      const payload = await fetchOpenF1Json(fetcher, buildUrl('position', query), timeoutMs)
      const parsed = positionsSchema.safeParse(payload)
      if (!parsed.success) {
        throw new Error('OpenF1 returned data in an unexpected format.')
      }

      return parsed.data.map((position) => ({
        date: position.date,
        driverNumber: position.driver_number,
        meetingKey: position.meeting_key,
        position: position.position,
        sessionKey: position.session_key
      }))
    },

    async getOvertakes(query: GetLapsQuery): Promise<OvertakeRecord[]> {
      const payload = await fetchOpenF1Json(fetcher, buildUrl('overtakes', query), timeoutMs)
      const parsed = overtakesSchema.safeParse(payload)
      if (!parsed.success) {
        throw new Error('OpenF1 returned data in an unexpected format.')
      }

      return parsed.data.map((overtake) => ({
        date: overtake.date,
        meetingKey: overtake.meeting_key,
        overtakenDriverNumber: overtake.overtaken_driver_number,
        overtakingDriverNumber: overtake.overtaking_driver_number,
        position: overtake.position,
        sessionKey: overtake.session_key
      }))
    }
  }
}
