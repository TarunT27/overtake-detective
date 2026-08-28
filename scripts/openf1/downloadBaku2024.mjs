import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { createReplayPack, fetchRawResponses } from './overtakePack.mjs'

export const BAKU_2024_OVERTAKE = Object.freeze({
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
})

const RAW_FILE_NAMES = Object.freeze({
  overtakes: 'overtakes.json',
  drivers: 'drivers.json',
  laps: 'laps.json',
  stints: 'stints.json',
  carData: 'car-data.json',
  location: 'location.json',
  position: 'position.json',
  intervals: 'intervals.json',
  pit: 'pit.json',
  raceControl: 'race-control.json'
})

const currentDirectory = dirname(fileURLToPath(import.meta.url))
const DEFAULT_OUTPUT_DIRECTORY = resolve(
  currentDirectory,
  '../../data-packs/2024-azerbaijan-piastri-leclerc-lap-20'
)

function serializeJson(value) {
  return `${JSON.stringify(value, null, 2)}\n`
}

function sha256(content) {
  return createHash('sha256').update(content).digest('hex')
}

export async function writeBaku2024DataPack(options = {}) {
  const outputDirectory = options.outputDirectory ?? DEFAULT_OUTPUT_DIRECTORY
  const generatedAt = options.generatedAt ?? new Date().toISOString()
  const rawResponses = await fetchRawResponses(BAKU_2024_OVERTAKE, options)
  const replayPack = createReplayPack(BAKU_2024_OVERTAKE, rawResponses, generatedAt)
  const rawDirectory = resolve(outputDirectory, 'raw')

  await mkdir(rawDirectory, { recursive: true })

  const rawFiles = []
  for (const [name, payload] of Object.entries(rawResponses)) {
    const fileName = RAW_FILE_NAMES[name]
    const content = serializeJson(payload)
    await writeFile(resolve(rawDirectory, fileName), content, 'utf8')
    rawFiles.push({
      name,
      path: `raw/${fileName}`,
      rows: Array.isArray(payload) ? payload.length : null,
      sha256: sha256(content)
    })
  }

  const replayContent = serializeJson(replayPack)
  await writeFile(resolve(outputDirectory, 'replay-pack.json'), replayContent, 'utf8')

  const manifest = {
    schemaVersion: 1,
    id: BAKU_2024_OVERTAKE.id,
    generatedAt,
    source: {
      provider: 'OpenF1',
      meetingKey: BAKU_2024_OVERTAKE.meetingKey,
      sessionKey: BAKU_2024_OVERTAKE.sessionKey
    },
    event: {
      timestamp: BAKU_2024_OVERTAKE.eventTimestamp,
      lapNumber: BAKU_2024_OVERTAKE.lapNumber,
      attackingDriverNumber: BAKU_2024_OVERTAKE.attackingDriverNumber,
      defendingDriverNumber: BAKU_2024_OVERTAKE.defendingDriverNumber,
      positionAfter: replayPack.event.positionAfter,
      classification: replayPack.event.classification
    },
    rawFiles,
    replayFile: {
      path: 'replay-pack.json',
      sha256: sha256(replayContent)
    }
  }

  await writeFile(resolve(outputDirectory, 'manifest.json'), serializeJson(manifest), 'utf8')
  return { manifest, outputDirectory, replayPack }
}

async function main() {
  const { manifest, outputDirectory, replayPack } = await writeBaku2024DataPack()
  const telemetryRows = replayPack.drivers.reduce(
    (total, driver) => total + driver.telemetry.length,
    0
  )
  const locationRows = replayPack.drivers.reduce(
    (total, driver) => total + driver.locations.length,
    0
  )

  console.log(`Created ${manifest.id}`)
  console.log(`Output: ${outputDirectory}`)
  console.log(`Telemetry samples: ${telemetryRows}`)
  console.log(`Location samples: ${locationRows}`)
  console.log(`Classification: ${replayPack.event.classification}`)
}

const invokedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : null
if (invokedPath === import.meta.url) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
}
