import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import rawReplayPack from '../../data-packs/2024-azerbaijan-piastri-leclerc-lap-20/replay-pack.json'
import { getBakuDistanceAlongRoute, getBakuRouteHeadingAtDistance } from '../data/circuits/baku'
import { validateReplayPack } from '../data/replayPack/replayPackLoader'
import { getCinematicDirectorState, getDuelMarkerPresentation } from '../domain/replay'
import { selectSynchronizedDriverMetrics } from '../domain/telemetry'
import type { NormalizedReplayDriver, SynchronizedComparison } from '../domain/telemetry'
import { TrackReplay } from './TrackReplay'

const maplibreCalls = vi.hoisted(() => ({
  layers: [] as Array<{ id: string, type?: string, paint?: Record<string, unknown> }>,
  mapOptions: [] as Array<{ style?: string, pitch?: number, bearing?: number, cooperativeGestures?: boolean }>,
  cameraTransitions: [] as Array<{ method: 'easeTo' | 'jumpTo', options: Record<string, unknown> }>,
  missingStyleImageResolvers: [] as Array<(id: string) => void>,
  styleImageLookups: [] as string[],
  addedImages: [] as Array<{ id: string, image: unknown }>,
  markerCoordinates: [] as Array<{ label: string, coordinate: [number, number] }>,
  markerRotations: [] as Array<{ label: string, rotation: number }>,
  markerOptions: [] as Array<{
    label: string
    offset?: readonly [number, number]
    rotationAlignment?: string
    pitchAlignment?: string
    subpixelPositioning?: boolean
  }>,
}))

vi.mock('maplibre-gl', () => {
  class MockMap {
    constructor(options: { style?: string, pitch?: number, bearing?: number, cooperativeGestures?: boolean }) {
      maplibreCalls.mapOptions.push(options)
    }

    addControl() {}
    addSource() {}
    addLayer(layer: { id: string, type?: string, paint?: Record<string, unknown> }) {
      maplibreCalls.layers.push(layer)
    }
    setMissingStyleImageResolver(resolver: (id: string) => void) {
      maplibreCalls.missingStyleImageResolvers.push(resolver)
    }
    hasImage(id: string) {
      maplibreCalls.styleImageLookups.push(id)
      return maplibreCalls.addedImages.some((image) => image.id === id)
    }
    addImage(id: string, image: unknown) {
      maplibreCalls.addedImages.push({ id, image })
    }
    fitBounds() {}
    easeTo(options: Record<string, unknown>) {
      maplibreCalls.cameraTransitions.push({ method: 'easeTo', options })
    }
    jumpTo(options: Record<string, unknown>) {
      maplibreCalls.cameraTransitions.push({ method: 'jumpTo', options })
    }
    remove() {}
    on(event: string, callback: () => void) {
      if (event === 'load') callback()
    }
  }

  class MockMarker {
    private readonly element: HTMLElement

    constructor(options: {
      element: HTMLElement
      offset?: readonly [number, number]
      rotationAlignment?: string
      pitchAlignment?: string
      subpixelPositioning?: boolean
    }) {
      this.element = options.element
      maplibreCalls.markerOptions.push({
        label: this.element.getAttribute('aria-label') ?? 'unlabelled marker',
        offset: options.offset,
        rotationAlignment: options.rotationAlignment,
        pitchAlignment: options.pitchAlignment,
        subpixelPositioning: options.subpixelPositioning,
      })
    }

    setLngLat(coordinate: [number, number]) {
      this.element.dataset.coordinate = coordinate.join(',')
      maplibreCalls.markerCoordinates.push({
        label: this.element.getAttribute('aria-label') ?? 'unlabelled marker',
        coordinate: [...coordinate],
      })
      return this
    }

    setRotation(rotation: number) {
      maplibreCalls.markerRotations.push({
        label: this.element.getAttribute('aria-label') ?? 'unlabelled marker',
        rotation,
      })
      return this
    }

    addTo() {
      document.querySelector('.circuit-map__canvas')?.append(this.element)
      return this
    }
  }

  return {
    Map: MockMap,
    Marker: MockMarker,
    NavigationControl: class {},
    AttributionControl: class {},
  }
})

beforeAll(() => {
  Object.defineProperty(window, 'WebGLRenderingContext', {
    configurable: true,
    value: class WebGLRenderingContext {},
  })
})

beforeEach(() => {
  maplibreCalls.layers = []
  maplibreCalls.mapOptions = []
  maplibreCalls.cameraTransitions = []
  maplibreCalls.missingStyleImageResolvers = []
  maplibreCalls.styleImageLookups = []
  maplibreCalls.addedImages = []
  maplibreCalls.markerCoordinates = []
  maplibreCalls.markerRotations = []
  maplibreCalls.markerOptions = []
})

const getRecordedTelemetry = (replayOffsetMs: number): SynchronizedComparison => {
  const replayResult = validateReplayPack(structuredClone(rawReplayPack))
  if (!replayResult.ok) throw new Error(replayResult.error.message)

  const drivers: readonly NormalizedReplayDriver[] = replayResult.data.drivers.map((driver) => ({
    number: driver.number,
    role: driver.role,
    name: driver.name,
    acronym: driver.acronym,
    tyre: driver.tyreAtEvent,
    telemetry: driver.telemetry,
    positions: driver.positions,
    intervals: driver.intervals,
  }))

  return selectSynchronizedDriverMetrics(drivers, replayOffsetMs)
}

const getMeterFill = (meter: HTMLElement) => {
  const fill = meter.querySelector<HTMLElement>('.telemetry-meter__fill')
  if (!fill) throw new Error('Expected telemetry meter fill')
  return fill
}

describe('TrackReplay', () => {
  it('identifies each driver while keeping repeated team marks decorative', () => {
    render(<TrackReplay isPlaying={false} progress={37} onTogglePlayback={vi.fn()} />)

    const matchup = screen.getByRole('heading', { name: 'Piastri #81 vs Leclerc #16' })
    expect(within(matchup).queryAllByRole('img')).toHaveLength(0)
    expect(matchup.querySelector('.team-logo--mclaren')).toHaveAttribute(
      'src',
      expect.stringContaining('McLaren%20Speedmark.svg'),
    )
    expect(matchup.querySelector('.team-logo--ferrari')).toHaveAttribute(
      'src',
      expect.stringContaining('Ferrari%20wordmark%20vector%20HQ.svg'),
    )
  })

  it('presents Baku as a geographic circuit map', () => {
    render(<TrackReplay isPlaying={false} progress={37} onTogglePlayback={vi.fn()} />)

    expect(screen.getByRole('region', { name: 'Cinematic map of Baku City Circuit' })).toBeVisible()
    expect(screen.getByText('Baku City Circuit')).toBeVisible()
    expect(screen.getByText('Baku · Azerbaijan')).toBeVisible()
  })

  it('keeps OpenFreeMap and OpenStreetMap attribution visible in both map and fallback modes', () => {
    const assertVisibleAttribution = (region: HTMLElement) => {
      expect(within(region).getByRole('link', { name: 'OpenFreeMap' })).toBeVisible()
      expect(within(region).getByRole('link', { name: /OpenStreetMap contributors/i })).toBeVisible()
    }

    const liveMap = render(<TrackReplay isPlaying={false} progress={37} onTogglePlayback={vi.fn()} />)
    assertVisibleAttribution(screen.getByRole('region', { name: 'Cinematic map of Baku City Circuit' }))
    liveMap.unmount()

    const webGlDescriptor = Object.getOwnPropertyDescriptor(window, 'WebGLRenderingContext')
    const webGl2Descriptor = Object.getOwnPropertyDescriptor(window, 'WebGL2RenderingContext')
    Object.defineProperty(window, 'WebGLRenderingContext', { configurable: true, value: undefined })
    Object.defineProperty(window, 'WebGL2RenderingContext', { configurable: true, value: undefined })

    try {
      render(<TrackReplay isPlaying={false} progress={37} onTogglePlayback={vi.fn()} />)
      assertVisibleAttribution(screen.getByRole('region', { name: 'Cinematic map of Baku City Circuit' }))
    } finally {
      if (webGlDescriptor) Object.defineProperty(window, 'WebGLRenderingContext', webGlDescriptor)
      else Reflect.deleteProperty(window, 'WebGLRenderingContext')
      if (webGl2Descriptor) Object.defineProperty(window, 'WebGL2RenderingContext', webGl2Descriptor)
      else Reflect.deleteProperty(window, 'WebGL2RenderingContext')
    }
  })

  it('configures the OpenFreeMap dark vector basemap with 3D building context', () => {
    render(<TrackReplay isPlaying={false} progress={37} onTogglePlayback={vi.fn()} />)

    const mapOptions = maplibreCalls.mapOptions[0]
    expect(mapOptions.cooperativeGestures).toBe(true)
    expect(mapOptions.pitch).toBeGreaterThanOrEqual(30)
    expect(mapOptions.style).toContain('tiles.openfreemap.org/styles/dark')
    expect(maplibreCalls.layers.some(({ type }) => type === 'fill-extrusion')).toBe(true)
    expect(maplibreCalls.layers.map((layer) => layer.id)).toEqual(expect.arrayContaining([
      'circuit-shadow',
      'circuit-road-bed',
      'circuit-surface',
      'piastri-racing-line',
      'leclerc-racing-line',
      'turn-one-braking-zone',
      'circuit-apex-glow',
    ]))
  })

  it('registers a missing-style-image resolver for OpenFreeMap sprite references', () => {
    render(<TrackReplay isPlaying={false} progress={37} onTogglePlayback={vi.fn()} />)

    expect(maplibreCalls.missingStyleImageResolvers).toHaveLength(1)
    const resolveMissingStyleImage = maplibreCalls.missingStyleImageResolvers[0]
    resolveMissingStyleImage('wood-pattern')
    resolveMissingStyleImage('wood-pattern')

    expect(maplibreCalls.styleImageLookups).toEqual(['wood-pattern', 'wood-pattern'])
    expect(maplibreCalls.addedImages).toEqual([
      expect.objectContaining({
        id: 'wood-pattern',
        image: expect.objectContaining({ width: 1, height: 1, data: expect.any(Uint8Array) }),
      }),
    ])
  })

  it('identifies both moving map-aligned 2D F1 car sprites', () => {
    const { rerender } = render(<TrackReplay isPlaying={false} progress={37} onTogglePlayback={vi.fn()} />)

    const attacker = screen.getByLabelText('Oscar Piastri, Car 81, attacker')
    const initialCoordinate = attacker.dataset.coordinate
    expect(attacker).toBeVisible()
    expect(attacker.querySelector('img')).toBeVisible()
    const defender = screen.getByLabelText('Charles Leclerc, Car 16, defender')
    expect(defender).toBeVisible()
    expect(defender.querySelector('img')).toBeVisible()
    for (const car of [attacker, defender]) {
      expect(car.style.position).toBe('absolute')
      expect(car.style.top).toBe('0px')
      expect(car.style.left).toBe('0px')
    }
    expect(maplibreCalls.markerOptions.filter(({ label }) => (
      label === 'Oscar Piastri, Car 81, attacker' || label === 'Charles Leclerc, Car 16, defender'
    ))).toEqual([
      expect.objectContaining({ rotationAlignment: 'map', pitchAlignment: 'viewport', subpixelPositioning: true }),
      expect.objectContaining({ rotationAlignment: 'map', pitchAlignment: 'viewport', subpixelPositioning: true }),
    ])
    for (const label of ['Oscar Piastri, Car 81, attacker', 'Charles Leclerc, Car 16, defender']) {
      const rotations = maplibreCalls.markerRotations.filter((rotation) => rotation.label === label)
      const coordinate = maplibreCalls.markerCoordinates
        .filter((marker) => marker.label === label)
        .at(-1)?.coordinate
      expect(rotations).toEqual(expect.arrayContaining([
        expect.objectContaining({ rotation: expect.any(Number) }),
      ]))
      expect(coordinate).toBeDefined()
      const routeDistance = getBakuDistanceAlongRoute(coordinate!).distanceMeters
      expect(rotations.at(-1)?.rotation).toBeCloseTo(
        getBakuRouteHeadingAtDistance(routeDistance).bearingDegrees,
        6,
      )
    }

    rerender(<TrackReplay isPlaying progress={50} onTogglePlayback={vi.fn()} />)
    expect(attacker.dataset.coordinate).not.toBe(initialCoordinate)
  })

  it('keeps playback accessible', async () => {
    const onTogglePlayback = vi.fn()
    const user = userEvent.setup()
    render(<TrackReplay isPlaying={false} progress={37} onTogglePlayback={onTogglePlayback} />)

    await user.click(screen.getByRole('button', { name: 'Play track replay' }))

    expect(onTogglePlayback).toHaveBeenCalledOnce()
    expect(screen.getByText(/Paused · Braking/i)).toBeVisible()
  })

  it('offers orbit, follow, and onboard camera modes', async () => {
    const user = userEvent.setup()
    render(<TrackReplay isPlaying={false} progress={37} onTogglePlayback={vi.fn()} />)

    const cameraModes = screen.getByRole('group', { name: 'Replay camera' })
    expect(cameraModes).toHaveAttribute('data-camera-mode', 'orbit')
    expect(screen.getByTestId('camera-selection')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Orbit camera' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'Follow Piastri camera' }))
    expect(cameraModes).toHaveAttribute('data-camera-mode', 'follow')
    expect(screen.getByRole('button', { name: 'Follow Piastri camera' })).toHaveAttribute('aria-pressed', 'true')
    expect(maplibreCalls.cameraTransitions.at(-1)).toMatchObject({
      method: 'easeTo',
      options: { duration: 400, easing: expect.any(Function) },
    })
    await user.click(screen.getByRole('button', { name: 'Onboard Piastri camera' }))
    expect(cameraModes).toHaveAttribute('data-camera-mode', 'onboard')
    expect(screen.getByRole('button', { name: 'Onboard Piastri camera' })).toHaveAttribute('aria-pressed', 'true')
    expect(maplibreCalls.cameraTransitions.at(-1)).toMatchObject({
      method: 'easeTo',
      options: { duration: 400, easing: expect.any(Function) },
    })
  })

  it('exposes the recorded moment as a continuously seekable filled timeline', () => {
    render(
      <TrackReplay
        isPlaying={false}
        progress={37}
        playheadMs={14_800}
        durationMs={40_000}
        onTogglePlayback={vi.fn()}
      />,
    )

    const slider = screen.getByRole('slider', { name: 'Replay progress' })
    expect(slider).toHaveAttribute('step', '1')
    expect(slider.style.getPropertyValue('--replay-progress')).toBe('37%')
  })

  it('shows the synchronized evidence without inventing a later braking claim', () => {
    render(<TrackReplay isPlaying progress={42} onTogglePlayback={vi.fn()} />)

    expect(screen.getByText('341')).toBeVisible()
    expect(screen.getByText('322')).toBeVisible()
    expect(screen.getByText(/same first brake sample/i)).toBeVisible()
    expect(screen.queryByText(/12m later/i)).not.toBeInTheDocument()
  })

  it('keeps telemetry containers mounted while the cinematic values advance', () => {
    const braking = getCinematicDirectorState(14_215)
    const { rerender } = render(
      <TrackReplay
        isPlaying
        progress={(14_215 / 40_000) * 100}
        playheadMs={14_215}
        phase={braking.phase}
        cameraIntent={braking.camera}
        onTogglePlayback={vi.fn()}
      />,
    )
    const liveTile = screen.getByLabelText('Synchronized telemetry')
    const approachTile = screen.getByLabelText('Verified approach evidence')

    const laterBraking = getCinematicDirectorState(14_400)
    rerender(
      <TrackReplay
        isPlaying
        progress={(14_400 / 40_000) * 100}
        playheadMs={14_400}
        phase={laterBraking.phase}
        cameraIntent={laterBraking.camera}
        onTogglePlayback={vi.fn()}
      />,
    )

    expect(screen.getByLabelText('Synchronized telemetry')).toBe(liveTile)
    expect(screen.getByLabelText('Verified approach evidence')).toBe(approachTile)
  })

  it('paces live speed changes at a calm visual cadence', async () => {
    vi.useFakeTimers()

    try {
      const initialTelemetry = getRecordedTelemetry(14_215)
      const initialSpeed = initialTelemetry.attacker.metrics.speedKph.value
      if (initialSpeed === null) throw new Error('Expected recorded attacker speed')

      const nextSpeed = initialSpeed - 20
      const nextTelemetry: SynchronizedComparison = {
        ...initialTelemetry,
        attacker: {
          ...initialTelemetry.attacker,
          metrics: {
            ...initialTelemetry.attacker.metrics,
            speedKph: {
              ...initialTelemetry.attacker.metrics.speedKph,
              value: nextSpeed,
            },
          },
        },
      }
      const { rerender } = render(
        <TrackReplay
          isPlaying
          progress={(14_215 / 40_000) * 100}
          playheadMs={14_215}
          telemetry={initialTelemetry}
          onTogglePlayback={vi.fn()}
        />,
      )
      const attackerMetric = () => screen.getByLabelText('Synchronized telemetry')
        .querySelector<HTMLElement>('.telemetry-live > div:first-child .metric-value__number')

      expect(attackerMetric()).toHaveTextContent(String(Math.round(initialSpeed)))

      rerender(
        <TrackReplay
          isPlaying
          progress={(14_455 / 40_000) * 100}
          playheadMs={14_455}
          telemetry={nextTelemetry}
          onTogglePlayback={vi.fn()}
        />,
      )

      await act(async () => vi.advanceTimersByTimeAsync(239))
      expect(attackerMetric()).toHaveTextContent(String(Math.round(initialSpeed)))

      await act(async () => vi.advanceTimersByTimeAsync(1))
      expect(attackerMetric()).toHaveTextContent(String(Math.round(nextSpeed)))
    } finally {
      vi.useRealTimers()
    }
  })

  it('renders synchronized throttle, brake, and DRS evidence for both drivers', () => {
    const playheadMs = 13_735
    const telemetry = getRecordedTelemetry(playheadMs)

    render(
      <TrackReplay
        isPlaying={false}
        progress={(playheadMs / 40_000) * 100}
        playheadMs={playheadMs}
        telemetry={telemetry}
        onTogglePlayback={vi.fn()}
      />,
    )

    const piastriThrottle = screen.getByRole('meter', { name: 'PIA throttle' })
    const piastriBrake = screen.getByRole('meter', { name: 'PIA brake' })
    const leclercThrottle = screen.getByRole('meter', { name: 'LEC throttle' })
    const leclercBrake = screen.getByRole('meter', { name: 'LEC brake' })

    expect(piastriThrottle).toHaveAttribute('aria-valuenow', '100')
    expect(piastriBrake).toHaveAttribute('aria-valuenow', '0')
    expect(leclercThrottle).toHaveAttribute('aria-valuenow', '100')
    expect(leclercBrake).toHaveAttribute('aria-valuenow', '0')
    expect(getMeterFill(piastriThrottle)).toHaveStyle({ width: '100%' })
    expect(getMeterFill(piastriBrake)).toHaveStyle({ width: '0%' })
    expect(screen.getByLabelText('PIA DRS state: active')).toHaveTextContent('DRS active')
    expect(screen.getByLabelText('LEC DRS state: off')).toHaveTextContent('DRS off')
  })

  it('clamps telemetry meter values before publishing accessible values or fill widths', () => {
    const recordedTelemetry = getRecordedTelemetry(13_735)
    const telemetry: SynchronizedComparison = {
      ...recordedTelemetry,
      attacker: {
        ...recordedTelemetry.attacker,
        metrics: {
          ...recordedTelemetry.attacker.metrics,
          throttlePercent: {
            ...recordedTelemetry.attacker.metrics.throttlePercent,
            value: 140,
          },
          brakePercent: {
            ...recordedTelemetry.attacker.metrics.brakePercent,
            value: -20,
          },
        },
      },
    }

    render(
      <TrackReplay
        isPlaying={false}
        progress={(13_735 / 40_000) * 100}
        playheadMs={13_735}
        telemetry={telemetry}
        onTogglePlayback={vi.fn()}
      />,
    )

    const throttle = screen.getByRole('meter', { name: 'PIA throttle' })
    const brake = screen.getByRole('meter', { name: 'PIA brake' })
    expect(throttle).toHaveAttribute('aria-valuenow', '100')
    expect(brake).toHaveAttribute('aria-valuenow', '0')
    expect(getMeterFill(throttle)).toHaveStyle({ width: '100%' })
    expect(getMeterFill(brake)).toHaveStyle({ width: '0%' })
  })

  it('labels missing controls as unavailable and keeps unknown DRS evidence explicit', () => {
    const recordedTelemetry = getRecordedTelemetry(13_735)
    const telemetry: SynchronizedComparison = {
      ...recordedTelemetry,
      attacker: {
        ...recordedTelemetry.attacker,
        metrics: {
          ...recordedTelemetry.attacker.metrics,
          throttlePercent: {
            value: null,
            availability: 'unavailable',
            sampleKind: 'missing',
            sourceOffsetsMs: [],
          },
          brakePercent: {
            value: null,
            availability: 'unavailable',
            sampleKind: 'missing',
            sourceOffsetsMs: [],
          },
          drs: {
            value: null,
            availability: 'unavailable',
            sampleKind: 'missing',
            sourceOffsetsMs: [],
          },
        },
      },
    }

    render(
      <TrackReplay
        isPlaying={false}
        progress={(13_735 / 40_000) * 100}
        playheadMs={13_735}
        telemetry={telemetry}
        onTogglePlayback={vi.fn()}
      />,
    )

    expect(screen.getByLabelText('PIA throttle unavailable')).toHaveTextContent('—')
    expect(screen.getByLabelText('PIA brake unavailable')).toHaveTextContent('—')
    expect(screen.queryByRole('meter', { name: 'PIA throttle' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('PIA DRS state: unknown')).toHaveTextContent('DRS unknown')
  })

  it('keeps every cinematic beat on the live MapLibre circuit with continuous road-snapped cars', () => {
    const checkpoints = [0, 12_000, 14_215, 16_619, 18_000, 23_000] as const
    const initialDirector = getCinematicDirectorState(checkpoints[0])
    const { rerender } = render(
      <TrackReplay
        isPlaying={false}
        progress={0}
        playheadMs={checkpoints[0]}
        phase={initialDirector.phase}
        cameraIntent={initialDirector.camera}
        onTogglePlayback={vi.fn()}
      />,
    )

    for (const playheadMs of checkpoints.slice(1)) {
      const director = getCinematicDirectorState(playheadMs)
      rerender(
        <TrackReplay
          isPlaying={false}
          progress={(playheadMs / 40_000) * 100}
          playheadMs={playheadMs}
          phase={director.phase}
          cameraIntent={director.camera}
          onTogglePlayback={vi.fn()}
        />,
      )
      expect(screen.getByRole('region', { name: 'Cinematic map of Baku City Circuit' }))
        .toHaveClass(`circuit-map--${director.phase}`)
      const circuitMap = screen.getByRole('region', { name: 'Cinematic map of Baku City Circuit' })
      const presentation = getDuelMarkerPresentation(director.phase)
      expect(Math.abs(Number(circuitMap.dataset.duelGapMeters))).toBeLessThanOrEqual(22)
      expect(circuitMap.dataset.markerSizePx).toBe(String(presentation.markerSizePx))
      expect(circuitMap.dataset.markerLaneShiftPx).toBe(String(presentation.laneShiftPx))
      expect(circuitMap.style.getPropertyValue('--duel-car-marker-size'))
        .toBe(`${presentation.markerSizePx}px`)
      expect(circuitMap.style.getPropertyValue('--duel-car-lane-shift'))
        .toBe(`${presentation.laneShiftPx}px`)
    }

    const driverLabels = [
      'Oscar Piastri, Car 81, attacker',
      'Charles Leclerc, Car 16, defender',
    ] as const
    for (const label of driverLabels) {
      const positions = maplibreCalls.markerCoordinates
        .filter((marker) => marker.label === label)
        .map(({ coordinate }) => coordinate)

      expect(new Set(positions.map((coordinate) => coordinate.join(','))).size).toBeGreaterThan(3)
      for (const coordinate of positions) {
        expect(getBakuDistanceAlongRoute(coordinate).crossTrackMeters).toBeLessThan(0.01)
      }
    }

    const cinematicTransitions = maplibreCalls.cameraTransitions
    expect(cinematicTransitions.at(0)).toMatchObject({
      method: 'jumpTo',
      options: { duration: 0 },
    })
    expect(cinematicTransitions.filter(({ method }) => method === 'easeTo')).toHaveLength(checkpoints.length - 1)
    for (const transition of cinematicTransitions) {
      expect(transition.options).toMatchObject({
        center: expect.any(Array),
        zoom: expect.any(Number),
        pitch: expect.any(Number),
        bearing: expect.any(Number),
      })
    }
    expect(new Set(cinematicTransitions.map(({ options }) => options.zoom))).toHaveLength(checkpoints.length)
    expect(cinematicTransitions.at(-1)).toMatchObject({
      method: 'easeTo',
      options: { duration: getCinematicDirectorState(23_000).camera.transitionMs },
    })
    expect(maplibreCalls.markerOptions).toContainEqual(expect.objectContaining({
      label: 'Turn 1 pass location',
      offset: [114, -78],
    }))

    const transitionCountBeforeTelemetryTick = maplibreCalls.cameraTransitions.length
    const returnToWide = getCinematicDirectorState(23_050)
    rerender(
      <TrackReplay
        isPlaying={false}
        progress={(23_050 / 40_000) * 100}
        playheadMs={23_050}
        phase={returnToWide.phase}
        cameraIntent={returnToWide.camera}
        onTogglePlayback={vi.fn()}
      />,
    )
    expect(maplibreCalls.cameraTransitions).toHaveLength(transitionCountBeforeTelemetryTick + 1)
    expect(maplibreCalls.cameraTransitions.at(-1)?.options).toMatchObject({
      center: expect.any(Array),
      easing: expect.any(Function),
    })
  })

  it('publishes smoothly changing precomputed camera frames during live playback', () => {
    const firstFrame = getCinematicDirectorState(14_500)
    const { rerender } = render(
      <TrackReplay
        isPlaying
        progress={(14_500 / 40_000) * 100}
        playheadMs={14_500}
        phase={firstFrame.phase}
        cameraIntent={firstFrame.camera}
        onTogglePlayback={vi.fn()}
      />,
    )
    const map = screen.getByRole('region', { name: 'Cinematic map of Baku City Circuit' })
    const initialZoom = Number(map.dataset.cameraZoom)
    const firstTransition = maplibreCalls.cameraTransitions.at(-1)
    const transitionCountBeforeNextFrame = maplibreCalls.cameraTransitions.length
    const initialCenter = firstTransition?.options.center as number[]

    const nextFrame = getCinematicDirectorState(14_516)
    rerender(
      <TrackReplay
        isPlaying
        progress={(14_516 / 40_000) * 100}
        playheadMs={14_516}
        phase={nextFrame.phase}
        cameraIntent={nextFrame.camera}
        onTogglePlayback={vi.fn()}
      />,
    )
    const nextZoom = Number(map.dataset.cameraZoom)
    const nextTransition = maplibreCalls.cameraTransitions.at(-1)
    const nextCenter = nextTransition?.options.center as number[]

    expect(firstTransition).toMatchObject({
      method: 'jumpTo',
      options: { duration: 0, offset: expect.any(Array) },
    })
    expect(nextTransition).toMatchObject({
      method: 'easeTo',
      options: { duration: 0, offset: expect.any(Array) },
    })
    expect(nextZoom).toBeGreaterThan(initialZoom)
    expect(nextZoom - initialZoom).toBeLessThan(0.01)
    expect(maplibreCalls.cameraTransitions).toHaveLength(transitionCountBeforeNextFrame + 1)
    expect(Math.hypot(
      nextCenter[0] - initialCenter[0],
      nextCenter[1] - initialCenter[1],
    )).toBeGreaterThan(0)
    expect(Math.hypot(
      nextCenter[0] - initialCenter[0],
      nextCenter[1] - initialCenter[1],
    )).toBeLessThan(0.001)
  })

  it('keeps the live MapLibre lens and screen composition continuous when framing labels change', () => {
    for (const boundaryMs of [10_000, 23_000]) {
      const beforeBoundary = getCinematicDirectorState(boundaryMs - 0.001)
      const atBoundary = getCinematicDirectorState(boundaryMs)
      const { rerender, unmount } = render(
        <TrackReplay
          isPlaying
          progress={((boundaryMs - 0.001) / 40_000) * 100}
          playheadMs={boundaryMs - 0.001}
          phase={beforeBoundary.phase}
          cameraIntent={beforeBoundary.camera}
          onTogglePlayback={vi.fn()}
        />,
      )
      const beforeOptions = maplibreCalls.cameraTransitions.at(-1)?.options

      rerender(
        <TrackReplay
          isPlaying
          progress={(boundaryMs / 40_000) * 100}
          playheadMs={boundaryMs}
          phase={atBoundary.phase}
          cameraIntent={atBoundary.camera}
          onTogglePlayback={vi.fn()}
        />,
      )
      const atOptions = maplibreCalls.cameraTransitions.at(-1)?.options

      expect(beforeOptions).toBeDefined()
      expect(atOptions).toBeDefined()
      expect(Math.abs(Number(atOptions?.zoom) - Number(beforeOptions?.zoom))).toBeLessThan(0.01)
      expect(Math.abs(
        Number((atOptions?.offset as number[])[1])
          - Number((beforeOptions?.offset as number[])[1]),
      )).toBeLessThan(1)

      unmount()
    }
  })

  it('keeps orbit-wide shots centered on the active duel for narrow mobile viewports', () => {
    const approach = getCinematicDirectorState(0)
    const { rerender } = render(
      <TrackReplay
        isPlaying={false}
        progress={0}
        playheadMs={0}
        phase={approach.phase}
        cameraIntent={approach.camera}
        onTogglePlayback={vi.fn()}
      />,
    )

    const expectWideCameraToCenterTheDuel = () => {
      const latestCoordinate = (label: string) => maplibreCalls.markerCoordinates
        .filter((marker) => marker.label === label)
        .at(-1)?.coordinate
      const attacker = latestCoordinate('Oscar Piastri, Car 81, attacker')
      const defender = latestCoordinate('Charles Leclerc, Car 16, defender')

      expect(attacker).toBeDefined()
      expect(defender).toBeDefined()
      expect(maplibreCalls.cameraTransitions.at(-1)?.options.center).toEqual([
        (attacker![0] + defender![0]) / 2,
        (attacker![1] + defender![1]) / 2,
      ])
    }

    expectWideCameraToCenterTheDuel()

    const returnWide = getCinematicDirectorState(23_000)
    rerender(
      <TrackReplay
        isPlaying={false}
        progress={(23_000 / 40_000) * 100}
        playheadMs={23_000}
        phase={returnWide.phase}
        cameraIntent={returnWide.camera}
        onTogglePlayback={vi.fn()}
      />,
    )

    expectWideCameraToCenterTheDuel()
  })

  it('never renders the static cinematic overlay while retaining both live car sprites', () => {
    const director = getCinematicDirectorState(14_215)
    render(
      <TrackReplay
        isPlaying={false}
        progress={(14_215 / 40_000) * 100}
        playheadMs={14_215}
        phase={director.phase}
        cameraIntent={director.camera}
        onTogglePlayback={vi.fn()}
      />,
    )

    expect(document.querySelector('.cinematic-spotlight')).not.toBeInTheDocument()
    expect(document.querySelector('.circuit-map img[src*="baku-turn-one-cinematic"]')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Oscar Piastri, Car 81, attacker').querySelector('img')).toBeVisible()
    expect(screen.getByLabelText('Charles Leclerc, Car 16, defender').querySelector('img')).toBeVisible()
  })

  it('uses an instantaneous but synchronized camera update for reduced motion', () => {
    const director = getCinematicDirectorState(14_215, { reducedMotion: true })
    render(
      <TrackReplay
        isPlaying={false}
        progress={(14_215 / 40_000) * 100}
        playheadMs={14_215}
        phase={director.phase}
        cameraIntent={director.camera}
        reducedMotion
        onTogglePlayback={vi.fn()}
      />,
    )

    expect(maplibreCalls.cameraTransitions.at(-1)).toMatchObject({
      method: 'jumpTo',
      options: { duration: 0 },
    })
    expect(screen.getByLabelText('Oscar Piastri, Car 81, attacker')).toBeVisible()
    expect(screen.getByLabelText('Charles Leclerc, Car 16, defender')).toBeVisible()
  })
})
