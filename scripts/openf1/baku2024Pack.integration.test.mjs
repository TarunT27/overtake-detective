import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { BAKU_2024_OVERTAKE } from './downloadBaku2024.mjs'
import { createReplayPack, validateReplayPack } from './overtakePack.mjs'

const packDirectory = fileURLToPath(
  new URL('../../data-packs/2024-azerbaijan-piastri-leclerc-lap-20/', import.meta.url)
)

function sha256(content) {
  return createHash('sha256').update(content).digest('hex')
}

test('committed Baku fixture is complete, authentic, and reproducible', async () => {
  const manifestContent = await readFile(resolve(packDirectory, 'manifest.json'), 'utf8')
  const replayContent = await readFile(resolve(packDirectory, 'replay-pack.json'), 'utf8')
  const manifest = JSON.parse(manifestContent)
  const replayPack = JSON.parse(replayContent)
  const rawEntries = await Promise.all(manifest.rawFiles.map(async (file) => {
    const content = await readFile(resolve(packDirectory, file.path), 'utf8')
    const payload = JSON.parse(content)

    assert.equal(sha256(content), file.sha256, `${file.path} checksum changed`)
    assert.equal(payload.length, file.rows, `${file.path} row count changed`)
    return [file.name, payload]
  }))
  const rawResponses = Object.fromEntries(rawEntries)

  assert.equal(manifest.schemaVersion, 1)
  assert.equal(manifest.source.meetingKey, 1245)
  assert.equal(manifest.source.sessionKey, 9598)
  assert.equal(manifest.event.timestamp, '2024-09-15T11:39:01.619Z')
  assert.equal(manifest.event.lapNumber, 20)
  assert.equal(manifest.event.attackingDriverNumber, 81)
  assert.equal(manifest.event.defendingDriverNumber, 16)
  assert.equal(manifest.event.positionAfter, 1)
  assert.equal(sha256(replayContent), manifest.replayFile.sha256)
  assert.doesNotThrow(() => validateReplayPack(replayPack))

  const attacker = replayPack.drivers.find(({ number }) => number === 81)
  const defender = replayPack.drivers.find(({ number }) => number === 16)
  assert.equal(attacker.telemetry.length, 146)
  assert.equal(defender.telemetry.length, 146)
  assert.equal(attacker.locations.length, 146)
  assert.equal(defender.locations.length, 146)
  assert.equal(attacker.tyre.compound, 'HARD')
  assert.equal(defender.tyre.compound, 'HARD')
  assert.equal(attacker.telemetrySummary.maximumSpeedKph, 341)
  assert.equal(defender.telemetrySummary.maximumSpeedKph, 322)
  assert.equal(attacker.telemetrySummary.firstBrakeOffsetMs, 14_215)
  assert.equal(defender.telemetrySummary.firstBrakeOffsetMs, 14_215)
  assert.deepEqual(replayPack.context.positionBefore, { '16': 1, '81': 2 })
  assert.deepEqual(replayPack.context.positionAfter, { '16': 2, '81': 1 })
  assert.equal(replayPack.validation.positionSwapConfirmed, true)
  assert.equal(replayPack.validation.noPitEventInWindow, true)

  for (const driver of replayPack.drivers) {
    for (const stream of [driver.telemetry, driver.locations, driver.positions, driver.intervals]) {
      assert.deepEqual(stream, [...stream].sort((left, right) => left.offsetMs - right.offsetMs))
      assert.ok(stream.every(({ offsetMs }) => offsetMs >= 0 && offsetMs <= 40_000))
    }
  }

  const rebuilt = createReplayPack(BAKU_2024_OVERTAKE, rawResponses, manifest.generatedAt)
  assert.deepEqual(rebuilt, replayPack)
})
