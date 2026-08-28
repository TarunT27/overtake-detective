import { describe, expect, it } from 'vitest'
import {
  BAKU_CIRCUIT,
  computeRouteDistanceMeters,
  fitOpenF1ToBakuRoute,
  getBakuCoordinateAtDistance,
  getBakuDistanceAlongRoute,
  getBakuRouteHeadingAtDistance,
  mapOpenF1LocationToBakuCircuit,
} from './index'

const RECORDED_TURN_ONE_EVENT_DISTANCE_METERS = 296.372500854

const expectCoordinateNear = (
  actual: readonly [number, number],
  expected: readonly [number, number],
  toleranceDegrees = 0.000001,
) => {
  expect(actual[0]).toBeCloseTo(expected[0], Math.abs(Math.log10(toleranceDegrees)))
  expect(actual[1]).toBeCloseTo(expected[1], Math.abs(Math.log10(toleranceDegrees)))
}

describe('Baku circuit intelligence data', () => {
  it('exports an OSM-derived closed route aligned to the official Baku lap length', () => {
    expect(BAKU_CIRCUIT.id).toBe('baku-city-circuit')
    expect(BAKU_CIRCUIT.layout).toBe('2024 Azerbaijan Grand Prix')
    expect(BAKU_CIRCUIT.route).toHaveLength(227)
    expect(BAKU_CIRCUIT.route[0]).toEqual(BAKU_CIRCUIT.route.at(-1))

    const measuredLength = computeRouteDistanceMeters(BAKU_CIRCUIT.route)
    expect(measuredLength).toBeGreaterThan(6_000)
    expect(measuredLength).toBeLessThan(6_006)
    expect(measuredLength).toBeCloseTo(BAKU_CIRCUIT.routeDistanceMeters, 6)
    expect(BAKU_CIRCUIT.officialLengthMeters).toBe(6_003)
  })

  it('keeps explicit bounds, start-finish, pit lane, and provenance metadata', () => {
    expect(BAKU_CIRCUIT.bounds).toEqual({
      west: 49.830922,
      south: 40.3626016,
      east: 49.8551752,
      north: 40.3761687,
    })
    expectCoordinateNear(BAKU_CIRCUIT.startFinish.coordinate, [49.8529141, 40.3725853])
    expect(BAKU_CIRCUIT.startFinish.osmStartNodeId).toBe(13_826_310_746)
    expect(BAKU_CIRCUIT.startFinish.osmFinishNodeId).toBe(13_826_310_747)
    expect(BAKU_CIRCUIT.pitLane.route).toHaveLength(19)
    expect(BAKU_CIRCUIT.pitLane.oneway).toBe(true)
    expect(getBakuRouteHeadingAtDistance(0).bearingDegrees).toBeCloseTo(66.81, 1)
    expect(BAKU_CIRCUIT.provenance.route.directionAlignment).toContain('pit_lane way 1513267145')
    expect(BAKU_CIRCUIT.provenance.route.directionAlignment).toContain('MultiViewer candidate-lap sequence')
    expect(BAKU_CIRCUIT.provenance.route.source).toContain('OpenStreetMap relation 11266687')
    expect(BAKU_CIRCUIT.provenance.route.license).toContain('ODbL')
  })

  it('provides Turn 1 focus, corner labels, and sourced annotations without inventing DRS zones', () => {
    expect(BAKU_CIRCUIT.cornerLabels).toHaveLength(20)
    expect(BAKU_CIRCUIT.cornerLabels.map(({ number }) => number)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
      11, 12, 13, 14, 15, 16, 17, 18, 19, 20,
    ])

    const turn1 = BAKU_CIRCUIT.cornerLabels[0]
    expect(turn1.distanceMeters).toBeCloseTo(296.37, 2)
    expect(BAKU_CIRCUIT.turn1FocusSegment.startDistanceMeters).toBeLessThan(turn1.distanceMeters)
    expect(BAKU_CIRCUIT.turn1FocusSegment.endDistanceMeters).toBeGreaterThan(turn1.distanceMeters)
    expect(BAKU_CIRCUIT.annotations.brakingZones).toEqual([
      expect.objectContaining({
        id: 'turn-1-approach',
        source: 'Formula1.com 2024 Azerbaijan Grand Prix circuit guide',
      }),
    ])
    expect(BAKU_CIRCUIT.annotations.drsZones).toEqual([])
    expect(BAKU_CIRCUIT.dataLimitations).toContain(
      'DRS activation and detection line coordinates are not embedded until an FIA notice or other redistributable source is added.',
    )
  })

  it('maps distances to geographic coordinates and snaps nearby coordinates back onto the route', () => {
    const start = getBakuCoordinateAtDistance(0)
    const turn1 = getBakuCoordinateAtDistance(BAKU_CIRCUIT.cornerLabels[0].distanceMeters)
    const projected = getBakuDistanceAlongRoute(turn1)

    expectCoordinateNear(start, BAKU_CIRCUIT.startFinish.coordinate)
    expect(projected.distanceMeters).toBeCloseTo(BAKU_CIRCUIT.cornerLabels[0].distanceMeters, 0)
    expect(projected.crossTrackMeters).toBeLessThan(0.001)
  })

  it('keeps the recorded Turn 1 event distance fixed on the authoritative road centerline', () => {
    const turn1 = getBakuRouteHeadingAtDistance(RECORDED_TURN_ONE_EVENT_DISTANCE_METERS)
    const projected = getBakuDistanceAlongRoute(turn1.coordinate)

    expect(BAKU_CIRCUIT.cornerLabels[0].distanceMeters).toBe(RECORDED_TURN_ONE_EVENT_DISTANCE_METERS)
    expectCoordinateNear(turn1.coordinate, [49.85483416921102, 40.3740756756472], 0.0000001)
    expect(turn1.distanceMeters).toBeCloseTo(RECORDED_TURN_ONE_EVENT_DISTANCE_METERS, 9)
    expect(turn1.segmentIndex).toBe(9)
    expect(turn1.bearingDegrees).toBeCloseTo(337.1326, 4)
    expect(getBakuRouteHeadingAtDistance(175).bearingDegrees).toBeCloseTo(66.81, 1)
    expect(getBakuRouteHeadingAtDistance(325).bearingDegrees).toBeCloseTo(335.62, 1)
    expect(projected.crossTrackMeters).toBeLessThan(0.001)
    expect(projected.distanceMeters).toBeCloseTo(RECORDED_TURN_ONE_EVENT_DISTANCE_METERS, 6)
  })

  it('returns centerline coordinates and route headings throughout the replay window', () => {
    const replayDistances = [
      RECORDED_TURN_ONE_EVENT_DISTANCE_METERS - 500,
      RECORDED_TURN_ONE_EVENT_DISTANCE_METERS - 250,
      RECORDED_TURN_ONE_EVENT_DISTANCE_METERS,
      RECORDED_TURN_ONE_EVENT_DISTANCE_METERS + 7,
      RECORDED_TURN_ONE_EVENT_DISTANCE_METERS + 250,
      RECORDED_TURN_ONE_EVENT_DISTANCE_METERS + 500,
    ]

    for (const distanceMeters of replayDistances) {
      const heading = getBakuRouteHeadingAtDistance(distanceMeters)
      const projected = getBakuDistanceAlongRoute(heading.coordinate)

      expect(heading.bearingDegrees).toBeGreaterThanOrEqual(0)
      expect(heading.bearingDegrees).toBeLessThan(360)
      expect(projected.crossTrackMeters).toBeLessThan(0.001)
      expectCoordinateNear(heading.coordinate, projected.coordinate, 0.0000001)
    }
  })

  it('wraps moving-marker distances by default and supports explicit clamping', () => {
    const circuitLength = BAKU_CIRCUIT.routeDistanceMeters
    const baseline = getBakuRouteHeadingAtDistance(25)
    const positiveLap = getBakuRouteHeadingAtDistance(circuitLength + 25)
    const negativeDistance = getBakuRouteHeadingAtDistance(-25)
    const previousLap = getBakuRouteHeadingAtDistance(circuitLength - 25)
    const clampedStart = getBakuRouteHeadingAtDistance(-25, 'clamp')
    const clampedFinish = getBakuRouteHeadingAtDistance(circuitLength + 25, 'clamp')

    expectCoordinateNear(positiveLap.coordinate, baseline.coordinate)
    expect(positiveLap.distanceMeters).toBeCloseTo(25, 6)
    expect(positiveLap.bearingDegrees).toBeCloseTo(baseline.bearingDegrees, 9)
    expect(Object.isFrozen(positiveLap)).toBe(true)
    expect(Object.isFrozen(positiveLap.coordinate)).toBe(true)
    expectCoordinateNear(negativeDistance.coordinate, previousLap.coordinate)
    expect(negativeDistance.distanceMeters).toBeCloseTo(circuitLength - 25, 6)
    expect(clampedStart.distanceMeters).toBe(0)
    expect(clampedStart.routeFraction).toBe(0)
    expectCoordinateNear(clampedStart.coordinate, BAKU_CIRCUIT.route[0])
    expect(clampedFinish.distanceMeters).toBe(circuitLength)
    expect(clampedFinish.routeFraction).toBe(1)
    expectCoordinateNear(clampedFinish.coordinate, BAKU_CIRCUIT.route.at(-1)!)
  })

  it('rejects non-finite route-heading distances', () => {
    expect(() => getBakuRouteHeadingAtDistance(Number.NaN)).toThrow(RangeError)
    expect(() => getBakuRouteHeadingAtDistance(Number.POSITIVE_INFINITY)).toThrow(RangeError)
    expect(() => getBakuRouteHeadingAtDistance(25, 'repeat' as 'wrap')).toThrow(RangeError)
  })

  it('rejects insufficient or coincident OpenF1 transform anchors', () => {
    expect(() => fitOpenF1ToBakuRoute([])).toThrow('At least two OpenF1 route anchors')
    expect(() => fitOpenF1ToBakuRoute([
      { openF1: { x: 10, y: 20 }, distanceMeters: 0 },
      { openF1: { x: 10, y: 20 }, distanceMeters: 100 },
    ])).toThrow('must not all share the same x/y point')
  })

  it('fits a reusable similarity transform for OpenF1 x/y samples and projects onto the Baku route', () => {
    const anchors = [
      { openF1: { x: 10, y: 20 }, distanceMeters: 0 },
      { openF1: { x: 12, y: 20 }, distanceMeters: 80 },
      { openF1: { x: 14, y: 20 }, distanceMeters: 160 },
    ]

    const transform = fitOpenF1ToBakuRoute(anchors)
    const mapped = mapOpenF1LocationToBakuCircuit({ x: 13, y: 20 }, transform)

    expect(mapped.distanceMeters).toBeCloseTo(120, 0)
    expect(mapped.routeFraction).toBeGreaterThan(0)
    expect(mapped.routeFraction).toBeLessThan(0.1)
    expect(mapped.crossTrackMeters).toBeLessThan(1)
    expect(mapped.coordinate[0]).toBeGreaterThan(BAKU_CIRCUIT.bounds.west)
    expect(mapped.coordinate[0]).toBeLessThan(BAKU_CIRCUIT.bounds.east)
  })
})
