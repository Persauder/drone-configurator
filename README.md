# Drone Configurator

A browser-based interactive multirotor configuration and educational demonstration platform built around **Aster 450** and **VEGA Quad / Hexa** platforms. The application combines a mission-driven assembly workshop, a live calculation and validation engine, modular 3D component installation, and scripted agricultural and flight demonstrations.

![Drone Configurator workbench](img_1.png)

## Project Overview

The configurator guides the user from mission selection to a complete, validated and inspectable drone build:

1. **Mission selection** — Agriculture, Inspection & Monitoring, Delivery and Custom Build, each with its own frame and equipment policy.
2. **Interactive assembly workshop** — a workbench 3D view with clickable ghost markers, contextual catalogue categories, dependency-chain validation, a global payload control and live mass/MTOW/performance feedback.
3. **Component installation** — modular 3D mounting and animation for the selected frame, motors, propellers, ESCs, battery, required electronics, optional camera/gimbal payloads and agricultural modules.
4. **Educational demonstrations** — Aster 450 gimbal/thermal/LiDAR flight demos, and VEGA agricultural RGB field recognition, multispectral vegetation analysis and liquid-tank/payload workflows.

The project is intended for educational and diploma-project use. Catalog values are synthetic/project data, not certified manufacturer specifications; simulation results are clearly illustrative.

## Tech Stack

- **Build tool:** Vite 7
- **Language:** TypeScript 5.9 (`strict: true`)
- **3D:** Three.js 0.179 with `GLTFLoader` and `OrbitControls`
- **UI:** Vanilla TypeScript and a single responsive CSS stylesheet (no UI framework)
- **Tests:** Node.js `node:test`, `esbuild` in-memory TypeScript bundling, and optional headless Chrome/Edge/Chromium browser scenarios

## Installation and Development

Requirements: Node.js with npm, and a modern browser with WebGL.

```bash
npm ci
npm run dev        # start the Vite development server
npm run build      # tsc && vite build
npm run preview    # serve the production build
npm run typecheck  # tsc --noEmit
npm test           # unit/integration tests
npm run test:ui    # optional real-browser smoke tests
```

The optional browser test runner looks for an installed Chrome, Edge or Chromium executable; set `CHROME_PATH` to override it. It starts a temporary Vite server with an isolated browser profile and needs no extra npm packages.

## Mission Selection

The opening screen presents four mission profiles:

| Mission | Frame policy | Typical focus |
|---|---|---|
| Agriculture | VEGA only | VEGA Quad/Hexa builds, field work, multispectral extension and liquid tanks |
| Inspection & Monitoring | Aster 450 only | Camera, thermal camera, gimbal and LiDAR imaging |
| Delivery | VEGA only | Payload transport build using the VEGA medium platform |
| Custom Build | Aster 450 and VEGA | Full exploration of all implemented platforms and components |

Changing a mission reconciles the configuration: incompatible components are removed with confirmation and a visible notice; the global payload mass remains the single source of truth.

## Interactive Assembly Workshop

After choosing a mission, the workshop provides:

- **3D workbench** — the configured drone on an assembly mat with a bench environment, tool props and orbit/zoom/top/reset camera controls.
- **Clickable ghost markers** — translucent cyan markers show available components; clicking a marker or installed component opens the matching catalogue category. Ghosts are visual-only and never enter mass calculations.
- **Contextual catalogue** — filterable categories for frame, rotor configuration, motors, propellers (including guarded variants), ESCs, battery, optional electronics, agricultural modules and read-only required/future modules. Specifications and compatibility reasons are shown inline.
- **Build information card** — mission, frame, propulsion architecture, build progress, total mass (including incomplete-mass indication), mass/MTOW ratio, estimated flight time, and a global payload control.
- **Camera preview and internals** — VEGA-integrated RGB preview, tilt controls and removable-shell/internal bay inspection; Aster camera and gimbal preview.
- **Simulation demonstrations panel** — mission-appropriate gimbal, thermal, LiDAR and VEGA agricultural demos.

All calculations update live. Validation errors and warnings are surfaced in the status area and mission-summary views; the status state is one of `Valid`, `Warning`, `Invalid` or `Incomplete`.

## Aster 450

- **Frame:** 4-arm Aster 450 with static internal electronics mounts, top battery tray, forward-central 4-in-1 ESC bay and modular arm/bolt assembly.
- **Propulsion:** M2216, M2814 and M3110 motors; 9-inch two-blade and 8/9-inch three-blade propellers with optional compact guard rings.
- **Power:** V25/V35/V45 central 4-in-1 ESC family and Light B4 4000, Balanced B4 6000 and Endurance B6 5000 top-tray batteries.
- **Electronics and payloads:** automatic Flight Controller → GNSS → RC Receiver → RC Antenna installation; optional direct RGB camera or gimbal payloads.
- **Flight demos:** shared simulated gimbal, thermal (with simulated human) and LiDAR demonstrations.
- **Play Assembly:** dedicated Aster 450 presentation playback with pause, resume, restart, seek and exit; modular installation covers frame/arms, required electronics, ESC, battery, motors, propellers and retaining caps.

## VEGA Quad and Hexa

VEGA is one modular frame family with a neutral zero-arm core and separate 4-arm Quad and 6-arm Hexa layouts:

- **Frame and shell:** persistent shared chassis, landing supports, stabilizers, removable white shell and internal electronics bay; arm clamp latches animate during layout transitions.
- **Propulsion:** M3508, M4012 and M5010 medium motors with arm-end housings; dedicated V240/V280/V300 two-blade propellers with motor-adapted hubs; optional conceptual reinforced coaxial motor with upper CW and lower open-bore CCW propellers on each arm. Coaxial performance calculations remain intentionally unavailable.
- **Power:** V40/V55/V70 individual ESC concepts grouped as an internal module bank, and B6 10000/B8 12000/B12 16000 hard-case internal battery concepts.
- **Integrated camera and electronics:** required internal Flight Controller/GNSS/RC receiver and antenna; optional integrated front RGB camera with tilt/sweep and preview; optional **Multispectral Camera** integrated sensor extension (reference-based `PROJECT_ESTIMATE` simulation values 0.050 kg / 1.716 W / 5.2 V; not an exact MAPIR product or manufacturer-verified).

## Agricultural Modules, Fuel/Payload Management and Demonstrations

### Liquid Tanks and Payload

- Optional **Agricultural Modules → Liquid Tanks** family: Compact Tank 5 L (`tank-vega-5l`), Standard Tank 10 L (`tank-vega-10l`) and Extended Tank 15 L (`tank-vega-15l`).
- Compatibility is based on VEGA frame arm count: Quad (4 arms) supports the 5 L tank only; Hexa (6 arms) supports all three. Coaxial layouts follow the same arm-count rule. Aster 450 and non-agricultural missions reject tanks.
- Empty tank masses are clearly documented **simulation assumptions** (0.28 / 0.45 / 0.65 kg), not manufacturer data. Tanks use separate exterior, molded-detail, cap, mounting, filling-scale and liquid geometry; liquid fill is rendered with a volume-aware clip shader (0/25/50/75/100% states).
- The global payload control replaces the old numeric input for all frames:
  - **Payload (kg)** in standard mode, range `0..frame.maxPayloadKg`, step `0.1`; allows educational overload with actual value/error; visual loading bands green/yellow/orange/red.
  - **Liquid Volume (L)** when a tank is installed, range `0..tank.capacityL`, step `0.1`, using the simplified educational conversion `1 L water = 1 kg`; tank fill percentage and drone payload loading are displayed separately.
- Tank install/replace/remove is animated with camera focus and clean restoration; payload changes update mass immediately without replaying tank installation. Frame payload and MTOW validation remain authoritative.

### VEGA Agricultural RGB Field Recognition Demo

- Reuses the configured VEGA Quad/Hexa (standard or coaxial) and the approved shared agricultural environment: an **85 × 85 m square** selected field inside a **1900 × 1900 m** landscape with 16 neighboring crop/meadow/stubble parcels, roads, CC0 Poly Haven vegetation/textures and Pexels-derived field textures.
- Scripted ~36 s presentation: takeoff, observation, field recognition, route, three low-speed cinematic passes with fade transitions, landing and completion. The adaptive third-person camera keeps normal flight at object scale and only reveals the whole field in the establishing and final overview shots.
- Includes subtle field boundary/route/coverage overlays, a square-proportion minimap, RGB preview, and complete state/resource restoration on exit.

### VEGA Multispectral Vegetation Analysis Demo

- Unlocked only when the optional **Multispectral Camera** is installed on a VEGA Quad/Hexa build.
- ~33.7 s six-stage simulation: takeoff with normal RGB feed, field identification, multispectral activation, accumulating field scan, problem-area presentation and completion report.
- Uses a deterministic pre-authored five-category false-color vegetation condition map (dark green excellent, light green healthy, yellow moderate stress, orange poor, red critical) with organic stress regions; it is **not** real NDVI or sensor processing.
- Field-only overlay preserves the natural colors of drone, sky, roads, buildings and surrounding landscape. Interactive `[ RGB | Multispectral ]` switching preserves flight time, scan progress, camera framing and preview state.
- Completion shows a compact simulated analysis report with map-derived percentages totaling 100%, scan coverage, predefined problem-region count and a clear simulation disclaimer; actions include Replay Demo, RGB/Multispectral comparison and Return to Configurator.

## Project Structure

```text
src/
  main.ts                 Application bootstrap wiring the workshop
  configurator/           Domain types, catalog stores, mission profiles,
                          compatibility, dependency resolution, payload modes,
                          agricultural modules, calculations, validation, status
  data/                   Component, propeller-guard and agricultural-module catalogs
  three/
    scene.ts              Scene orchestration and public viewer API
    *Models.ts            Stable catalog ID -> GLB asset mappings
    components/           Frame/electronics/motor/propeller/ESC/battery/
                          camera/gimbal/ghost/tank/guard controllers
    scene/                Environment, camera framing, motion assets, VEGA frame/
                          shell/workshop environment/assembly controllers
    demos/                Camera preview, optical anchor, flight demos,
                          VEGA field recognition and multispectral demos
    workshop/             Interactive ghost component controller
    utils/                Cached asset loading and scene disposal helpers
  ui/                     App shell, mission selection, workshop shell/catalogue/
                          payload control, results view, demo UIs and minimap
public/models/            Runtime GLB/JPG/PNG assets grouped by platform/demo
tests/                    Unit/integration tests and browser test pages
```

## Testing

- `npm test` runs Node.js unit and integration tests across the domain, compatibility rules, calculators/validators, asset checks, VEGA frame/internals/controllers, agricultural environment, RGB field demo, multispectral demo, agricultural tanks and math regression suite.
- `npm run typecheck` runs TypeScript strict type-checking.
- `npm run build` runs type-checking and produces the Vite production bundle in `dist/`.
- `npm run test:ui` runs registered real-browser smoke scenarios using an installed Chrome/Edge/Chromium (not required for `npm test` or production build).

Verified on the reconstructed development branch: `npm test` — 271 tests passing; `npm run typecheck` — passing; `npm run build` — passing (Vite reports only the existing large-chunk advisory).

## Simulation Limitations

- Catalog data, masses, power figures and performance values are prototype/educational data and are not certified manufacturer specifications.
- Empty liquid-tank masses are simulation assumptions; multispectral camera mass/power/voltage are intentionally omitted and shown as *Not specified*. Incomplete mass or power accounting blocks dependent estimates and is indicated in the UI.
- Calculations use a simplified hover-power model with a 20% battery reserve; results are not flight-planning or certified performance predictions.
- Coaxial VEGA configurations are conceptual visual configurations with unavailable calculations.
- Agricultural demos are scripted educational simulations: no real NDVI/multispectral processing, autonomous control, real field survey data, flight controller or hardware communication is implemented.
- The application has no persistence between page reloads and no internationalization layer.
- Only a subset of catalog entries have dedicated 3D assets; unsupported combinations fall back gracefully where provided.
- See [DOCUMENTATION.md](DOCUMENTATION.md) for full architecture, formulas, validation codes, asset inventory, tests and extension guidance.

## Third-Party Assets and Attribution

Detailed provenance and license records are maintained in [THIRD_PARTY_ASSETS.md](THIRD_PARTY_ASSETS.md) and [public/models/demos/agriculture/ATTRIBUTION.md](public/models/demos/agriculture/ATTRIBUTION.md):

- **Pexels License** — VEGA agricultural field aerial photograph and derived crop-row textures (Dawid Zawila).
- **CC0 1.0 / Poly Haven** — optimized vegetation, terrain textures, workshop hand tools and related demo assets.
- **CC0 1.0 / Innerscene + MakeHuman/MPFB** — thermal demo human character (license copy at `public/models/demos/thermal/LICENSE.txt`).
- **Project-authored conceptual assets** — VEGA frame/arm/shell, motors, propellers, coaxial module, ESCs, batteries, internal electronics kit, cameras, agricultural tanks and demo overlays/analytics are original procedural content, not validated manufacturing designs.

## Branch Layout

- `main` — published baseline (currently `aedb759`); not modified by the organization branch.
- `feature/aster-vega-development` — clean, dependency-ordered reconstruction of unpublished Aster 450 / VEGA development commits.
- Early milestone branches (`chore/project-scaffold`, `feature/*`, `test/automated-coverage`, `docs/english-documentation`) remain as published history snapshots.
