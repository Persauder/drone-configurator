# Mathematical Model 2.2.1 — VEGA Coaxial Visual Geometry and Runtime Correction

This document records the visual-only correction of the two coaxial defects
identified by the Mathematical Model 2.2 geometry audit (`INC-003` and
`INC-004`). No calculator, validator, recommendation, frame-layout profile,
component specification, payload limit, MTOW value or coaxial performance
availability rule was changed. Coaxial configurations remain conceptual with
unavailable performance estimates.

## 1. Baseline, history and backup

- Branch: `feature/mathematical-model-2.0`.
- Actual Phase 2.1 commit:
  `7abfdfecb4eac08310528fd01db8327c4c675795`
  (`refactor(math): introduce frame layout and propulsion profiles`).
- Actual Phase 2.2 audit commit:
  `d3d104777d88d2cb323b394b03566ff8f803873a`
  (`docs(math): document frame geometry and catalogue consistency audit`).
- Actual history:
  `cd0ccf4 (merge) -> 7abfdfe (Phase 2.1) -> d3d1047 (Phase 2.2 audit)`.
- The earlier transcription discrepancy was a single-character typo in the
  previous chat summary (`...c4c795795` instead of the actual
  `...c4c675795`). `FINAL_REPORT.md` and the Git object history both contain
  the correct Phase 2.1 hash. No commits were rewritten.
- Pre-change copies of the affected Blender sources, generator scripts,
  exported GLB assets, runtime TypeScript files and test file were saved under
  the external QA backup folder with SHA-256 inventory. Baseline
  `npm test` (282/282) and `npm run typecheck` passed before edits.

## 2. Original visual defects and actual root causes

### INC-003 — Lower propeller vs coaxial motor `LowerOutput`

The coaxial motor `VegaCoaxialMotor_Reinforced_LowerOutput` was modelled as a
wide output boss with radius 35 mm from seat-relative `z = +6.0` to
`+16.5` mm (37 mm at `+19.5` mm), while the lower open-bore propeller hub was
modelled around a much narrower stationary mast assumption:

- central open bore radius: 16.5 mm from `z = +7.5` mm to the hub top;
- bearing ring inner radius: 16.5 mm up to hub top + 2.6 mm (maximum
  `+21.1` mm for V300);
- lower hub inner cavity radius: 38.5 mm below `z = +7.5` mm;
- blade root start radius: 21.5 mm at `z >= +4.9` mm;
- lower hub outer envelope max radius 45.5 mm, top taper to radius 22 mm,
  hub height 16.5 / 17.5 / 18.5 mm for V240 / V280 / V300.

Because the 35-37 mm boss extended through the 16.5 mm bore and bearing zone
and exceeded the hub's tapering top, the lower hub, bearing ring and lower
blade roots intersected the motor output in all V240/V280/V300 assemblies on
both Quad/X8 and Hexa/X12. Exact BVH triangle-pair counts before correction:

| Layout | Variant | Lower active prop vs LowerOutput | Lower blades vs LowerOutput |
| --- | --- | ---: | ---: |
| Quad/X8 | V240 | 2,136 | 432 |
| Quad/X8 | V280 | 2,136 | 432 |
| Quad/X8 | V300 | 2,120 | 416 |
| Hexa/X12 | V240 | 3,196 | 648 |
| Hexa/X12 | V280 | 3,208 | 648 |
| Hexa/X12 | V300 | 3,172 | 624 |

The hub outer and blade envelopes are not changed by this correction.

### INC-004 — Upper propeller hub vs standard frame mount and mount visibility

The upper standard CW propeller sits on the coaxial top seat at `+59.5` mm
relative to the frame mount anchor. Its active M5010 hub skirt bottom is
`-3.5` mm, giving a lowest hub height of `+56.0` mm relative to the anchor.
The standard frame mounting node (`VegaMotorMount_Quad_XX` /
`VegaMotorMount_Hexa_XX`) extends from `+4` mm to `+67` mm relative to that
same anchor. The static production geometry therefore overlaps by 11 mm:
2,288 triangle pairs in Quad/X8 and 3,453 in Hexa/X12 before correction when
the standard mount plate is visible.

Actual loaded Three.js hierarchy inspection showed that the production GLB
mount node is a glTF node referencing a multi-primitive mesh
(`VegaMotorMount_Template_Mesh`), which `GLTFLoader` exposes as a `Group`
anchor with three child `Mesh` primitives named
`VegaMotorMount_Template_Mesh`, `..._1`, `..._2`. The previous selector
checked only children whose names started with
`VegaMotorMount_Template_Mesh`, so it happened to hide the current
multi-primitive children, but it was hierarchy-fragile:

- a direct single-mesh mounting node (the raw glTF node itself a `Mesh`)
  exposes no child plate mesh and would not be hidden;
- naively hiding the complete `VegaMotorMount_*` anchor would also hide the
  installed coaxial motor and its propeller children;
- the prior synthetic tests used a single child hierarchy and checked only
  `object.visible`, not effective ancestor visibility.

The correction makes plate visibility independent of the logical attachment
anchor so both production grouped mounts and direct-mesh mounting nodes hide
only frame-owned plate geometry while installed modules remain visible.

## 3. Blender visual correction (INC-003)

Generation source updated: `build_vega_coaxial_motors.py` in the VEGA Blender
workspace. Only the `LowerOutput` lathe profile changed; materials, housing
envelope, cooling fins, copper accent, arm clamp, upper output, seat heights
and anchors are unchanged.

Seat-relative `LowerOutput` profile `(radius mm, z mm from bottom seat)`:

- Before:
  `(0,-4), (12,-4), (12,1.5), (33,3.5), (35,6.0), (35,16.5), (37,19.5), (46,23.0), (46,26.0), (0,26.0)`
- After:
  `(0,-4), (12,-4), (12,1.5), (33,3.5), (35,4.0), (15,4.5), (15,21.4), (46,23.0), (46,26.0), (0,26.0)`

The output now tapers to a 15.0 mm radius neck at `+4.5` mm, before the lower
blade roots begin at `+4.9` mm, and remains there through the hub bore and
bearing to `+21.4` mm before flaring to the original 46 mm base flange at the
housing bottom.

Resulting clearances inside the approved lower propeller geometry:

- neck to 16.5 mm bore/bearing inner radius: **1.5 mm radial**;
- neck to blade root radius 21.5 mm: **6.5 mm radial**;
- neck start to blade-root start: **0.4 mm vertical**;
- base flange and overall `LowerOutput` bounding box unchanged:
  `[-46, -46, -81] .. [46, 46, -51]` mm.

Regenerated assets (Blender workspace source/exports and repository web GLB):

- `vega_coaxial_motor_reinforced.blend`;
- `vega_coaxial_reinforced.glb` in the VEGA workspace exports and
  `public/models/motors/medium/vega_coaxial_reinforced.glb`.
- Repository GLB SHA-256 changed from
  `49d0a744c6de13ba5cfb2fe26b7c4388b0fdbf4f0da7dea32257220aecc8acb6`
  to `e2fb98f5cac8e3ea73f3d7f9647a75884adc32571e7fb44e07a4e82d0d7c93d9`.
- Generator script now supports the `DRONE_CONFIGURATOR_WEB_ROOT`
  environment override (defaulting to the current mathematical-model
  worktree's `public/models` root) and records the new neck profile in
  `vega_coaxial_motors_build.json`.

After correction, exact BVH triangle intersections for active lower
V240/V280/V300 assemblies vs `LowerOutput`, vs all motor parts, and vs the
frame without standard mount plates are **zero** in Quad/X8 and Hexa/X12.

## 4. Runtime hierarchy correction (INC-004)

New shared runtime helper:
`src/three/vegaMountAnchors.ts`.

- `prepareVegaMotorMountAnchor()` is used by
  `vegaFrameController.buildRotorUnits()` for every cloned mount. If a
  production or future mount is a direct `Mesh`, it is normalized into a
  logical `Group` anchor with the original name, transform, visibility and
  user data, and the mesh becomes a child visual named `<anchor>_Plate`
  with a local identity transform. If the mount is already a grouped node
  (current multi-primitive production GLBs), its plate child meshes are
  marked and preserved. Clones only; cached GLB templates are never mutated.
- `setVegaStandardMountPlatesVisible()` normalizes any direct-mesh mount
  anchors first, then toggles only direct child `Mesh` plate visuals of each
  `VegaMotorMount_Quad_XX` / `VegaMotorMount_Hexa_XX` anchor. The logical
  anchor itself remains visible so installed coaxial motors and propellers
  stay visible.
- `motorController.ts` now uses this shared helper for standard -> coaxial,
  coaxial -> standard, coaxial -> no motor and rapid switching restores.
  Existing attachment transforms and animations are unchanged.

Runtime behavior:

- **Standard motor selected:** standard mounting plate meshes visible,
  standard arm-end housing present, stabilizers visible, standard propellers
  unchanged.
- **Coaxial motor selected:** obsolete standard mounting plate meshes hidden
  (directly and effectively through ancestors), standard housings absent,
  standard stabilizers hidden, coaxial module visible, and upper/lower
  propeller visuals visible.
- **No motor selected:** plates and stabilizers restored, coaxial modules and
  propellers removed, no stale children.

## 5. Regression test improvements

`tests/vega-coaxial-controllers.mjs` retains all existing tests and adds
three regression tests (total file 8 tests; suite 285 tests):

1. **Actual production VEGA GLB hierarchy test** loads
   `public/models/frames/vega/vega_core.glb`, `vega_quad.glb` and
   `vega_hexa.glb` through `GLTFLoader` and `createVegaFrameController`,
   verifies the grouped multi-primitive mount structure, checks effective
   visibility through the full ancestor hierarchy, and covers standard ->
   coaxial -> no motor restoration.
2. **Direct mesh mounting node test** uses `Mesh` mounts directly, verifies
   normalization into a logical anchor preserving position, quaternion and
   scale, checks plate hidden while the coaxial child stays effectively
   visible, checks restoration and rapid replacement.
3. **Actual X8/X12 coaxial assembly lifecycle test** wires actual frame,
   motor and propeller controllers and verifies final visible counts:
   - Quad/X8: 4 active arm units, 4 coaxial visual motor blocks, 8
     propeller visual roots, 0 obsolete standard housings, 0 visible
     standard stabilizers;
   - Hexa/X12: 6 active arm units, 6 coaxial visual motor blocks, 12
     propeller visual roots, 0 obsolete standard housings, 0 visible
     standard stabilizers;
   - covers Quad/X8 -> Hexa/X12 -> Quad/X8, X8 -> standard -> coaxial ->
     no motor restoration, and hidden standard mount plates throughout
     coaxial states.

Existing synthetic grouped-mount tests were retained; their plate-state
helper now evaluates effective ancestor visibility.

## 6. Verification and unchanged mathematics

- `npm test`: **285/285 passed**.
- `npm run typecheck`: **passed**.
- `npm run build`: **passed** (existing Vite chunk-size advisory only).
- `node --test tests/vega-math-regression.mjs`: **7/7 passed**.
- Read-only reconstruction of the full 324-row standard VEGA configuration
  matrix produced a CSV byte-for-byte identical to the historical Phase 2.2
  audit matrix (SHA-256
  `7f7843fc2199f94a7a0247adb4913082cbabd92468e1bc9af03d1ca199bcd619`).
- Pre/post repository input hashes show changes only to the coaxial motor
  GLB, the three runtime visual controller/anchor files, the coaxial
  controller test file and this new documentation. No files under
  `src/configurator/`, `src/data/`, or any `package*.json` changed.

## 7. Remaining limitations

- The frame `VegaMotorMount_*` geometry is intentionally unchanged so
  approved standard motor/housing appearance is preserved. The static raw
  frame GLB still geometrically overlaps the upper hub if the standard mount
  plate is visible; coaxial runtime always hides those plate visuals.
- Coaxial propulsion remains conceptual with intentionally unavailable mass,
  thrust, current, voltage, hover-power, flight-time and TWR estimates. No
  catalogue specification, tank capacity, payload limit, MTOW or electrical
  limit was modified.
- Geometry and renders are digital visual QA only; no physical tolerances,
  material strength, manufacturing validation, browser automation or Visual
  QA agent was used.
- The Phase 2.2 audit reports and outputs were preserved as historical
  evidence; this resolution's reports, evidence JSON, renders and reusable
  scripts are kept in the external coaxial-fix QA folder.
