import { describe, expect, it, vi } from 'vitest'
import { createOpenF1Client } from './openF1Client'

describe('OpenF1 client', () => {
  it('fetches and validates lap data', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify([
        {
          session_key: 9839,
          driver_number: 16,
          lap_number: 47,
          lap_duration: 81.42,
          date_start: '2026-08-22T14:32:00Z'
        }
      ]), { status: 200 })
    )

    const client = createOpenF1Client({ fetcher })
    const laps = await client.getLaps({ sessionKey: 9839, driverNumber: 16 })

    expect(fetcher).toHaveBeenCalledWith(
      'https://api.openf1.org/v1/laps?session_key=9839&driver_number=16',
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )
    expect(laps[0]?.lapNumber).toBe(47)
  })

  it('fetches position changes for a session', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify([
        {
          date: '2026-08-22T14:32:00Z',
          driver_number: 16,
          meeting_key: 1290,
          position: 2,
          session_key: 9839
        }
      ]), { status: 200 })
    )

    const client = createOpenF1Client({ fetcher })
    const positions = await client.getPositions({ sessionKey: 9839, driverNumber: 16 })

    expect(fetcher).toHaveBeenCalledWith(
      'https://api.openf1.org/v1/position?session_key=9839&driver_number=16',
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )
    expect(positions[0]).toEqual({
      date: '2026-08-22T14:32:00Z',
      driverNumber: 16,
      meetingKey: 1290,
      position: 2,
      sessionKey: 9839
    })
  })

  it('fetches OpenF1 overtake records as source labels', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify([
        {
          date: '2024-11-03T15:50:07.565000+00:00',
          meeting_key: 1249,
          overtaken_driver_number: 4,
          overtaking_driver_number: 63,
          position: 1,
          session_key: 9636
        }
      ]), { status: 200 })
    )

    const client = createOpenF1Client({ fetcher })
    const overtakes = await client.getOvertakes({ sessionKey: 9636 })

    expect(fetcher).toHaveBeenCalledWith(
      'https://api.openf1.org/v1/overtakes?session_key=9636',
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )
    expect(overtakes[0]).toEqual({
      date: '2024-11-03T15:50:07.565000+00:00',
      meetingKey: 1249,
      overtakenDriverNumber: 4,
      overtakingDriverNumber: 63,
      position: 1,
      sessionKey: 9636
    })
  })

  it('returns a friendly error for an unsuccessful response', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 429 }))
    const client = createOpenF1Client({ fetcher })

    await expect(client.getLaps({ sessionKey: 9839 })).rejects.toThrow(
      'OpenF1 is temporarily unavailable. Please try again shortly.'
    )
  })

  it('rejects malformed upstream data', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify([{ session_key: 'wrong' }]), { status: 200 })
    )
    const client = createOpenF1Client({ fetcher })

    await expect(client.getLaps({ sessionKey: 9839 })).rejects.toThrow(
      'OpenF1 returned data in an unexpected format.'
    )
  })
})
