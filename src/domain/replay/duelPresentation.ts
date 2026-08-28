import type { CinematicPhase } from './types'

export interface DuelMarkerPresentation {
  readonly markerSizePx: number
  readonly laneShiftPx: number
}

const PRESENTATION_BY_PHASE: Readonly<Record<CinematicPhase, DuelMarkerPresentation>> = Object.freeze({
  'wide-tracking': Object.freeze({ markerSizePx: 30, laneShiftPx: 4 }),
  'battle-detected': Object.freeze({ markerSizePx: 34, laneShiftPx: 6 }),
  'zoom-focus': Object.freeze({ markerSizePx: 36, laneShiftPx: 8 }),
  'slow-motion-spotlight': Object.freeze({ markerSizePx: 40, laneShiftPx: 12 }),
  braking: Object.freeze({ markerSizePx: 44, laneShiftPx: 14 }),
  apex: Object.freeze({ markerSizePx: 44, laneShiftPx: 14 }),
  exit: Object.freeze({ markerSizePx: 38, laneShiftPx: 8 }),
  'return-to-wide': Object.freeze({ markerSizePx: 32, laneShiftPx: 5 }),
})

export function getDuelMarkerPresentation(phase: CinematicPhase): DuelMarkerPresentation {
  return PRESENTATION_BY_PHASE[phase]
}
