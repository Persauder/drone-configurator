# Drone Configurator - Complete Project Documentation

> This document describes the complete current application on the Aster 450 / VEGA development branch.
> It covers the mission-driven workshop, calculators and validation, the Aster 450 and VEGA Quad/Hexa
> platforms, agricultural demonstrations, liquid-tank and payload workflows, the Three.js pipeline,
> assets, automated tests, simulation limitations and third-party attribution.

---

## 1. Project Overview

**Drone Configurator** is an educational, browser-based multirotor configuration and demonstration
platform for the **Aster 450** and **VEGA Quad / Hexa** platforms. It takes the user from mission
selection through an interactive 3D assembly workshop to live performance calculations, validation,
mission recommendations and scripted flight/agricultural demonstrations.

Main capabilities:

- mission-based configuration (`Agriculture`, `Inspection & Monitoring`, `Delivery`, `Custom Build`)
  with frame-scoped component availability, dependency removal and confirmation notices;
- one authoritative configuration store shared by the mission screen, workshop, catalogue, payload
  control, results view and 3D viewer;
- live mass, MTOW-ratio, thrust-to-weight, current/voltage/power, battery-energy and hover flight-time
  calculations with explicit handling of missing catalog data;
- validation with `Valid` / `Warning` / `Invalid` / `Incomplete` states, complete diagnostic messages
  and dependency-chain reconciliation;
- a Three.js workbench with clickable ghost markers, contextual component catalogue, workbench
  environment and modular 3D component installation;
- **Aster 450** modular assembly, required/optional electronics, camera/gimbal payloads, gimbal/
  thermal/LiDAR flight demos and complete presentation playback;
- **VEGA** core / Quad (4-arm) / Hexa (6-arm) modular frame family, removable white shell and
  internal bay, medium motors, dedicated propellers, conceptual reinforced coaxial configuration,
  individual ESC and hard-case battery families, and integrated front RGB camera;
- VEGA-only **Agricultural Modules** liquid tanks and a global interactive payload slider;
- VEGA **Agricultural RGB Field Recognition** and **Multispectral Vegetation Analysis** educational
  demonstrations built on one shared approved agricultural environment.

This is a university diploma-level educational simulation. Catalog data, empty tank masses and
simulation results are prototype/illustrative values, not certified manufacturer data or real-world
flight/agricultural measurements.

### Technology Stack

| Layer | Technology |
|---|---|
| Build tool | Vite 7 |
| Language | TypeScript 5.9, `strict: true` |
| UI | Vanilla TypeScript and CSS, no framework |
| 3D | Three.js 0.179 + `GLTFLoader` + `OrbitControls` |
| Styling | Single global responsive stylesheet (`src/style.css`) |
| Tests | Node `node:test` + in-memory `esbuild` bundling + optional headless Chrome/Edge/Chromium browser scenarios |

---

## 2. Quick Start and Commands

```bash
npm install
npm run dev        # Vite dev server
npm run build      # tsc && vite build
npm run preview    # preview the built dist
npm run typecheck  # tsc --noEmit
npm test           # node --test tests/*.mjs
npm run test:ui    # real-browser smoke tests
```

### Notes

- There is no `vite.config.*`; Vite defaults are used. The entry point is the root `index.html`, and static files live in `public/`.
- `npm run build` runs `tsc` with `noEmit: true` (type checking only), then `vite build`. Output goes to `dist/`.
- UI tests use an installed Chrome, Edge, or Chromium. Override the executable with `CHROME_PATH`.
- Unit tests import `esbuild`, which is **not declared directly** in `package.json`; it comes transitively through Vite. This should be considered when updating the build toolchain.
- Tests bundle TypeScript in memory with `esbuild.build({ write: false })` and import the result as `data:text/javascript;base64,...`. No separate compiled test output is required.

### Versions from `package-lock.json`

| Package | Version |
|---|---|
| `three` | 0.179.1 |
| `@types/three` | 0.179.0 |
| `typescript` | 5.9.3 |
| `vite` | 7.3.6 |

---

## 3. Project Structure

```text
drone-configurator/
  index.html                     Vite HTML entry point
  package.json / package-lock.json
  tsconfig.json                  Strict TypeScript configuration
  README.md / DOCUMENTATION.md
  THIRD_PARTY_ASSETS.md          Third-party asset licenses and attribution
  public/
    favicon.svg
    models/
      frames/aster-450/          Aster 450 base/quad GLBs
      frames/vega/               VEGA core/Quad/Hexa, shells, arms, mounts, landing gear
      motors/small/              Aster M2216/M2814/M3110
      motors/medium/             VEGA M3508/M4012/M5010, arm-end housing, coaxial module
      propellers/small/          Aster two/three-blade pairs
      propellers/vega/           VEGA V240/V280/V300 and coaxial lower props
      prop-guards/small/         Compact 8/9 inch propeller guards
      electronics/               Aster required electronics, camera, gimbal; VEGA kit/RGB camera
      escs/small/                Aster V25/V35/V45 4-in-1 ESCs
      escs/vega/                 VEGA V40/V55/V70 individual ESC concepts
      batteries/small/           Aster Light/Balanced/Endurance packs
      batteries/vega/            VEGA B6/B8/B12 hard-case packs
      animations/aster-450/      Full presentation, battery, camera and gimbal motion assets
      agricultural/tanks/        Compact 5 L, Standard 10 L, Extended 15 L tank GLBs
      demos/agriculture/         Pexels source/derived textures + CC0 vegetation + attribution
      demos/thermal/             CC0 thermal human asset + license copy
      workshop/                  Bench tools and ghost props
  src/
    main.ts                      Application bootstrap -> workshop controller
    style.css                    Global styles, workshop, camera preview and demo UIs
    data/                        frames, motors, propellers, propellerGuards, escs,
                                 batteries, electronics, agriculturalModules
    configurator/                types, configuration/controller/store, missionProfiles,
                                 componentDependencies, compatibility modules,
                                 calculator, validator, configurationStatus,
                                 recommendations, payloadMode, agriculturalModules,
                                 multispectralCamera, propulsionArchitecture
    three/
      scene.ts                   Scene/viewer orchestration and public API
      *Models.ts                 Stable ID -> GLB mappings and animation paths
      flightDemos.ts             Aster flight demo engine (gimbal/thermal/LiDAR)
      thermal*.ts                Simulated thermal material/field/human helpers
      components/                required electronics, motor, propeller, prop-guard,
                                 ESC, battery, front payload, VEGA internals,
                                 agricultural tank controllers
      scene/                     environment/camera/motion/assembly, VEGA frame/shell/
                                 stabilizer/avionics/camera bracket/workshop env
      demos/                     camera preview, optical anchor, flight bridge,
                                 VEGA field demo/session/animation/camera/overlays,
                                 multispectral controller/data/overlay/map/report
      workshop/                  ghost component controller
      utils/                     cached asset loading and procedural disposal helpers
    ui/                          app shell, mission selection, workshop session/UI/
                                 controller/catalogue/demo panel, contextual catalogue,
                                 payload control, results view, asset notice,
                                 custom select, field/multispectral demo UIs + minimap
  tests/
    *.mjs                        Unit/integration/asset/regression tests
    ui/                          Automated browser HTML/JS scenarios, smoke runner
                                 and registered test pages
```

---

## 4. Architecture and Data Flow

```text
index.html
  -> src/main.ts
       -> renderAppShell() / createAssetNotice()
       -> initializeScene()                    Three.js scene + public viewer API
       -> createConfigurationController()      authoritative configuration store + scene sync
       -> createWorkshopController()
            -> missionSelection / workshopUI / contextualCatalogue
            -> ghostComponentController / workshopEnvironment
            -> workshopDemoPanel / field + multispectral demo UIs
            -> configurator actions (frame, motor, propeller, ESC, battery,
               electronics, agricultural module, payload)
```

### Core Principles

1. **Single source of truth.** `configuration` is mutated only through the configuration
   store/controller. `configuration.payloadKg` is always the authoritative payload mass in kilograms;
   liquid tank volume mirrors into it using the educational conversion 1 L water = 1 kg.
2. **Pure domain functions.** Calculation, validation, status, recommendation and compatibility
   modules contain no DOM or Three.js dependencies.
3. **Dependency-driven catalogue.** Required/optional frames, motors, propellers, ESCs, batteries,
   electronics and agricultural modules are resolved from the selected mission/frame/rotor layout;
   incompatible selections are removed with confirmation and notices, never silently substituted.
4. **Stable IDs connect catalogs, assets and tests.** Display names never resolve runtime files.
5. **Graceful 3D degradation.** Missing GLBs show load-error notices/retry and fallback where
   available; component installation remains race-safe through version tokens and caches.
6. **Reusable demonstration pipeline.** Both VEGA agricultural demos share the same environment,
   field coordinates, presentation flight animation, cinematic camera, propeller effects, preview
   pipeline and session lifecycle.

### Module Boundaries

| Module | Responsibility |
|---|---|
| `src/main.ts` | Bootstrap and wiring only |
| `src/ui/missionSelection.ts`, `workshopSession.ts` | Mission screen and workspace screen/mode state |
| `src/ui/workshopController.ts` | Coordinates catalogue, ghost markers, camera, scene actions and demo UIs |
| `src/ui/contextualCatalogue.ts` | Builds catalogue categories/options from domain dependencies |
| `src/ui/payloadControl.ts` + `configurator/payloadMode.ts` | Single global standard/liquid payload control |
| `src/configurator/configurationStore.ts`, `configurationController.ts` | State transitions, reconciliation, scene synchronization |
| `src/configurator/calculator.ts`, `validator.ts`, `configurationStatus.ts` | Pure calculations/validation/display-result rules |
| `src/three/scene.ts` | Frame/component orchestration, render loop and public API |
| `src/three/components/*Controller.ts` | Component lifetime, asset caches, versioning, instancing, animation, cleanup |
| `src/three/scene/*.ts` | Environment framing, motion assets, Aster assembly, VEGA frame/shell/workshop |
| `src/three/demos/*.ts` | Camera preview, flight demos, agricultural RGB and multispectral demos |
| `src/three/workshop/*.ts` | Clickable ghost component markers and highlights |
| `src/ui/resultsView.ts` | Legacy/alternate summary, validation and mission recommendation view |

### Git Branch Layout

The published baseline is `main` at `aedb759`. Unpublished development is organized on
`feature/aster-vega-development` as a dependency-ordered sequence of feature commits. Historical
feature branches remain reviewable milestone snapshots and are not merged into the new branch.
The legacy local `master` branch is historical scratch work and is not part of this history.

---

## 5. Domain Model (`src/configurator/types.ts`)

### Units

| Quantity | Unit |
|---|---|
| Mass | kg |
| Voltage | V |
| Current | A |
| Battery capacity | Ah |
| Power | W |
| Motor thrust | kgf (kg-equivalent lift), not newtons |
| Propeller diameter/pitch | inches |
| Energy | Wh (`V × Ah`) |
| UI payload | grams; state stores kilograms |

### Types

```ts
type MissionType = 'agriculture' | 'delivery' | 'professional' | 'custom';

interface DroneComponent {
  id: string;
  name: string;
  weightKg: number;
}

interface Frame extends DroneComponent {
  allowedRotorCounts: number[];
  maxPayloadKg: number;
  maxTakeoffWeightKg: number;
  maxPropellerDiameterInch: number;
}

interface Motor extends DroneComponent {
  minVoltage: number;
  maxVoltage: number;
  averageCurrent: number;
  maxCurrent: number;
  maxThrustKg: number;
}

interface Propeller extends DroneComponent {
  diameterInch: number;
  pitchInch: number;
  bladeCount: number;
  guardId?: string;   // present on guarded propeller variants
}

interface PropellerGuard extends DroneComponent {
  innerDiameterMm: number;
  outerDiameterMm: number;
}

interface ESC extends DroneComponent {
  topology: 'individual' | '4in1';
  minVoltage: number;
  maxVoltage: number;
  continuousCurrent: number; // per motor channel for both topologies
  peakCurrent: number;       // per motor channel
}

interface ElectronicComponent extends DroneComponent {
  category: string;
  required: boolean;
  averagePowerW: number;
  operatingVoltage: number;
}

interface Battery extends DroneComponent {
  voltage: number;
  capacityAh: number;
  maxContinuousCurrent: number;
}

interface DroneConfiguration {
  mission: MissionType;
  frame?: Frame;
  rotorCount?: number;
  motor?: Motor;
  propeller?: Propeller;
  esc?: ESC;
  electronics: ElectronicComponent[];
  battery?: Battery;
  payloadKg: number;
}
```

### ESC Semantics

- `individual` — one ESC per motor; physical quantity = `rotorCount`.
- `4in1` — one physical module for the whole drone; quantity = `1`.
- `continuousCurrent` and `peakCurrent` are **per motor channel** for both topologies, not summed module ratings.

---

## 6. Initial Configuration (`configuration.ts`)

```ts
export const configuration: DroneConfiguration = {
  mission: 'custom',
  frame: undefined,
  rotorCount: undefined,
  motor: undefined,
  propeller: undefined,
  esc: undefined,
  electronics: electronics.filter((component) => component.required),
  battery: undefined,
  payloadKg: 0,
};
```

At startup:

- mission is `Custom`;
- all selectable components are empty;
- the three required electronic components are already included;
- payload is 0 kg;
- no propeller variant is selected, so no guards are present;
- the 3D view shows the neutral generic Quad frame.

---

## 7. Component Catalog (`src/data/*`)

All datasets are plain TypeScript arrays. IDs are unique within each category; display names do not have to be globally unique.

### 7.1 Frames (`frames.ts`)

| ID | Name | Mass, kg | Allowed rotors | Max payload, kg | MTOW, kg | Max propeller, in |
|---|---|---:|---|---:|---:|---:|
| `frame-aster-450` | Aster 450 | 0.45 | 4 | 1 | 3.2 | 12 |
| `frame-aster-680` | VEGA | 1.2 | 4, 6 | 3 | 7.5 | 30 |
| `frame-aster-960` | Aster 960 | 2.8 | 4, 6, 8 | 8 | 18 | 24 |

VEGA arm-to-base attachments (Quad and Hexa) use the reference-inspired clamp assembly baked into `vega_arm.glb` / the arm nodes of `vega_quad.glb` and `vega_hexa.glb`: a graphite split clamp collar with metallic pinch bands, a copper accent ring (`Vega_Copper`), a compact lower clamp foot/tie, an inboard `RootBasePad`/`RootBaseBridge` with metallic band and underside fasteners that reaches into `VegaCore_ArmHubRing` so all arms visibly connect to the main body, a bolted vertical bracket hugging the white shell lip, and a separate hinged `VegaArm_XX_ClampLatch` child node with copper grip. The core/chassis, shell geometry, arm length/positions, landing skids and motor mounts are unchanged. Runtime clones rename the latch to `VegaClampLatch_<layout>_<slot>`. During `VegaFrameController` transitions the existing timing constants remain unchanged: on removal the latch opens first and the arm then slides out; on installation the arm slides in and the latch closes at the end of seating. Settled states reset every latch closed, and core/routing code keeps unique latch names per layout.

#### VEGA internal electronics, external RC antenna and removable white shell

The approved white shell designs (Neutral / Quad / Hexa) are preserved without geometry changes and are now independently animatable through the shared `vegaShellController.ts` (`Open`, `Close`, `Cancel`, `Restore`). Opening lifts the active white shell by 0.18 m and slides it 0.22 m clear toward the rear so the internal bay is visible from above; the shared chassis, landing gear, arms and the separate `VegaInternalElectronics` root remain stationary. Frame-layout transitions restore the shell closed before exchanging layouts. The existing external top-deck GNSS puck and IMU service hatch were removed from `vegaAvionics.ts` (side bay covers and lower structural braces remain), leaving the white top deck clean.

`vegaInternalsController.ts` loads the project-authored conceptual kit `/models/electronics/vega/vega_internal_electronics.glb` and adds every module as its own separate 3D object under `VegaInternalElectronics` (never merged into frame geometry):
- Automatic required modules: `VegaInternalBay` tray, `VegaInternal_FlightController`, `VegaInternal_GNSS`, `VegaInternal_RCReceiver` and the external companion `VegaExternal_RCAntenna` (compact dark cylindrical antenna, short angled body, rounded protective rubber tip, integrated rear mounting bracket; companion of the RC receiver, not a selectable catalog item).
- Conditional selected modules: the selected ESC appears only after selecting an ESC, using its own VEGA V40/V55/V70 GLB (`/models/escs/vega/esc_{v40,v55,v70}.glb`) and a conceptual grouped bank of separate individual modules (4 in Quad, 6 in Hexa). The selected VEGA battery appears only after selecting a battery, using its own hard-case B6/B8/B12 GLB (`/models/batteries/vega/vega_battery_{b6_10000,b8_12000,b12_16000}.glb`) as an independent replaceable module in the battery slot; `Show Internals` reveals it. The ESC bank preserves individual topology and physical quantity semantics in metadata; for coaxial variants electrical compatibility/quantity/performance language stays conceptual/unavailable. The generic `VegaInternal_ESC` and `VegaInternal_Battery` kit nodes remain only as fallbacks if a selected asset cannot load. Catalog electrical specifications and all calculations/validation remain unchanged.

Automatic required-electronics installation opens the shell once, moves the camera toward the bay, seats all required modules with staggered local drop animations, closes the shell once and restores the previous camera view. The same automatic required sequence then focuses the viewer camera on the front nose, positions the integrated RGB camera near its chassis mount, animates it into its final seat and restores the previous viewer camera. Selecting/replacing ESC or battery uses the same compact internal sequence and is race-safe (latest selection wins, stale objects/animation removed). The existing `.workshop-camera-controls` group gains a small `Show Internals` / `Close Cover` button (VEGA only) that opens/focuses the bay and closes/restores the previous camera view without changing the configuration, plus a dedicated `Raise Cover` / `Lower Cover` button that only lifts/lowers the white shell independently (camera view unchanged; lowering after Show Internals restores the inspection camera). Both remain race-safe with rapid cover/component changes. All of this is a conceptual visual presentation only, not a validated electrical, thermal or mechanical design.

#### VEGA Integrated Front RGB Camera

VEGA uses a distinct conceptual front-nose RGB camera asset (`public/models/electronics/vega/vega_rgb_camera.glb`; editable source `E:\Drone project\vega_medium\components\electronics\vega_rgb_camera.blend`; generator `scripts/build_vega_rgb_camera.py`). It is a compact graphite-black rounded rectangular housing with one central glass lens, subtle metallic lens ring, status LED, integrated side mounting ears/bolts, side trunnion pivot hubs and small fasteners. It does not reuse the spherical Aster camera or gimbal and does not occupy the underbody/future payload area. The shared chassis gains a persistent `VegaFrontCameraMount` under `VegaSharedBase` at `[0, 0.430, 0.298]`, projecting the camera slightly forward of the chassis/shell nose so its fixed mounting bracket is visible. `vegaFrontCameraBracket.ts` builds `VegaFrontCameraBracket` under that mount: graphite base flange/rear gasket, lower support cradle, left/right forward yoke arms, metal pivot pins/caps aligned with the camera trunnions, and small fasteners. `vegaInternalsController.ts` mounts one `VegaFrontCamera` wrapper there, so the camera and fixed bracket remain stationary when the removable white shell opens, during Quad/Hexa transitions, and across standard/coaxial changes. The lens anchor `VegaRGB_Camera_LensAnchor` points forward along +Z for the virtual RGB preview. No new mass or power specifications were invented: `electronics-camera` keeps its existing shared catalog record (0.12 kg, 6 W, 12 V) and the global catalog `required` flag stays unchanged so Aster remains optional.

The VEGA camera rules are frame-scoped in `componentDependencies.ts`: `getRequiredElectronicsForFrame('frame-aster-680')` adds the existing `electronics-camera` record to the required list, `reconcileConfiguration` auto-installs it once and preserves it across rotor, motor, ESC, battery and propeller changes, and removal is rejected. On VEGA, gimbal and thermal camera are unavailable and LiDAR is reserved for a later phase. The optional **Multispectral Camera** (`electronics-multispectral-camera`) is now implemented as a VEGA-only agricultural optional electronics selection, available for VEGA Quad (4) and Hexa (6) with standard or coaxial visual layouts and restored/kept alongside the required RGB camera. It is an integrated sensor extension of the VEGA front camera platform (no separate large physical camera model; a compact procedural sensor bar is attached at runtime while selected). Following owner approval, its catalogue record now uses reference-based `PROJECT_ESTIMATE` simulation specifications from the official MAPIR Survey3W RGN (NDVI) reference: 0.050 kg (50 g without internal battery), 1.716 W (0.33 A at 5.2 V during photo capture, assuming continuous active capture and external power) and 5.2 V. The conceptual VEGA implementation is not an exact MAPIR product and is not manufacturer-verified; the obsolete `specificationsUnavailable` flag was removed. Required VEGA electronics + RGB Camera + Multispectral Camera total 0.273 kg and 13.016 W, and selecting it no longer suppresses calculations solely because of previously missing specifications. `future-multispectral-camera` was removed from the future-modules placeholder list. VEGA's required-electronics catalogue still shows the RGB camera with existing specs and hides the optional camera selection category; Aster optional camera/gimbal/thermal/LiDAR behavior and flight demos remain unchanged and the multispectral selector is rejected on Aster 450.

The front camera is dynamically tiltable rather than a static angled prop. Its visual head is parented under the runtime `VegaFrontCamera_TiltPivot` at the side trunnion axis `[0, 0.004, -0.010]` inside the fixed `VegaFrontCamera` chassis wrapper, so the outer chassis mount stays stationary while the camera head pitches smoothly around its side trunnion hubs. Runtime tilt range is `-30°` (look down) to `+10°` (look up) with `70°/s` smoothed angular travel; scene APIs `setVegaCameraTilt` / `nudgeVegaCameraTilt` / `setVegaCameraTiltSweep` and the VEGA-only `Tilt` range slider plus `Auto Tilt / Stop Tilt` button in `.workshop-camera-controls` drive it. The lens anchor and virtual RGB preview follow the tilting head automatically.

The front camera preview reuses the existing `cameraPreviewController` sharp picture-in-picture / expanded pipeline with mode `rgb` anchored at `VegaRGB_Camera_LensAnchor`, exposed through `openVegaRgbPreview` / `toggleVegaRgbPreview` and a VEGA-only `RGB Preview` / `Close Preview` button in `.workshop-camera-controls`. QA evidence renders live under `E:\Drone project\vega_medium\renders\`: `vega_rgb_camera_standalone.png`, `vega_rgb_camera_tilt_range.png`, `vega_rgb_camera_front_closeup.png`, `vega_quad_rgb_camera_front.png`, `vega_hexa_rgb_camera_front.png`, `vega_rgb_camera_open_shell.png`, and `vega_standard_vs_coaxial_rgb_camera.png` (generator `scripts/render_vega_rgb_camera.py`, composer `scripts/compose_vega_rgb_camera.py`).

#### VEGA Agricultural RGB Field Recognition Demo (educational simulation)

A separate VEGA-only educational demo is available from the workshop **Functional Demonstrations** panel (`Agricultural Field Demo · VEGA`) once a configured VEGA Quad/Hexa frame, motors/propellers/current configuration and the integrated front RGB camera are ready. It uses the current configured VEGA airframe including standard or coaxial propellers; it does not mutate the configuration object and restores exact frame transform/parent, propeller rotations, viewer camera position/quaternion/FOV/far, OrbitControls target/enabled/min/max, camera tilt/sweep state, preview open/mode/anchor/expanded/minimized state, grid visibility, scene background/fog and dimmed base-light state when leaving.

- **Enlarged square field scale rework:** the selected field is now an **85 × 85 m square** (`VEGA_FIELD_BOUNDARY`, about 5.99× the previous 14.2 m bounding longest side; 7,225 m² vs previous 133.5 m² bounding area, ~54.1× area ratio) centered at x=0.5, z=48.9 in `src/three/demos/vegaFieldDemoData.ts`. Drone/tree/crop/road widths and camera normal-flight follow distance/FOV remain at their original object scales. Surrounding terrain is expanded to 1900 × 1900 m with rolling outer hills (rising beyond ~410 m radius), a 760 m sky-gradient dome, atmospheric fog (120–700 m), 16 neighboring crop/meadow/stubble parcels with consistent world-space texture density and shared materials, extended narrow farm roads, and distant tree shelter belts. Existing QA composites predate this scale rework; runtime asset/dimension behavior is covered by `tests/vega-field-demo.mjs`.
- **Reusable environment module:** `src/three/vegaAgriculturalEnvironment.ts` + `src/three/vegaVegetationAssets.ts` build `/VegaAgriculturalEnvironment` from the local Pexels-licensed aerial photograph source and derived Pexels textures `textures/vega_field_crop_rows_4k.jpg` (unique 4096² crop-row texture for the 85 × 85 m selected field, ~48 px/m, generated by `E:\Drone project\vega_medium\scripts\build_vega_agri_field_textures.py`) and `textures/vega_neighbor_crop_rows_1k.jpg` (24 m world-space tile for neighbor crop fields), plus optimized Poly Haven CC0 vegetation/texture derivatives. Primitive tree/bush/crop-box geometry has been removed. The environment adds: rolling outer terrain with vertex-color variation and CC0 `aerial_grass_rock_diff_2k.jpg`; CC0 dirt-textured farm-road ribbons (unchanged narrow widths, extended network); selected/neighbor border ribbons; instanced crossed-plane tree billboards using CC0 `tree_small_02` split into near/distant `InstancedMesh` batches (per-instance color; trees primarily around field boundaries and kept clear of the observation/preview corridor); `shrub_02.glb` shrubs using `THREE.LOD` with shared high material/card geometry and distant billboard cards; instanced `grass_medium_01` CC0 clumps with distance-based density (dense south/route-corridor crop tufts + sparse four-quadrant field crop chunks + border/roadside grass) and shared geometry/material batches; shader sky-gradient dome; hemisphere/sun/fill daylight with soft 2048px shadows; tracked geometry/material disposal and cached shared textures. `ready` resolves after cached vegetation assets/textures are ready; `applySceneAtmosphere(scene, grid)` captures/restores studio atmosphere/grid/base lights and applies the expanded fog.
- **Presentation animation module:** `src/three/demos/vegaFieldPresentationAnimation.ts` supplies pre-authored artistic presentation (not an aerodynamic solver, flight controller or navigation system): ease-out takeoff, hover with subtle breathing, three representative low-speed field passes (20–21 m each at ~4.5–5.5 m/s peak, not 6× speed) joined by brief fade transitions (`transitionFlash`, 0.6–0.7 s) with attitude attenuation through transitions, trapezoidal acceleration/deceleration, banking roll, forward/acceleration pitch, deceleration flare, Bezier landing and touchdown. `vegaFieldDemoData.ts` holds the 10-lane serpentine coverage route (~775 m, 721 smooth samples), 16 neighbor field definitions, flight segment waypoints, landing point beyond the north field edge, and 36 s stage timings (Takeoff 0–4.2 s, Observation 4.2–6.5 s, Recognition 6.5–10.5 s, Route 10.5–13.5 s, Overview 13.5–30 s with 3 passes + transitions, Completion/landing 30–36 s with touchdown at 34.8 s). Coverage progression is gradual across the overview timeline; results remain illustrative/pre-authored.
- **Cinematic camera module:** `src/three/demos/vegaFieldCinematicCamera.ts` implements the main-viewer third-person camera: adaptive fit distance from configured frame bounds/FOV/aspect (Quad/Hexa, standard/coaxial), elevated rear three-quarter default, smooth profile easing + damped distance/angles, and safe minimum-distance/ground guards. Normal flight keeps the original object-scale follow distance (~3.2–3.8 m in the test frame, well under 10 m) and does not fit the entire field; only the initial establishing shot (t=0–~1.5 s, wide 102 m profile, field fit NDC ≤~0.8) and final completion overview (~138 m profile, field fit NDC ≤~0.8) reveal the whole 85 m field. FOV stays 48°; near/far temporarily become 0.1/1200 for horizon/depth precision and are restored on exit. Pointer-drag orbit, wheel zoom, dormant OrbitControls min/max widening, and listener/style cleanup are preserved. The separate RGB preview keeps its own onboard virtual camera.
- **Propeller visual effects module:** `src/three/demos/vegaPropellerVisualEffects.ts` detects existing standard/coaxial propeller roots, preserves selected geometry without duplicating meshes, spins with smooth spool-up/cruise/spool-down and one transparent radial motion-blur helper disc per rotor including counter-rotating coaxial pairs. Presentation only; rotations/helpers restored/removed on exit.
- **Demo controller:** `src/three/demos/vegaFieldRecognitionDemo.ts` drives the 36 s sequence through the dedicated modules, opens the separate sharp RGB preview at Stage 2 with camera tilt, keeps the drone framed in the main viewer, updates overlays/preview every frame, supports pause/resume/restart/seek/preview expand/cancel and race-safe cleanup. Completion holds the wide view of landed drone + complete illustrative field map with drone visible until exit. Leaving restores exact frame transform/parent, props, viewer camera position/quaternion/FOV/near/far, OrbitControls target/enabled/min/max, tilt/sweep, preview state, grid, background/fog, base lights and removes helpers/resources.
- **Overlay/UI modules:** `src/three/demos/vegaFieldOverlays.ts` keeps the subtle thin green boundary/fill, thin dashed route, gentle coverage highlight and small corner recognition indicators (one per square-field corner), rendered in both main viewer and RGB preview. `src/ui/vegaFieldDemoUI.ts` renders stage/coverage/legend/controls/completion and a minimap updated for accurate square-field proportions (uniform projection bounds from the 85 × 85 m boundary + landing point, smooth spline route, subtle coverage/indicators) plus a brief dark `.vfd-transition-fade` overlay driven by `state.transitionFlash` for cinematic pass transitions. Completion card still appears only after landing/completion.
- **QA overhaul screenshots (prior visual-overhaul pass, not regenerated for this scale rework; project-generated composites, not browser automation/Visual QA agents):** `E:\Drone project\vega_medium\renders\vega_agri_overhaul_environment_overview.png`, `vega_agri_overhaul_vegetation_closeup.png`, `vega_agri_overhaul_takeoff.png`, `vega_agri_overhaul_forward_inclined_flight.png`, `vega_agri_overhaul_turning.png`, `vega_agri_overhaul_propeller_motion_blur.png`, `vega_agri_overhaul_rgb_camera_preview.png`, `vega_agri_overhaul_wide_field_recognition.png`, `vega_agri_overhaul_final_cinematic_overview.png`; generator `render_vega_agri_demo_stages.py` + `render_vega_agri_vegetation_sprites.py` + `render_vega_demo_sprite.py`. No MP4 encoder (ffmpeg) available.


#### VEGA Multispectral Camera & Vegetation Analysis Demo (educational simulation)

An optional second VEGA-only educational demonstration is unlocked only when the optional **Multispectral Camera** electronics item is installed on a configured VEGA Quad/Hexa (standard or coaxial). The existing RGB Demo remains unchanged and available independently. Both demos share the exact approved agricultural environment, field coordinates, presentation flight animation, cinematic camera, propeller visual effects and camera preview pipeline; the environment is not rebuilt or duplicated.

- **Catalog / configuration integration:** `electronics-multispectral-camera` lives in the normal optional electronics catalogue (`src/data/electronics.ts`), with `integratedSensorExtension: true`, owner-approved reference-based `PROJECT_ESTIMATE` simulation specifications `weightKg: 0.050`, `averagePowerW: 1.716` and `operatingVoltage: 5.2` (MAPIR Survey3W RGN (NDVI) official reference; continuous active capture and external power assumed; not an exact MAPIR product and not manufacturer-verified), and no `specificationsUnavailable` flag. `src/configurator/multispectralCamera.ts` centralizes the VEGA-only Quad/Hexa availability policy; `componentDependencies.ts` / `missionProfiles.ts` expose it for Agriculture and Custom VEGA builds, reject it on Aster 450 and non-agricultural Delivery, remove it with confirmation when changing to an incompatible frame/configuration, and keep the required RGB camera. Catalogue specs show 0.050 kg, 1.716 W, 5.2 V, provenance status *Estimated - project estimate / reference-based simulation; not manufacturer-verified*, dependency information, and "Optional, integrated sensor extension". `configurationController.ts` syncs the selection to the scene via `setSelectedMultispectralCamera`, and the scene attaches a compact procedural integrated sensor extension (`src/three/vegaMultispectralSensor.ts`) to the VEGA front camera tilt pivot while selected (with a small matching ghost marker when available). No new camera GLB or camera modification category was added.
- **Shared session/lifecycle:** `src/three/demos/vegaFieldDemoSession.ts` extracts the shared environment creation, frame attach/restore, camera/controls/preview/tilt snapshot/restore, cinematic camera, propeller effects, presentation animation and atmosphere lifecycle used by both the RGB and Multispectral controllers. This avoids duplicating the approved environment/flight/cleanup code. `src/three/demos/vegaFieldRecognitionDemo.ts` was refactored onto this shared session and retains identical RGB behavior.
- **Simulated vegetation condition map:** `src/three/demos/vegetationConditionMap.ts` defines a deterministic seeded procedural map covering the existing 85 × 85 m field with five categories and muted professional false-color palette: dark green Excellent (27%), light green Healthy (61%), yellow Moderate stress (8%), orange Poor (3%), red Critical (1% in the current deterministic map, integer percentages total 100%). Organic irregular stress regions come from warped multi-lobe fields plus natural multi-frequency variation; five predefined problem regions (`north-east-critical`, `west-poor`, `north-west-moderate`, `south-east-moderate`, `central-moderate`) provide category metadata. A cached 512 × 512 RGBA `DataTexture` (RGB linear false color, alpha = deterministic scan order across 10 south-to-north alternating bands) is generated once and reused; no texture is rebuilt per frame. A cached sRGB canvas mirrors the same map in the minimap. No NDVI or real sensor processing is computed.
- **Field-only overlay:** `src/three/demos/multispectralOverlay.ts` renders a transparent `ShaderMaterial` plane exactly over the selected field boundary (85 × 85 m), outside the field border stays natural. It samples the cached condition texture and reuses the environment's existing 4K crop-row texture luminance so crop rows remain recognizable; scan progress reveals only scanned bands with a subtle frontier, preserving previously revealed regions and leaving unscanned regions in natural colors. A smooth `modeMix` uniform fades the false-color field in/out on activation and RGB/Multispectral switching. Subtle category-colored ring outlines and small center dots highlight the five predefined stress regions during Stage 5. No global scene color filter or post-process is applied; drone, sky, roads, terrain, buildings and UI keep their normal colors. Both the main viewer and preview camera render the same scene/overlay.
- **Preview switch:** `CameraPreviewMode` includes `multispectral`, `cameraPreviewController.setMode()` switches preview chrome between RGB and MULTISPECTRAL without closing/reopening, resetting anchor/expanded/PiP state or changing the 640×360 PiP / 1920×1080 expanded render targets. The multispectral preview header/palette clearly mark the false-color vegetation feed as simulated; RGB feed remains the normal sharp pipeline. `resolveOpticalAnchor` maps multispectral to the same VEGA integrated RGB camera lens anchor.
- **Timeline/controller:** `src/three/demos/multispectralDemoController.ts` + `multispectralDemoData.ts` drive a 33.7 s six-stage sequence reusing the approved presentation animation (animation-time offset skips only the RGB recognition/route hover while preserving flight pass speeds, establishing shot, body pitch/roll/yaw, turns, propeller blur, landing and cinematic follow): Stage 1 Takeoff (0–4.2 s, RGB feed, wide establishing/third-person view), Stage 2 Field identification (4.2–6.4 s, thin boundary/minimap, natural terrain, "Field identified"), Stage 3 Multispectral activation (6.4–9.4 s, smooth false-color transition, compact legend, "Multispectral scan active"), Stage 4 Field scanning (9.4–25.9 s, reused scripted flight passes, accumulating scan progress 14%→100%, minimap update, unscanned natural), Stage 5 Problem areas (25.9–29.2 s, subtle outlines + small category markers), Stage 6 Completion (29.2–33.7 s, wide cinematic pullback keeping VEGA visible, completed map, compact simulated analysis report). `setCameraMode` / `toggleCameraMode` preserve elapsed time, flight position, scan progress, camera position/orientation, preview anchor/expanded state, environment and overlay resources; the only transition is a smooth `modeMix` fade.
- **Simulated report:** `src/three/demos/vegetationAnalysisReport.ts` derives all percentages directly from the predefined map statistics (sum 100%), scan coverage, predefined problem-region count, overall deterministic simulated condition label, and an explicit "simulated results / not real agricultural measurements or NDVI" disclaimer. The UI shows this report at completion with **Replay Demo**, **RGB / Multispectral comparison** (toggles the field visualization while keeping scan/time), and **Return to Configurator**.
- **UI:** `src/ui/multispectralDemoUI.ts` reuses the existing demo panel/minimap/controls visual language and shared `src/ui/vegaFieldMinimap.ts` helpers (also refactored into the RGB UI). It provides the `[ RGB | Multispectral ]` switch, compact 5-category legend, scan progress/status, subtle projected issue labels, completion report and replay/compare/return actions. `vegaFieldMinimap.ts` adds clipped condition-map scan rendering, subtle problem markers and shared drone/route/boundary rendering; the square-field minimap projection remains accurate. `workshopDemoPanel.ts` exposes **Multispectral Vegetation Demo · VEGA** only when available/active, and `workshopController.ts` manages its UI and demo-active presentation state alongside the RGB demo.
- **Cleanup/performance:** cached condition texture and canvas are created once; scan updates only uniforms/material opacities; no per-frame texture/geometry allocation; overlay geometry/materials are disposed on exit; preview mode switching does not reload resources; repeated start/restart/cancel cycles reuse the running environment during restart and recreate/dispose cleanly across separate launches; exact frame transform/parent, props, viewer camera position/quaternion/FOV/near/far, controls, preview state, tilt/sweep, atmosphere, background/fog and base lights are restored. Automated tests live in `tests/vega-multispectral-demo.mjs`.

VEGA workshop ghost markers for the uninstalled ESC and Battery now align with the conceptual internal bay slots (`VegaInternal_ESC` / `VegaInternal_Battery` locations) instead of the old under-chassis/top-shell fallback positions, and use matching internal-module ghost silhouettes. LiDAR and thermal-camera ghost icons are suppressed in the VEGA 3D viewer (they remain in the optional-electronics plan/catalogue and existing Aster 450 behavior stays unchanged). Clicking installed `VegaInternal_ESC` / `VegaInternal_Battery` modules also resolves to their corresponding component category.

### 7.2 Motors (`motors.ts`)

| ID | Name | Mass, kg | Umin, V | Umax, V | Avg current, A | Max current, A | Thrust, kgf |
|---|---|---:|---:|---:|---:|---:|---:|
| `motor-m2216` | M2216 880KV | 0.075 | 11.1 | 16.8 | 6 | 18 | 0.85 |
| `motor-m2814` | M2814 700KV | 0.105 | 11.1 | 25.2 | 9 | 25 | 1.3 |
| `motor-m3110` | M3110 650KV | 0.13 | 14.8 | 25.2 | 11 | 32 | 1.7 |
| `motor-m3508` | M3508 580KV | 0.17 | 14.8 | 25.2 | 13 | 38 | 2.2 |
| `motor-m4012` | M4012 400KV | 0.26 | 18.5 | 33.6 | 17 | 48 | 3.2 |
| `motor-m5010` | M5010 320KV | 0.35 | 22.2 | 50.4 | 20 | 60 | 4.5 |
| `motor-m6215` | M6215 170KV | 0.58 | 29.6 | 50.4 | 26 | 75 | 6.5 |
| `motor-vega-coaxial-reinforced` | VEGA Coaxial Reinforced (concept) | - | - | - | - | - | - |

Voltage ranges overlap; mass, current, and thrust distinguish the standard choices. The single `motor-vega-coaxial-reinforced` entry (`coaxial: true, conceptual: true`) deliberately omits mass, voltage, current, thrust, KV, efficiency and flight-performance fields: it is a reinforced visual concept for dual counter-rotating propellers, not an invented specification.

#### Frame-class motor availability (`motorCompatibility.ts`)

The global catalog keeps all seven standard motors plus one conceptual reinforced VEGA coaxial motor for dual propellers. The Motor selector shows only the motors reserved for the selected frame class; incompatible options are removed from the visible option list rather than disabled. The coaxial motor appears directly in the VEGA Motors selector alongside the standard motors (no separate Coaxial / Dual Motor modification category).

| Frame | Stable frame ID | Allowed motor IDs |
|---|---|---|
| Aster 450 (small) | `frame-aster-450` | `motor-m2216`, `motor-m2814`, `motor-m3110` |
| VEGA (medium) | `frame-aster-680` | `motor-m3508`, `motor-m4012`, `motor-m5010`, `motor-vega-coaxial-reinforced` |
| Aster 960 (large) | `frame-aster-960` | `motor-m5010`, `motor-m6215` |

- No frame selected: the full catalog remains available.
- Unknown frame ID: no motors are exposed.
- On a frame change, an incompatible motor is cleared from `configuration.motor`, the select resets to its placeholder, and the 3D motor is removed. A still-valid motor is kept.
- VEGA medium family uses three distinct GLBs under `public/models/motors/medium/`:
  `m3508_580kv.glb` (compact, 50 mm class), `m4012_400kv.glb` (medium, 64 mm class)
  and `m5010_320kv.glb` (heavy-lift, 82 mm class). Each standard motor installs with the
  project-authored arm-end housing `vega_arm_end_housing.glb` on all active arms
  (quad = 4, hexa = 6). The conceptual coaxial pod instead uses its own arm-centered
  cylindrical housing and side clamp sleeve, and hides the standard flat arm-end
  mounting plate meshes while selected.
- M5010 320KV documented project-level values: mass 0.35 kg, voltage range 22.2-50.4 V,
  average current 20 A, maximum current 60 A, maximum thrust 4.5 kgf per motor.
- The compatibility mapping is UX metadata only. `validator.ts` remains the safety layer and still checks actual voltage, current, frame, propeller and thrust limits.

### 7.3 Propellers (`propellers.ts`)

| ID | Name | Mass, kg | Diameter, in | Pitch, in | Blades |
|---|---|---:|---:|---:|---:|
| `propeller-p9045` | 9" Two-Blade P9045 | 0.015 | 9 | 4.5 | 2 |
| `propeller-p9045-guarded` | 9" Two-Blade P9045 + Guards | 0.015 | 9 | 4.5 | 2 |
| `propeller-p1045` | P1045 | 0.02 | 10 | 4.5 | 2 |
| `propeller-p1240` | P1240 | 0.028 | 12 | 4 | 2 |
| `propeller-p1555` | P1555 | 0.045 | 15 | 5.5 | 2 |
| `propeller-p1860` | P1860 | 0.065 | 18 | 6 | 2 |
| `propeller-p2480` | P2480 | 0.12 | 24 | 8 | 2 |
| `propeller-p8038-3` | 8" Three-Blade Performance | 0.030 | 8 | 3.8 | 3 |
| `propeller-p8038-3-guarded` | 8" Three-Blade Performance + Guards | 0.030 | 8 | 3.8 | 3 |
| `propeller-p9045-3` | 9" Three-Blade High Thrust | 0.036 | 9 | 4.5 | 3 |
| `propeller-p9045-3-guarded` | 9" Three-Blade High Thrust + Guards | 0.036 | 9 | 4.5 | 3 |
| `propeller-vega-v240` | V240 24" Two-Blade | 0.155 (estimate) | 24 | 9.0 (nominal) | 2 |
| `propeller-vega-v280` | V280 28" Two-Blade | 0.200 (estimate) | 28 | 10.0 (nominal) | 2 |
| `propeller-vega-v300` | V300 30" Two-Blade | 0.235 (estimate) | 30 | 11.0 (nominal) | 2 |

Guarded entries keep the same blade mass and 3D pair as their plain counterpart. They add `guardId`, which selects the matching compact ring and adds its mass once per rotor. The three-blade masses were derived from measured approved mesh volumes using the existing P9045 as the equal-density reference. The current calculator has no blade-count aerodynamic/current model, so three-blade selection adds a conservative validation warning rather than claiming a precise electrical result.

The three active VEGA standard propellers are dedicated project-specific conceptual two-blade models (not tested commercial products). Their `weightKg` values are clearly identified project mass estimates and their `pitchInch` values are nominal geometry/catalog assumptions for the existing simplified calculator; no manufacturer data, thrust curves, current consumption or flight-time improvements are claimed. The calculator methodology is unchanged and only uses the estimated mass as before.

The former `propeller-vega-v280-tri` three-blade option was removed from the active catalogue, runtime map and compatibility lists. Its GLB exports and editable `.blend` files are preserved only as backup under `E:\Drone project\vega_medium\backups\removed_vega_three_blade_v280_tri\`; Aster propellers are untouched.

#### Frame-class propeller availability (`propellerCompatibility.ts`)

| Frame | Stable frame ID | Allowed propeller IDs |
|---|---|---|
| Aster 450 | `frame-aster-450` | `propeller-p9045`, `propeller-p9045-guarded`, `propeller-p8038-3`, `propeller-p8038-3-guarded`, `propeller-p9045-3`, `propeller-p9045-3-guarded` |
| VEGA (medium) | `frame-aster-680` | `propeller-vega-v240`, `propeller-vega-v280`, `propeller-vega-v300` |

No frame selected shows the plain catalog only (8 Aster plain + 3 VEGA plain = 11). Guarded variants are available only on Aster 450. Aster-specific propellers never appear in VEGA selections and VEGA propellers never appear on Aster. The rotor-count support map lists `[4, 6]` for every current VEGA model (actual swept-envelope fit verified for both layouts; virtual geometric check only). On a frame change, hidden incompatible values (including guarded props and cross-family propellers) are cleared through the normal change path; switching Quad / Hexa preserves a supported VEGA propeller and updates the required quantity (4 or 6).

VEGA propeller clearance summary measured from the actual runtime GLBs (metres; virtual static/swept-envelope model check only, not real-world mechanical or flight-safety certification):

| Model | Quad adjacent envelope gap | Hexa adjacent envelope gap | Quad radial shell clearance | Hexa radial shell clearance |
|---|---:|---:|---:|---:|
| V240 | 0.7198 | 0.3304 | 0.2399 | 0.2215 |
| V280 | 0.6182 | 0.2288 | 0.1891 | 0.1707 |
| V300 | 0.5674 | 0.1780 | 0.1637 | 0.1453 |

The scale correction doubled the conceptual diameters from the previous 12/14/15 in two-blade family after diagnosis showed the actual GLBs already matched those old nominal sizes (no runtime scaling bug); the old choices were proportionally too small for the 1.88 m VEGA arm span. Blade chord was widened for industrial agricultural proportions; hubs, mounting bore, retaining cap interface and motors were not scaled up with the span. `frame.maxPropellerDiameterInch` for VEGA was aligned to the fitted 30 in family without changing any frame geometry.

Each propeller GLB contains three editable motor-adapted hub shells (`Hub_M3508`, `Hub_M4012`, `Hub_M5010`); runtime/ghosts show only the variant matching the installed motor. Skirt inner radii are 25.5 / 33.0 / 38.5 mm with skirt depths 5.5 / 4.5 / 3.5 mm below the mounting plane, leaving measured rotating-hub-to-motor separation gaps of 1.6 / 4.0 / 4.5 mm and counterbore vertical clearance of 4.5 / 3.3 / 1.5 mm (M3508 / M4012 / M5010). Hub-bottom (skirt) to arm-end-housing-top clearance is 0.0205 / 0.0295 / 0.0425 m. Propeller seat heights still come from each motor's actual `PropellerMount` anchor (31 / 39 / 51 mm). Full measurement data: `E:\Drone project\vega_medium\qa\vega_propellers_clearance.json` (previous data: `_before_clearance.json`).

#### Conceptual coaxial motor architecture

Coaxial behavior is derived from the selected motor (`motor.coaxial === true`) by `propulsionArchitecture.ts`; there is no separate propulsion-architecture field, API or catalogue modification category. The single reinforced `motor-vega-coaxial-reinforced` option is selected directly from the existing Motors component selector alongside standard VEGA motors. Selecting it automatically determines the paired visual propeller arrangement; selecting a standard motor restores single-propeller geometry. `rotorCount` remains the VEGA arm/layout count (`4` or `6`). Propellers remain an independent selection and none is displayed before the user selects one. The previous three-variant coaxial family (`motor-vega-coaxial-m3508/m4012/m5010`) was removed from the active catalog and assets; its source assets are kept under `E:\Drone project\vega_medium\backups\removed_three_coaxial_motor_variants\`.

| Configuration | Arm count (`rotorCount`) | Motor blocks | Propellers | Represented rotors |
|---|---:|---:|---:|---:|
| Standard Quad | 4 | 4 | 4 | 4 |
| Standard Hexa | 6 | 6 | 6 | 6 |
| Coaxial X8 concept | 4 | 4 | 8 | 8 |
| Coaxial X12 concept | 6 | 6 | 12 | 12 |

The single reinforced coaxial motor module is one compact, vertically symmetrical graphite-black cylindrical housing with symmetric upper/lower cooling-fin banks, subtle metal trim rings/collars, a copper accent band, integrated central body and a short inboard arm-clamp sleeve (no separate upper/lower standard motors and no long exposed mast/shaft). Its vertical origin is the horizontal arm centerline: the compact housing body spans -0.052..+0.052 m along the vertical axis, straddling the arm end, while the horizontal VEGA arm enters the middle of the housing from the local inboard (-X) side through the clamp sleeve bore. Runtime model names: `VegaCoaxialMotor_Reinforced_Housing`, `_CoolingFinsLower`, `_CoolingFinsUpper`, `_MetalTrimLower`, `_MetalTrimUpper`, `_CopperAccent`, `_LowerOutput`, `_UpperOutput`, `_ArmClamp`, `_ArmClampBand`, and anchors `_TopPropellerMount` / `_BottomPropellerMount`. It has one visual top and one visual bottom propeller mounting point; top/bottom seat heights (module-local metres) are +0.0595 / -0.0770, so the upper propeller sits above the housing and the lower propeller below it on one shared vertical centerline. Selecting it automatically pairs a bottom open-bore CCW propeller (`/models/propellers/vega/coaxial/v{240,280,300}_lower_ccw.glb`) with a top standard CW propeller on the module anchors, using the M5010 motor-adapted hub/bearing adapter set present on every VEGA propeller. The coaxial motor root mounts its module centered at the arm end (`visual.position.y = 0`) without the standard arm-end adapter housing. Standard and coaxial installations reuse the existing motor/propeller staggered drop transitions and race-safe replacement controllers.

When a coaxial motor is selected, the additional under-pod stabilization stands (`VegaStabilizer_*`) and the standard flat arm-end mounting plate meshes are hidden; the approved main U-shaped landing skids and central frame/shell are untouched. Switching back to a standard motor restores the stands and standard mounting plates, removes obsolete coaxial geometry, restores the standard arm-end housing and standard motor seat height, and restores single-propeller mounting. This is a visual configuration rule only.

Coaxial performance calculations are intentionally unavailable: total mass, thrust, thrust-to-weight, power, current, voltage range and flight time return `undefined`; `validateConfiguration` emits one `coaxial-concept-unavailable` warning and skips fabricated electrical/thrust checks; mission recommendations are suppressed; Workshop/Results show `--`. Standard motor calculations remain unchanged.

### 7.4 ESCs (`escs.ts`)

| ID | Name | Topology | Mass, kg | Umin, V | Umax, V | Cont. current, A/ch | Peak current, A/ch |
|---|---|---|---:|---:|---:|---:|---:|
| `esc-v25` | V25 4-in-1 | `4in1` | 0.025 | 9 | 16.8 | 25 | 35 |
| `esc-v40` | V40 | `individual` | 0.04 | 11.1 | 25.2 | 40 | 55 |
| `esc-v55` | V55 | `individual` | 0.055 | 11.1 | 33.6 | 55 | 70 |
| `esc-v70` | V70 | `individual` | 0.08 | 14.8 | 50.4 | 70 | 90 |
| `esc-v90` | V90 | `individual` | 0.115 | 18.5 | 50.4 | 90 | 120 |
| `esc-v110` | V110 | `individual` | 0.16 | 22.2 | 50.4 | 110 | 140 |

Frame-class ESC selection pools (`escCompatibility.ts`): Aster 450 exposes only the central 4-in-1 `esc-v25`/`esc-v35`/`esc-v45` family; VEGA exposes only the individual `esc-v40`/`esc-v55`/`esc-v70` family (`VEGA_ESC_FAMILY_IDS`). Aster-specific V25/V35/V45 are hidden on VEGA and VEGA-only V40/V55/V70 are hidden on Aster; the remaining global catalog entries stay visible when no frame compatibility context exists. Electrical specifications in `escs.ts` are unchanged.

### 7.5 Batteries (`batteries.ts`)

| ID | Name | Mass, kg | Voltage, V | Capacity, Ah | Max continuous current, A |
|---|---|---:|---:|---:|---:|
| `battery-b4-4000` | B4 4000 | 0.4 | 14.8 | 4 | 110 |
| `battery-b4-6000` | B4 6000 | 0.58 | 14.8 | 6 | 160 |
| `battery-b6-5000` | B6 5000 | 0.72 | 22.2 | 5 | 200 |
| `battery-b6-10000` | B6 10000 | 1.35 | 22.2 | 10 | 320 |
| `battery-b8-12000` | B8 12000 | 2.05 | 29.6 | 12 | 400 |
| `battery-b12-16000` | B12 16000 | 3.9 | 44.4 | 16 | 640 |

Frame-class battery selection pools (`batteryCompatibility.ts`): Aster 450 exposes only its approved small top-tray family `battery-b4-4000` / `battery-b4-6000` / `battery-b6-5000` (`ASTER_BATTERY_FAMILY_IDS`). VEGA exposes only the three larger packs `battery-b6-10000` / `battery-b8-12000` / `battery-b12-16000` (`VEGA_BATTERY_FAMILY_IDS`); the Aster-specific small packs are excluded from VEGA and the VEGA packs are excluded from Aster. When no frame compatibility context is selected, all existing catalog entries remain available. Battery electrical specifications, mass, stop mappings and calculations are unchanged.

### 7.6 Electronics (`electronics.ts`)

| ID | Name | Category | Required | Mass, kg | Average power, W | Operating voltage, V |
|---|---|---|---:|---:|---:|---:|
| `electronics-flight-controller` | Flight Controller | control | yes | 0.05 | 3 | 5 |
| `electronics-gnss` | GNSS Module | navigation | yes | 0.035 | 1.5 | 5 |
| `electronics-rc-receiver` | RC Receiver | communication | yes | 0.018 | 0.8 | 5 |
| `electronics-camera` | Camera | imaging | no | 0.12 | 6 | 12 |
| `electronics-thermal-camera` | Thermal Camera | imaging | no | 0.28 | 12 | 12 |
| `electronics-gimbal` | Gimbal | stabilization | no | 0.48 | 18 | 12 |
| `electronics-lidar` | LiDAR | sensing | no | 0.25 | 28 | 24 |
| `electronics-multispectral-camera` | Multispectral Camera | imaging | no (VEGA Quad/Hexa optional) | 0.050 | 1.716 | 5.2 |

`operatingVoltage` is stored and displayed in electronics cards but is not currently used by calculations or validation, and is not compared with nominal propulsion battery voltage as a standalone compatibility rule. The Multispectral Camera values are owner-approved reference-based `PROJECT_ESTIMATE` simulation specifications from the MAPIR Survey3W RGN (NDVI) reference (not an exact MAPIR product; not manufacturer-verified; continuous active capture and external power assumed). Electronics accounting and optional-component impact previews live in `src/configurator/electronicsAccounting.ts`; missing/invalid data is never replaced with zero.

### 7.6.1 Agricultural Modules (`agriculturalModules.ts` + `configurator/agriculturalModules.ts`)

The workshop exposes a dedicated **Agricultural Modules** catalogue category (kind `agricultural`, ID `agricultural-modules`). It is limited to VEGA configurations under the **Agriculture** and **Custom Build** missions. The first implemented family is **Liquid Tanks**; sprayers, pumps and dispensing systems remain unimplemented future placeholders. Architecture: catalog data (`src/data/agriculturalModules.ts`), compatibility policy (`src/configurator/agriculturalModules.ts`), GLB/fill-profile mapping (`src/three/agriculturalModels.ts`), runtime mount controller (`src/three/components/agriculturalTankController.ts`) and dependency/catalogue integration via the shared optional-node/slot system.

| ID | Name | Family | Capacity | Empty component mass (simulation assumption) | Compatible VEGA arm layouts | Missions |
|---|---|---|---:|---:|---|---|
| `tank-vega-5l` | Compact Tank | Liquid Tanks | 5 L | 0.28 kg (estimated) | Quad (4 arms), Hexa (6 arms) | Agriculture, Custom Build |
| `tank-vega-10l` | Standard Tank | Liquid Tanks | 10 L | 0.45 kg (estimated) | Hexa (6 arms) only | Agriculture, Custom Build |
| `tank-vega-15l` | Extended Tank | Liquid Tanks | 15 L | 0.65 kg (estimated) | Hexa (6 arms) only | Agriculture, Custom Build |

- **Mass assumptions:** all three empty tank masses are conceptual simulator estimates marked `massEstimated: true` and surfaced in the catalogue as "(simulation estimate)" with data-status text. They are **not** authoritative manufacturer specifications. `getMassAccountingStatus()` reports missing component masses (for example a synthetic fixture with missing mass or an agricultural module without `emptyMassKg`) and the UI marks total mass "(incomplete)" without inventing values. The Multispectral Camera now carries reference-based simulation specifications and its estimated values are labelled with the approximate indicator.
- **Strict arm-count compatibility (simulator product-selection rules only, not validated real-world payload ratings):**
  - VEGA Quad (4 arms), standard or coaxial: Compact Tank 5 L only.
  - VEGA Hexa (6 arms), standard or coaxial: Compact, Standard and Extended tanks.
  - Compatibility uses the frame arm count (`rotorCount`), not propeller or motor counts. Coaxial layouts therefore keep the same limits.
  - No arm layout selected: selection is locked until Quad/Hexa is chosen.
  - Aster 450 and non-agricultural missions (Delivery, Inspection & Monitoring): Agricultural Modules are unavailable.
- **Exclusivity/transitions:** one tank at a time in the exclusive `underbody-payload` slot (also shared with future agricultural placeholders). Installation preserves the previous custom payload in `savedPayloadKg` and starts with an empty tank (`payloadKg = 0`). Replacement keeps the represented liquid volume when it fits, otherwise clamps it to the new capacity and returns a user-facing notice. Removing a tank (or reconciling it away after switching from Hexa to an incompatible Quad/Core/Aster configuration) removes its empty mass and liquid payload contribution, restores the previous custom payload and never silently substitutes another size.
- **Mass accounting:** `calculateTotalMass` adds the tank empty mass (`emptyMassKg`) once plus `payloadKg` (liquid mass) once. Liquid mass is never added twice: liquid tank mode mirrors volume into the existing `payloadKg` field using the simplified simulation conversion **1 L water = 1 kg**, while `savedPayloadKg` stays separate. Coaxial performance calculations remain unavailable as before.
- **Payload slider (global for all frames):** replaces the numeric-only gram input with a single reusable control (`src/ui/payloadControl.ts` + `src/configurator/payloadMode.ts`) showing label, editable decimal numeric input, horizontal slider, min/max labels, loading percentage and remaining capacity. Standard mode uses kg, range `0..frame.maxPayloadKg`, step `0.1`, allows manual overload for educational testing (slider thumb stays at maximum while the actual numeric value and frame-limit error are shown). Liquid tank mode reuses the same control with label "Liquid Volume", unit L, range `0..tank.capacityL`, step `0.1`, displays separate tank fill percentage, liquid mass, drone loading percentage and remaining payload capacity. Negative, NaN and infinite values are rejected; liquid input can never exceed tank capacity; when no frame is selected the slider is disabled. Visual loading bands: 0-60% green, >60-80% yellow, >80-100% orange, >100% red (visual indicators only; validator rules are unchanged). Frame payload limit and MTOW validation stay authoritative, plus a `tank-capacity-exceeded` guard error.
- **3D models / Blender:** three independent conceptual GLBs (`public/models/agricultural/tanks/vega_tank_compact_5l.glb`, `vega_tank_standard_10l.glb`, `vega_tank_extended_15l.glb`) built by `E:\Drone project\vega_medium\scripts\build_vega_tanks.py`, with editable sources under `components/tanks/` (including `vega_tank_family.blend`), exports under `exports/tanks/vega/`, and QA renders under `renders/tanks/`. Each has separate named geometry for exterior (semi-transparent milky plastic), molding/ribs, dark filler cap, mounting details, filling scale and liquid volume. Origin is the top center mounting plane; runtime attachment is VEGA frame-local `(0, 0.358, 0)` hanging inside the approved landing supports and below the existing cradle plate without resizing the frame or landing gear.
- **Dynamic liquid visualization:** the liquid mesh is not reloaded or rebuilt when payload changes. A runtime `MeshStandardMaterial` shader clips it in tank-local Y using a uniform fill surface; the fill-height mapping is inverted from a sampled cumulative volume profile of the actual irregular liquid mesh (`fillProfile` in `agriculturalModels.ts`), so volume fraction maps non-linearly to visible height. 0% hides the liquid completely; 25/50/75/100% fill the corresponding represented volume. Only the liquid uniform/visibility changes during slider interaction; the tank model and installation animation are untouched. GLB templates/geometries are cached and reused, runtime materials are cached per tank, old geometry is removed before replacement settles, and camera focus is restored; repeated install/replace/remove cycles do not duplicate tank geometry.

### 7.7 Compact Propeller Guards (`propellerGuards.ts`)

| ID | Name | Mass per guard, kg | Inner Ø, mm | Outer Ø, mm | Ring radial, mm | Ring vertical, mm |
|---|---|---:|---:|---:|---:|---:|
| `propguard-compact-9in` | 9" Compact Circular Guard | 0.01969 | 237 | 243 | 3 | 4 |
| `propguard-compact-8in` | 8" Compact Circular Guard | 0.01754 | 211 | 217 | 3 | 4 |

- A guarded propeller variant adds **one guard per rotor** (`quantity = rotorCount`).
  - 9" guarded variants: `4 × 0.01969 = 0.07876 kg`.
  - 8" guarded variant: `4 × 0.01754 = 0.07016 kg`.
- Masses are geometric estimates at 1.20 g/cm³ from the approved ring/strut topology, not measured production masses. The source topology remains 3,296 triangles; only the radial dimensions and section sizes changed.
- Actual radial tip clearances after the compact revision:
  - 9" two-blade P9045 (tip radius 115.0 mm) with 237 mm ID: **3.5 mm**.
  - 9" three-blade (tip radius 114.5 mm) with 237 mm ID: **4.0 mm**.
  - 8" three-blade (tip radius 102.0 mm) with 211 mm ID: **3.5 mm**.
- Guards are part of the propeller catalog via `Propeller.guardId`; there is no separate guard selection or configuration field.
- The mass model adds mass only. It does not claim an aerodynamic efficiency loss, because no measured coefficient exists.

---

## 8. Calculations (`src/configurator/calculator.ts`)

### 8.1 Constants and Conventions

```ts
export const BATTERY_RESERVE_RATIO = 0.20;
```

- 20% of battery energy is treated as an unavailable reserve.
- All functions are resilient to `undefined`, `NaN`, `Infinity`, and negative values. Invalid numbers are usually treated as 0, and impossible results are returned as `undefined`.
- A valid rotor count must be a positive integer.

### 8.2 Helpers

| Function | Purpose |
|---|---|
| `validNonNegative(value)` | Returns the value if finite and `>= 0`, otherwise 0. |
| `getRotorCount(configuration)` | Returns `rotorCount` if it is an integer `> 0`, otherwise `undefined`. |
| `calculateEscQuantity(esc, rotorCount)` | `0` without ESC; `1` for `4in1`; `rotorCount` for `individual` (or `0` if the count is unknown). |
| `calculateElectronicsPowerW(configuration)` | Sum of `averagePowerW` for all selected electronics; invalid values contribute 0. |

### 8.3 Mass

```text
totalMass =
    frame.weightKg
  + motor.weightKg × N
  + propeller.weightKg × N
  + guard.weightKg × N          # guard resolved from propeller.guardId
  + esc.weightKg × escQuantity
  + Σ electronics.weightKg
  + battery.weightKg
  + payloadKg
```

- `N` is the rotor count; if missing or invalid, it is 0.
- ESC mass is multiplied by physical quantity: one 4-in-1 or `N` individual units.
- The guard mass is resolved from the selected propeller's `guardId` and multiplied by `N` once. Plain propellers have no guard term. Aster X4 guarded variants add `4 × 0.01969 kg` (9-inch) or `4 × 0.01754 kg` (8-inch); no second guard field is read.
- If the result is not finite, 0 is returned.

### 8.4 Thrust and Thrust-to-Weight

```text
totalThrustKg = motor.maxThrustKg × N
thrustToWeight = totalThrustKg / totalMass
```

- `totalThrustKg` is returned only when a motor is selected, `N` is valid, and `maxThrustKg` is finite and `> 0`.
- `thrustToWeight` is returned only when mass is `> 0`.
- Thrust is in kgf and mass in kg, so the ratio is dimensionless.

### 8.5 Required Voltage Range

```text
requiredMin = max(motor.minVoltage, esc.minVoltage)
requiredMax = min(motor.maxVoltage, esc.maxVoltage)
```

- `undefined` if only the motor or only the ESC is selected.
- The range may be inverted (`min > max`); validation reports this separately.

### 8.6 Current and Power

| Field | Formula / condition |
|---|---|
| `motorAverageCurrent` | `motor.averageCurrent × N` when the motor and `N` exist |
| `motorMaxCurrent` | `motor.maxCurrent × N` when the motor and `N` exist |
| `electronicsPowerW` | Sum of electronics `averagePowerW` |
| `electronicsCurrent` | `electronicsPowerW / battery.voltage` when battery voltage is finite and `> 0` |
| `totalAverageCurrent` | `motorAverageCurrent + electronicsCurrent` only when both are defined |
| `totalMaxCurrent` | `motorMaxCurrent + electronicsCurrent` only when both are defined |
| `averagePowerW` | `battery.voltage × totalAverageCurrent` when the battery is valid |

Important: `CurrentPowerCalculations.averagePowerW` is power at average current, while `BasicPerformanceSummary.averagePowerW` is the **estimated hover power** described below. They are different quantities with the same field name in different interfaces.

### 8.7 Estimated Hover Power

`calculateEstimatedHoverPowerW` requires:

- a selected battery and motor;
- a valid `rotorCount`;
- `totalMassKg > 0`;
- `totalThrustKg > 0`;
- `battery.voltage > 0`;
- `motor.maxCurrent > 0`;
- all `electronics.averagePowerW` values finite and `>= 0`.

Formula:

```text
hoverThrustFraction = totalMassKg / totalThrustKg
```

If `hoverThrustFraction >= 1`, the function returns `undefined`: maximum thrust is not enough even theoretically.

```text
maxPropulsionPowerW = battery.voltage × motor.maxCurrent × N
propulsionPowerFraction = hoverThrustFraction ^ 1.5
estimatedHoverPowerW = maxPropulsionPowerW × propulsionPowerFraction
                     + electronicsPowerW
```

This is a simplified rotorcraft model, not a motor/propeller simulation. It does not account for propeller efficiency, blade profile, air density, altitude, temperature, etc.

### 8.8 Energy and Flight Time

```text
batteryEnergyWh = battery.voltage × battery.capacityAh
usableBatteryEnergyWh = batteryEnergyWh × (1 − 0.20)
estimatedFlightTimeMinutes =
    (usableBatteryEnergyWh / estimatedHoverPowerW) × 60
```

- Energy is returned only for positive finite voltage and capacity.
- Flight time is returned only for positive usable energy and hover power.

### 8.9 Summary

`calculateBasicSummary(configuration)` returns:

| Field | Source |
|---|---|
| `totalMassKg` | `calculateTotalMass` |
| `requiredVoltageMin` / `requiredVoltageMax` | `calculateRequiredVoltageRange` |
| `averageCurrentA` | `totalAverageCurrent` |
| `maximumCurrentA` | `totalMaxCurrent` |
| `averagePowerW` | `calculateEstimatedHoverPowerW` |
| `batteryEnergyWh` | `calculateBatteryEnergyWh` |
| `usableBatteryEnergyWh` | `calculateUsableBatteryEnergyWh` |
| `estimatedFlightTimeMinutes` | `calculateEstimatedFlightTimeMinutes` |
| `totalThrustKg` | `calculateTotalThrustKg` |
| `thrustToWeight` | `calculateThrustToWeight` |

### 8.10 Numeric Example from Tests

For a configuration with 4 kg mass, 8 kgf total thrust, 1000 W maximum propulsion power, and 10 W electronics:

```text
hover fraction = 4 / 8 = 0.5
0.5^1.5 ≈ 0.3535533905932738
P_hover ≈ 1000 × 0.3535533905932738 + 10 = 363.5533905932738 W
```

With a 10 V × 10 Ah = 100 Wh battery and a 20% reserve:

```text
t = (80 / 363.5533905932738) × 60 ≈ 13.20 min
```

`tests/flight-time.mjs` checks these values to `1e-9`.

---

## 9. Validation (`src/configurator/validator.ts`)

### 9.1 Message Format

```ts
type ValidationLevel = 'valid' | 'warning' | 'error';

interface ValidationMessage {
  level: ValidationLevel;
  code: string;
  message: string;
}
```

`valid` is not used by current rules; `validateConfiguration` returns only `warning`/`error` messages or an empty array.

### 9.2 Frame Limits (`validateFrameLimits`)

Only runs when a frame is selected:

| Condition | Level | Code |
|---|---|---|
| `payloadKg > frame.maxPayloadKg` | error | `frame-payload-exceeded` |
| `propeller.diameterInch > frame.maxPropellerDiameterInch` | error | `frame-propeller-diameter-exceeded` |
| `totalMass > frame.maxTakeoffWeightKg` | error | `frame-mtow-exceeded` |

Equality with limits is accepted. The propeller check runs only when a propeller is selected.

### 9.3 Voltage (`validateVoltageRequirements`)

| Condition | Level | Code |
|---|---|---|
| `motor` and `esc` exist but `requiredMin > requiredMax` | error | `motor-esc-voltage-incompatible` |
| battery voltage below `requiredMin` | error | `battery-voltage-too-low` |
| battery voltage above `requiredMax` | error | `battery-voltage-too-high` |

- Without a motor or ESC, the check returns an empty array.
- Without a battery, only motor/ESC compatibility is checked.
- Equality with boundaries is valid.

### 9.4 Current (`validateCurrentRequirements`)

| Condition | Level | Code |
|---|---|---|
| `motor.maxCurrent > esc.continuousCurrent` | error | `esc-continuous-current-too-low` |
| `totalMaxCurrent > battery.maxContinuousCurrent` | error | `battery-continuous-current-too-low` |

- ESC comparison uses **continuous** current; peak headroom is not checked.
- `totalMaxCurrent` includes electronics current and requires a battery with a valid voltage.

### 9.5 Thrust-to-Weight (`validateThrustToWeight`)

| `T/W` value | Level | Code |
|---|---|---|
| `< 1.0` | error | `thrust-to-weight-insufficient` |
| `>= 1.0` and `< 1.3` | warning | `thrust-reserve-very-low` |
| `>= 1.3` and `< 1.6` | warning | `thrust-reserve-moderate` |
| `>= 1.6` | — | no message |

If `T/W` cannot be calculated (missing motor/rotors/mass), an empty array is returned.

### 9.6 Guarded Propellers (`validateGuardedPropeller`)

Runs only when `configuration.propeller.guardId` is set:

| Condition | Level | Code |
|---|---|---|
| The guard ID is not in the guard catalog | error | `prop-guard-model-invalid` |
| The selected frame is not Aster 450 | error | `prop-guard-frame-incompatible` |
| The nominal propeller tip does not have at least 3 mm radial room inside the guard | error | `prop-guard-propeller-incompatible` |

This is a safety layer, not only a UI filter. A persisted or programmatically injected guarded propeller on another frame is reported even though the UI hides it. There is no separate guard state to validate. The project has no configuration persistence; a legacy `propellerGuard` property from older saved data is ignored, because guards now require a guarded propeller ID.

### 9.7 Full Validation

```ts
validateConfiguration(configuration) = [
  ...validateFrameLimits,
  ...validateVoltageRequirements,
  ...validateCurrentRequirements,
  ...validateThrustToWeight,
  ...validatePropellerLoad,
  ...validateGuardedPropeller,
]
```

Message order is fixed: frame → voltage → current → thrust-to-weight → propeller load → guarded propellers.

---

## 10. Mission Recommendations (`recommendations.ts`)

### 10.1 Model

```ts
interface MissionRecommendation {
  level: 'info' | 'recommended' | 'warning';
  message: string;
}
```

- `mission === 'custom'` produces no recommendations.
- Before generating advice, the current validation issue codes are collected.
- Advice related to an already violated technical limit is suppressed.
- Duplicate messages are removed.
- Sorting priority: `warning` → `recommended` → `info`.
- Recommendations never mutate the configuration, calculations, or validation results.

### 10.2 Constants

```ts
AGRICULTURE_PAYLOAD_CAPACITY_KG = 5
AGRICULTURE_BATTERY_ENERGY_WH = 500
DELIVERY_PAYLOAD_CAPACITY_KG = 3
DELIVERY_PAYLOAD_RESERVE_RATIO = 0.8
DELIVERY_MTOW_RESERVE_RATIO = 0.85
DELIVERY_BATTERY_ENERGY_WH = 300
DELIVERY_THRUST_TO_WEIGHT = 1.8
PROFESSIONAL_FLIGHT_TIME_MINUTES = 15
PROFESSIONAL_BATTERY_ENERGY_WH = 200
PROFESSIONAL_EQUIPMENT_IDS = ['electronics-camera',
  'electronics-thermal-camera', 'electronics-lidar']
```

`hasBatteryIssue(issues)` treats these as battery-related:

- `battery-voltage-too-low`
- `battery-voltage-too-high`
- `battery-continuous-current-too-low`
- `motor-esc-voltage-incompatible`

### 10.3 Agriculture

| Condition | Level | Message |
|---|---|---|
| `frame.maxPayloadKg < 5` and no `frame-payload-exceeded` | recommended | Consider a frame with higher payload capacity for agricultural use. |
| Frame allows 6 or 8 rotors and no `thrust-to-weight-insufficient` | info | Six or eight rotors can help lift heavier agricultural payloads. |
| Battery energy `< 500 Wh` and no battery issue | recommended | Consider a higher-energy battery for agricultural missions. |

Boundaries are inclusive: 5 kg and 500 Wh no longer trigger advice. Full battery energy is used, not usable energy.

### 10.4 Delivery

| Condition | Level | Message |
|---|---|---|
| `frame.maxPayloadKg < 3` and no `frame-payload-exceeded` | recommended | Consider a frame with higher payload capacity for delivery missions. |
| `payloadKg > 0.8 × maxPayloadKg`, no `frame-payload-exceeded`, and `maxPayloadKg >= 3` | recommended | Consider more payload capacity for a larger delivery reserve. |
| `totalMass > 0.85 × maxTakeoffWeightKg` and no `frame-mtow-exceeded` | recommended | Consider a higher takeoff weight limit for more delivery reserve. |
| Battery energy `< 300 Wh` and no battery issue | recommended | Consider a higher-energy battery for delivery missions. |
| `T/W < 1.8` and no `thrust-to-weight-insufficient`, `thrust-reserve-very-low`, or `thrust-reserve-moderate` | recommended | A higher thrust reserve is recommended for delivery missions. |
| `rotorCount === 4`, frame allows 6 or 8, no `thrust-to-weight-insufficient` | info | Six or eight rotors can help lift heavier delivery payloads. |

### 10.5 Professional

`optionalIds` contains IDs of selected non-required electronics only.

| Condition | Level | Message |
|---|---|---|
| No camera, thermal camera, or LiDAR among optional electronics | recommended | Consider a camera, thermal camera or LiDAR for professional missions. |
| Camera is present but `electronics-gimbal` is not | recommended | Consider a gimbal for steadier camera images. |
| Flight time `< 15 min`, energy `>= 200 Wh`, no battery issue | recommended | Consider reducing weight or power use for longer professional flights. |
| Energy `< 200 Wh` and no battery issue | recommended | Consider a higher-energy battery for professional missions. |

At low energy, the generic endurance advice is replaced by the more specific battery advice. Mission equipment is recognized by stable ID, not display name. A gimbal alone does not count as mission equipment.

---

## 11. Rotor Selection (`frameSelection.ts`)

```ts
resolveRotorCount(frame, requested, autoSelectSingle = true)
```

Logic:

1. No frame → `undefined`.
2. `requested` is in `frame.allowedRotorCounts` → return it.
3. Otherwise, if `autoSelectSingle === true` and the frame has exactly one allowed count → return it.
4. Otherwise → `undefined`.

Usage:

- **UI** (`ui/componentSelectors.ts`) uses the default `autoSelectSingle = true`: Aster 450 immediately selects 4 rotors.
- **3D layer** (`frameModels.ts`) passes `false`: if the user has not chosen a count yet, the viewer must not assume a Quad layout; it loads the frame base asset.

Tests verify that an incompatible request (for example, 8 for Aster 680) returns `undefined` rather than the nearest value.

---

## 12. User Interface (`src/ui/*`)

### 12.1 Mission Selection

The application opens with four mission cards: **Agriculture**, **Inspection & Monitoring**,
**Delivery** and **Custom Build**. Choosing a mission filters available frames and optional
electronics, reconciles incompatible selections, and enters the workshop.

### 12.2 Interactive Workshop Layout

- **3D viewport** with Three.js workbench, OrbitControls (orbit, zoom, top/reset), clickable ghost
  markers and installed-component selection, plus the shared asset loading/error notice.
- **Build information card** showing mission, frame, propulsion architecture, build progress, total
  mass, mass/MTOW ratio, estimated flight time and the global payload control. The card scrolls when
  content exceeds available height.
- **Camera controls** for zoom/top/reset and VEGA RGB preview/tilt/auto-tilt/raise-lower cover/show
  internals controls when applicable.
- **Contextual catalogue panel** listing categories and inspectable options with specifications,
  compatibility states, missing prerequisites and install/replace/remove actions.
- **Simulation demonstrations panel** exposing available Aster flight demos and VEGA agricultural demos.
- **Workshop session** tracks mission vs workshop screen and workshop vs advanced mode while sharing
  the same configuration object.

### 12.3 Global Payload Control

- Standard mode: label `Payload`, unit `kg`, range `0..frame.maxPayloadKg`, step `0.1`.
- Liquid tank mode: label `Liquid Volume`, unit `L`, range `0..tank.capacityL`, step `0.1`, using
  1 L water = 1 kg for the educational simulation.
- Both modes provide a synchronized horizontal slider and editable decimal numeric input, min/max
  labels, loading/fill percentage, remaining capacity and inline error messaging. Invalid/negative/
  NaN/infinite values are rejected; tank capacity can never be exceeded.
- Visual loading bands (green <=60%, yellow <=80%, orange <=100%, red >100%) are indicators only;
  frame payload and MTOW validation remain authoritative. Changing payload updates mass immediately
  and never replays tank installation animations.
- Drone payload load percentage and tank fill percentage are displayed as separate concepts.

### 12.4 Catalogue, Ghost Markers and Compatibility

- Ghost markers are cyan translucent silhouettes/markers for available components; they never enter
  calculations. Clicking a marker opens the matching category; clicking an installed component does
  the same.
- Ghosts exist for uninstalled selectable/locked categories such as frame, rotor layout, propulsion,
  power, optional electronics and agricultural modules. VEGA suppresses LiDAR/thermal ghost icons
  while retaining their catalogue entries; VEGA ESC/battery ghosts align with internal bay slots.
- Catalogue states are `installed`, `available`, `locked`, or `unavailable`; locked/unavailable
  reasons and missing prerequisites are shown inline.
- Only one liquid tank can be installed (exclusive underbody slot), and replacement/removal payload
  transitions are explained with notices.

### 12.5 Camera Preview and Demonstrations

- Shared `cameraPreviewController.ts` renders sharp 640×360 PiP and 1920×1080 expanded previews with
  RGB, gimbal, thermal and multispectral presentation modes.
- VEGA agricultural RGB and multispectral demos expose stage/scan/legend/report panels, square-field
  minimap, camera mode switching and demo controls (pause/restart/expand/exit/replay/return). They
  preserve flight position, scan progress, camera framing and preview state while switching modes.

---

## 13. CSS and Visual Design (`src/style.css`)

- Dark theme: background `#090d13`, panels `#111721` / gradients, blue accents `#3c82f6` / `#438fff`, text `#e7edf7`.
- Font stack: `Inter, ui-sans-serif, system-ui, ...`.
- `body` has a radial gradient in the upper-right corner.
- `.app-shell` is a full-height flex column (`100dvh`).
- `.workspace` is a three-column CSS Grid:
  `clamp(250px, 17vw, 320px) minmax(0, 1fr) clamp(280px, 23vw, 380px)`.
- Panels have a `#202a38` border, 14 px radius, shadow, and `overflow: hidden`; left and right panels scroll independently.
- Decorative elements: `DC` brand mark, diamond pattern in the configuration heading, circular Summary marker, gradient top strips.
- Progress bar: 4 px, blue-to-cyan gradient, 180 ms width animation.
- Custom select: dark gradient, status dot, chevron, separate menu with a checkmark on the selected option.
- Electronics checkboxes are styled with `appearance: none` and pseudo-elements.
- Parameter grid: two columns, eight rows; highlighted cards for mass/flight time/T/W/performance; full-width status card with scrollable messages.
- Responsive rules:
  - `<= 950px`: two columns, right panel full width, four-column parameter grid;
  - `<= 700px`: one column, 430 px 3D area, two-column parameter grid;
  - `<= 460px`: single-column checkboxes, 360 px 3D area.
- There is no light theme.

Screenshots at the repository root:

| File | Size | Content |
|---|---|---|
| `img.png` | 1976×1181 | General view: Aster 450, 4 rotors, motor selected, empty propeller/ESC/battery, Summary and Professional advice |
| `img_1.png` | 2557×1261 | Initial screen with an empty configuration and neutral Quad frame |
| `img_2.png` | 432×427 | Summary panel fragment |
| `img_3.png` | 347×1272 | Full left Configuration panel |

---

## 14. 3D Subsystem

### 14.1 Scene Initialization (`scene.ts` + `scene/createSceneEnvironment.ts`)

`initializeScene(container, initialRotorCount?, initialFrameId?)`:

- creates a `THREE.Scene` with background `0x0b1018` and `Fog(0x0b1018, 10, 24)`;
- creates `PerspectiveCamera(45, 1, 0.1, 100)` at `(4.5, 3.4, 5.5)`;
- creates `WebGLRenderer({ antialias: true })`, `pixelRatio = min(devicePixelRatio, 2)`, sRGB output, PCFSoftShadowMap;
- adds `HemisphereLight(0xbfd8ff, 0x202735, 1.8)`;
- adds `DirectionalLight(0xffffff, 2.4)` at `(4, 7, 3)` with shadows;
- adds `GridHelper(12, 24, 0x3c82f6, 0x263140)` at `y = -0.51`;
- creates `OrbitControls` from `controls.ts`:
  - damping 0.06;
  - min/max distance 3/14 (later recalculated for the model);
  - `maxPolarAngle = π × 0.48`;
  - target `(0, 0.35, 0)`.

### 14.2 Camera Framing

`frameModel(resetView)`:

- reads the model bounding box;
- computes center and bounding-sphere radius;
- accounts for vertical and horizontal FOV;
- `fitDistance = radius / sin(min(fov)/2) × 1.2`;
- on `resetView`, positions the camera along `(4.5, 3.4, 5.5)`; otherwise preserves the current direction;
- updates `controls.target`, `minDistance = radius × 1.2`, `maxDistance = max(14, distance × 3)`, near/far;
- runs on model load, resize, and assembly exit.

### 14.3 Loading and Caches

| Cache | Key | Value |
|---|---|---|
| `modelCache` | Frame path | `Promise<Group>` |
| `motorCache` | Motor path | `Promise<Group>` |
| `escCache` | ESC path | `Promise<Group>` |
| `batteryCache` | Battery path | `Promise<Group>` |
| `propellerCache` | Propeller/cap path | `Promise<Group>` |
| `propGuardCache` | Guard GLB path | `Promise<Group>` |
| `assemblyCache` | Animation path | `Promise<GLTF>` |

Rules:

- requesting the same path again returns the cached promise;
- failures remove the cache entry so loading can be retried;
- cached templates are cloned with `clone(true)`, so instance transforms do not corrupt the cache;
- cloned GLB geometry/materials are shared and not disposed; the procedural fallback disposes its own geometry/materials when replaced.

### 14.4 Model Resolution

#### Frames (`frameModels.ts`)

For `frame-aster-450`:

| Condition | GLB | Anchors |
|---|---|---|
| No layout selected / incompatible | `/models/frames/aster-450/aster_450_base.glb` | `SmallQuad_CameraMount`, `SmallQuad_AntennaMount` |
| 4 rotors | `/models/frames/aster-450/aster_450_quad.glb` | 10 anchors: `SmallQuad_MotorMount_01..04`, `SmallQuad_CameraMount`, `SmallQuad_AntennaMount`, `SmallQuad_BatteryMount`, `SmallQuad_ESCMount`, `SmallQuad_FlightControllerMount`, `SmallQuad_GNSSMount`, `SmallQuad_RCReceiverMount` |

Other/unknown frames use `genericFrames`:

| Layout | GLB |
|---|---|
| 4 | `/models/quad_frame.glb` |
| 6 | `/models/hexa_frame.glb` |
| 8 | `/models/octo_frame.glb` |
| Not selected | `/models/quad_frame.glb` (base) |

`resolveFrameModel(frameId, rotorCount)`:

1. Finds the frame in the catalog.
2. Resolves the layout with `resolveRotorCount(frame, rotorCount, false)`.
3. If the layout is explicit, returns its path and `rotorCount`.
4. Otherwise returns the base asset and `rotorCount: undefined`.

Missing anchors do not break loading: the scene logs `console.warn` with missing names.

`SmallQuad_ESCMount` is the front-central mount used during ESC installation. `SmallQuad_BatteryMount`
is the rear-central mount, and `SmallQuad_AntennaMount` is the rear-right external antenna mount
under `SmallQuad_AntennaBase`.

#### Motors (`motorModels.ts`)

| ID | GLB | Required source signature |
|---|---|---|
| `motor-m2216` | `/models/motors/small/small_motor_open.glb` | `SmallMotorOpen_Base` |
| `motor-m2814` | `/models/motors/small/m2814_700kv.glb` | `SmallMotor_M2814_Base` |
| `motor-m3110` | `/models/motors/small/m3110_650kv.glb` | `SmallMotor_M3110_Base` |
| `motor-m3508`, `motor-m4012`, `motor-m5010`, `motor-m6215` | `/models/motors/medium/m3508_580kv.glb`, `m4012_400kv.glb`, `m5010_320kv.glb` (standard VEGA family; M6215 fallback) | `MediumMotor_M3508_Base`, `MediumMotor_M4012_Base`, `MediumMotor_M5010_Base` |
| `motor-vega-coaxial-reinforced` | `/models/motors/medium/vega_coaxial_reinforced.glb` | `VegaCoaxialMotor_Reinforced_Housing` |

`resolveMotorAsset(id)` returns the immutable descriptor (`id`, `path`, `signature`). The motor controller validates the signature after loading and records `motorId`, `motorUrl` and `sourceSignature` in runtime `userData`. A wrong or stale asset therefore fails loudly instead of silently rendering another variant. The cache remains keyed by the resolved GLB URL, so each approved motor has an independent cached source scene.

#### Propellers (`propellerModels.ts`)

| ID | CW | CCW | Blades |
|---|---|---|---|
| `propeller-p9045` | `/models/propellers/small/small_propeller_cw.glb` | `/models/propellers/small/small_propeller_ccw.glb` | 2 |
| `propeller-p8038-3` | `/models/propellers/small/8in-3blade/cw.glb` | `/models/propellers/small/8in-3blade/ccw.glb` | 3 |
| `propeller-p9045-3` | `/models/propellers/small/9in-3blade/cw.glb` | `/models/propellers/small/9in-3blade/ccw.glb` | 3 |
| `propeller-vega-v240` | `/models/propellers/vega/v240_cw.glb` | `/models/propellers/vega/v240_ccw.glb` | 2 |
| `propeller-vega-v280` | `/models/propellers/vega/v280_cw.glb` | `/models/propellers/vega/v280_ccw.glb` | 2 |
| `propeller-vega-v300` | `/models/propellers/vega/v300_cw.glb` | `/models/propellers/vega/v300_ccw.glb` | 2 |

- The removed three-blade VEGA assets (`v280_tri_*`) are not mapped at runtime; their backup lives under `E:\Drone project\vega_medium\backups\removed_vega_three_blade_v280_tri\`.
- Coaxial lower halves are mapped additionally per VEGA model via `resolveVegaCoaxialLowerModel`: `/models/propellers/vega/coaxial/v240_lower_ccw.glb`, `v280_lower_ccw.glb`, `v300_lower_ccw.glb` (open 16.5 mm bore, matching two-blade CCW planforms/diameters, matching `Hub_*`/`Bearing_*` motor variants). The upper half reuses the standard CW asset above.
- The existing P9045 two-blade pair is unchanged.
- The 8-inch three-blade asset is 204.0 mm; the 9-inch three-blade asset is 229.0 mm. No size normalization is applied.
- Runtime roots carry `propellerId`, `handedness`, `bladeCount` and `assetUrl` in `userData`.
- `PROPELLER_CAP_PATH = /models/propellers/small/small_prop_retaining_cap.glb` and remains shared by all Aster variants only.
- `ASTER_PROPELLER_HANDEDNESS = ['cw', 'ccw', 'cw', 'ccw']`.
- Code comment: motors `01` lower left, `02` lower right, `03` upper right, `04` upper left.
- VEGA uses its own handedness arrays `['cw','ccw','cw','ccw']` for Quad and `['cw','ccw','cw','ccw','cw','ccw']` for Hexa, alternating around both circles.
- Each VEGA propeller GLB contains three editable motor-adapted low-profile hub shells (`<root>_Hub_M3508`, `<root>_Hub_M4012`, `<root>_Hub_M5010`), blades and an integrated retaining cap plus a `PropellerMount` anchor. No Aster cap or extra nut is instantiated on VEGA, so there is no duplicated retaining hardware. Runtime `VegaPropeller_<layout>_<slot>` groups attach directly to each motor's `VegaMotor_<layout>_<slot>_PropellerMount`, inheriting the motor-specific seat height (31 / 39 / 51 mm for M3508 / M4012 / M5010); `applyVegaHubVariant` selects just the matching hub shell for the installed motor (`propellerHubs.ts`). The hub is a rounded low-profile graphite cap with a lower skirt extending 3.5-5.5 mm below the mounting plane to visually surround the upper motor while preserving a visible rotating/stationary gap and keeping lower motor fins, copper windings, ventilation openings and mounting hardware visible.
- VEGA propeller installation uses the existing `SelectionPlayback` infrastructure through `createStaggeredSeatPlayback`: coordinated staggered drop from 95 mm above the anchor with handedness-aligned spin over 0.28 s base + 0.06 s stagger, matching the existing propeller timing constants. Replacement and rapid switching clear old instances before loading; completing a VEGA motor install/motor swap retries the selected propeller stage on the new anchors.
- VEGA coaxial runtime roots are named `VegaCoaxialPropeller_<layout>_<slot>_Bottom` / `_Top`, parented to the compact coaxial module anchors `VegaMotor_<layout>_<slot>_BottomPropellerMount` and `VegaMotor_<layout>_<slot>_TopPropellerMount` (module-local heights -0.077 / +0.0595 m around the arm centerline). Each arm has one `VegaMotor_<layout>_<slot>` root containing one `SelectedMotorVisual_<layout>_<slot>` arm-centered compact coaxial module visual (no standard arm-end adapter housing clone; standard mounting plate meshes hidden while coaxial is active); total mounted propellers are `2 × armCount` (8 Quad X8 / 12 Hexa X12) and motor blocks are `armCount` (4/6). `rotorCount` remains 4/6.
- Reinforced coaxial motor Blender source: `E:\Drone project\vega_medium\components\motors\vega_coaxial_motor_reinforced.blend` generated by `scripts\build_vega_coaxial_motors.py`; workspace export `exports\motors\vega_coaxial_reinforced.glb`; runtime GLB `public/models/motors/medium/vega_coaxial_reinforced.glb`. QA data: `qa/vega_coaxial_motors_build.json`, `qa/vega_coaxial_motors_clearance.json`. Removed three-variant coaxial motor assets are preserved in `backups\removed_three_coaxial_motor_variants\`.
- VEGA internal electronics kit Blender source: `E:\Drone project\vega_medium\components\electronics\vega_internal_electronics.blend` generated by `scripts\build_vega_internal_electronics.py`; workspace export `exports\electronics\vega_internal_electronics.glb`; runtime GLB `public/models/electronics/vega/vega_internal_electronics.glb`. QA data: `qa/vega_internal_electronics_build.json`. Evidence renders under `E:\Drone project\vega_medium\renders\`: `vega_internal_closed_shell.png`, `vega_internal_open_shell.png`, `vega_internal_electronics_top.png`, `vega_internal_electronics_perspective.png`, `vega_external_rc_antenna_closeup.png`, `vega_quad_hexa_internals_comparison.png` (and alias `vega_quad_hexa_comparison.png`).
- VEGA integrated front RGB camera source: `E:\Drone project\vega_medium\components\electronics\vega_rgb_camera.blend` generated by `scripts\build_vega_rgb_camera.py`; workspace export `exports\electronics\vega_rgb_camera.glb`; runtime GLB `public/models/electronics/vega/vega_rgb_camera.glb`. Includes side trunnion pivot detail and runtime dynamic pitch tilt (`-30°` down / `+10°` up, smooth manual tilt + Auto Tilt sweep). QA data: `qa/vega_rgb_camera_build.json`. Evidence renders under `E:\Drone project\vega_medium\renders\`: `vega_rgb_camera_standalone.png`, `vega_rgb_camera_tilt_range.png`, `vega_rgb_camera_front_closeup.png`, `vega_quad_rgb_camera_front.png`, `vega_hexa_rgb_camera_front.png`, `vega_rgb_camera_open_shell.png`, `vega_standard_vs_coaxial_rgb_camera.png`.
- Blender sources for propellers: `E:\Drone project\vega_medium\components\propellers\vega_prop_{v240,v280,v300}_{cw,ccw}.blend` (6 active standard files) generated by `E:\Drone project\vega_medium\scripts\build_vega_propellers.py`; coaxial lower sources under `components\propellers\coaxial\vega_coax_prop_{v240,v280,v300}_lower_ccw.blend` generated by `scripts\build_vega_coaxial_props.py`; workspace exports under `exports\propellers\` and `exports\propellers\coaxial\`. Removed V280 Tri sources are preserved in the backup folder. Evidence renders under `E:\Drone project\vega_medium\renders\`: coaxial motor redesign set `vega_coaxial_motor_standalone.png`, `vega_coaxial_motor_side_view.png`, `vega_coaxial_motor_side_closeup.png`, `vega_coaxial_arm_housing_perspective.png`, `vega_standard_vs_coaxial_motor_comparison.png`, `vega_quad_coaxial_motors.png`, `vega_hexa_coaxial_motors.png`, `vega_coaxial_motor_propeller_closeup.png`, plus the earlier propeller family/closeup/standard renders. Updated legacy coaxial aliases `vega_coaxial_concept_closeup.png`, `vega_quad_coaxial_concept.png`, `vega_hexa_coaxial_concept.png` point to the new arm-centered compact-module visuals.

#### ESCs (`escModels.ts`)

| ID | GLB | Root |
|---|---|---|
| `esc-v25` | `/models/escs/small/esc_v25_4in1.glb` | `SmallESC_V25` (Aster 450) |
| `esc-v35` | `/models/escs/small/esc_v35_4in1.glb` | `SmallESC_V35` (Aster 450) |
| `esc-v45` | `/models/escs/small/esc_v45_4in1.glb` | `SmallESC_V45` (Aster 450) |
| `esc-v40` | `/models/escs/vega/esc_v40.glb` | `VegaESC_V40` (VEGA) |
| `esc-v55` | `/models/escs/vega/esc_v55.glb` | `VegaESC_V55` (VEGA) |
| `esc-v70` | `/models/escs/vega/esc_v70.glb` | `VegaESC_V70` (VEGA) |
| Others | `undefined` | - |

`resolveVegaEscAsset(id)` returns the immutable VEGA asset descriptor (`id`, `path`, `root`, `label`). Each VEGA ESC ID maps to its own distinct conceptual GLB; source `.blend` files live in `E:\Drone project\vega_medium\components\escs\vega_esc_{v40,v55,v70}.blend` and workspace exports under `exports\escs\vega\`. Evidence renders: `vega_esc_v40_standalone.png`, `vega_esc_v55_standalone.png`, `vega_esc_v70_standalone.png`, `vega_esc_family_comparison.png`, `vega_internal_electronics_v40.png`, `vega_internal_electronics_v55.png`, `vega_internal_electronics_v70.png`, `vega_quad_esc_overview.png`, `vega_hexa_esc_overview.png`, `vega_quad_hexa_esc_overview.png`.

#### Batteries (`batteryModels.ts`)

| ID | GLB | Root |
|---|---|---|
| `battery-b4-4000` | `/models/batteries/small/battery_light_b4-4000.glb` | Aster 450 small pack |
| `battery-b4-6000` | `/models/batteries/small/battery_balanced_b4-6000.glb` | Aster 450 small pack |
| `battery-b6-5000` | `/models/batteries/small/battery_endurance_b6-5000.glb` | Aster 450 small pack |
| `battery-b6-10000` | `/models/batteries/vega/vega_battery_b6_10000.glb` | `VegaBattery_B6_10000` (VEGA) |
| `battery-b8-12000` | `/models/batteries/vega/vega_battery_b8_12000.glb` | `VegaBattery_B8_12000` (VEGA) |
| `battery-b12-16000` | `/models/batteries/vega/vega_battery_b12_16000.glb` | `VegaBattery_B12_16000` (VEGA) |
| Others | `undefined` | - |

`resolveVegaBatteryAsset(id)` returns the immutable VEGA asset descriptor (`id`, `path`, `root`, `label`). Each VEGA battery ID maps to its own distinct conceptual hard-case GLB with rounded graphite housing, integrated carrying handle, LED charge indicator and protected connector; Aster soft-pack mappings and tray-stop positions are unchanged. Source `.blend` files live in `E:\Drone project\vega_medium\components\batteries\vega_battery_{b6-10000,b8-12000,b12-16000}.blend`; workspace exports under `exports\batteries\vega\`. Evidence renders: `vega_battery_b6_10000_standalone.png`, `vega_battery_b8_12000_standalone.png`, `vega_battery_b12_16000_standalone.png`, `vega_battery_family_comparison.png`, `vega_internal_battery_b6_10000.png`, `vega_internal_battery_b8_12000.png`, `vega_internal_battery_b12_16000.png`, `vega_battery_closed_shell_overview.png`, `vega_quad_battery_overview.png`, `vega_hexa_battery_overview.png`, `vega_quad_hexa_battery_overview.png`.

The battery-only installation motion is:

`BATTERY_MOTION_PATH = '/models/animations/aster-450/aster450_battery_assembly.glb'`

This asset contains one battery pack and one `SmallQuad_Battery` clip. It is not a duplicate complete scene.

#### Compact Propeller Guards (`propGuardModels.ts`)

| ID | GLB | Source root |
|---|---|---|
| `propguard-compact-9in` | `/models/prop-guards/small/compact_prop_guard_9in.glb` | `SmallQuad_PropGuard_Compact_9in` |
| `propguard-compact-8in` | `/models/prop-guards/small/compact_prop_guard_8in.glb` | `SmallQuad_PropGuard_Compact_8in` |

The mapping is explicit: `resolvePropellerGuardModel(id)` never infers an asset from a display name. Both variants keep the approved 3,296-triangle ring/strut topology but use compact radial dimensions:

| Variant | Inner Ø | Outer Ø | Radial section | Vertical section |
|---|---:|---:|---:|---:|
| 9-inch | 237 mm | 243 mm | 3 mm | 4 mm |
| 8-inch | 211 mm | 217 mm | 3 mm | 4 mm |

Both GLBs contain `PropGuard_Ring`, `PropGuard_Strut_A..D`, `PropGuard_Mount` and four `PropGuard_MountPad_*` nodes. Runtime scale stays `1,1,1`.

#### Full Assembly (`assemblyModels.ts`)

| Condition | GLB |
|---|---|
| `frame-aster-450` + 4 rotors | `/models/animations/aster-450/aster450_full_assembly.glb` |
| Otherwise | `undefined` |

### 14.5 Procedural Fallback Model (`droneModel.ts`)

`createDroneModel(rotorCount)` accepts only 4, 6, or 8; otherwise it throws `RangeError`.

Parameters:

- `ARM_LENGTH = 1.7`;
- body `BoxGeometry(0.85, 0.28, 0.85)`;
- arm `BoxGeometry(1.7, 0.12, 0.14)`;
- motor `CylinderGeometry(0.14, 0.14, 0.24, 16)`;
- propeller `BoxGeometry(0.95, 0.035, 0.1)`;
- motors are evenly distributed on a circle, arms run from the center to the motors, propellers sit above the motors;
- all meshes receive `castShadow` and `receiveShadow`;
- materials: blue frame, gray motor, light propeller.

The fallback is used when the frame GLB fails to load. `replaceFrame` resets `requestedModelPath = undefined` so a later attempt can retry.

### 14.6 Component Mounting

General conditions for modular mounting:

- a current frame exists and is fully assembled;
- it is not a fallback;
- `currentFrameId === 'frame-aster-450'`;
- `currentRotorCount === 4`;
- loaded frame and rotor count match the current values;
- an approved GLB exists for the component.

If a condition fails, the function exits silently (with `console.warn` in some cases), and the readiness promise resolves.

#### Motors

- For each of the four anchors `SmallQuad_MotorMount_01..04`, a group `SmallQuad_Motor_01..04` is created.
- The GLB is cloned inside; the visual node is named `SelectedMotorVisual_XX`.
- The model-specific propeller anchor is resolved structurally (any `*_PropellerMount` node) and aliased to `SmallQuad_MotorXX_PropellerMount`. This preserves the M2216 27.0 mm, M2814 29.0 mm and M3110 29.5 mm seating planes without hardcoding a vertical offset.
- Changing motors clears the old propellers first; after the selected motor animation seats the new motors, the propeller stage is replayed on the new model-specific anchors.
- All meshes receive shadows.
- Motors start hidden and become visible after animation preparation, or immediately when no clips are available.
- `motorAssembled` becomes `true` after mounting/animation, then propellers are mounted.

#### Propellers and Caps

- Requires an assembled frame, assembled motors, exactly four motors, Aster 450 + 4.
- For each motor, `SmallQuad_MotorXX_PropellerMount` is resolved.
- Created objects:
  - `SmallQuad_Propeller_XX` — root group with local `+Z` along the shaft (`x = -π/2` rotation), containing the CW/CCW visual;
  - `SmallQuad_PropNut_XX` — retaining cap, containing `SelectedPropNutVisual_XX` and mesh `SmallQuad_PropNut_XX_Mesh`.
- Visuals receive shadows.
- When animation is available, `preparePropellerInstallation` is used.
- Missing anchors produce a warning and no propellers.

#### ESC

- Uses the new front-central `SmallQuad_ESCMount` at glTF `[0.012, 0.014, 0.012]`, rotated 180° about Y.
- Creates one group `SmallQuad_ESC_4in1` (not four separate ESCs).
- Visual is `SelectedEscVisual_4in1`.
- The ESC has moved into the battery's former central zone; the battery has moved rearward.
- When animation is available:
  - `SmallQuad_TopPlate` becomes temporarily transparent (opacity 0.28, `depthWrite = false`), with cloned materials;
  - the camera temporarily focuses on the ESC mount (`minDistance = 0.08`) and is restored afterward.
- On completion or missing animation, materials/camera are restored and the next stage starts.
- Final clearances: frame 2.25 mm, TopPlate 2.25 mm, BottomPlate 3.0 mm, battery 3.10 mm, required electronics 5.75 mm; zero triangle intersections.

#### Battery

- Mapped catalog ID: `battery-b4-4000` (B4 4000, 14.8 V, 4 Ah, 0.4 kg).
- Standalone model: one unified wrapped pack with the XT60 connector, pins and red/black cable pair kept in the battery hierarchy.
- Anchor: the new rear-central `SmallQuad_BatteryMount` at glTF `[0, 0.0114, -0.0488]`, 90° pack orientation.
- Group: `SmallQuad_Battery`; visual: `SelectedBatteryVisual`.
- The connector now exits the rear red bracket at approximately glTF `[0, 0.0204, -0.0968]` and remains externally accessible.
- One battery only. The battery starts hidden and slides rearward into the rear bay.
- Uses the battery-only motion asset, not the full assembly asset.
- During installation the TopPlate becomes temporarily transparent (opacity 0.22, `depthWrite = false`) and the camera focuses on the rear battery bay; both are restored after seating.
- Final clearances: TopPlate 1.175 mm, BottomPlate 0.40 mm, ESC 3.10 mm, required electronics 4.675 mm; zero triangle intersections.
- Can trigger the next stage (motors) after completion.

#### Rear RC Antenna

- Compact black “lollipop” antenna on a short outward/rearward mast, not the old tall central stick.
- Mount: `SmallQuad_AntennaMount` at local `[0.012, 0.0397, -0.005]` under `SmallQuad_AntennaBase`; world `[0.012, 0.0397, -0.108]`.
- Antenna runtime root: `SmallQuad_RCAntenna`; it is a companion of the required RC Receiver and is not selectable.
- Final clearances: frame 0.20 mm, required electronics 40.0 mm, nearest rear-right propeller swept disk 9.01 mm; zero triangle intersections.

#### Optional Front Camera and Gimbal

- **Camera only:** `small_rgb_camera.glb` installs directly on `SmallQuad_CameraMount`. Its side pivot flanges seat into the two red front holders.
- **Camera + Gimbal:** the direct camera is not created. `small_gimbal_camera.glb` installs through `SmallQuad_GimbalMount` and `SmallQuad_CameraMount`; the rounded camera seats into the gimbal cradle afterwards.
- The gimbal is a compact 2-axis yoke: fixed outer frame, yaw pivot `SmallQuad_GimbalYaw`, pitch pivot `SmallGimbal_PitchAxis`, inner cradle, and camera root `SmallQuad_GimbalCamera`.
- Anchors exposed by the combined GLB: `SmallQuad_Gimbal`, `SmallQuad_GimbalMount`, `SmallQuad_GimbalYaw`, `SmallGimbal_OuterFrame`, `SmallGimbal_InnerCradle`, `SmallGimbal_PitchAxis`, `SmallQuad_GimbalCamera`, `SmallGimbal_CameraMount`, `SmallGimbal_LeftFlange`, `SmallGimbal_RightFlange`.
- Assets:
  - `/models/electronics/gimbal/small_gimbal.glb` — gimbal without camera meshes;
  - `/models/electronics/gimbal/small_gimbal_camera.glb` — combined gimbal + camera;
  - `/models/animations/aster-450/aster450_gimbal_assembly.glb` — 24-frame gimbal approach/seat;
  - `/models/animations/aster-450/aster450_gimbal_camera_assembly.glb` — 18-frame camera seating.
- Runtime order: gimbal first, then camera. The direct camera is never present when the gimbal variant is active.
- Presentation mode appends the optional front payload after the approved 1–1570 timeline: a 0.30 s pause, the 24-frame gimbal install, then the 18-frame camera seating. The final view focuses on the installed front payload.

#### Guarded Propeller Configurations

- A guarded propeller variant is a complete propeller configuration. `scene.setSelectedPropeller(id)` reads `resolvePropeller(id).guardId`; plain variants clear any guard geometry, while guarded variants run the guard stage before the propeller stage.
- Requires an assembled frame, four assembled motors, Aster 450 + 4 rotors, and the guard GLB mapped from the propeller's `guardId`. One guard asset works with M2216, M2814 and M3110.
- For each `SmallQuad_MotorMount_01..04`, the controller creates `SmallQuad_PropGuardMount_XX` under the existing mount and `SmallQuad_PropGuard_XX` under that anchor. World positions are never hardcoded.
- Exactly four independent runtime instances are created by cloning one cached GLB. Anchor scale and guard scale remain `1,1,1`; no runtime offset or scaling is applied to the approved geometry.
- Yaw is derived per mount: the vector from the frame center to the motor mount gives the arm direction, and `PropGuard_Strut_A` is rotated to follow that arm. The ring plane remains horizontal.
- Installation is sequential `Guard01 → Guard02 → Guard03 → Guard04`: 0.50 s per guard with a 0.42 s stagger, total 1.76 s. Each guard starts 75 mm above and 45 mm outward from its final mount, then eases onto the motor axis.
- Each instance is created invisible at its start transform before it becomes visible, so there is no seated-position flash.
- `onSeated()` runs after the four guards settle and mounts the selected propeller configuration. It also runs on load failure or unmet prerequisites, so propellers are never blocked by a missing guard asset.
- Cleanup removes all four guards and all four guard anchors. Version counters make stale async/installation callbacks harmless. Frame replacement resets the guard selection and geometry.
- Switching between plain and guarded variants, or between 8-inch and 9-inch guards, clears old geometry before the new configuration mounts. Changing blades within the same guarded family keeps the seated guards and reinstalls only the blades and caps.
- Motor changes remove propellers first, keep the guards (their anchors live on the frame's MotorMounts), then reinstall the selected propeller configuration on the new motor anchors.
- Rapid switching converges to one clean configuration: four props and, for a guarded variant, exactly four guards. No fifth guard object is ever added.
- Guards are physical children of the frame, so they stay visible and stationary during prop spin and all flight demos. Flight-demo cleanup does not remove them.
- Play Assembly uses the dedicated presentation GLB and hides the modular frame; guards are therefore hidden with it. This is a known limitation of that presentation mode only.

#### Flight Function Demos (Gimbal, Thermal Camera, LiDAR)

- The three functional demos are **in-flight capability demonstrations**, not installation steps and not permanent hardware. Thermal Camera and LiDAR add no physical body to the configured drone.
- They share `src/three/flightDemos.ts` and one timeline: takeoff 0–1.2 s, approach 1.2–2.7 s, hover 2.7–3.25 s, function/scan 3.25–5.4 s, result hold 5.4–6.4 s, return 6.4–7.4 s.
- The configured drone is reparented under a temporary `FlightDemoRoot`; only that wrapper is animated. `FlightDemoEnvironment` holds the temporary ground plane, targets/effects and fill light.
- Flight motion is runtime Three.js interpolation (`FlightDemoController`), not a Blender timeline. Propellers spin around their local Z axis with opposite CW/CCW signs and ramp up and down.
- **Gimbal** (`electronics-gimbal` + Camera): `Gimbal_DemoTarget` is an inspection board about 3 m from the hover point. During the function phase the airframe rolls ±8° and pitches ±6° while `SmallQuad_GimbalCamera` uses world-space `lookAt` to keep its optical axis on the target. A thin `Gimbal_AimLine` visualises the aim.
- **Thermal Camera** (`electronics-thermal-camera`): a low-poly 1.75 m human `Thermal_Target` with head, torso, chest, shoulders, pelvis, arms, hands and legs. The drone hovers about 2 m up and 2.8 m from the target. `Thermal_ViewFrustum` starts at the gimbal camera lens (or the RGB camera / `SmallQuad_CameraMount` when no camera is fitted) and is only 0.115 opacity. The target animates from neutral grey to distinct false-colour heat zones in about 0.75 s, then `Thermal_DetectionFrame` appears.
- **LiDAR Quick Scan** (`electronics-lidar`): a 2.2 m × 0.40 m × 0.36 m `LiDAR_DemoColumn` with a plinth. After approach, a 0.55 s scan pulse sweeps `LiDAR_ScanPlane` vertically and reveals `LiDAR_PointCloud` (240 points in one `THREE.Points`) in 20/50/80/100 % batches. `LiDAR_DetectedOutline` appears at detection. This is the fast perception variant; it does not sweep for several seconds.
- **LiDAR Obstacle Course** (`electronics-lidar`): a deterministic 12 m course under `LiDAR_ObstacleCourseRoot` with seven logical obstacles — two columns, a low wall, a gate frame, a third column and two side rails. The drone flies the course at ~1.55 m/s, uses 11 forward probes plus AABB proximity checks within a 2.8 m range, and records five perception→avoidance events (left, climb, right, left, right). `LiDAR_CoursePointCloud` keeps a faded 480-point local map, `LiDAR_ScanFan` flashes on new detections, per-obstacle `LiDAR_DetectedOutline_*` outlines use green/orange/red clearance colours, and `LiDAR_PredictedPath` shows only the next ~1.7 m of steering. The safety radius is derived from the frame bounds: `max(frameSize.x, frameSize.z) × 0.5 + 0.08 m`. Because guards are children of the frame, a guarded variant enlarges the measured bounds to the guard outer diameter (243 mm for 9-inch, 217 mm for 8-inch) and therefore enlarges the safety radius automatically. Measured minimum clearance remains ≥ 0.25 m. The course reaches its finish marker at about 9.0 s and cleans up at 11.0 s.
- Availability prerequisites: Aster 450 with 4 rotors, frame assembled, four motors + four propellers mounted, no selection animation running, and the relevant optional capability (Camera + Gimbal for gimbal, Thermal for thermal, LiDAR for LiDAR). Buttons stay disabled with a concise reason otherwise.
- Demos do **not** start from a checkbox. The optional-electronics panel exposes `Gimbal · Show`, `Thermal · Show`, `LiDAR · Quick scan` and `LiDAR · Obstacle course`; the viewer overlay names the running demo and provides `Exit demo`.
- Cancelling (Exit demo, frame switch, relevant component change, new demo, assembly mode) stops effects, removes `FlightDemoRoot`/`FlightDemoEnvironment`, restores the drone transform exactly, and restores camera position/quaternion/FOV, OrbitControls target/enabled/min/max, gimbal rotations and propeller rotations.
- No permanent LiDAR/thermal hardware is created, so the configured drone is visually identical before and after cleanup.

#### Installation Chain

Selecting Aster 450 + 4 automatically starts:

```text
frame (arms + bolts)
  → Flight Controller (required)
    → GNSS Module (required)
      → RC Receiver (required)
        → RC Antenna (part of the RC Receiver)
          → optional front payload (Camera or Camera + Gimbal, if selected)
            → ESC (if selected)
              → battery (if selected)
                → motor (if selected)
                  → propeller configuration (guarded variants install guards first)
                    → propeller (if selected)
```

Functional flight demos are **not** part of this chain. They are started on demand
after the configured drone is complete.

For a guarded propeller variant the guard stage structurally runs before the propeller stage:
old blades are cleared, the four rings seat, and then the blades install inside them. Plain
variants skip the guard stage. Motor, battery, ESC, frame and required-electronics stages are
not replayed.

The three required electronics come from `electronics.filter((component) => component.required)`.
Their Aster model paths and mounts are mapped in `electronicsModels.ts`; the RC antenna is appended
as a companion of `electronics-rc-receiver` and is not a selectable catalog component. Required
components install automatically after the frame stage, in about 0.6–0.8 s each. The ESC, battery,
motor and propeller stages wait for the required sequence, so preselected components cannot appear
early. Each stage waits for the previous one. If a component is not selected, its stage is skipped
but the chain continues.

Required components use `SmallQuad_FlightControllerMount`, `SmallQuad_GNSSMount`,
`SmallQuad_RCReceiverMount` and the existing `SmallQuad_AntennaMount`. Their runtime roots remain
separate Three.js objects (`SmallQuad_FlightController`, `SmallQuad_GNSS`, `SmallQuad_RCReceiver`,
`SmallQuad_RCAntenna`) and are never merged into the frame mesh.

Direct component selection (without rebuilding the frame) mounts only that component and, when needed, dependents:

- an ESC without animation can immediately mount the selected battery;
- a motor mounts propellers after installation;
- the battery is not mounted while the ESC stage is active (`escStageActive`); it will be installed by the chain.

### 14.7 Selection Animations (`selectionAnimations.ts`)

Clips come from `aster450_full_assembly.glb` (a full timeline of roughly 48–50 seconds). The site does not play the entire source timeline; it plays compressed motion windows for each stage.

#### Clip Sets

| Set | Count | Names |
|---|---:|---|
| `FRAME_CLIP_NAMES` | 36 | 4 × `SmallQuad_ArmXX_Assembly` + 32 × `SmallQuad_ArmXX_Bolt_{Top,Bottom}_YY` |
| `MOTOR_CLIP_NAMES` | 4 | `SmallQuad_Motor_01..04` |
| `ESC_CLIP_NAMES` | 1 | `SmallQuad_ESC_4in1` |
| `BATTERY_CLIP_NAMES` | 1 | `SmallQuad_Battery` |
| `PROPELLER_CLIP_NAMES` | 12 | 4 propellers + 4 nuts + 4 nut meshes |
| `CAMERA_CLIP_NAMES` | 1 | `SmallQuad_Camera` |
| `GIMBAL_CLIP_NAMES` | 1 | `SmallQuad_Gimbal` |
| `GIMBAL_CAMERA_CLIP_NAMES` | 1 | `SmallQuad_GimbalCamera` |

Camera, gimbal and gimbal-camera clips are optional front-payload stages, not part of the frame/required/ESC/battery/motor/propeller chains.

Gimbal, thermal and LiDAR function demos are runtime procedural flight animations in `flightDemos.ts` (takeoff paths, propeller spin, temporary targets, quick-scan batching, the deterministic obstacle course, safety-aware steering, scan plane/point cloud/local-map effects, false-colour materials, gimbal counter-rotation). They are not GLB animation clips and never start automatically.

#### Motion Analysis

`timing()`:

1. For each track, compares adjacent keys; a component change greater than `1e-6` counts as motion.
2. Collects motion intervals and merges overlapping/touching intervals.
3. `firstChange` is the start of the first interval; `lastChange` is the end of the last.
4. A leading idle interval `> 0.1 s` is replaced with `0.1 s`.
5. Each internal idle interval `> 0.75 s` is compressed to `0.25 s`.
6. `warp(time)` maps source time to compressed time.
7. `duration = warp(lastChange)`, `removedIdle = lastChange − duration`.

`analyzeMotion(clips, names)` returns the window without modifying clips.

`compactClips()`:

- requires every clip and non-empty tracks;
- trims tracks to `[firstChange, lastChange]`;
- moves the first key to `t = 0`;
- rewrites times through `warp`;
- drops non-increasing times;
- creates new `AnimationClip` objects with the window duration.

#### Playback

`createPlayback(root, clips)`:

- creates an `AnimationMixer`;
- each action uses `LoopOnce`, `clampWhenFinished = true`, and starts immediately;
- `update(delta)` advances time, applies `mixer.setTime`, stops at the end, and returns `true`;
- `seek(seconds)` clamps and applies time;
- `finish()` jumps to the end and stops;
- `cancel()` stops;
- `time` is read-only.

#### Stage Preparation

- `prepareFrameAssembly`:
  - verifies that static frame does not already contain runtime groups `SmallQuad_ArmXX_Assembly`;
  - creates those groups at final positions from the clips;
  - attaches `SmallQuad_Arm_XX`, `SmallQuad_MotorHousing_XX`, and `SmallQuad_HousingCollar_XX`;
  - verifies all 32 bolts;
  - returns playback and window.
- `prepareMotorInstallation`: verifies four runtime motor roots and trims clips.
- `prepareEscInstallation`: verifies `SmallQuad_ESC_4in1`.
- `prepareBatteryInstallation`: verifies `SmallQuad_Battery`.
- `preparePropellerInstallation`: verifies 12 runtime propeller/nut/mesh targets.

If a clip is missing or has no motion, an error is thrown; `scene.ts` catches it and places components in final positions.

### 14.8 Full Assembly Playback

`enterAssembly()`:

1. Verifies a GLB exists for the current frame/rotors.
2. Sets status to `loading`.
3. Completes all active selection animations (`completeFrameSelection`, `completeEscSelection`, etc.), awaiting the corresponding promises.
4. Loads or retrieves the full GLB from cache.
5. Verifies that the GLB contains animations.
6. Clones the scene and wraps it in `Aster450_AssemblyPresentation`.
7. Creates an `AnimationMixer` and actions for all clips; duration is the maximum clip duration.
8. Sets the mixer to the end, computes final bounds, centers the wrapper in X/Z, and places it on the grid in Y.
9. Sets the mixer to the start, computes the union of initial/final bounds, and fits the camera.
10. Hides the configuration frame, adds the wrapper, and starts playback from the beginning.
11. Sets `controls.enabled = false` during playback.

Details:

- Animation plays once; on completion status becomes `complete` and camera controls are re-enabled.
- Pause sets `action.paused`; camera control becomes available.
- Resume unpauses and disables camera control again.
- `seekAssembly(seconds)` clamps time, updates the mixer, and adjusts status.
- `exitAssembly()` stops the mixer, removes the wrapper, restores the current frame, recomputes bounds, resets the camera, and sets status to `idle`.
- On error, status becomes `error` and controls are enabled.

### 14.9 Render Loop

```ts
const delta = Math.min(clock.getDelta(), 0.1);

if (assemblyStatus === 'playing' && assemblyMixer) {
  assemblyMixer.update(delta);
  assemblyTime = Math.min(assemblyDuration, assemblyTime + delta);
  if (assemblyTime >= assemblyDuration) {
    assemblyMixer.setTime(assemblyDuration);
    controls.enabled = true;
    setAssemblyStatus('complete');
  }
} else if (!assemblyRoot && assemblyStatus !== 'loading') {
  if (frameMotion?.update(delta)) completeFrameSelection();
  escController!.update(delta);
  batteryController!.update(delta);
  motorController!.update(delta);
  propGuardController!.update(delta);
  propellerController!.update(delta);
  frontPayload!.update(delta);
}

controls.update();
renderer.render(scene, camera);
```

- `delta` is capped at 0.1 s so animations do not jump after a tab is backgrounded.
- `renderer.setAnimationLoop(animate)` drives rendering.
- `ResizeObserver` watches the container; zero-size resizes are ignored.
- Each completed stage calls its `complete...Selection` handler.

### 14.10 Public Scene API

`initializeScene` returns:

| Member | Purpose |
|---|---|
| `scene`, `camera`, `renderer`, `controls` | Three.js access |
| `setDroneFrame(rotorCount, frameId)` | Load/change frame |
| `setSelectedEsc(id)` | Mount/remove ESC |
| `setSelectedBattery(id)` | Mount/remove battery |
| `setSelectedMotor(id)` | Mount/remove motors |
| `setSelectedPropeller(id)` | Mount/remove a plain or guarded propeller configuration |
| `enterAssembly()` | Start full assembly |
| `pauseAssembly()` / `resumeAssembly()` | Pause/resume |
| `restartAssembly()` | Restart assembly |
| `seekAssembly(seconds)` | Seek |
| `exitAssembly()` | Return to configurator |
| `seekSelectionAnimation(seconds)` | Seek selection stage |
| `onAssemblyStatusChange(listener)` | Status subscription; calls immediately with current status |
| `assemblyStatus` | Current status |
| `assemblyDuration`, `assemblyTime` | Full assembly duration/position |
| `modelReady` | Current frame promise |
| `requiredElectronicsReady` | Required-electronics sequence promise |
| `requiredElectronicsActive` / `requiredElectronicsStage` | Required sequence status and current component ID |
| `motorReady`, `escReady`, `batteryReady`, `propellerReady`, `propGuardReady` | Stage promises |
| `propGuardActive` | Whether the selected propeller variant includes guards |
| `selectionAnimationPhase` | `frame` / `esc` / `battery` / `motor` / `prop-guard` / `propeller` / `idle` |
| `selectionAnimationTime` | Current stage time |
| `frameSelectionDuration` | Last frame animation duration |
| `motorSelectionDuration`, `escSelectionDuration`, `batterySelectionDuration`, `propellerSelectionDuration`, `propGuardSelectionDuration` | Stage durations |

---

## 15. Assets

### 15.1 File Table

All runtime assets live under `public/models/` and are referenced by stable `/models/...` paths from
the `src/three/*Models.ts` mappings. Asset families:

| Area | Runtime assets |
|---|---|
| Aster 450 frames/animations | `frames/aster-450/aster_450_{base,quad}.glb`; `animations/aster-450/aster450_{full_assembly,full_assembly_presentation,battery_assembly,camera_assembly,gimbal_assembly,gimbal_camera_assembly,esc_assembly,propeller_assembly}.glb` |
| Aster motors/propellers/guards | `motors/small/small_motor_open.glb`, `m2814_700kv.glb`, `m3110_650kv.glb`; `propellers/small/{small_propeller_cw,small_propeller_ccw,small_prop_retaining_cap}.glb`, `8in-3blade/{cw,ccw}.glb`, `9in-3blade/{cw,ccw}.glb`; `prop-guards/small/compact_prop_guard_{8in,9in}.glb` |
| Aster ESC/battery/electronics | `escs/small/{esc_v25_4in1,esc_v35_4in1,esc_v45_4in1,small_esc_4in1,small_esc}.glb`; `batteries/small/{battery_light_b4-4000,battery_balanced_b4-6000,battery_endurance_b6-5000,small_battery}.glb`; `electronics/{flight-controller,gnss,rc-receiver,rc-antenna,camera,gimbal}/...` |
| VEGA frame/shell | `frames/vega/{vega_core,vega_quad,vega_hexa,vega_arm,vega_motor_mount,vega_landing_supports,vega_accessory_bracket,vega_shell_neutral,vega_shell_quad,vega_shell_hexa}.glb` |
| VEGA motors/propellers | `motors/medium/{m3508_580kv,m4012_400kv,m5010_320kv,vega_arm_end_housing,vega_coaxial_reinforced}.glb`; `propellers/vega/{v240,v280,v300}_{cw,ccw}.glb` and `propellers/vega/coaxial/v{240,280,300}_lower_ccw.glb` |
| VEGA electronics/ESC/battery | `electronics/vega/{vega_internal_electronics,vega_rgb_camera}.glb`; `escs/vega/esc_{v40,v55,v70}.glb`; `batteries/vega/vega_battery_{b6_10000,b8_12000,b12_16000}.glb` |
| Agricultural tanks | `agricultural/tanks/vega_tank_{compact_5l,standard_10l,extended_15l}.glb` |
| Agricultural environment | `demos/agriculture/vega_field_aerial.jpg`, `textures/{vega_field_crop_rows_4k,vega_neighbor_crop_rows_1k,aerial_grass_rock_diff_2k,dirt_aerial_02_diff_2k}.jpg`, `vegetation/{grass_medium_large,grass_medium_mid,grass_medium_tall,shrub_02}.glb`, `vegetation/{shrub_02_a_billboard,shrub_02_b_billboard,tree_small_02_billboard}.png` |
| Thermal/flight demo | `demos/thermal/human.glb`, `demos/thermal/LICENSE.txt`; `workshop/ghosts/{lidar_scanner,thermal_camera}.glb`; Poly Haven CC0 `workshop/tools/{screwdriver,wrench,pliers}/...` |
| Legacy generic frames | `quad_frame.glb`, `hexa_frame.glb`, `octo_frame.glb`, legacy Aster duplicates and `src/models/*.glb` kept for reference |

Primary sources and detailed provenance are recorded in `THIRD_PARTY_ASSETS.md` and
`public/models/demos/agriculture/ATTRIBUTION.md`.

### 15.2 Node Naming Conventions

From code and tests:

**Aster 450 frame / assembly**

- `SmallQuad_MotorMount_01..04`
- `SmallQuad_Motor_01..04`
- `SmallQuad_MotorXX_PropellerMount`
- `SmallQuad_ArmXX_Assembly`
- `SmallQuad_Arm_XX`, `SmallQuad_MotorHousing_XX`, `SmallQuad_HousingCollar_XX`
- `SmallQuad_ArmXX_Bolt_{Top|Bottom}_YY`
- `SmallQuad_ESCMount` - one front-central mount
- `SmallQuad_ESC_4in1`
- `SmallQuad_BatteryMount`
- `SmallQuad_Battery`
- `SmallQuad_Propeller_01..04`
- `SmallQuad_PropNut_01..04`, `SmallQuad_PropNut_XX_Mesh`
- `SmallQuad_TopPlate`
- `SmallQuad_CameraMount`, `SmallQuad_AntennaMount`

**ESC GLB**

- `SmallESC_4in1_Assembly`
- `SmallESC_Mount`
- `SmallESC_HeatSink`
- `SmallESC_Power_Positive`, `SmallESC_Power_Negative`
- `SmallESC_MotorXX_Phase_{A,B,C}` — 12 outputs

**Battery GLB**

- `SmallBattery_Assembly`
- `SmallBattery_Body`
- `SmallBattery_Top`
- `SmallBattery_EndCap`
- `SmallBattery_Label`, `SmallBattery_LabelPrint`
- `SmallBattery_Cable_Positive`, `SmallBattery_Cable_Negative`
- `SmallBattery_CableExit`
- `SmallBattery_Connector`, `SmallBattery_ConnectorPin_Positive`,
  `SmallBattery_ConnectorPin_Negative`
- `SmallBattery_Mount`
- `SmallBattery_Positive`, `SmallBattery_Negative`

**Compact propeller guard GLBs**

- `SmallQuad_PropGuard_Compact_9in` / `SmallQuad_PropGuard_Compact_8in` (source roots)
- `PropGuard_Ring`, `PropGuard_Strut_A`, `PropGuard_Strut_B`, `PropGuard_Strut_C`, `PropGuard_Strut_D`
- `PropGuard_Mount`, `PropGuard_MountPad_1..4`

Runtime names add the motor suffix: `SmallQuad_PropGuardMount_01..04` and `SmallQuad_PropGuard_01..04`.

**Propeller GLBs** — one root node each:

- `SmallProp_CW`
- `SmallProp_CCW`
- `SmallProp_RetainingNut`

**Generic frames** — nodes `Quad_Body`, `Hexa_Body`, `Octo_Body` (checked by UI tests).

### 15.3 Asset Storage Note

All 3D assets are now tracked in Git under `public/models/`. `src/models/*.glb` are legacy copies and are kept only to document the earlier layout. Generated `dist/` output and `node_modules/` are ignored.

---

## 16. Tests

### 16.1 Unit and Integration Tests (`npm test`)

`npm test` executes `tests/*.mjs` using Node's test runner. TypeScript modules are bundled in memory
with `esbuild`; no browser is required. The suite currently contains **271 tests**, all passing on
the reconstructed development branch. `npm run typecheck` and `npm run build` also pass.

Test areas include:

- **Domain and calculations:** `data-sanity.mjs`, `flight-time.mjs`, `validation.mjs`,
  `recommendations.mjs`, `esc-topology.mjs`, `configuration-status.mjs`, `component-dependencies.mjs`,
  `mission-filtering.mjs`, `vega-math-regression.mjs`.
- **Frames and compatibility:** `frame-selection.mjs`, `drone-model.mjs`, `motor-compatibility.mjs`,
  `propeller-compatibility.mjs`, `propeller-guard.mjs`, `esc-compatibility.mjs`,
  `battery-model.mjs`, `battery-layout-matrix.mjs`, `selection-motion.mjs`, `animation-timing.mjs`.
- **Aster 450 assets and controllers:** `assembly-assets.mjs`, `required-electronics.mjs`,
  `camera-model.mjs`, `gimbal-model.mjs`, `camera-optics.mjs`, `flight-demos.mjs`,
  `thermal-field.mjs`, `thermal-human.mjs`.
- **VEGA platform:** `vega-frame-integration.mjs`, `vega-frame-animation.mjs`,
  `vega-internals.mjs`, `vega-ghost-markers.mjs`, `vega-rgb-camera.mjs`,
  `vega-motor-controller.mjs`, `vega-propeller-catalogue.mjs`, `vega-propeller-controller.mjs`,
  `vega-coaxial-configuration.mjs`, `vega-coaxial-controllers.mjs`.
- **Workshop, payload and agriculture:** `workshop-state.mjs`, `vega-field-demo.mjs`,
  `vega-multispectral-demo.mjs`, `vega-agricultural-tanks.mjs`.

### 16.2 Browser Tests (`npm run test:ui`)

`tests/ui/smoke.mjs` registers **18** headless real-browser scenarios (configuration UI, model
loading, Aster assembly/selection/propeller/ESC/battery/required electronics/camera/gimbal, flight
demos, motor/propeller variants, guards, configuration status and asset errors). The runner starts a
temporary Vite server and isolated browser profile; `CHROME_PATH` can override browser discovery.
Manual screenshot/capture pages are intentionally not part of the published test suite.

### 16.3 Test Infrastructure Notes

- `esbuild` is used by tests as a transitive dependency of Vite rather than a declared direct
  devDependency.
- Tests parse GLB files directly or load them with Three.js in Node; they verify node names,
  dimensions, anchors, masses and animations without visual browser automation.
- Source changes are tested through the same TypeScript modules used by the application.

## 17. Project Configuration

### 17.1 `package.json`

```json
{
  "name": "drone-configurator",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "test": "node --test tests/*.mjs",
    "test:ui": "node --test tests/ui/smoke.mjs",
    "dev": "vite",
    "build": "tsc && vite build",
    "preview": "vite preview",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": { "three": "^0.179.1" },
  "devDependencies": {
    "@types/three": "^0.179.0",
    "typescript": "~5.9.2",
    "vite": "^7.1.3"
  }
}
```

### 17.2 `tsconfig.json`

| Option | Value |
|---|---|
| `target` | ES2022 |
| `module` | ESNext |
| `moduleResolution` | bundler |
| `lib` | ES2022, DOM, DOM.Iterable |
| `strict` | true |
| `noEmit` | true |
| `allowImportingTsExtensions` | true |
| `verbatimModuleSyntax` | true |
| `moduleDetection` | force |
| `noUnusedLocals` / `noUnusedParameters` | true |
| `noFallthroughCasesInSwitch` | true |
| `noUncheckedSideEffectImports` | true |
| `skipLibCheck` | true |
| `useDefineForClassFields` | true |
| `include` | `src` |

`tests/*.mjs` are not included in `tsconfig` and are not checked by `tsc`; they are plain JavaScript executed by Node.

### 17.3 `index.html`

- `lang="en"`;
- viewport and description meta tags;
- `<div id="app"></div>`;
- `<script type="module" src="/src/main.ts"></script>`.

### 17.4 Build Output

`npm run build` produces:

- `dist/index.html`;
- `dist/assets/index-*.js` — roughly 660 KB (Three.js + application);
- `dist/assets/index-*.css` — roughly 16.5 KB.

Hashes change on every build. `dist/`, `node_modules/`, and `.idea/` are ignored and not committed.

### 17.5 Repository Hygiene

- `.gitignore` excludes dependencies, build output, IDE workspace files, logs, OS metadata,
  environment files and local audit/backup artifacts (`math_fix/`, `REFACTOR_PLAN.md`).
- 3D models under `public/models/` are committed using ordinary Git storage (no Git LFS migration).
- Local audit archives, pre-edit backups and manual QA capture scripts are excluded from publication
  while preserved locally where applicable.
- The published history remains clean: no `node_modules`, `dist`, secrets or temporary files.

---

## 18. Known Limitations and Gaps

1. **Aster modular playback scope.** Full Aster 450 presentation playback and modular arm/bolt
   assembly apply to Aster 450 with 4 rotors. VEGA Quad/Hexa has its own modular frame transitions,
   internals, motors, propellers, ESCs, batteries, camera and optional agricultural tanks.
2. **Catalog/3D coverage.** Not every catalog entry has a dedicated 3D asset (for example Aster
   V90/V110 ESCs and larger generic frames). Unsupported combinations fall back gracefully where a
   fallback exists.
3. **Synthetic data.** Masses, currents, thrusts and energies are prototype/educational values.
   Empty liquid-tank masses are explicit simulation assumptions; the optional Multispectral Camera
   uses owner-approved reference-based `PROJECT_ESTIMATE` simulation specifications (0.050 kg,
   1.716 W, 5.2 V from the MAPIR Survey3W RGN (NDVI) reference, assuming continuous active capture
   and external power; not an exact MAPIR product and not manufacturer-verified).
4. **Approximate performance model.** Hover power uses an empirical `(mass/thrust)^1.5` relation with
   a simplified 20% battery reserve; there is no propeller efficiency, air density, altitude,
   temperature, airflow or ESC loss model. Flight time is a hover estimate, not route planning.
5. **Incomplete calculations are surfaced, not invented.** Missing component mass/power disables
   dependent estimates (thrust-to-weight, hover power/time, total current/power) and produces
   `calculation-data-missing` warnings; known subtotal mass and validation diagnostics remain visible.
6. **Coaxial performance unavailable.** The conceptual reinforced coaxial configuration is a visual
   product concept; mass, thrust, power, current, voltage and flight-time calculations remain
   unavailable and frame payload/MTOW validation still runs.
7. **Validation scope.** Checks do not model electronics BEC/voltage regulator compatibility (accessory operating voltage is not compared directly with nominal battery voltage), ESC peak current,
   battery C-rate independently, thermal limits, control authority or single-motor failure.
8. **No persistence/i18n.** Reloading resets configuration; UI is English only.
9. **No linter/formatter or direct `esbuild` dependency.** ESLint/Prettier are not configured and
   tests rely on Vite's transitive `esbuild`.
10. **Legacy duplicate assets.** `src/models/*.glb` and root legacy Aster copies remain for history
    and increase repository size; runtime uses `public/models/` mappings.
11. **Name coupling.** Some GLB node/anchor names are part of the runtime contract; renaming them
    requires updating model mappings/tests.
12. **Errors do not block the UI.** Missing assets produce notices/fallback/empty components while the
    app remains usable.
13. **Mixed animation sources.** Frame/ESC/motor/propeller stages use the full assembly timeline where
    applicable; Aster battery uses its compact battery-only motion asset; VEGA uses procedural mounted
    transitions/seat playbacks.
14. **Mission policy vs calculations.** Mission affects available frames/electronics and
    recommendations, not the core physics formula.
15. **Agricultural demos are illustrative.** Field recognition, coverage, vegetation condition map,
    NDVI-like false-color regions, stress regions and analysis percentages are deterministic
    pre-authored simulations. There is no real CV inference, NDVI computation, autonomous flight,
    mission execution or hardware communication. The environment is an artistic 85 × 85 m field
    inside a 1900 × 1900 m landscape, not survey data.
16. **Payload definition.** `maxPayloadKg` is interpreted as payload content mass; empty tank mass is
    counted in total mass once, while whether tank tare belongs to the payload limit remains an
    explicit product-definition decision.
17. **Guard estimates.** Compact guard masses are geometric estimates; no aerodynamic efficiency
    penalty is modeled. Play Assembly presentation predates modular guards.
18. **LiDAR footprint approximation.** LiDAR safety footprint uses frame bounds plus a fixed margin,
    not a per-ring collision mesh.
19. **Branch state.** Published work remains on `main`; the reconstructed feature history lives on
    `feature/aster-vega-development` until reviewed and merged.

---

## 19. Extension Guide

### Add a Catalog Component

1. Add an entry to the relevant `src/data/*.ts` with a unique ID.
2. Extend the interface in `src/configurator/types.ts` if needed.
3. Ensure `tests/data-sanity.mjs` passes (finite numbers, positive values, ordered limits).
4. For 3D, add an ID → path mapping in `src/three/*Models.ts`.
5. For motors/propellers/ESC/battery, ensure the GLB contains the required anchors and node names.
6. Update/add tests under `tests/`.

### Add a Frame

1. Add an entry to `src/data/frames.ts` (`allowedRotorCounts`, limits).
2. Update `src/three/frameModels.ts`:
   - base asset;
   - layout assets per rotor count;
   - required anchor list.
3. If needed, add full assembly support in `src/three/assemblyModels.ts` and animation clips.
4. Verify `resolveFrameModel` and `resolveRotorCount`.
5. Update `frame-selection.mjs`, `assembly-assets.mjs`, and UI tests.

### Add a Mission

1. Extend `MissionType`.
2. Add an option to `missionOptions` in `main.ts`.
3. Add a branch and rule function in `getMissionRecommendations`.
4. Add tests for thresholds, suppression, and ordering.
5. Verify that changing the mission does not alter components, calculations, or validation.

### Add an Electronics Type

1. Add an entry to `src/data/electronics.ts`.
2. Required components automatically enter the initial configuration and required list.
3. Optional components automatically get a checkbox; no `main.ts` changes needed.
4. `averagePowerW` automatically affects mass/current/power calculations.
5. To support Professional mission advice, add the ID to `PROFESSIONAL_EQUIPMENT_IDS`.

### Add a 3D Asset

1. Place the GLB under `public/models/<category>/<...>`.
2. Use a stable path starting with `/models/...`.
3. Follow node and anchor naming conventions.
4. Add a check to `tests/assembly-assets.mjs` (GLB parsing).
5. Remember that `src/models/` is not a Vite public directory; code uses `public/models/`.

---

## 20. File Reference

| File | Role |
|---|---|
| `index.html` | Vite HTML shell; mounts `#app` and `src/main.ts` |
| `src/main.ts` | Bootstrap wiring for app shell, asset notice, configurator and workshop |
| `src/style.css` | Sole CSS file: theme, grid, panels, custom controls, responsiveness |
| `src/vite-env.d.ts` | Vite type reference |
| `src/configurator/types.ts` | Domain interfaces and units |
| `src/configurator/configuration.ts` | Initial state |
| `src/configurator/calculator.ts` | All calculations and `calculateBasicSummary` |
| `src/configurator/validator.ts` | Validation rules and message codes |
| `src/configurator/recommendations.ts` | Mission recommendations and priorities |
| `src/configurator/frameSelection.ts` | Allowed rotor-count resolution |
| `src/data/frames.ts` | Frame catalog |
| `src/data/motors.ts` | Motor catalog |
| `src/data/propellers.ts` | Propeller catalog |
| `src/data/escs.ts` | ESC catalog |
| `src/data/batteries.ts` | Battery catalog |
| `src/data/electronics.ts` | Electronics catalog |
| `src/three/scene.ts` | Scene, camera, loading/cache, mounting, animation, API |
| `src/three/controls.ts` | OrbitControls setup |
| `src/three/modelLoader.ts` | GLTFLoader wrapper |
| `src/three/droneModel.ts` | Procedural fallback model |
| `src/three/frameModels.ts` | Frames → GLB + anchors |
| `src/three/motorModels.ts` | Motors → GLB |
| `src/three/propellerModels.ts` | Propellers → CW/CCW + cap + handedness |
| `src/three/escModels.ts` | ESC → GLB |
| `src/three/batteryModels.ts` | Batteries → GLB |
| `src/three/assemblyModels.ts` | Full assembly → GLB |
| `src/three/selectionAnimations.ts` | Clip analysis, compression, playback |
| `src/ui/customSelect.ts` | Accessible custom select |
| `tests/*.mjs` | Logic, datasets, models, assets, animations |
| `tests/ui/smoke.mjs` | Registered browser test runner |
| `tests/ui/*.browser.js` | In-browser test scenarios |
| `tests/ui/*.html` | Browser test and manual QA pages |

---

## 21. Glossary

| Term | Meaning |
|---|---|
| **Aster 450 / 680 / 960** | Frame names; only 450 has a complete modular 3D set |
| **Anchor** | Named empty/service node in a GLB to which components attach |
| **MTOW** | Maximum Takeoff Weight |
| **T/W** | Thrust-to-weight ratio |
| **ESC** | Electronic Speed Controller |
| **4-in-1 ESC** | One physical module with four motor channels |
| **CW / CCW** | Clockwise / counter-clockwise propeller rotation |
| **Fallback** | Procedural model used when GLB loading fails |
| **Selection animation** | Animation that installs the selected component |
| **Assembly playback** | Full animated Aster 450 assembly |
| **Usable energy** | Battery energy after the 20% reserve |
| **Clip** | Three.js animation clip |
| **Warp** | Time remapping function used to compress idle intervals |

---

## 22. Summary

The project is a complete multirotor configurator prototype with clear separation of concerns:

- **data** — static catalogs with validated structure;
- **domain logic** — pure calculation, validation, and recommendation functions;
- **UI** — manual DOM control without a framework, plus accessible custom selects;
- **3D** — modular GLB resolution, caching, race protection, fallback, and an animation pipeline;
- **tests** — 98 fast unit/integration tests plus 8 browser scenarios covering real GLBs and animations.

Main future directions: add 3D models for the remaining components, expand validation (peak current, electronics, motor/propeller compatibility), move datasets to JSON/API, add configuration persistence and i18n, and keep the README, documentation, and repository hygiene in sync with the implementation.

