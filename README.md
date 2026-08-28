# Overtake Detective

A cinematic Formula 1 overtake investigation experience built with React, TypeScript, MapLibre, and recorded [OpenF1](https://openf1.org/) telemetry.

![Overtake Detective braking spotlight](docs/images/braking-spotlight.png)

## What it does

Overtake Detective reconstructs Oscar Piastri's pass on Charles Leclerc at Turn 1 during lap 20 of the 2024 Azerbaijan Grand Prix. A synchronized 40-second replay combines car positions, speed, throttle, brake, DRS, race context, and a cinematic camera into an evidence-focused investigation.

This repository currently contains a polished vertical slice of one recorded overtake. It is not yet a full-race or live-race product.

## Highlights

- 3D MapLibre scene with Baku circuit geometry and buildings
- Road-aligned Formula 1 car markers and cinematic camera direction
- Approach, braking, apex/pass, exit, and return-wide replay phases
- Synchronized speed, throttle, brake, gear, and DRS telemetry
- Evidence-safe conclusions that distinguish recorded facts from inference
- Orbit, follow, and onboard camera controls
- Keyboard navigation and reduced-motion support
- Validated, checksum-backed OpenF1 replay pack

## Recorded evidence

| Field | Value |
| --- | --- |
| Event | 2024 Azerbaijan Grand Prix |
| Session | OpenF1 session `9598` |
| Moment | Lap 20, Turn 1 |
| Replay window | 40 seconds |
| Drivers | Oscar Piastri #81 vs Charles Leclerc #16 |
| Position change | Piastri P2 → P1; Leclerc P1 → P2 |
| Recorded peak speed | Piastri 341 km/h; Leclerc 322 km/h |

The source data and transformation notes live in [`data-packs/2024-azerbaijan-piastri-leclerc-lap-20`](data-packs/2024-azerbaijan-piastri-leclerc-lap-20).

## Architecture

```mermaid
flowchart LR
  A[OpenF1 evidence] --> B[Validated replay pack]
  B --> C[Replay clock]
  C --> D[Cinematic director]
  C --> E[Telemetry synchronizer]
  D --> F[3D circuit stage]
  E --> F
  E --> G[Investigation panel]
```

The application is organized by product domain:

```text
src/
  components/        Replay stage, circuit map, timeline, and analysis UI
  data/              Circuit definitions and replay-pack integration
  domain/
    overtakes/       Candidate detection and investigation logic
    replay/          Clock, sampling, duel geometry, and camera direction
    telemetry/       Synchronized metrics and evidence-safe claims
data-packs/          Reproducible recorded OpenF1 evidence
scripts/openf1/      Data ingestion and replay-pack tooling
e2e/                 Cinematic replay acceptance tests
design/              Product design concepts
```

## Run locally

Requirements: Node.js 20+ and npm.

```bash
npm install
npm run dev
```

Open the local address printed by Vite.

## Verification

```bash
npm test
npm run test:coverage
npm run lint
npm run build
npm run e2e
```

## Roadmap

- Full-race replay selection and navigation
- Automatic overtake detection across a session
- More circuits with verified racing lines and corner metadata
- Side-by-side lap and stint comparison
- Authenticated live OpenF1 streaming through a backend
- Shareable investigation links and exported replay clips

## Data and attribution

Telemetry and timing evidence is sourced from [OpenF1](https://openf1.org/). Map data is attributed to OpenStreetMap contributors through the configured MapLibre/OpenFreeMap style. Formula 1, F1, team names, driver names, and event names belong to their respective rights holders. This independent project is not affiliated with or endorsed by Formula 1.

## Design reference

The verified four-state design audit is available in [Figma](https://www.figma.com/design/WoVKBKCXMFMwXjXLyr927d).
