import { describe, expect, it, vi } from 'vitest'
import rawReplayPack from '../../../data-packs/2024-azerbaijan-piastri-leclerc-lap-20/replay-pack.json'
import {
  loadBakuReplayPack,
  loadReplayPack,
  validateReplayPack,
  type ReplayPackSource,
} from './replayPackLoader'

const foundSource = (payload: unknown): ReplayPackSource => async () => ({
  status: 'found',
  payload,
})

describe('replay pack loader', () => {
  it('loads the recorded Baku replay through a typed normalized boundary', async () => {
    const result = await loadReplayPack(foundSource(structuredClone(rawReplayPack)))

    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error('Expected the fixture to load.')

    expect(result.data.id).toBe('2024-azerbaijan-piastri-leclerc-lap-20')
    expect(result.data.clock).toEqual({
      startMs: 0,
      endMs: 40_000,
      durationMs: 40_000,
      eventOffsetMs: 16_619,
      sourceStartsAt: '2024-09-15T11:38:45.000Z',
      sourceEndsAt: '2024-09-15T11:39:25.000Z',
    })
    expect(result.data.drivers.map(({ number }) => number)).toEqual([81, 16])

    const attacker = result.data.drivers[0]
    const defender = result.data.drivers[1]
    expect(attacker?.role).toBe('attacker')
    expect(attacker?.lap.number).toBe(20)
    expect(attacker?.tyreAtEvent).toEqual({ compound: 'HARD', ageInLaps: 4 })
    expect(attacker?.telemetry).toHaveLength(146)
    expect(attacker?.locations).toHaveLength(146)
    expect(attacker?.telemetrySummary.maximumSpeedKph).toBe(341)
    expect(defender?.telemetrySummary.maximumSpeedKph).toBe(322)
    expect(attacker?.positions).toEqual([{ offsetMs: 16_619, position: 1 }])
    expect(attacker?.intervals[0]).toEqual({
      offsetMs: 2_524,
      gapToLeader: 0.706,
      intervalToAhead: 0.706,
    })
  })

  it('keeps source overtakes uncorroborated while exposing derived corroboration separately', () => {
    const result = validateReplayPack(structuredClone(rawReplayPack))

    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error('Expected the fixture to validate.')

    expect(result.data.event.sourceCandidate).toEqual({
      kind: 'openf1-overtake-candidate',
      status: 'uncorroborated',
      at: '2024-09-15T11:39:01.619Z',
      attackerDriverNumber: 81,
      defenderDriverNumber: 16,
      attackerPositionAfter: 1,
    })
    expect(result.data.event.corroboration.status).toBe('supported')
  })

  it('reports recorded-empty and omitted streams without inventing evidence', () => {
    const result = validateReplayPack(structuredClone(rawReplayPack))

    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error('Expected the fixture to validate.')

    expect(result.data.stints).toEqual({ status: 'summary-only', data: [] })
    expect(result.data.pitStops).toEqual({ status: 'verified-empty', data: [] })
    expect(result.data.raceControl).toEqual({ status: 'verified-empty', data: [] })
    expect(result.data.weather).toEqual({ status: 'not-recorded', data: [] })
  })

  it('returns deeply frozen data without mutating the source payload', () => {
    const payload = structuredClone(rawReplayPack)
    const original = structuredClone(payload)
    const result = validateReplayPack(payload)

    expect(payload).toEqual(original)
    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error('Expected the fixture to validate.')

    expect(Object.isFrozen(result.data)).toBe(true)
    expect(Object.isFrozen(result.data.drivers)).toBe(true)
    expect(Object.isFrozen(result.data.drivers[0]?.telemetry)).toBe(true)
    expect(Object.isFrozen(result.data.drivers[0]?.telemetry[0])).toBe(true)
    expect(Reflect.set(result.data.drivers[0]!.telemetry[0]!, 'speedKph', 0)).toBe(false)
  })

  it('returns a user-safe structured error for an invalid pack', () => {
    const payload = structuredClone(rawReplayPack)
    payload.drivers[0]!.telemetry[0]!.offsetMs = -1

    const result = validateReplayPack(payload)

    expect(result).toEqual({
      ok: false,
      error: {
        code: 'invalid-pack',
        message: 'The recorded race replay is unavailable because its data is invalid.',
        retryable: false,
      },
    })
  })

  it('returns a user-safe structured error when the source is missing', async () => {
    const result = await loadReplayPack(async () => ({ status: 'missing' }))

    expect(result).toEqual({
      ok: false,
      error: {
        code: 'missing-pack',
        message: 'The recorded race replay could not be found.',
        retryable: false,
      },
    })
  })

  it('maps unavailable sources and invalid JSON to safe errors', async () => {
    const unavailable = await loadReplayPack(async () => ({ status: 'unavailable' }))
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response('{not-json', { status: 200 }),
    )
    const invalidJson = await loadBakuReplayPack({ fetcher })

    expect(unavailable).toEqual({
      ok: false,
      error: {
        code: 'unavailable',
        message: 'The recorded race replay is temporarily unavailable.',
        retryable: true,
      },
    })
    expect(invalidJson).toEqual({
      ok: false,
      error: {
        code: 'invalid-pack',
        message: 'The recorded race replay is unavailable because its data is invalid.',
        retryable: false,
      },
    })
  })

  it('maps an HTTP 404 to the missing-pack error', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 404 }))

    const result = await loadBakuReplayPack({ fetcher })

    expect(result.ok).toBe(false)
    if (result.ok) throw new Error('Expected the fixture load to fail.')
    expect(result.error.code).toBe('missing-pack')
  })

  it('exposes populated race-control rows and review-required evidence', () => {
    const payload = {
      ...structuredClone(rawReplayPack),
      validation: {
        ...rawReplayPack.validation,
        noPitEventInWindow: false,
      },
      raceControl: [
        {
          offsetMs: 10_000,
          category: 'Flag',
          message: 'YELLOW FLAG',
          driver_number: 81,
          lap_number: 20,
          flag: 'YELLOW',
          scope: 'Driver',
          sector: 1,
          qualifying_phase: null,
        },
        { offsetMs: 12_000 },
      ],
    }

    const result = validateReplayPack(payload)

    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error('Expected the fixture to validate.')
    expect(result.data.event.corroboration.status).toBe('needs-review')
    expect(result.data.pitStops.status).toBe('not-recorded')
    expect(result.data.raceControl.status).toBe('available')
    expect(result.data.raceControl.data).toEqual([
      {
        offsetMs: 10_000,
        category: 'Flag',
        message: 'YELLOW FLAG',
        driverNumber: 81,
        lapNumber: 20,
        flag: 'YELLOW',
        scope: 'Driver',
        sector: 1,
        qualifyingPhase: null,
      },
      {
        offsetMs: 12_000,
        category: null,
        message: null,
        driverNumber: null,
        lapNumber: null,
        flag: null,
        scope: null,
        sector: null,
        qualifyingPhase: null,
      },
    ])
  })

  it('rejects inconsistent replay clocks, drivers, and sample bounds', () => {
    const payload = structuredClone(rawReplayPack)
    payload.window.durationMs = 10_000
    payload.event.offsetMs = 20_000
    payload.event.attackingDriverNumber = 99
    payload.drivers[1]!.role = 'attacker'
    payload.drivers[0]!.locations[0]!.offsetMs = 40_001

    const result = validateReplayPack(payload)

    expect(result.ok).toBe(false)
    if (result.ok) throw new Error('Expected validation to fail.')
    expect(result.error.code).toBe('invalid-pack')
  })

  it('maps source exceptions and explicit invalid sources to safe errors', async () => {
    const sourceException = await loadReplayPack(async () => {
      throw new Error('private source detail')
    })
    const invalidSource = await loadReplayPack(async () => ({ status: 'invalid' }))

    expect(sourceException.ok).toBe(false)
    expect(invalidSource.ok).toBe(false)
    if (sourceException.ok || invalidSource.ok) throw new Error('Expected both loads to fail.')
    expect(sourceException.error.code).toBe('unavailable')
    expect(invalidSource.error.code).toBe('invalid-pack')
  })

  it('maps network and unsuccessful HTTP responses to unavailable', async () => {
    const networkFetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error('offline'))
    const serverFetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response('', { status: 503 }),
    )

    const networkResult = await loadBakuReplayPack({ fetcher: networkFetcher })
    const serverResult = await loadBakuReplayPack({ fetcher: serverFetcher })

    expect(networkResult.ok).toBe(false)
    expect(serverResult.ok).toBe(false)
    if (networkResult.ok || serverResult.ok) throw new Error('Expected both loads to fail.')
    expect(networkResult.error.code).toBe('unavailable')
    expect(serverResult.error.code).toBe('unavailable')
  })

  it('uses the bundled URL and global fetch by default', async () => {
    const globalFetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify(rawReplayPack), { status: 200 }),
    )
    vi.stubGlobal('fetch', globalFetcher)

    try {
      const result = await loadBakuReplayPack()

      expect(result.ok).toBe(true)
      expect(globalFetcher).toHaveBeenCalledWith(
        expect.stringContaining('2024-azerbaijan-piastri-leclerc-lap-20'),
        {
          headers: { Accept: 'application/json' },
          signal: expect.any(AbortSignal),
        },
      )
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('ignores additive validation metadata when deriving corroboration', () => {
    const payload = {
      ...structuredClone(rawReplayPack),
      validation: {
        ...rawReplayPack.validation,
        sampleCount: 0,
        notes: '',
      },
    }

    const result = validateReplayPack(payload)

    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error('Expected the fixture to validate.')
    expect(result.data.event.corroboration.status).toBe('supported')
  })

  it('bounds fetches with a timeout signal and accepts caller cancellation', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (_input, init) => {
      const signal = init?.signal
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
      return new Promise<Response>((_resolve, reject) => {
        signal?.addEventListener(
          'abort',
          () => reject(new DOMException('Aborted', 'AbortError')),
          { once: true },
        )
      })
    })
    const controller = new AbortController()
    controller.abort()

    const cancelled = await loadBakuReplayPack({ fetcher, signal: controller.signal })
    const timedOut = await loadBakuReplayPack({ fetcher, timeoutMs: 1 })

    expect(cancelled.ok).toBe(false)
    expect(timedOut.ok).toBe(false)
    if (cancelled.ok || timedOut.ok) throw new Error('Expected both loads to fail.')
    expect(cancelled.error.code).toBe('unavailable')
    expect(timedOut.error.code).toBe('unavailable')
  })

  it('returns runtime-immutable structured errors', async () => {
    const result = await loadReplayPack(async () => ({ status: 'missing' }))

    expect(result.ok).toBe(false)
    if (result.ok) throw new Error('Expected the fixture load to fail.')
    expect(Object.isFrozen(result.error)).toBe(true)
    expect(Reflect.set(result.error, 'message', 'changed')).toBe(false)
  })
})
