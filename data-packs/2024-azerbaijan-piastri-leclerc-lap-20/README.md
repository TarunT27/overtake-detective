# Baku 2024 — Piastri passes Leclerc

This fixture contains the OpenF1 evidence surrounding Oscar Piastri's pass on Charles Leclerc for the lead of the 2024 Azerbaijan Grand Prix.

## Event

- Meeting key: `1245`
- Race session key: `9598`
- Lap: `20`
- Curated corner label: `Turn 1`
- Overtake timestamp: `2024-09-15T11:39:01.619Z`
- Replay window: `2024-09-15T11:38:45.000Z` to `2024-09-15T11:39:25.000Z`
- Attacker: Oscar Piastri (`81`)
- Defender: Charles Leclerc (`16`)

## Contents

- `raw/` preserves each OpenF1 response without transformation.
- `replay-pack.json` expresses every replay stream on a shared `0`–`40000` millisecond clock.
- `manifest.json` records source identifiers, row counts, and SHA-256 checksums.

The normalized pack contains 146 telemetry and 146 location samples per driver. Full-session position history confirms the swap from Piastri P2 / Leclerc P1 to Piastri P1 / Leclerc P2. Neither driver had a pit event, and no race-control event occurred, during the replay window.

The telemetry supports a maximum-speed comparison of 341 km/h for Piastri versus 322 km/h for Leclerc within the window. It does not support a claim that Piastri braked later: the first binary brake sample is at offset `14215` ms for both drivers.

## Refresh

From the project root:

```powershell
node scripts/openf1/downloadBaku2024.mjs
node --test scripts/openf1/overtakePack.test.mjs scripts/openf1/baku2024Pack.integration.test.mjs
```

Refreshing replaces only this data pack. OpenF1 historical data is queried sequentially to respect its public rate limit.
