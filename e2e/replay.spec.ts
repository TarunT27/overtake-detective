import { expect, test, type Locator, type Page } from '@playwright/test'

test.setTimeout(90_000)

const NATIVE_READ_PIXELS_WARNING = /^\[\.WebGL-[^\]]+\]GL Driver Message\b.*GPU stall due to ReadPixels(?: \(this message will no longer repeat\))?$/

const checkpoints = [
  {
    controlName: 'Jump to braking',
    timestamp: '14.215s',
    caption: 'Paused · Braking',
    phaseClass: 'circuit-map--braking',
  },
  {
    controlName: 'Jump to pass',
    timestamp: '16.619s',
    caption: 'Paused · Apex · position change',
    phaseClass: 'circuit-map--apex',
  },
  {
    controlName: 'Jump to exit',
    timestamp: '18.000s',
    caption: 'Paused · Exit',
    phaseClass: 'circuit-map--exit',
  },
] as const

function captureRelevantRuntimeMessages(page: Page) {
  let messages: readonly string[] = []

  page.on('console', (message) => {
    if (!['error', 'warning', 'warn'].includes(message.type())) return

    const messageText = message.text()
    const isNativeReadPixelsWarning = ['warning', 'warn'].includes(message.type())
      && NATIVE_READ_PIXELS_WARNING.test(messageText)
    if (isNativeReadPixelsWarning) return

    messages = [...messages, `${message.type()}: ${messageText}`]
  })
  page.on('pageerror', (error) => {
    messages = [...messages, `pageerror: ${error.message}`]
  })

  return () => messages
}

function getReplaySurface(page: Page) {
  const map = page.getByRole('region', { name: 'Cinematic map of Baku City Circuit' })
  return {
    map,
    canvas: map.locator('.maplibregl-canvas'),
    attacker: page.getByLabel('Oscar Piastri, Car 81, attacker').filter({ visible: true }),
    defender: page.getByLabel('Charles Leclerc, Car 16, defender').filter({ visible: true }),
    time: page.locator('.playback time').first(),
    caption: page.locator('.replay-caption'),
  } as const
}

async function expectLiveCarSprite(marker: Locator, expectedAsset: RegExp) {
  const sprite = marker.locator('img')
  await expect(marker).toBeVisible()
  await expect(sprite).toHaveCount(1)
  await expect(sprite).toBeVisible()
  await expect(sprite).toHaveAttribute('src', expectedAsset)
  expect(await sprite.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
}

async function expectCarsInsideMap(page: Page) {
  const { attacker, defender } = getReplaySurface(page)
  await expectLiveCarSprite(attacker, /f1-car-papaya-256\.png/)
  await expectLiveCarSprite(defender, /f1-car-red-256\.png/)

  const geometry = await page.evaluate(() => {
    const canvas = document.querySelector('.maplibregl-canvas')?.getBoundingClientRect()
    const carElements = [...document.querySelectorAll<HTMLElement>('.maplibregl-marker.car-map-marker')]
    const cars = carElements.map((element) => element.getBoundingClientRect())
    const isInside = (car: DOMRect) => Boolean(canvas
      && car.left >= canvas.left
      && car.right <= canvas.right
      && car.top >= canvas.top
      && car.bottom <= canvas.bottom)

    return {
      carCount: cars.length,
      carsInsideCanvas: cars.every(isInside),
      carsAnchoredOutsideDocumentFlow: carElements.every((element) => (
        getComputedStyle(element).position === 'absolute'
        && element.offsetTop === 0
        && element.offsetLeft === 0
      )),
      hasCanvas: Boolean(canvas),
      passMarkerVisible: Boolean(document.querySelector('.map-pass-marker')?.getBoundingClientRect().width),
    }
  })

  expect(geometry).toEqual({
    carCount: 2,
    carsInsideCanvas: true,
    carsAnchoredOutsideDocumentFlow: true,
    hasCanvas: true,
    passMarkerVisible: true,
  })
}

type MarkerTransforms = readonly [attacker: string, defender: string]

async function getMarkerTransforms(attacker: Locator, defender: Locator): Promise<MarkerTransforms> {
  return Promise.all([
    attacker.evaluate((element: HTMLElement) => element.style.transform),
    defender.evaluate((element: HTMLElement) => element.style.transform),
  ])
}

async function waitForStableMarkerTransforms(
  attacker: Locator,
  defender: Locator,
  beforeZoom: MarkerTransforms,
): Promise<MarkerTransforms> {
  let previousSample = beforeZoom

  await expect.poll(async () => {
    const currentSample = await getMarkerTransforms(attacker, defender)
    const bothMovedAndSettled = currentSample.every((transform, index) => (
      transform !== beforeZoom[index] && transform === previousSample[index]
    ))
    previousSample = currentSample
    return bothMovedAndSettled
  }).toBe(true)

  return previousSample
}

async function expectContinuousLiveMap(map: Locator) {
  await expect(map.locator('.cinematic-spotlight')).toHaveCount(0)
  await expect(map.locator('img[src*="baku-turn-one-cinematic"]')).toHaveCount(0)
  await expect(map.locator('.map-fallback')).toHaveClass(/\bis-hidden\b/, { timeout: 15_000 })
  await expect(map.locator('.maplibregl-canvas')).toBeVisible()
}

async function distanceFromMapCenter(map: Locator, marker: Locator) {
  const mapBox = await map.boundingBox()
  const markerBox = await marker.boundingBox()
  expect(mapBox).not.toBeNull()
  expect(markerBox).not.toBeNull()

  const mapCenterX = mapBox!.x + mapBox!.width / 2
  const mapCenterY = mapBox!.y + mapBox!.height / 2
  const markerCenterX = markerBox!.x + markerBox!.width / 2
  const markerCenterY = markerBox!.y + markerBox!.height / 2
  return {
    distance: Math.hypot(markerCenterX - mapCenterX, markerCenterY - mapCenterY),
    shortestMapDimension: Math.min(mapBox!.width, mapBox!.height),
  }
}

async function distanceBetweenMarkers(first: Locator, second: Locator) {
  const firstBox = await first.boundingBox()
  const secondBox = await second.boundingBox()
  expect(firstBox).not.toBeNull()
  expect(secondBox).not.toBeNull()

  const firstCenterX = firstBox!.x + firstBox!.width / 2
  const firstCenterY = firstBox!.y + firstBox!.height / 2
  const secondCenterX = secondBox!.x + secondBox!.width / 2
  const secondCenterY = secondBox!.y + secondBox!.height / 2
  return Math.hypot(firstCenterX - secondCenterX, firstCenterY - secondCenterY)
}

async function expectLargeClearDuel(page: Page) {
  const { map, attacker, defender } = getReplaySurface(page)
  const geometry = await page.evaluate(() => {
    const boxes = [...document.querySelectorAll('.maplibregl-marker.car-map-marker')]
      .map((element) => element.getBoundingClientRect())
    const pass = document.querySelector('.map-pass-marker')?.getBoundingClientRect()
    const overlaps = (first: DOMRect, second: DOMRect) => !(
      first.right <= second.left
      || first.left >= second.right
      || first.bottom <= second.top
      || first.top >= second.bottom
    )

    return {
      longAxes: boxes.map((box) => Math.max(box.width, box.height)),
      passOverlapsCar: Boolean(pass && boxes.some((box) => overlaps(pass, box))),
    }
  })

  expect(geometry.longAxes).toHaveLength(2)
  expect(Math.min(...geometry.longAxes)).toBeGreaterThanOrEqual(58)
  expect(geometry.passOverlapsCar).toBe(false)
  await expect(map).toHaveAttribute('data-duel-gap-meters', /-?\d+(?:\.\d+)?/)
  expect(Math.abs(Number(await map.getAttribute('data-duel-gap-meters')))).toBeLessThanOrEqual(22)
  await expect(attacker).toBeVisible()
  await expect(defender).toBeVisible()
}

async function exerciseEveryReplayMoment(page: Page) {
  const runtimeMessages = captureRelevantRuntimeMessages(page)
  await page.goto('/')

  await expect(page.getByRole('heading', { name: 'Lap 20 — Turn 1' })).toBeVisible()
  await expect(page.getByText('40-second recorded moment', { exact: true })).toBeVisible()
  await expect(page.getByText('Not a full-race replay', { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'OpenFreeMap' })).toBeVisible()
  const { map, canvas, attacker, defender, time, caption } = getReplaySurface(page)
  await expectContinuousLiveMap(map)
  await expectCarsInsideMap(page)

  await page.getByRole('button', { name: 'Jump to approach' }).click()
  await expect(time).toHaveText('0.000s')
  await expect(caption).toHaveText('Paused · Wide tracking')
  await expect(map).toHaveClass(/circuit-map--wide-tracking/)
  const openingCanvas = await canvas.screenshot()

  let closeFramingDistance: number | undefined
  let closeMarkerSeparation: number | undefined
  let closeCanvas: Buffer | undefined
  let priorAttackerPosition = await attacker.getAttribute('style')
  let priorDefenderPosition = await defender.getAttribute('style')
  for (const checkpoint of checkpoints) {
    await page.getByRole('button', { name: checkpoint.controlName }).click()

    await expect(time).toHaveText(checkpoint.timestamp)
    await expect(caption).toHaveText(checkpoint.caption)
    await expect(map).toHaveClass(new RegExp(checkpoint.phaseClass))
    await expectContinuousLiveMap(map)
    await expectCarsInsideMap(page)

    const attackerPosition = await attacker.getAttribute('style')
    const defenderPosition = await defender.getAttribute('style')
    expect(attackerPosition).not.toBe(priorAttackerPosition)
    expect(defenderPosition).not.toBe(priorDefenderPosition)
    priorAttackerPosition = attackerPosition
    priorDefenderPosition = defenderPosition

    if (checkpoint.timestamp === '14.215s') {
      await expect.poll(async () => {
        const framing = await distanceFromMapCenter(map, attacker)
        return framing.distance / framing.shortestMapDimension
      }, { timeout: 6_000 }).toBeLessThan(0.18)
      closeFramingDistance = (await distanceFromMapCenter(map, attacker)).distance
      closeMarkerSeparation = await distanceBetweenMarkers(attacker, defender)
      closeCanvas = await canvas.screenshot()
      const telemetry = page.locator('[aria-label="Synchronized telemetry"]')
      await expect(telemetry).toContainText('337')
      await expect(telemetry).toContainText('298')
    }

    if (checkpoint.timestamp === '14.215s' || checkpoint.timestamp === '16.619s') {
      await expectLargeClearDuel(page)
    }
  }

  await page.getByRole('button', { name: 'Jump to wide view' }).click()
  await expect(time).toHaveText('23.000s')
  await expect(caption).toHaveText('Paused · Returning wide')
  await expect(map).toHaveClass(/circuit-map--return-to-wide/)
  await expectContinuousLiveMap(map)
  await expectCarsInsideMap(page)
  expect(closeFramingDistance).toBeDefined()
  expect(closeMarkerSeparation).toBeDefined()
  expect(closeCanvas).toBeDefined()
  await expect.poll(async () => (
    distanceBetweenMarkers(attacker, defender)
  ), { timeout: 7_000 }).toBeLessThan(closeMarkerSeparation! * 0.95)

  const returnWideCanvas = await canvas.screenshot()
  expect(Buffer.compare(openingCanvas, closeCanvas!)).not.toBe(0)
  expect(Buffer.compare(closeCanvas!, returnWideCanvas)).not.toBe(0)
  expect(runtimeMessages()).toEqual([])
}

test('desktop replays every cinematic beat on the continuous 3D map', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile-chromium', 'Phone layouts are outside the current acceptance scope.')
  await exerciseEveryReplayMoment(page)
})

test('desktop zoom controls keep both live car markers anchored inside the map canvas', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'The MapLibre zoom regression runs once in desktop Chromium.')
  await page.goto('/')

  const { map, attacker, defender } = getReplaySurface(page)
  await expectContinuousLiveMap(map)
  await expectCarsInsideMap(page)

  const zoomOut = map.getByRole('button', { name: 'Zoom out' })
  const zoomIn = map.getByRole('button', { name: 'Zoom in' })
  await expect(zoomOut).toBeVisible()
  await expect(zoomIn).toBeVisible()

  let priorTransforms = await getMarkerTransforms(attacker, defender)
  for (const zoomControl of [zoomOut, zoomIn]) {
    await zoomControl.click()
    priorTransforms = await waitForStableMarkerTransforms(attacker, defender, priorTransforms)
    await expectCarsInsideMap(page)
  }
})

test.describe('reported 1311 by 1272 viewport', () => {
  test.use({ viewport: { width: 1311, height: 1272 } })

  test('approach, braking, apex, exit, and wide visibly reframe at the exact feedback size', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chromium', 'The exact feedback viewport runs once in desktop Chromium.')
    expect(page.viewportSize()).toEqual({ width: 1311, height: 1272 })
    await exerciseEveryReplayMoment(page)
  })

  test('live playback advances the duel and camera through fluid adjacent frames', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chromium', 'The exact feedback viewport runs once in desktop Chromium.')
    await page.goto('/')
    await page.getByRole('button', { name: 'Jump to braking' }).click()
    const { map, attacker, defender, time } = getReplaySurface(page)
    const startingZoom = Number(await map.getAttribute('data-camera-zoom'))
    const startingAttacker = await attacker.getAttribute('style')
    const startingDefender = await defender.getAttribute('style')

    await page.getByRole('button', { name: 'Play track replay' }).click()
    await expect(page.getByRole('button', { name: 'Pause track replay' })).toBeVisible()
    await expect.poll(async () => Number((await time.textContent())?.replace('s', '')))
      .toBeGreaterThan(14.215)
    await expect.poll(async () => Number(await map.getAttribute('data-camera-zoom')))
      .toBeGreaterThan(startingZoom)
    await expect.poll(async () => attacker.getAttribute('style')).not.toBe(startingAttacker)
    await expect.poll(async () => defender.getAttribute('style')).not.toBe(startingDefender)
  })
})
