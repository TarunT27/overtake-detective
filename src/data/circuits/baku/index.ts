export type CircuitCoordinate = readonly [longitude: number, latitude: number]

export interface CircuitBounds {
  readonly west: number
  readonly south: number
  readonly east: number
  readonly north: number
}

export interface OpenF1LocationPoint {
  readonly x: number
  readonly y: number
  readonly z?: number
}

export interface OpenF1RouteAnchor {
  readonly openF1: OpenF1LocationPoint
  readonly distanceMeters: number
}

export interface OpenF1ToCircuitTransform {
  readonly origin: CircuitCoordinate
  readonly scale: number
  readonly rotationRadians: number
  readonly translateX: number
  readonly translateY: number
  readonly anchorCount: number
}

export interface RouteProjection {
  readonly coordinate: CircuitCoordinate
  readonly distanceMeters: number
  readonly routeFraction: number
  readonly crossTrackMeters: number
  readonly segmentIndex: number
}

export type RouteDistanceBehavior = 'wrap' | 'clamp'

export interface BakuRouteHeading {
  readonly coordinate: CircuitCoordinate
  readonly distanceMeters: number
  readonly routeFraction: number
  /** Initial geographic bearing in degrees clockwise from true north, normalized to [0, 360). */
  readonly bearingDegrees: number
  readonly segmentIndex: number
}

const EARTH_RADIUS_METERS = 6_371_008.8

const BAKU_OSM_RELATION_ROUTE = [
  [49.8529141, 40.3725853],
  [49.8517072, 40.3721915],
  [49.851408, 40.3720939],
  [49.8506578, 40.3718508],
  [49.8505682, 40.3718192],
  [49.8505044, 40.3717988],
  [49.850091, 40.371668],
  [49.8496462, 40.3715235],
  [49.8487342, 40.3712272],
  [49.8486724, 40.3712074],
  [49.8486029, 40.3711852],
  [49.8475002, 40.3708293],
  [49.8456502, 40.370218],
  [49.8455804, 40.3701953],
  [49.8453502, 40.3701204],
  [49.8429139, 40.36933],
  [49.8418955, 40.3689768],
  [49.8417306, 40.3689114],
  [49.8415609, 40.3688299],
  [49.8415426, 40.3688201],
  [49.8413111, 40.3686959],
  [49.8408379, 40.3684158],
  [49.8395003, 40.3676243],
  [49.839361, 40.3675418],
  [49.8390734, 40.3673716],
  [49.838618, 40.3671107],
  [49.838571, 40.3670819],
  [49.8385131, 40.367042],
  [49.8384878, 40.3670221],
  [49.8384684, 40.3670032],
  [49.8384469, 40.3669777],
  [49.8384265, 40.3669478],
  [49.8384122, 40.3669198],
  [49.8383948, 40.3668832],
  [49.8383778, 40.3668418],
  [49.8383617, 40.3667927],
  [49.8383509, 40.3667558],
  [49.8383234, 40.3666539],
  [49.838115, 40.3657356],
  [49.8380801, 40.3656539],
  [49.8380408, 40.365599],
  [49.8379302, 40.3655061],
  [49.8360228, 40.3641702],
  [49.8359702, 40.3641212],
  [49.8359273, 40.3640753],
  [49.8354168, 40.363315],
  [49.8352054, 40.3629264],
  [49.8351317, 40.3627909],
  [49.8350438, 40.3627061],
  [49.8349526, 40.3626523],
  [49.8349332, 40.3626456],
  [49.8348588, 40.36262],
  [49.8348009, 40.3626064],
  [49.8347273, 40.3626016],
  [49.8346359, 40.3626022],
  [49.8345651, 40.3626149],
  [49.8344798, 40.3626424],
  [49.8331686, 40.3631032],
  [49.8319415, 40.3635853],
  [49.8311531, 40.363895],
  [49.8311157, 40.3639098],
  [49.831103, 40.3639188],
  [49.8310943, 40.3639265],
  [49.8310876, 40.3639347],
  [49.8310819, 40.3639462],
  [49.8310775, 40.3639648],
  [49.8310762, 40.3639914],
  [49.8310425, 40.3644489],
  [49.8309703, 40.3652591],
  [49.8309343, 40.3657592],
  [49.8309253, 40.3658756],
  [49.830922, 40.3659582],
  [49.830924, 40.3660381],
  [49.8309367, 40.3661235],
  [49.8309535, 40.3661771],
  [49.8309723, 40.3662292],
  [49.8309939, 40.3662844],
  [49.8311006, 40.3665488],
  [49.8313437, 40.367165],
  [49.8314116, 40.3673438],
  [49.8315478, 40.3676905],
  [49.8315717, 40.3677415],
  [49.8316014, 40.3677881],
  [49.8316408, 40.3678426],
  [49.8316892, 40.3678889],
  [49.8317105, 40.3679101],
  [49.8317327, 40.3679282],
  [49.8317555, 40.3679468],
  [49.8318279, 40.3679949],
  [49.8319016, 40.3680368],
  [49.8323905, 40.3682624],
  [49.8330439, 40.3685626],
  [49.8332933, 40.3686536],
  [49.8339129, 40.3688823],
  [49.8345428, 40.3690979],
  [49.834665, 40.3691393],
  [49.8346874, 40.3691477],
  [49.8347136, 40.3691536],
  [49.834733, 40.3691556],
  [49.8347572, 40.3691561],
  [49.8347924, 40.3691538],
  [49.8348085, 40.369154],
  [49.8348249, 40.3691559],
  [49.8348617, 40.3691647],
  [49.8348868, 40.3691716],
  [49.8357935, 40.3694013],
  [49.8358329, 40.3694064],
  [49.8358683, 40.369396],
  [49.8358914, 40.3693812],
  [49.8359114, 40.3693624],
  [49.8359233, 40.3693398],
  [49.8360944, 40.368918],
  [49.8361098, 40.3688911],
  [49.8361268, 40.3688746],
  [49.8361482, 40.3688634],
  [49.8361905, 40.3688501],
  [49.836206, 40.368847],
  [49.8362533, 40.3688464],
  [49.8363592, 40.3688452],
  [49.8364141, 40.3688463],
  [49.8364627, 40.3688478],
  [49.8366421, 40.3688578],
  [49.8366886, 40.3688589],
  [49.8367279, 40.3688575],
  [49.8367585, 40.3688529],
  [49.8367898, 40.3688448],
  [49.8368233, 40.3688301],
  [49.8370633, 40.3687253],
  [49.8370883, 40.3687218],
  [49.8371176, 40.3687237],
  [49.8371798, 40.3687345],
  [49.8372188, 40.3687449],
  [49.8372618, 40.3687495],
  [49.8372983, 40.3687477],
  [49.837335, 40.3687328],
  [49.8373566, 40.3687167],
  [49.8373731, 40.3686922],
  [49.8380627, 40.3671344],
  [49.8380764, 40.3671043],
  [49.8380948, 40.367076],
  [49.838102, 40.3670684],
  [49.8381174, 40.367054],
  [49.8381519, 40.3670303],
  [49.8381862, 40.3670132],
  [49.8382944, 40.3669813],
  [49.8383042, 40.3669972],
  [49.8383196, 40.3670191],
  [49.8383457, 40.3670492],
  [49.8383832, 40.3670837],
  [49.8384273, 40.3671182],
  [49.8384898, 40.3671631],
  [49.8385545, 40.3672033],
  [49.8388073, 40.3673493],
  [49.8389888, 40.3674542],
  [49.8400474, 40.368056],
  [49.8411486, 40.3687248],
  [49.8417595, 40.3690778],
  [49.8417939, 40.3691043],
  [49.8418184, 40.3691346],
  [49.8418349, 40.3691692],
  [49.841846, 40.3692132],
  [49.8418425, 40.369249],
  [49.8417261, 40.3695421],
  [49.8417158, 40.3695704],
  [49.8417091, 40.3696134],
  [49.8417121, 40.3696427],
  [49.841723, 40.3696813],
  [49.8417461, 40.3697165],
  [49.8417939, 40.369766],
  [49.8418728, 40.3698249],
  [49.8419767, 40.3698928],
  [49.8421159, 40.3699619],
  [49.8422111, 40.370009],
  [49.843251, 40.3704894],
  [49.843349, 40.370525],
  [49.8434279, 40.3705503],
  [49.8438871, 40.3706977],
  [49.8440058, 40.3707378],
  [49.8444834, 40.3708947],
  [49.8445875, 40.3709294],
  [49.8451477, 40.3711265],
  [49.8450628, 40.3712745],
  [49.8445259, 40.3722258],
  [49.8444923, 40.3722918],
  [49.8444728, 40.3723298],
  [49.84446, 40.3723548],
  [49.8444355, 40.3724068],
  [49.8441562, 40.3730013],
  [49.8441281, 40.3730674],
  [49.8442257, 40.3730995],
  [49.8442623, 40.3731116],
  [49.8467214, 40.3739722],
  [49.8467878, 40.3739938],
  [49.8469013, 40.3740327],
  [49.8470069, 40.3740687],
  [49.8496235, 40.3749734],
  [49.8497366, 40.3750116],
  [49.849819, 40.3750372],
  [49.8501887, 40.3751491],
  [49.851492, 40.3755552],
  [49.8515529, 40.3755748],
  [49.8515706, 40.3755792],
  [49.8516237, 40.375597],
  [49.851801, 40.3756525],
  [49.8528955, 40.3759653],
  [49.8534515, 40.376134],
  [49.8535811, 40.3761687],
  [49.8536281, 40.376089],
  [49.8538434, 40.3756973],
  [49.8539269, 40.3755461],
  [49.8539725, 40.3754718],
  [49.8540339, 40.3753742],
  [49.8540464, 40.3753526],
  [49.8541224, 40.375224],
  [49.8546391, 40.3744093],
  [49.8546521, 40.3743876],
  [49.8547871, 40.3741607],
  [49.8549126, 40.373934],
  [49.8549323, 40.3738985],
  [49.8550024, 40.3737941],
  [49.8551282, 40.3735399],
  [49.8551524, 40.3734867],
  [49.8551711, 40.3734326],
  [49.8551752, 40.3733815],
  [49.8551658, 40.3733437],
  [49.8551386, 40.3733112],
  [49.8529141, 40.3725853],
] as const satisfies readonly CircuitCoordinate[]

// The relation ring is stored opposite to racing flow. Its pit-lane member is
// oneway=yes from south-west to north-east, and the MultiViewer candidate-lap
// sequence follows that same direction, so expose the centerline reversed.
const BAKU_ROUTE: readonly CircuitCoordinate[] = [
  BAKU_OSM_RELATION_ROUTE[0],
  ...BAKU_OSM_RELATION_ROUTE.slice(1, -1).reverse(),
  BAKU_OSM_RELATION_ROUTE[0],
]

const BAKU_PIT_LANE_ROUTE = [
  [49.8496462, 40.3715235],
  [49.8498691, 40.3716558],
  [49.8500301, 40.3717716],
  [49.8501918, 40.371862],
  [49.8503628, 40.3719021],
  [49.8504415, 40.3719075],
  [49.8505807, 40.3719153],
  [49.8510261, 40.3720516],
  [49.8512569, 40.3721266],
  [49.8513425, 40.3721539],
  [49.8514896, 40.3722015],
  [49.8530491, 40.3727207],
  [49.8546618, 40.373246],
  [49.8550083, 40.373366],
  [49.8550787, 40.373419],
  [49.8550537, 40.3735507],
  [49.854953, 40.3737946],
  [49.8549258, 40.3738933],
  [49.8549126, 40.373934],
] as const satisfies readonly CircuitCoordinate[]

const MULTIVIEWER_CORNER_DISTANCES_METERS = [
  296.372500854,
  635.819677979,
  1499.654218384,
  1724.391659790038,
  2060.561415893553,
  2118.618588256834,
  2506.2906746826147,
  2704.340544921873,
  2730.559913085935,
  2760.0567022705054,
  2807.345205566,
  2864.465971923825,
  3267.120554443356,
  3494.667213867184,
  3717.531843261715,
  4077.111749511715,
  4266.733965698237,
  4505.517497192377,
  4660.024488159,
  4973.252297119135,
] as const

const clamp = (value: number, minimum: number, maximum: number) =>
  Math.min(Math.max(value, minimum), maximum)

const toRadians = (degrees: number) => degrees * Math.PI / 180
const toDegrees = (radians: number) => radians * 180 / Math.PI

function haversineDistanceMeters(start: CircuitCoordinate, end: CircuitCoordinate) {
  const startLatitude = toRadians(start[1])
  const endLatitude = toRadians(end[1])
  const latitudeDelta = endLatitude - startLatitude
  const longitudeDelta = toRadians(end[0] - start[0])
  const halfChord = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(startLatitude) * Math.cos(endLatitude) * Math.sin(longitudeDelta / 2) ** 2

  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(halfChord)))
}

function initialBearingDegrees(start: CircuitCoordinate, end: CircuitCoordinate) {
  const startLatitude = toRadians(start[1])
  const endLatitude = toRadians(end[1])
  const longitudeDelta = toRadians(end[0] - start[0])
  const y = Math.sin(longitudeDelta) * Math.cos(endLatitude)
  const x = Math.cos(startLatitude) * Math.sin(endLatitude)
    - Math.sin(startLatitude) * Math.cos(endLatitude) * Math.cos(longitudeDelta)

  return (toDegrees(Math.atan2(y, x)) + 360) % 360
}

function geoToLocalMeters(coordinate: CircuitCoordinate, origin: CircuitCoordinate) {
  const latitude = toRadians(origin[1])

  return {
    x: toRadians(coordinate[0] - origin[0]) * EARTH_RADIUS_METERS * Math.cos(latitude),
    y: toRadians(coordinate[1] - origin[1]) * EARTH_RADIUS_METERS,
  }
}

function localMetersToGeo(point: { readonly x: number, readonly y: number }, origin: CircuitCoordinate): CircuitCoordinate {
  const latitude = toRadians(origin[1])

  return [
    origin[0] + toDegrees(point.x / (EARTH_RADIUS_METERS * Math.cos(latitude))),
    origin[1] + toDegrees(point.y / EARTH_RADIUS_METERS),
  ]
}

const routeSegments = (route: readonly CircuitCoordinate[]) =>
  route.slice(1).map((end, index) => ({
    start: route[index],
    end,
    lengthMeters: haversineDistanceMeters(route[index], end),
  }))

export function computeRouteDistanceMeters(route: readonly CircuitCoordinate[]) {
  return routeSegments(route).reduce((total, segment) => total + segment.lengthMeters, 0)
}

const BAKU_ROUTE_DISTANCE_METERS = computeRouteDistanceMeters(BAKU_ROUTE)

function normalizeBakuRouteDistance(distanceMeters: number, behavior: RouteDistanceBehavior) {
  if (!Number.isFinite(distanceMeters)) {
    throw new RangeError('Baku route distance must be a finite number.')
  }

  if (behavior !== 'wrap' && behavior !== 'clamp') {
    throw new RangeError('Baku route distance behavior must be either "wrap" or "clamp".')
  }

  if (behavior === 'clamp') {
    return clamp(distanceMeters, 0, BAKU_ROUTE_DISTANCE_METERS)
  }

  return ((distanceMeters % BAKU_ROUTE_DISTANCE_METERS) + BAKU_ROUTE_DISTANCE_METERS)
    % BAKU_ROUTE_DISTANCE_METERS
}

/**
 * Returns an immutable centerline position and tangent bearing for the OSM route.
 * Distances wrap by default for continuous markers; use `clamp` for bounded playback.
 */
export function getBakuRouteHeadingAtDistance(
  distanceMeters: number,
  behavior: RouteDistanceBehavior = 'wrap',
): BakuRouteHeading {
  const targetDistance = normalizeBakuRouteDistance(distanceMeters, behavior)
  const segments = routeSegments(BAKU_ROUTE)
  let travelledDistance = 0

  for (const [segmentIndex, segment] of segments.entries()) {
    const segmentEndDistance = travelledDistance + segment.lengthMeters
    const isLastSegment = segmentIndex === segments.length - 1

    if (targetDistance < segmentEndDistance || isLastSegment) {
      const progress = segment.lengthMeters === 0
        ? 0
        : (targetDistance - travelledDistance) / segment.lengthMeters
      const coordinate = Object.freeze([
        segment.start[0] + (segment.end[0] - segment.start[0]) * progress,
        segment.start[1] + (segment.end[1] - segment.start[1]) * progress,
      ] as const)

      return Object.freeze({
        coordinate,
        distanceMeters: targetDistance,
        routeFraction: targetDistance / BAKU_ROUTE_DISTANCE_METERS,
        bearingDegrees: initialBearingDegrees(segment.start, segment.end),
        segmentIndex,
      })
    }

    travelledDistance = segmentEndDistance
  }

  throw new RangeError('The Baku circuit route does not contain a usable segment.')
}

export function getBakuCoordinateAtDistance(distanceMeters: number): CircuitCoordinate {
  const targetDistance = clamp(distanceMeters, 0, BAKU_ROUTE_DISTANCE_METERS)
  let travelledDistance = 0

  for (const segment of routeSegments(BAKU_ROUTE)) {
    if (travelledDistance + segment.lengthMeters >= targetDistance) {
      const progress = segment.lengthMeters === 0
        ? 0
        : (targetDistance - travelledDistance) / segment.lengthMeters

      return [
        segment.start[0] + (segment.end[0] - segment.start[0]) * progress,
        segment.start[1] + (segment.end[1] - segment.start[1]) * progress,
      ]
    }

    travelledDistance += segment.lengthMeters
  }

  return BAKU_ROUTE[BAKU_ROUTE.length - 1]
}

export function getBakuDistanceAlongRoute(coordinate: CircuitCoordinate): RouteProjection {
  const origin = BAKU_ROUTE[0]
  const target = geoToLocalMeters(coordinate, origin)
  let bestProjection: RouteProjection | null = null
  let travelledDistance = 0

  for (const [segmentIndex, segment] of routeSegments(BAKU_ROUTE).entries()) {
    const start = geoToLocalMeters(segment.start, origin)
    const end = geoToLocalMeters(segment.end, origin)
    const deltaX = end.x - start.x
    const deltaY = end.y - start.y
    const lengthSquared = deltaX ** 2 + deltaY ** 2
    const segmentProgress = lengthSquared === 0
      ? 0
      : clamp(((target.x - start.x) * deltaX + (target.y - start.y) * deltaY) / lengthSquared, 0, 1)
    const projectedLocal = {
      x: start.x + deltaX * segmentProgress,
      y: start.y + deltaY * segmentProgress,
    }
    const crossTrackMeters = Math.hypot(target.x - projectedLocal.x, target.y - projectedLocal.y)
    const projectedDistance = travelledDistance + segment.lengthMeters * segmentProgress

    if (!bestProjection || crossTrackMeters < bestProjection.crossTrackMeters) {
      bestProjection = {
        coordinate: localMetersToGeo(projectedLocal, origin),
        distanceMeters: projectedDistance,
        routeFraction: projectedDistance / BAKU_ROUTE_DISTANCE_METERS,
        crossTrackMeters,
        segmentIndex,
      }
    }

    travelledDistance += segment.lengthMeters
  }

  if (!bestProjection) {
    return {
      coordinate: BAKU_ROUTE[0],
      distanceMeters: 0,
      routeFraction: 0,
      crossTrackMeters: 0,
      segmentIndex: 0,
    }
  }

  return bestProjection
}

export function fitOpenF1ToBakuRoute(anchors: readonly OpenF1RouteAnchor[]): OpenF1ToCircuitTransform {
  if (anchors.length < 2) {
    throw new Error('At least two OpenF1 route anchors are required to fit a Baku circuit transform.')
  }

  const origin = BAKU_ROUTE[0]
  const pairs = anchors.map((anchor) => ({
    source: { x: anchor.openF1.x, y: anchor.openF1.y },
    target: geoToLocalMeters(getBakuCoordinateAtDistance(anchor.distanceMeters), origin),
  }))
  const sourceCentroid = pairs.reduce(
    (sum, pair) => ({ x: sum.x + pair.source.x / pairs.length, y: sum.y + pair.source.y / pairs.length }),
    { x: 0, y: 0 },
  )
  const targetCentroid = pairs.reduce(
    (sum, pair) => ({ x: sum.x + pair.target.x / pairs.length, y: sum.y + pair.target.y / pairs.length }),
    { x: 0, y: 0 },
  )
  const fit = pairs.reduce(
    (sum, pair) => {
      const sourceX = pair.source.x - sourceCentroid.x
      const sourceY = pair.source.y - sourceCentroid.y
      const targetX = pair.target.x - targetCentroid.x
      const targetY = pair.target.y - targetCentroid.y

      return {
        cross: sum.cross + sourceX * targetY - sourceY * targetX,
        dot: sum.dot + sourceX * targetX + sourceY * targetY,
        sourceMagnitude: sum.sourceMagnitude + sourceX ** 2 + sourceY ** 2,
      }
    },
    { cross: 0, dot: 0, sourceMagnitude: 0 },
  )

  if (fit.sourceMagnitude === 0) {
    throw new Error('OpenF1 route anchors must not all share the same x/y point.')
  }

  const rotationRadians = Math.atan2(fit.cross, fit.dot)
  const scale = Math.hypot(fit.dot, fit.cross) / fit.sourceMagnitude
  const cos = Math.cos(rotationRadians)
  const sin = Math.sin(rotationRadians)
  const rotatedSourceCentroid = {
    x: scale * (sourceCentroid.x * cos - sourceCentroid.y * sin),
    y: scale * (sourceCentroid.x * sin + sourceCentroid.y * cos),
  }

  return {
    origin,
    scale,
    rotationRadians,
    translateX: targetCentroid.x - rotatedSourceCentroid.x,
    translateY: targetCentroid.y - rotatedSourceCentroid.y,
    anchorCount: anchors.length,
  }
}

export function mapOpenF1LocationToBakuCircuit(
  location: OpenF1LocationPoint,
  transform: OpenF1ToCircuitTransform,
): RouteProjection {
  const cos = Math.cos(transform.rotationRadians)
  const sin = Math.sin(transform.rotationRadians)
  const localPoint = {
    x: transform.scale * (location.x * cos - location.y * sin) + transform.translateX,
    y: transform.scale * (location.x * sin + location.y * cos) + transform.translateY,
  }

  return getBakuDistanceAlongRoute(localMetersToGeo(localPoint, transform.origin))
}

const createCornerLabel = (distanceMeters: number, index: number) => ({
  number: index + 1,
  distanceMeters,
  coordinate: getBakuCoordinateAtDistance(distanceMeters),
  source: 'MultiViewer circuit info for OpenF1 circuit_key 144, year 2024 endpoint; payload candidateLap is 2022 FP1',
})

export const BAKU_CIRCUIT = {
  id: 'baku-city-circuit',
  name: 'Baku City Circuit',
  layout: '2024 Azerbaijan Grand Prix',
  country: 'Azerbaijan',
  location: 'Baku',
  route: BAKU_ROUTE,
  bounds: {
    west: 49.830922,
    south: 40.3626016,
    east: 49.8551752,
    north: 40.3761687,
  } satisfies CircuitBounds,
  routeDistanceMeters: BAKU_ROUTE_DISTANCE_METERS,
  officialLengthMeters: 6_003,
  startFinish: {
    coordinate: BAKU_ROUTE[0],
    osmStartNodeId: 13_826_310_746,
    osmFinishNodeId: 13_826_310_747,
    source: 'OpenStreetMap relation 11266687 member roles start and finish',
  },
  turn1FocusSegment: {
    id: 'turn-1-focus',
    startDistanceMeters: 120,
    endDistanceMeters: 420,
    source: 'MultiViewer corner 1 distance projected onto the OSM circuit route',
  },
  cornerLabels: MULTIVIEWER_CORNER_DISTANCES_METERS.map(createCornerLabel),
  pitLane: {
    route: BAKU_PIT_LANE_ROUTE,
    osmWayId: 1_513_267_145,
    oneway: true,
    source: 'OpenStreetMap relation 11266687 pit_lane member way',
  },
  annotations: {
    brakingZones: [{
      id: 'turn-1-approach',
      label: 'Turn 1 braking approach',
      startDistanceMeters: 120,
      endDistanceMeters: 296.372500854,
      source: 'Formula1.com 2024 Azerbaijan Grand Prix circuit guide',
      note: 'Formula1.com describes cars braking from around 350 km/h into Turn 1.',
    }],
    drsZones: [] as const,
  },
  provenance: {
    route: {
      source: 'OpenStreetMap relation 11266687 via https://api.openstreetmap.org/api/0.6/relation/11266687/full.json',
      license: 'Open Data Commons Open Database License (ODbL) 1.0; © OpenStreetMap contributors',
      retrievedAt: '2026-08-23',
      relationId: 11_266_687,
      directionAlignment: 'Relation ring reversed to match OSM pit_lane way 1513267145 (oneway=yes, south-west to north-east) and the MultiViewer candidate-lap sequence.',
      memberWayIds: [
        1_069_034_735, 1_527_788_174, 1_413_965_638, 167_173_315, 290_633_714,
        1_415_085_014, 1_415_085_013, 1_548_322_894, 1_548_322_893, 1_548_322_892,
        1_548_322_891, 414_510_525, 177_431_273, 182_645_384, 1_415_085_016,
        1_415_085_017, 1_415_085_020, 1_329_392_226, 1_415_075_090,
        1_415_063_178, 1_415_075_088, 1_415_063_177, 165_695_131, 1_415_063_201,
        1_415_063_202, 278_666_424, 25_402_777, 1_168_829_202, 1_329_392_228,
        1_168_829_203, 766_787_796, 179_238_852, 323_377_758, 131_835_265,
        249_018_354, 822_375_070, 500_527_621, 1_050_381_555, 167_173_308,
        1_050_381_554, 476_752_810, 926_192_527, 1_279_858_618, 476_752_809,
        1_502_989_773, 639_403_533,
      ],
    },
    officialFacts: {
      source: 'Formula1.com 2024 Azerbaijan Grand Prix circuit page',
      url: 'https://www.formula1.com/en/racing/2024/azerbaijan',
      lengthMeters: 6_003,
      laps: 51,
      raceDistanceKm: 306.049,
    },
    corners: {
      source: 'https://api.multiviewer.app/api/v1/circuits/144/2024',
      limitation: 'The OpenF1-linked MultiViewer payload returns candidateLap metadata from 2022 FP1, so corner labels are distance-projected onto the 2024 OSM route instead of treated as authoritative GPS coordinates.',
    },
    openF1: {
      meetingKey: 1245,
      sessionKey: 9598,
      circuitKey: 144,
      circuitInfoUrl: 'https://api.multiviewer.app/api/v1/circuits/144/2024',
      limitation: 'OpenF1 location samples provide approximate x/y/z telemetry coordinates, not latitude/longitude; no fixed transform is exported because mapping requires fitting session-specific anchors before snapping onto this route.',
    },
  },
  dataLimitations: [
    'DRS activation and detection line coordinates are not embedded until an FIA notice or other redistributable source is added.',
    'Braking annotation is limited to the Formula1.com Turn 1 approach statement and should not be treated as a full braking-zone model.',
    'OpenF1 overtake records remain candidates until corroborated by timing, telemetry, and route projection evidence.',
  ],
} as const
