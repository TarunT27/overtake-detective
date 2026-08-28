import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import * as maplibregl from 'maplibre-gl'
import type { EaseToOptions, GeoJSONSourceSpecification, Map as MapLibreMap, Marker, StyleSpecification } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import {
  BAKU_CIRCUIT,
  getBakuCoordinateAtDistance,
} from '../data/circuits/baku'
import type { NormalizedReplayPack } from '../data/replayPack/replayPackLoader'
import { getCinematicDuelPlacement, getDuelMarkerPresentation } from '../domain/replay'
import type { CameraIntent, CinematicPhase } from '../domain/replay'
import piastriCarSprite from '../assets/f1-car-papaya-256.png'
import leclercCarSprite from '../assets/f1-car-red-256.png'

type CameraMode = 'orbit' | 'follow' | 'onboard'
type Coordinate = readonly [longitude: number, latitude: number]

interface CircuitMapProps {
  readonly progress: number
  readonly playheadMs: number
  readonly phase: CinematicPhase
  readonly cameraIntent: CameraIntent
  readonly cameraMode: CameraMode
  readonly isPlaying: boolean
  readonly reducedMotion: boolean
  readonly replay?: NormalizedReplayPack
}

const TURN_ONE_DISTANCE_METERS = BAKU_CIRCUIT.cornerLabels[0].distanceMeters
const PASS_MARKER_OFFSET: readonly [number, number] = [114, -78]
const WIDE_MAP_ZOOM = 15
const CINEMATIC_MAP_ZOOM_SCALE = 1.9
const FIXED_CAMERA_REPLAY_ZOOM_SCALE = 0.7
const WIDE_COMPOSITION_OFFSET_Y = 258
const CLOSE_COMPOSITION_OFFSET_Y = 34
const CLOSE_DUEL_INTENT_ZOOM = 1.28
const USER_CAMERA_TRANSITION_MS = 400
const OPEN_FREE_MAP_DARK_STYLE = 'https://tiles.openfreemap.org/styles/dark'
const OPEN_FREE_MAP_ATTRIBUTION = '<a href="https://openfreemap.org/" target="_blank" rel="noopener noreferrer">OpenFreeMap</a> © <a href="https://openmaptiles.org/" target="_blank" rel="noopener noreferrer">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>'
const MAP_BOUNDS: [[number, number], [number, number]] = [
  [BAKU_CIRCUIT.bounds.west, BAKU_CIRCUIT.bounds.south],
  [BAKU_CIRCUIT.bounds.east, BAKU_CIRCUIT.bounds.north],
]

const circuitGeoJson: GeoJSONSourceSpecification['data'] = {
  type: 'Feature',
  properties: {},
  geometry: {
    type: 'LineString',
    coordinates: BAKU_CIRCUIT.route.map(([longitude, latitude]) => [longitude, latitude]),
  },
}

const turnOneCoordinates = Array.from({ length: 17 }, (_, index) => {
  const { startDistanceMeters, endDistanceMeters } = BAKU_CIRCUIT.turn1FocusSegment
  return getBakuCoordinateAtDistance(
    startDistanceMeters + (endDistanceMeters - startDistanceMeters) * (index / 16),
  )
})

const turnOneGeoJson: GeoJSONSourceSpecification['data'] = {
  type: 'Feature',
  properties: {},
  geometry: {
    type: 'LineString',
    coordinates: turnOneCoordinates.map(([longitude, latitude]) => [longitude, latitude]),
  },
}

const TRACK_EXTENT = {
  minimumLongitude: BAKU_CIRCUIT.bounds.west,
  maximumLongitude: BAKU_CIRCUIT.bounds.east,
  minimumLatitude: BAKU_CIRCUIT.bounds.south,
  maximumLatitude: BAKU_CIRCUIT.bounds.north,
}

function projectForFallback([longitude, latitude]: Coordinate) {
  const x = 50 + ((longitude - TRACK_EXTENT.minimumLongitude)
    / (TRACK_EXTENT.maximumLongitude - TRACK_EXTENT.minimumLongitude)) * 660
  const y = 38 + ((TRACK_EXTENT.maximumLatitude - latitude)
    / (TRACK_EXTENT.maximumLatitude - TRACK_EXTENT.minimumLatitude)) * 344
  return { x, y }
}

const FALLBACK_TRACK_PATH = BAKU_CIRCUIT.route
  .map((coordinate, index) => {
    const point = projectForFallback(coordinate)
    return `${index === 0 ? 'M' : 'L'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`
  })
  .join(' ')

function getReplayCoordinates(playheadMs: number, replay?: NormalizedReplayPack) {
  const placement = getCinematicDuelPlacement(playheadMs, replay)

  return {
    attacker: placement.attacker.coordinate,
    defender: placement.defender.coordinate,
    headings: {
      attacker: placement.attacker.headingDegrees,
      defender: placement.defender.headingDegrees,
    },
    visualGapMeters: placement.visualGapMeters,
  } as const
}

function midpoint(start: Coordinate, end: Coordinate): [number, number] {
  return [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2]
}

function getOrbitMapZoom(cameraIntent: CameraIntent) {
  return WIDE_MAP_ZOOM + (cameraIntent.zoom - 1) * CINEMATIC_MAP_ZOOM_SCALE
}

function getFixedCameraReplayZoomBoost(cameraIntent: CameraIntent) {
  return Math.max(cameraIntent.zoom - 1, 0) * FIXED_CAMERA_REPLAY_ZOOM_SCALE
}

function getOrbitCompositionOffset(cameraIntent: CameraIntent): [number, number] {
  const closeProgress = Math.min(
    Math.max((cameraIntent.zoom - 1) / (CLOSE_DUEL_INTENT_ZOOM - 1), 0),
    1,
  )
  const verticalOffset = WIDE_COMPOSITION_OFFSET_Y
    + (CLOSE_COMPOSITION_OFFSET_Y - WIDE_COMPOSITION_OFFSET_Y) * closeProgress

  return [0, verticalOffset]
}

function createCarMarker(
  label: string,
  spriteUrl: string,
  variant: 'piastri' | 'leclerc',
) {
  const marker = document.createElement('div')
  marker.className = `car-map-marker car-map-marker--${variant}`
  marker.setAttribute('role', 'img')
  marker.setAttribute('aria-label', label)
  marker.style.position = 'absolute'
  marker.style.top = '0'
  marker.style.left = '0'

  const sprite = document.createElement('img')
  sprite.src = spriteUrl
  sprite.alt = ''
  sprite.draggable = false
  marker.append(sprite)

  return marker
}

function createPassMarker() {
  const marker = document.createElement('div')
  marker.className = 'map-pass-marker'
  marker.setAttribute('aria-label', 'Turn 1 pass location')

  const turnNumber = document.createElement('span')
  turnNumber.textContent = '01'
  const passLabel = document.createElement('strong')
  passLabel.textContent = 'PASS'
  marker.append(turnNumber, passLabel)

  return marker
}

const toLngLat = (coordinate: Coordinate): [number, number] => [...coordinate]

export function CircuitMap({
  progress,
  playheadMs,
  phase,
  cameraIntent,
  cameraMode,
  isPlaying,
  reducedMotion,
  replay,
}: CircuitMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const attackerMarkerRef = useRef<Marker | null>(null)
  const defenderMarkerRef = useRef<Marker | null>(null)
  const hasAppliedCameraRef = useRef(false)
  const lastCameraModeRef = useRef<CameraMode | null>(null)
  const latestCoordinatesRef = useRef(getReplayCoordinates(playheadMs, replay))
  const playheadRef = useRef(playheadMs)
  const replayRef = useRef(replay)
  const [isMapReady, setIsMapReady] = useState(false)
  const markerCoordinates = useMemo(
    () => getReplayCoordinates(playheadMs, replay),
    [playheadMs, replay],
  )
  const markerPresentation = getDuelMarkerPresentation(phase)
  const markerPresentationStyle = {
    '--duel-car-marker-size': `${markerPresentation.markerSizePx}px`,
    '--duel-car-lane-shift': `${markerPresentation.laneShiftPx}px`,
  } as CSSProperties
  const fallbackAttackerPosition = projectForFallback(markerCoordinates.attacker)
  const fallbackDefenderPosition = projectForFallback(markerCoordinates.defender)
  latestCoordinatesRef.current = markerCoordinates
  playheadRef.current = playheadMs
  replayRef.current = replay

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return
    if (!window.WebGLRenderingContext && !window.WebGL2RenderingContext) return

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: OPEN_FREE_MAP_DARK_STYLE,
      center: [49.843, 40.3695],
      zoom: 13.75,
      bearing: -54,
      pitch: 48,
      attributionControl: false,
      fadeDuration: 260,
      canvasContextAttributes: { antialias: true },
      cancelPendingTileRequestsWhileZooming: false,
      cooperativeGestures: true,
      maxBounds: [
        [49.81, 40.345],
        [49.88, 40.392],
      ],
    })

    mapRef.current = map
    const resolveMissingStyleImage = (id: string) => {
      if (map.hasImage(id)) return
      map.addImage(id, {
        width: 1,
        height: 1,
        data: new Uint8Array([0, 0, 0, 0]),
      })
    }
    map.setMissingStyleImageResolver(resolveMissingStyleImage)
    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'bottom-right')
    map.addControl(new maplibregl.AttributionControl({
      compact: true,
      customAttribution: OPEN_FREE_MAP_ATTRIBUTION,
    }), 'top-right')

    const initialCoordinates = getReplayCoordinates(playheadRef.current, replayRef.current)
    attackerMarkerRef.current = new maplibregl.Marker({
      element: createCarMarker('Oscar Piastri, Car 81, attacker', piastriCarSprite, 'piastri'),
      anchor: 'center',
      rotationAlignment: 'map',
      pitchAlignment: 'viewport',
      subpixelPositioning: true,
    }).setLngLat(toLngLat(initialCoordinates.attacker)).addTo(map)
    defenderMarkerRef.current = new maplibregl.Marker({
      element: createCarMarker('Charles Leclerc, Car 16, defender', leclercCarSprite, 'leclerc'),
      anchor: 'center',
      rotationAlignment: 'map',
      pitchAlignment: 'viewport',
      subpixelPositioning: true,
    }).setLngLat(toLngLat(initialCoordinates.defender)).addTo(map)

    new maplibregl.Marker({
      element: createPassMarker(),
      anchor: 'bottom-left',
      offset: [...PASS_MARKER_OFFSET],
    })
      .setLngLat(toLngLat(getBakuCoordinateAtDistance(TURN_ONE_DISTANCE_METERS)))
      .addTo(map)

    map.on('styleimagemissing', ({ id }) => resolveMissingStyleImage(id))

    map.on('load', () => {
      const mapStyle = (map as MapLibreMap & {
        getStyle?: () => StyleSpecification
      }).getStyle?.()
      const firstLabelLayerId = mapStyle?.layers?.find((layer) => (
        layer.type === 'symbol' && Boolean(layer.layout?.['text-field'])
      ))?.id
      const hasOpenMapTilesSource = !mapStyle || Boolean(mapStyle.sources.openmaptiles)

      if (hasOpenMapTilesSource) {
        map.addLayer({
          id: 'baku-3d-buildings',
          type: 'fill-extrusion',
          source: 'openmaptiles',
          'source-layer': 'building',
          minzoom: 13,
          filter: ['!=', ['get', 'hide_3d'], true],
          paint: {
            'fill-extrusion-color': [
              'interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 0],
              0, '#111419',
              45, '#1a2027',
              120, '#28313a',
              240, '#36424d',
            ],
            'fill-extrusion-height': [
              'interpolate', ['linear'], ['zoom'],
              13, 0,
              13.5, [
                '*',
                ['coalesce', ['get', 'render_height'], ['*', ['coalesce', ['get', 'render_levels'], 2], 3], 6],
                0.35,
              ],
              15.25, [
                'coalesce',
                ['get', 'render_height'],
                ['*', ['coalesce', ['get', 'render_levels'], 2], 3],
                6,
              ],
            ],
            'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
            'fill-extrusion-opacity': 0.78,
          },
        }, firstLabelLayerId)
      }

      map.addSource('baku-circuit', {
        type: 'geojson',
        data: circuitGeoJson,
        lineMetrics: true,
      })
      map.addSource('baku-turn-one', {
        type: 'geojson',
        data: turnOneGeoJson,
        lineMetrics: true,
      })
      map.addLayer({
        id: 'circuit-shadow',
        type: 'line',
        source: 'baku-circuit',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#000000',
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 12, 16, 29],
          'line-blur': ['interpolate', ['linear'], ['zoom'], 12, 7, 16, 12],
          'line-opacity': 0.68,
        },
      })
      map.addLayer({
        id: 'circuit-road-bed',
        type: 'line',
        source: 'baku-circuit',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#656b72',
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 8, 16, 21],
          'line-opacity': 0.88,
        },
      })
      map.addLayer({
        id: 'circuit-surface',
        type: 'line',
        source: 'baku-circuit',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#171b20',
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 6, 16, 17],
          'line-opacity': 0.98,
        },
      })
      map.addLayer({
        id: 'piastri-racing-line',
        type: 'line',
        source: 'baku-circuit',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#ff8700',
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1.2, 16, 3.1],
          'line-offset': ['interpolate', ['linear'], ['zoom'], 12, 1.3, 16, 4],
          'line-opacity': 0.9,
        },
      })
      map.addLayer({
        id: 'leclerc-racing-line',
        type: 'line',
        source: 'baku-circuit',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#ff3038',
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1.2, 16, 3.1],
          'line-offset': ['interpolate', ['linear'], ['zoom'], 12, -1.3, 16, -4],
          'line-opacity': 0.78,
        },
      })
      map.addLayer({
        id: 'turn-one-braking-zone',
        type: 'line',
        source: 'baku-turn-one',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#ffb000',
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 4, 16, 11],
          'line-blur': ['interpolate', ['linear'], ['zoom'], 12, 3, 16, 7],
          'line-opacity': 0.34,
        },
      })
      map.addLayer({
        id: 'circuit-apex-glow',
        type: 'line',
        source: 'baku-turn-one',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#ff3038',
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 2.5, 16, 7],
          'line-blur': ['interpolate', ['linear'], ['zoom'], 12, 3, 16, 8],
          'line-opacity': 0.2,
        },
      })

      map.fitBounds(MAP_BOUNDS, {
        padding: { top: 58, right: 64, bottom: 72, left: 64 },
        bearing: -54,
        pitch: 48,
        duration: 0,
      })
      setIsMapReady(true)
    })

    return () => {
      attackerMarkerRef.current = null
      defenderMarkerRef.current = null
      mapRef.current = null
      hasAppliedCameraRef.current = false
      lastCameraModeRef.current = null
      map.remove()
    }
  }, [])

  useEffect(() => {
    attackerMarkerRef.current?.setLngLat(toLngLat(markerCoordinates.attacker))
    defenderMarkerRef.current?.setLngLat(toLngLat(markerCoordinates.defender))
    ;(attackerMarkerRef.current as (Marker & { setRotation?: (rotation: number) => Marker }) | null)
      ?.setRotation?.(markerCoordinates.headings.attacker)
    ;(defenderMarkerRef.current as (Marker & { setRotation?: (rotation: number) => Marker }) | null)
      ?.setRotation?.(markerCoordinates.headings.defender)
  }, [markerCoordinates])

  useEffect(() => {
    const map = mapRef.current as (MapLibreMap & {
      easeTo?: (options: Record<string, unknown>) => void
      jumpTo?: (options: Record<string, unknown>) => void
    }) | null
    if (!map || !isMapReady) return

    const currentCoordinates = latestCoordinatesRef.current
    const battleCenter = midpoint(currentCoordinates.attacker, currentCoordinates.defender)
    const center = cameraMode === 'orbit' ? battleCenter : currentCoordinates.attacker
    const fixedCameraReplayZoomBoost = getFixedCameraReplayZoomBoost(cameraIntent)
    const zoom = cameraMode === 'onboard'
      ? 17.1 + fixedCameraReplayZoomBoost
      : cameraMode === 'follow'
        ? 15.8 + fixedCameraReplayZoomBoost
        : getOrbitMapZoom(cameraIntent)
    const pitch = cameraMode === 'onboard' ? 67 : cameraMode === 'follow' ? 57 : cameraIntent.pitchDegrees
    const cinematicEase = (value: number) => 1 - (1 - value) ** 3
    const criticallyDampedEase = (value: number) => {
      const response = 1 - Math.exp(-8 * value) * (1 + 8 * value)
      const finalResponse = 1 - Math.exp(-8) * 9
      return Math.min(response / finalResponse, 1)
    }
    const offset: [number, number] = cameraMode === 'orbit'
      ? getOrbitCompositionOffset(cameraIntent)
      : [0, CLOSE_COMPOSITION_OFFSET_Y]
    const isInitialCameraApplication = !hasAppliedCameraRef.current
    const cameraModeChanged = lastCameraModeRef.current !== null
      && lastCameraModeRef.current !== cameraMode
    const options: EaseToOptions = {
      center: toLngLat(center),
      zoom,
      pitch,
      bearing: -54 + cameraIntent.bearingOffsetDegrees,
      offset,
      duration: isInitialCameraApplication || reducedMotion
        ? 0
        : cameraModeChanged
          ? USER_CAMERA_TRANSITION_MS
          : isPlaying
            ? 0
            : cameraIntent.transitionMs,
      essential: false,
      easing: cameraModeChanged ? criticallyDampedEase : cinematicEase,
      easeId: 'overtake-cinematic-camera',
    }

    if (isInitialCameraApplication || reducedMotion || (!cameraModeChanged && cameraIntent.transition === 'cut')) {
      map.jumpTo?.(options)
    }
    else map.easeTo?.(options)
    hasAppliedCameraRef.current = true
    lastCameraModeRef.current = cameraMode
  }, [cameraIntent, cameraMode, isMapReady, isPlaying, markerCoordinates, markerPresentation, reducedMotion])

  return (
    <div
      className={`circuit-map circuit-map--${phase} circuit-map--camera-${cameraMode}`}
      role="region"
      aria-label="Cinematic map of Baku City Circuit"
      data-progress={progress.toFixed(2)}
      data-duel-gap-meters={markerCoordinates.visualGapMeters.toFixed(2)}
      data-camera-zoom={cameraIntent.zoom.toFixed(4)}
      data-camera-pitch={cameraIntent.pitchDegrees.toFixed(2)}
      data-marker-size-px={markerPresentation.markerSizePx}
      data-marker-lane-shift-px={markerPresentation.laneShiftPx}
      style={markerPresentationStyle}
    >
      <div ref={containerRef} className="circuit-map__canvas" />
      <div className={`map-fallback ${isMapReady ? 'is-hidden' : ''}`} aria-hidden="true">
        <div className="map-fallback__terrain" />
        <svg viewBox="0 0 760 420" aria-hidden="true">
          <path className="map-fallback__track-shadow" d={FALLBACK_TRACK_PATH} />
          <path className="map-fallback__track" d={FALLBACK_TRACK_PATH} />
        </svg>
        <span className="car-map-marker car-map-marker--piastri map-fallback__car" style={{ backgroundImage: `url("${piastriCarSprite}")`, left: `${fallbackAttackerPosition.x / 7.6}%`, top: `${fallbackAttackerPosition.y / 4.2}%` }} />
        <span className="car-map-marker car-map-marker--leclerc map-fallback__car" style={{ backgroundImage: `url("${leclercCarSprite}")`, left: `${fallbackDefenderPosition.x / 7.6}%`, top: `${fallbackDefenderPosition.y / 4.2}%` }} />
      </div>

      <div className="map-location">
        <strong>Baku City Circuit</strong>
        <span>Baku · Azerbaijan</span>
      </div>
      <div className="cinematic-reconstruction-label">Cinematic reconstruction · telemetry synced</div>
      <div className="map-legend" aria-label="Map marker legend">
        <span><i className="map-legend__dot map-legend__dot--orange" />PIA · 81</span>
        <span><i className="map-legend__dot map-legend__dot--red" />LEC · 16</span>
      </div>
      <div className="map-attribution" aria-label="Map attribution">
        <a href="https://openfreemap.org/" target="_blank" rel="noopener noreferrer">OpenFreeMap</a>
        <span aria-hidden="true"> · </span>
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>
      </div>
    </div>
  )
}
