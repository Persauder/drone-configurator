# Mathematical Model 2.3.2 - Frame Specifications and Modular Mass Accounting

This document describes the independent VEGA Quad/Hexa structural mass
profiles, modular mass breakdown architecture, frame-limit resolution and
mass-accounting provenance introduced in Phase 2.3.2. All new structural mass
values are transparent **PROJECT_ESTIMATE** simulation assumptions; they are
not measured hardware masses or manufacturer-verified specifications.

## 1. Modular mass accounting approach

The reusable structural mass module is `src/configurator/frameMass.ts`, backed
by the data module `src/data/frameMassProfiles.ts`. A pure resolver,
`resolveFrameStructuralMassBreakdown(configuration)`, returns:

- the frame identity and resolved physical layout (`Quad`, `Hexa`, `Core` or
  legacy fallback),
- stable structural entries with identifier, display name, scope,
  accounting class, unit mass (when available), quantity, total mass,
  provenance metadata, estimated flag, inclusion/exclusion flag and reason,
- shared and layout-specific subtotals, known subtotal, complete total (when
  available), completeness flag and missing reasons.

Each entry belongs to one accounting class:

| Accounting class | Meaning |
| --- | --- |
| `shared-structural` | Shared VEGA component included in both layouts |
| `layout-dependent` | Included only for the Quad or Hexa layout / physical arm count |
| `separately-selected` | Excluded because the calculator counts the selected component in its own category |
| `included-in-another-assembly` | Excluded to avoid double counting where inclusion in another assembly is unverified |
| `unknown-mass` | Excluded unresolved hardware allowance; no invented value |
| `legacy-fallback` | Whole-frame catalogue fallback for legacy Aster frames |

Included entries are summed exactly once. Excluded policy entries have no
numeric mass and explain why they are excluded. Separate structural
subtotals (`sharedSubtotalKg`, `layoutSpecificSubtotalKg`) preserve the
distinction between shared components, layout-specific components, known
subtotals and complete totals.

The display/analysis layer (`src/configurator/massBreakdown.ts`) uses the same
resolved structural breakdown plus the selected components, the Phase 2.1
propulsion profile and the Phase 2.3.1 specification provenance registry to
produce categories:

- Frame structure
- Motors
- Propellers
- Guards
- ESC
- Battery
- Electronics
- Agricultural module
- Liquid / Payload
- Total mass

Every category exposes known subtotal, complete total (when every selected item
is known), estimated status, missing reasons and item-level provenance.
Unknown or invalid mass values are not converted to fabricated zeros.

## 2. Frame structure definitions and production provisional profiles

The active scenario is `legacy-anchored-provisional` (status
`active-provisional-default`). It allocates the unverified legacy VEGA 1.2 kg
anchor into transparent rounded component estimates so Quad matches the legacy
total while Hexa receives an independent structural profile.

### Shared structural subtotal (both layouts)

| Entry ID | Component | Unit mass (kg) | Quantity | Total (kg) |
| --- | --- | ---: | ---: | ---: |
| `vega-shared-central-chassis` | Central chassis | 0.26 | 1 | 0.26 |
| `vega-shared-electronics-tray` | Internal electronics tray | 0.04 | 1 | 0.04 |
| `vega-shared-landing-supports` | Landing supports | 0.12 | 1 | 0.12 |
| `vega-shared-payload-cradle` | Payload cradle | 0.08 | 1 | 0.08 |
| | **Shared subtotal** | | | **0.50** |

### VEGA Quad (`frame-aster-680:4`)

| Entry | Unit mass (kg) | Quantity | Total (kg) |
| --- | ---: | ---: | ---: |
| Shared structural subtotal | | | 0.50 |
| Upper shell | 0.16 | 1 | 0.16 |
| Arms | 0.105 | 4 | 0.42 |
| Motor mounting structures | 0.03 | 4 | 0.12 |
| **Quad structural total** | | | **1.20** |

### VEGA Hexa (`frame-aster-680:6`)

| Entry | Unit mass (kg) | Quantity | Total (kg) |
| --- | ---: | ---: | ---: |
| Shared structural subtotal | | | 0.50 |
| Upper shell | 0.20 | 1 | 0.20 |
| Arms | 0.105 | 6 | 0.63 |
| Motor mounting structures | 0.03 | 6 | 0.18 |
| **Hexa structural total** | | | **1.51** |

The provisional Hexa differential is **+0.31 kg**: two additional arm
assemblies (`2 * 0.105 = 0.21 kg`), two additional frame-owned motor mounting
structures (`2 * 0.03 = 0.06 kg`) and a larger/different upper shell
(`0.20 - 0.16 = 0.04 kg`). No mass is inferred from external dimensions or
from a generic density applied to the complete Blender model.

### Structural hardware allowance and excluded policy entries

No documented structural hardware allowance exists. The entry
`vega-structural-hardware-allowance` is an excluded `unknown-mass` policy entry
(unit/total mass unavailable) rather than an invented fastener or wiring
percentage. Additional excluded entries record policy exclusions for:

- selected motors, propellers, propeller guards and ESC modules,
- selected battery and electronics (flight controller, GNSS, RC receiver,
  camera, gimbal, multispectral sensor),
- empty agricultural tank, liquid contents and generic payload,
- motor housings/mount hardware, propeller hubs/retainers/adapters and tank
  mounting brackets tracked in the Phase 2.3.1 registry as potentially included
  in another assembly.

## 3. Independent frame limits and provisional defaults

`FRAME_LAYOUT_OVERRIDES` in `src/data/frameLayoutProfiles.ts` now contains
explicit entries for `frame-aster-680:4` and `frame-aster-680:6`. Each layout
has independently configurable `frameMassKg`, `maxPayloadKg`,
`maxTakeoffWeightKg` and `maxPropellerDiameterInch`. No independently
justified production limits are available yet, so both VEGA layouts retain the
legacy catalogue limits as explicit provisional defaults:

- `maxPayloadKg = 3` kg
- `maxTakeoffWeightKg = 7.5` kg
- `maxPropellerDiameterInch = 30` in
- no measured `wheelbaseMm` (not fabricated; the historical frame ID is not a
  measurement; digital geometry measurements remain separate in Phase 2.2
  provenance).

Both override profiles are marked `estimated: true` with a specification
source stating they are provisional and not verified physical specifications.
Aster 450 and Aster 960 continue to inherit the shared catalogue defaults
without overrides. Tank selection rules, electrical validation rules and
MTOW/payload thresholds were not changed.

## 4. Layout inheritance and Core behavior

The resolved physical layout from Phase 2.1 determines structural mass:

- **VEGA Core** (no selected arm layout): no arm count is assumed. Only the
  shared provisional subtotal (0.50 kg) is exposed as a known subtotal; total
  structural mass is undefined, `complete = false`, and the missing reason
  states that Quad/Hexa layout-specific structure is unresolved. Core remains
  incomplete and cannot produce a falsely complete flight-time estimate.
- **VEGA Quad**: resolves the 4-arm Quad profile (1.20 kg).
- **VEGA Hexa**: resolves the 6-arm Hexa profile (1.51 kg).
- **VEGA X8 coaxial concept**: inherits the Quad physical arm layout and
  structural profile unchanged; arm and mount quantities remain 4, never the
  8 represented propellers/rotors.
- **VEGA X12 coaxial concept**: inherits the Hexa physical arm layout and
  structural profile unchanged; arm and mount quantities remain 6, never the
  12 represented propellers/rotors.
- **Aster 450 / Aster 960**: use a compatible legacy fallback retaining 0.45 kg
  and 2.8 kg catalogue frame mass respectively. The Aster 450 7.44 g tray/strap
  estimate is not added again; Aster 960 has no new geometry or structural
  breakdown invented.

Coaxial motor-specific mass remains separate and unavailable until a later
phase; coaxial total mass and flight time remain unavailable as before.

## 5. Assumptions and provisional scenarios for review

All active frame structural components are `PROJECT_ESTIMATE`,
`estimated = true`, with explicit assumptions in the data module. They are
rounded simulation assumptions for educational modelling and review, not
certified engineering values. No `MANUFACTURER_DOCUMENTED` claim is made.

The scenario registry (`getFrameMassScenarios()`) exposes three explicitly
labelled provisional scenarios:

| Scenario ID | Status | Quad total (kg) | Hexa total (kg) | Used in production |
| --- | --- | ---: | ---: | --- |
| `legacy-anchored-provisional` | `active-provisional-default` | 1.200 | 1.510 | Yes |
| `conservative-provisional` | `review-only-provisional` | 1.112 | 1.408 | No |
| `heavier-hexa-review` | `review-only-provisional` | 1.308 | 1.720 | No |

The review-only scenarios are available for inspection and future approval;
they do not mutate production profiles or calculations.

## 6. Data provenance and calculation dependencies

- Phase 2.1 frame layout profiles and propulsion profiles determine the
  physical arm count, motor-block count, represented rotor/propeller count and
  ESC topology quantities.
- Phase 2.3.1 provenance metadata is resolved for selected component masses in
  `calculateMassBreakdown()`; each item carries its provenance, estimated flag
  and missing/unknown status. The 222-slot catalogue provenance registry is not
  mutated and existing catalogue records keep their flat numeric API.
- The frame mass data module carries explicit provenance metadata per profile
  and entry (`sourceType: PROJECT_ESTIMATE`, `verificationStatus: estimated`,
  source reference to the data module and active scenario, note stating it is
  not a measured physical mass).
- `calculateTotalMass()` and `getMassAccountingStatus()` use the resolved
  structural breakdown and propagate `estimated` status into
  `getMassAccountingStatus().estimated` (e.g. `Frame structure`, `Propeller`)
  and incomplete/missing status for Core or invalid overrides.
- `calculateBasicSummary()`, MTOW percentage, `validateFrameLimits()`,
  `validateConfiguration()`, `buildPayloadControlModel()` and mission
  recommendations continue to consume `resolveFrameSpecificationForConfiguration()`
  and calculator helpers, so the resolved layout mass and limits flow through
  without duplicating formulas.
- Estimated components remain usable in complete calculations and are surfaced
  as estimated inputs. Unknown or invalid mass marks accounting incomplete;
  `getDisplayResults()` hides flight-time estimates when accounting is
  incomplete, and the mass breakdown reports known subtotal versus unavailable
  total distinctly.
- Legacy frames use the compatible fallback path; existing Aster 450/960
  calculations remain unchanged (Aster 450 baseline 1.338 kg / 3.4 kgf).

## 7. User interface

A compact expandable section titled **Mass breakdown** was added inside the
existing workshop build-information panel in `src/ui/workshopUI.ts` using a
collapsed-by-default `<details>` element and styles in `src/style.css` matching
existing typography, spacing and colours. The pure display model lives in
`src/ui/massBreakdownView.ts` and shows:

- available selected categories (Frame structure, Motors, Propellers, Guards,
  ESC, Battery, Electronics, Agricultural module, Liquid / Payload) and Total
  mass,
- Frame structure nested component rows (Central chassis, Internal electronics
  tray, Landing supports, Payload cradle, Upper shell, Arms × N, Motor mounting
  structures × N) and quantities for repeated components,
- an approximate indicator (`~`) for estimated values,
- `Unavailable` for unknown values, never fabricated zeros or NaN,
- `known subtotal` for incomplete categories/total where partial numeric mass
  is available.

The section updates on every workshop state update, so switching Quad to Hexa
immediately changes frame values and arm quantities. It stays inside the
scrollable information card and does not obstruct the 3D viewport or add a new
configuration category.

## 8. Before/after configuration matrix

The 324-row standard VEGA matrix was regenerated with the Phase 2.2 methodology
and compared in `E:\Drone project\mathematical_model_2_3_2_qa\`. Before
baseline SHA-256 is
`7f7843fc2199f94a7a0247adb4913082cbabd92468e1bc9af03d1ca199bcd619`;
after SHA-256 is
`7e2955ddc74bd7e7ab2d6f2927193627daf8a14266dcbf88daa394f1188f2d3b`.

- All 81 Quad rows are unchanged.
- All 243 Hexa rows reflect the approved +0.31 kg provisional structural mass
  change: total/without-tank masses +0.31 kg, remaining MTOW margins -0.31 kg,
  and corresponding validation message numeric values.
- Empty-tank valid rows decrease from 91 to 83 (8 Hexa rows cross the unchanged
  7.5 kg provisional MTOW and become invalid with `frame-mtow-exceeded`);
  full-tank rows remain 0 valid / 324 invalid under unchanged limits.
- `frame-mtow-exceeded` is added to 20 empty-tank Hexa rows (the 8 valid-to-
  invalid transitions plus 12 rows already invalid for another reason).
  Mass-dependent thrust-to-weight checks under unchanged thresholds add
  `thrust-reserve-moderate` on 8 empty-tank rows; on full-tank rows 9 add
  `thrust-reserve-moderate` and 6 move from `thrust-reserve-very-low` to
  `thrust-to-weight-insufficient` as T/W drops below 1.0.
- No electrical, thrust threshold, tank capacity, payload/MTOW limit or
  catalogue record was relaxed or removed. Validity count decrease is an
  expected transparent consequence of higher Hexa structural mass; detailed
  per-row numerical deltas and reasons are in `calculation_differences.json`.

## 9. Remaining missing specifications and limitations

- No manufacturer datasheets/source references exist in the catalogue
  (`MANUFACTURER_DOCUMENTED = 0`); all structural component values are
  provisional simulation estimates requiring physical measurement or supplier
  data before engineering use.
- No independent measured layout-specific payload/MTOW/propeller limits are
  available; legacy values remain explicit provisional defaults for both VEGA
  layouts.
- Measured wheelbase remains unavailable/unknown; digital geometry measurements
  are not physical hardware measurements.
- Structural hardware allowance, wiring, connectors, fasteners and
  included-elsewhere hardware (motor housings/mount hardware, propeller
  hubs/caps/adapters, tank mounting brackets) remain unresolved and excluded
  without arbitrary percentages or densities. Phase 2.3.1 mass provenance
  still tracks 65 entries including 13 missing mass-data entries, 30
  unverified-inclusion entries and 6 potentially duplicated entries.
- Coaxial motor-specific mass remains unavailable; coaxial configurations
  remain conceptual and cannot produce total mass, thrust-to-weight or flight
  time. No coaxial performance calculation was added.
- Agricultural tanks keep their existing catalogue mass estimates and
  capacities; full-tank configurations remain invalid under current provisional
  limits. Tank mounting brackets/bolts remain unresolved.
- Aster 960 remains a reserved legacy record with no production geometry; no
  new geometry or asset mapping was created. Existing missing asset mappings
  remain unchanged.
- The educational/simulation model remains separate from validated physical
  engineering specifications; these provisional scenarios require review and
  physical evidence before replacing production values.
