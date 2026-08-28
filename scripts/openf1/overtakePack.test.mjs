import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildOpenF1Requests,
  createReplayPack,
  fetchJsonWithRetry,
  fetchRawResponses,
  validateReplayPack
} from './overtakePack.mjs'

const config = {
  id: '2024-azerbaijan-piastri-leclerc-lap-20',
  meetingKey: 1245,
  sessionKey: 9598,
  eventTimestamp: '2024-09-15T11:39:01.619Z',
  windowStart: '2024-09-15T11:38:45.000Z',
  windowEnd: '2024-09-15T11:39:25.000Z',
  lapNumber: 20,
  corner: 'Turn 1',
  circuit: 'Baku',
  meetingName: '2024 Azerbaijan Grand Prix',
  attackingDriverNumber: 81,
  defendingDriverNumber: 16
}

const rawResponses = {
  overtakes: [{
    date: config.eventTimestamp,
    meeting_key: 1245,
    overtaken_driver_number: 16,
    overtaking_driver_number: 81,
    position: 1,
    session_key: 9598
  }],
  drivers: [
    {
      driver_number: 81,
      full_name: 'Oscar PIASTRI',
      name_acronym: 'PIA',
      team_name: 'McLaren',
      team_colour: 'FF8000',
      meeting_key: 1245,
      session_key: 9598
    },
    {
      driver_number: 16,
      full_name: 'Charles LECLERC',
      name_acronym: 'LEC',
      team_name: 'Ferrari',
      team_colour: 'E80020',
      meeting_key: 1245,
      session_key: 9598
    }
  ],
  laps: [
    {
      date_start: '2024-09-15T11:38:57.880Z',
      driver_number: 81,
      lap_number: 20,
      lap_duration: 108.866,
      meeting_key: 1245,
      session_key: 9598
    },
    {
      date_start: '2024-09-15T11:38:58.100Z',
      driver_number: 16,
      lap_number: 20,
      lap_duration: 109.1,
      meeting_key: 1245,
      session_key: 9598
    }
  ],
  stints: [
    {
      compound: 'MEDIUM',
      driver_number: 81,
      lap_start: 16,
      lap_end: 34,
      meeting_key: 1245,
      session_key: 9598,
      stint_number: 2,
      tyre_age_at_start: 0
    },
    {
      compound: 'MEDIUM',
      driver_number: 16,
      lap_start: 17,
      lap_end: 35,
      meeting_key: 1245,
      session_key: 9598,
      stint_number: 2,
      tyre_age_at_start: 0
    }
  ],
  carData: [
    {
      brake: 0,
      date: '2024-09-15T11:38:46.000Z',
      driver_number: 81,
      drs: 12,
      meeting_key: 1245,
      n_gear: 8,
      rpm: 11000,
      session_key: 9598,
      speed: 320,
      throttle: 100
    },
    {
      brake: 100,
      date: '2024-09-15T11:38:45.500Z',
      driver_number: 16,
      drs: 0,
      meeting_key: 1245,
      n_gear: 7,
      rpm: 10500,
      session_key: 9598,
      speed: 300,
      throttle: 0
    }
  ],
  location: [
    {
      date: '2024-09-15T11:38:46.000Z',
      driver_number: 81,
      meeting_key: 1245,
      session_key: 9598,
      x: 10,
      y: 20,
      z: 1
    },
    {
      date: '2024-09-15T11:38:45.500Z',
      driver_number: 16,
      meeting_key: 1245,
      session_key: 9598,
      x: 12,
      y: 22,
      z: 1
    }
  ],
  position: [
    {
      date: '2024-09-15T11:35:25.000Z',
      driver_number: 16,
      meeting_key: 1245,
      position: 1,
      session_key: 9598
    },
    {
      date: '2024-09-15T11:35:26.000Z',
      driver_number: 81,
      meeting_key: 1245,
      position: 2,
      session_key: 9598
    },
    {
      date: config.eventTimestamp,
      driver_number: 16,
      meeting_key: 1245,
      position: 2,
      session_key: 9598
    },
    {
      date: config.eventTimestamp,
      driver_number: 81,
      meeting_key: 1245,
      position: 1,
      session_key: 9598
    }
  ],
  intervals: [],
  pit: [{ date: '2024-09-15T11:15:00.000Z' }],
  raceControl: [{ date: '2024-09-15T11:15:00.000Z', message: 'DRS ENABLED' }]
}

test('builds bounded replay queries plus full-session validation context', () => {
  const requests = buildOpenF1Requests(config)

  assert.deepEqual(requests.map(({ name }) => name), [
    'overtakes',
    'drivers',
    'laps',
    'stints',
    'carData',
    'location',
    'position',
    'intervals',
    'pit',
    'raceControl'
  ])
  assert.match(requests.find(({ name }) => name === 'carData').url, /driver_number=81&driver_number=16/)
  assert.match(requests.find(({ name }) => name === 'carData').url, /date%3E2024-09-15T11%3A38%3A45\.000Z/)
  assert.match(requests.find(({ name }) => name === 'laps').url, /lap_number=20/)
  assert.doesNotMatch(requests.find(({ name }) => name === 'position').url, /date%3E/)
  assert.doesNotMatch(requests.find(({ name }) => name === 'pit').url, /date%3E/)
  assert.doesNotMatch(requests.find(({ name }) => name === 'raceControl').url, /date%3E/)
})

test('normalizes all streams to one replay clock without mutating raw data', () => {
  const original = structuredClone(rawResponses)
  const pack = createReplayPack(config, rawResponses, '2026-08-23T12:00:00.000Z')

  assert.deepEqual(rawResponses, original)
  assert.equal(pack.event.positionAfter, 1)
  assert.equal(pack.event.offsetMs, 16_619)
  assert.equal(pack.drivers[0].role, 'attacker')
  assert.equal(pack.drivers[0].tyre.compound, 'MEDIUM')
  assert.equal(pack.drivers[0].tyre.ageInLaps, 4)
  assert.equal(pack.drivers[0].telemetry[0].offsetMs, 1_000)
  assert.equal(pack.drivers[1].locations[0].offsetMs, 500)
  assert.deepEqual(pack.context.positionBefore, { '16': 1, '81': 2 })
  assert.deepEqual(pack.context.positionAfter, { '16': 2, '81': 1 })
  assert.equal(pack.drivers[0].telemetrySummary.maximumSpeedKph, 320)
  assert.equal(pack.drivers[0].telemetrySummary.firstBrakeOffsetMs, null)
  assert.equal(pack.validation.noPitEventInWindow, true)
  assert.equal(pack.validation.positionSwapConfirmed, true)
  assert.deepEqual(pack.raceControl, [])
  assert.doesNotThrow(() => validateReplayPack(pack))
})

test('rejects a pack when the selected overtake is missing', () => {
  assert.throws(
    () => createReplayPack(config, { ...rawResponses, overtakes: [] }, '2026-08-23T12:00:00.000Z'),
    /selected overtake/i
  )
})

test('retries a rate-limited request and returns validated JSON', async () => {
  const responses = [
    new Response('', { status: 429 }),
    new Response(JSON.stringify([{ ok: true }]), { status: 200 })
  ]
  const fetcher = async () => responses.shift()
  const delays = []

  const result = await fetchJsonWithRetry('https://example.test/data', {
    fetcher,
    maxRetries: 1,
    sleep: async (milliseconds) => delays.push(milliseconds)
  })

  assert.deepEqual(result, [{ ok: true }])
  assert.deepEqual(delays, [500])
})

test('fails clearly after an unrecoverable upstream response', async () => {
  await assert.rejects(
    fetchJsonWithRetry('https://example.test/data', {
      fetcher: async () => new Response('', { status: 404 })
    }),
    /OpenF1 request failed with HTTP 404/
  )
})

test('can treat OpenF1 no-results responses as an empty optional evidence stream', async () => {
  const result = await fetchJsonWithRetry('https://example.test/pit', {
    fetcher: async () => new Response('{"detail":"No results found."}', {
      status: 404,
      headers: { 'content-type': 'application/json' }
    }),
    notFoundAsEmpty: true
  })

  assert.deepEqual(result, [])
})

test('downloads evidence streams sequentially to respect the public rate limit', async () => {
  const requestedUrls = []
  const delays = []
  const fetcher = async (url) => {
    requestedUrls.push(url)
    return new Response('[]', { status: 200 })
  }

  const raw = await fetchRawResponses(config, {
    fetcher,
    requestDelayMs: 400,
    sleep: async (milliseconds) => delays.push(milliseconds)
  })

  assert.deepEqual(Object.keys(raw), buildOpenF1Requests(config).map(({ name }) => name))
  assert.equal(requestedUrls.length, 10)
  assert.deepEqual(delays, Array(9).fill(400))
})
