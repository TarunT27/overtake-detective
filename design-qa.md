# ApexFlow / Overtake Detective — Desktop Product Design Specification

## Product identity and evidence contract

- **Experience name in the application:** Overtake Detective.
- **Product direction:** ApexFlow — an Apple-inspired, cinematic Formula 1 overtake visualizer.
- **Primary story:** Oscar Piastri #81 passes Charles Leclerc #16 for the lead at Baku Turn 1.
- **Source:** recorded OpenF1 session `9598`, meeting `1245`, Lap 20.
- **Replay scope:** one synchronized 40-second recorded moment, not a full-race replay.
- **Evidence rule:** visual drama may direct attention, but it may not strengthen the underlying claim. Inferred or derived values must be labeled; unsupported braking-distance claims must not appear.

The interface should feel like a film that can be investigated, not a dashboard that happens to contain a map.

## Design tokens

### Color

| Token | Value | Use |
| --- | --- | --- |
| Canvas | `#050507` | OLED-black app background |
| Surface | `#09090B` | Primary matte panels |
| Raised surface | `#101014` | Selected rows and focused controls |
| Strong border | `#26262B` | Structural divisions |
| Soft border | `#1A1A1F` | Secondary separators |
| Primary text | `#F5F5F7` | Headings and essential telemetry |
| Muted text | `#8F8F98` | Metadata and inactive states |
| Piastri papaya | `#FF8700` | Attacker car, trace, and metrics |
| Leclerc / event red | `#FF2D3A` | Defender car, overtake state, primary action |

Red and papaya identify race meaning. They are not decorative ambient colors. Cyan, green, and purple are reserved for future evidence types and must not be introduced without an actual data state to represent.

### Material and depth

- The map is the deepest layer and uses `#08090B` beneath geographic tiles.
- Structural rails are flat matte surfaces; they do not float.
- Only functional overlays use translucency: `rgba(7,7,9,.84–.92)` with `backdrop-filter: blur(10–12px)`.
- Overlays use one-pixel white borders at `13–16%` opacity.
- The map receives one restrained inset vignette: `inset 0 0 80px rgba(0,0,0,.34)`.
- Car contact glows use the driver color at `32%` opacity and a `7px` blur. This anchors the sprite to the road without creating a neon halo.
- No decorative gradients, oversized glass cards, floating pill collections, or generic blue accents.

### Typography

- Interface stack: `-apple-system`, `BlinkMacSystemFont`, `SF Pro Text`, `Inter`, `Helvetica`, `Arial`, sans-serif.
- Telemetry stack: `ui-monospace`, `SFMono-Regular`, `Consolas`, monospace.
- Main driver pairing: `22–29px`, weight `660`, tracking `-0.04em`, one line.
- Evidence heading: `23px`, weight `660`, tracking `-0.04em`.
- Stage telemetry values: `18–20px`, tabular numerals, reserved three-character width.
- Critical labels and units: minimum `10–11px`.
- Secondary metadata: `9–10px`; never use smaller text for an interaction or key claim.
- Uppercase metadata uses tracking between `0.06em` and `0.10em`.

### Spacing and shape

- Base spacing unit: `4px`.
- Main increments: `8`, `12`, `16`, `22`, and `24px`.
- Structural panels: square corners.
- Functional map overlays and camera controls: `10–12px` radii with restrained blur.
- Evidence groups: opaque `12px` content tiles with one-pixel borders and quiet depth.
- Circular geometry is reserved for car numbers, driver dots, map controls, and playback.
- The selected keyboard focus treatment is a rounded `2px` inset white ring, never a hard browser-default rectangle.

### Motion

- Primary ease: `cubic-bezier(.22, 1, .36, 1)`.
- Overlay entrance: `8px` horizontal travel over `560ms`; opacity settles over `320ms`.
- Metric changes: keyed inner number layer, `2px` vertical travel and a restrained crossfade over `140ms`; outer tiles stay mounted.
- Live speed cadence: `240ms`; throttle and brake channels update at `120ms` so the data stays readable without stalling the film.
- Car size and contact-glow transitions: `480ms` for a more fluid change of scale.
- Camera intent is interpolated continuously with a quintic smoothstep; the map follows that intent every animation frame during playback.
- `prefers-reduced-motion` removes spatial UI movement and number animation, retains brief opacity/color feedback, sets the director to `1×`, and uses stable camera cuts.

## 1311 × 1272 desktop composition

```text
┌──────────────┬──────────────────────────────────────────────┬────────────────────────────┐
│ 136 moment   │ 895 flexible cinematic workspace            │ 280 evidence rail          │
│ rail         │                                              │                            │
│              │ 92 compact title + replay-scope header       │ investigation / verdict    │
│ approach     ├──────────────────────────────────────────────┤ evidence stats             │
│ braking      │                                              │ case provenance            │
│ apex / pass  │ dominant live 3D MapLibre stage              │ speed trace                │
│ exit         │                                              │ sticky replay action       │
│ wide         │                                              │                            │
│              ├──────────────────────────────────────────────┤                            │
│ 40s footer   │ 62 playback + 86 event timeline              │                            │
└──────────────┴──────────────────────────────────────────────┴────────────────────────────┘
```

- The stage owns all space left after two restrained rails; it is never boxed inside a card.
- The 92px header exposes the driver pairing and scope without competing with the stage.
- The moment rail uses five slim text rows. It does not repeat the same circuit thumbnail.
- The evidence rail owns its own vertical scroll. The replay action remains reachable at the target viewport.
- Phone layouts are outside the current acceptance scope.

## Component specification

### Moment rail

- Five semantic buttons: Approach, Braking, Apex / pass, Exit, Wide view.
- Each row contains an index, phase name, time relative to the pass, and one short consequence.
- Active state: raised graphite background, a `2px` red leading rule, red label, filled index.
- The footer states `Recorded moment · 40s` and offers `Back to replay`.

### Replay header

- Eyebrow: `Lap 20 · Turn 1 · Baku City Circuit`.
- Primary line: `Piastri #81 vs Leclerc #16`.
- Supporting summary: `Piastri takes the lead under braking.`
- Persistent three-line scope block:
  - `Recorded OpenF1 evidence`
  - `40-second recorded moment`
  - `Not a full-race replay`
- All three scope lines remain unwrapped at 1311px.

### Interactive 3D race stage

- MapLibre renders the real Baku route on an OpenFreeMap / OpenStreetMap geographic base.
- Extruded buildings provide spatial depth from zoom `13+`; the wide shot is still geographic, not a static background image.
- Cars are top-view 2D F1 sprites attached to the route and rotated to route heading.
- Cinematic spacing preserves the raw duel center but caps the visual gap at `22m`. This avoids an implausibly distant pair without moving the duel off the circuit.
- At Braking and Apex / pass, each car must have a rendered long axis of at least `58px` at the acceptance viewport.
- The `PASS` marker sits at least `18px` away from both sprites and must not overlap either car.
- Orbit is the default camera. Follow and Onboard are optional user overrides with clear pressed states.
- Persistent lower caption announces playback state and phase in a polite live region.

### Material telemetry HUD

- The approach evidence tile enters from the left; live telemetry enters from the right using only `8px` of travel.
- The driver colors, not extra card chrome, carry the comparison.
- Values use stable-width, tabular numerals so changing speed never moves the layout.
- The outer tile never remounts during playback. Only the number layer crossfades and slides.
- Required live data: speed, gear, throttle, brake, and evidence-safe DRS state when present.
- Telemetry remains subordinate to the cars and may not cover the duel.

### Overtake breakdown rail

- Hierarchy: investigation identity → corroborated verdict → compact metrics → provenance → synchronized trace → replay action.
- Current supported claims:
  - 341 km/h Piastri peak.
  - 322 km/h Leclerc peak.
  - +19 km/h recorded speed delta.
  - Same first registered brake sample at 14.215s.
  - Piastri P2→P1 and Leclerc P1→P2.
  - No pit or race-control event in the replay window.
- `Likely on-track overtake` is the correct claim strength.
- Estimated longitudinal deceleration and difficulty may be shown only when they are deterministic, reproducible, and explicitly labeled as derived rather than measured OpenF1 fields.
- `Compare full laps` remains disabled until a full-lap evidence pack exists.

## Cinematic sequence

| Recorded time | Phase | Camera and UI behavior |
| --- | --- | --- |
| `0.000–10.000s` | Approach / wide tracking | Orbit holds both cars in a closer geographic wide shot; no telemetry obstruction. |
| `10.000–12.000s` | Battle detected | Framing tightens around the pair; approach and live tiles slide in. |
| `12.000–13.600s` | Closing in | Camera moves toward Piastri; playback eases to `0.5×`. |
| `13.600–14.215s` | Braking spotlight | Pitch and zoom rise; playback reaches `0.25×`; only relevant metrics remain visible. |
| `14.215–16.619s` | Braking | Cars grow to the active duel scale; road-contact glow strengthens; telemetry updates at the visual cadence. |
| `16.619–18.000s` | Apex / pass | Position changes; PASS marker is clear of both sprites; camera briefly holds the decisive frame. |
| `18.000–23.000s` | Exit | Playback returns to `1×`; camera keeps both cars visible while the lead stabilizes. |
| `23.000–28.000s` | Return wide | Four-second smooth pullback restores context without exposing a dominant empty-water field. |
| `28.000–40.000s` | Recorded context | Calm geographic wide shot; UI returns to its resting hierarchy. |

Phase changes never pop the map or replace it with a separate image. Cars, camera, tiles, and numbers all remain part of one continuous scene.

## Accessibility and performance

- All moment, camera, playback, timeline, and map controls are keyboard reachable.
- Focus is visible but restrained; selected state is not communicated by color alone.
- Phase announcements use `aria-live="polite"`.
- Driver markers have descriptive labels including driver, number, and role.
- The app honors reduced motion and maintains the same evidence state when animation is removed.
- The replay loop uses `requestAnimationFrame`; visible metrics are visually cadenced rather than rerendering at an uncontrolled timer rate.
- MapLibre is the largest bundle. Lazy loading remains a performance follow-up, not a correctness blocker.

## Acceptance evidence

- Unit and component tests: `134` passing after the calmer telemetry cadence, HUD, evidence-insight, and stable-container guards.
- Coverage gate: over `93%` statements and over `90%` branches, above the project `80%` minimum.
- Lint: zero warnings.
- Production build: passing.
- Dependency audit: zero known vulnerabilities.
- End-to-end specification compiles and lists desktop coverage for approach, braking, apex, exit, and wide at exactly `1311 × 1272`; it asserts close-car scale, map containment, PASS clearance, scope wording, camera reframing, and runtime-console cleanliness.
- Four-state design audit board: <https://www.figma.com/design/WoVKBKCXMFMwXjXLyr927d>
- Generated direction concept: `C:\Users\Tarun\Documents\ChatGPT\F1\design-overtake-detective-apple-desktop-v1.png`.

The updated braking and live-follow states were freshly inspected in the in-app browser at exactly `1311 × 1272`. The camera advanced from zoom `2.1500` to `2.3552`, the playhead and duel moved continuously, Follow entered its pressed state, the page exposed no framework overlay, and the browser console remained clean.
