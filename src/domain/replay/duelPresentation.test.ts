import { describe, expect, it } from 'vitest'
import { getDuelMarkerPresentation } from './duelPresentation'

describe('duel marker presentation', () => {
  it.each(['braking', 'apex'] as const)(
    'keeps both cars individually readable during %s without moving their map anchors',
    (phase) => {
      const presentation = getDuelMarkerPresentation(phase)

      expect(presentation.markerSizePx).toBeGreaterThanOrEqual(42)
      expect(presentation.markerSizePx).toBeLessThanOrEqual(44)
      expect(presentation.laneShiftPx).toBeGreaterThanOrEqual(12)
      expect(presentation.laneShiftPx).toBeLessThanOrEqual(presentation.markerSizePx / 3)
    },
  )

  it('keeps the wide establishing shot restrained', () => {
    expect(getDuelMarkerPresentation('wide-tracking')).toEqual({
      markerSizePx: 30,
      laneShiftPx: 4,
    })
  })
})
