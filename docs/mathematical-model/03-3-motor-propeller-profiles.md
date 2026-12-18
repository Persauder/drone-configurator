# Mathematical Model 2.3.3 - Motor and Propeller Catalogue Consistency

This phase replaces the implicit assumption that a motor's catalogue thrust
rating is verified performance for every selectable propeller. It introduces a
centralized, data-driven motor-propeller compatibility/profile architecture and
explicit performance-data provenance while preserving all existing catalogue
IDs, names, numerical specifications, visual assets, selection rules and
numerical calculations.

## 1. Catalogue descriptive specifications and KV metadata

`Motor` keeps its existing descriptive catalogue fields (mass, voltage range,
catalogue current ratings, catalogue `maxThrustKg`) and gains one structured
descriptive field:

- `kv?: number` - populated from the existing catalogue display names for the
  seven standard motors: M2216 880, M2814 700, M3110 650, M3508 580, M4012 400,
  M5010 320, M6215 170.
- The conceptual coaxial motor `motor-vega-coaxial-reinforced` omits `kv`
  (intentionally unavailable); no KV is inferred from its name or from any
  other motor.

KV values were not inferred at runtime from names or invented as new
manufacturer ratings. `kv` is registered in the Phase 2.3.1 specification
provenance registry for every motor with explicit `CATALOGUE_DEFAULT` /
`unverified` metadata for standard motors and `UNKNOWN` / `unavailable` for the
coaxial concept. Existing motor and propeller IDs, names and numerical values
are unchanged.

## 2. Motor-propeller relationship profiles

New modules:

- `src/configurator/motorPropellerProfiles.ts` - profile types, centralized
  resolver, compatibility/performance summary, provenance helpers and
  validation inspection.
- `src/data/motorPropellerProfiles.ts` - explicit profile records for every
  existing selectable combination.

Each profile supports:

- Motor ID, propeller ID and configuration architecture (`standard` or
  `coaxial`),
- intended frame IDs and preserved product names,
- catalogue availability (`catalogueSelectable` / `catalogueAvailable`),
- digital frame compatibility (`compatible`, `incompatible`, `unknown`),
- digital geometry verification status (`verified-digital-fit`,
  `not-verified`, `unavailable`, `not-applicable`) and `digitallyFitted`,
- performance data availability/classification and catalogue-rating /
  simulation-fallback flags,
- `manufacturerVerified`, `physicalCompatibilityVerified` and `unknown` as
  independent flags,
- guard metadata (`guardId`, `guardSupported`, `guardName`) for guarded
  variants,
- explanatory notes, digital-fit/performance notes and specification
  provenance (`provenance`, `specificationProvenance`,
  `performanceProvenance`).

The following independence rules are enforced:

- **Catalogue selectable** does not imply validated physical compatibility.
- **Compatible with digital frame representation** and **digitally fitted**
  describe simulator model pools/geometry only.
- **Digitally fitted** never automatically sets `physicalCompatibilityVerified`
  or `manufacturerVerified`.
- **Performance data available** is distinct from visual fit and catalogue
  selection. Currently it is `false` for every production combination because
  no combination-specific documented performance table exists.
- **Unknown performance data** does not classify a combination as incompatible;
  coaxial combinations remain catalogue-selectable and digitally fitted while
  their performance data is explicitly unavailable.
- **Manufacturer verified** is `false` for all production profiles; validation
  rejects synthetic `manufacturerVerified` claims without real documented
  manufacturer provenance.

## 3. Catalogue combinations covered

The profile registry covers **30 existing selectable combinations** and adds
no new motor or propeller products:

- **Aster 450 (18 standard combinations):** 3 existing small motors
  (M2216 880KV, M2814 700KV, M3110 650KV) x 6 existing propellers
  (P9045 two-blade, P8038-3 three-blade, P9045-3 three-blade and each of their
  three guarded variants).
- **VEGA standard (9 standard combinations):** 3 existing standard motors
  (M3508 580KV, M4012 400KV, M5010 320KV) x 3 VEGA propellers
  (V240, V280, V300).
- **VEGA coaxial concept (3 coaxial combinations):** the existing conceptual
  reinforced coaxial motor x V240/V280/V300 with `architecture: coaxial`.

All 30 profiles are `catalogueSelectable: true`, digitally fitted in simulator
geometry, and have `performanceDataAvailable: false` and
`manufacturerVerified: false`. Guarded variants carry guard metadata and were
checked by the Phase 2.2 guarded-assembly geometry audit (`guardSupported: true`
for 9 guarded profiles).

Frame-specific pools remain separate: Aster 450 and VEGA catalogue selections
do not leak across frames. Switching to a frame that does not support a
combination changes `catalogueSelectable` / digital-frame compatibility to
false/incompatible on the resolved result without mutating the production
profile registry.

## 4. Digital geometry compatibility versus performance verification

Digital fit status uses the existing Phase 2.2 geometry audit evidence and the
Phase 2.2.1 corrected coaxial visual models:

- Standard/guarded profiles: `digitalFitStatus: verified-digital-fit` because
  the Phase 2.2 assembled checks found positive clearances and zero measured
  intersections for supported standard/guarded configurations.
- Coaxial profiles: `verified-digital-fit` for the corrected simulator visual
  arrangement only; no coaxial performance or physical-hardware compatibility
  is implied.
- Unprofiled known catalogue combinations use a catalogue fallback with
  `digitalFrameCompatibility: 'unknown'` or `'incompatible'` (never silently
  claiming verified fit) and `digitallyFitted: false`.
- Missing/unknown selections report `digitalFitStatus: 'not-applicable'`.

Digital geometry evidence remains read-only simulator evidence, not measured
physical hardware verification.

## 5. Performance data transparency and current simulation fallback

`MotorPropellerCompatibilityState.performanceDataClassification` and
`PERFORMANCE_DATA_CLASSIFICATIONS` distinguish:

1. `combination-specific-documented` - combination-specific documented
   performance (zero production profiles currently).
2. `component-catalogue-rating` - only the component-level motor catalogue
   rating exists (27 standard profiles). `maxThrustKg` is classified as a
   catalogue-level rating, not verified performance for every propeller.
3. `simulation-estimate` - explicit simulation estimate classification
   supported by the architecture (zero production profiles currently).
4. `missing` - no validated performance data (3 conceptual coaxial profiles
   and missing/unknown selections).

Current numerical calculations remain the **legacy simulation fallback** until
a later mathematical modelling phase:

- `calculateTotalThrustKg` still uses `motor.maxThrustKg * representedRotorCount`
  for standard configurations through the legacy fallback.
- `calculateThrustToWeight`, power/current and flight-time helpers continue to
  use the existing formulas and component ratings without any correction
  factor based on propeller diameter, pitch or blade count.
- No new aerodynamic equations or combination-specific performance tables were
  added.
- Coaxial configurations retain all existing unavailable mass/performance
  fields; no two-standard-motor equivalence, efficiency multiplier or thrust
  multiplier is introduced.

`getMotorPropellerPerformanceSummary` exposes a compact transparency object:
for standard combinations it reports `dataLabel: "Catalogue rating"`,
`resultIndicatorLabel: "Estimated"`, `estimated: true`, `unavailable: false`,
lists affected results (`Total thrust`, `Thrust-to-weight`, `Average current`,
`Maximum current`, `Average power`, `Estimated flight time`) and notes the
legacy fallback is not verified combination performance. For coaxial/missing
data it reports `dataLabel: "Performance data unavailable"`,
`resultIndicatorLabel: "Unavailable"`, `estimated: false`, `unavailable: true`.

`getConfigurationStatus` / validation messages were not changed; no duplicate
warning was added for estimated-data provenance. `getDisplayResults` includes
the performance transparency summary for display consumers while preserving
existing invalid/incomplete status and calculation behavior.

## 6. UI improvements

`src/ui/contextualCatalogue.ts` now extends existing component catalogue cards
with compact specification rows:

- **Motor cards:** `KV`, `Mass`, `Voltage range`, `Average current` and
  `Maximum current` marked `(catalogue rating)`, `Catalogue thrust rating`
  marked `(catalogue rating)`, and `Performance data status`
  (`Catalogue rating only - combination-specific performance unavailable`).
  Coaxial motor cards keep their conceptual no-numeric-spec layout and display
  `Performance data unavailable`.
- **Propeller cards:** existing mass/diameter/pitch/blades rows plus
  `Guard availability`, `Selected motor compatibility` and
  `Performance data status` (plus existing VEGA estimate `Compatibility` /
  `Data status` and coaxial `Architecture` / `Pair layout` / `Calculations`
  rows). Selected motor compatibility reports compact labels such as
  `digital fit verified (virtual)`, `catalogue fallback; digital fit not
  verified`, or `performance data unavailable (conceptual coaxial)`.

`src/ui/workshopUI.ts` adds a compact `Performance basis` row
(`Catalogue rating (estimated)` / `Unavailable`) and marks estimated flight
time with `~` and a tooltip note. `src/ui/resultsView.ts` marks affected
numerical simulation results with `~` and provenance titles when complete,
while keeping `--` for unavailable/incomplete results. No warning panels were
added and the workshop layout/design language is preserved.

## 7. Data provenance and validation

- Combination profile provenance uses `DERIVED_VALUE` / `derived` metadata
  referencing the catalogue pools, Phase 2.2 geometry audit and Phase 2.2.1
  coaxial visual correction; it explicitly states digital fit is simulator
  visual evidence, not physical or manufacturer verification.
- Standard performance provenance references `src/data/motors.ts` `maxThrustKg`
  as `CATALOGUE_DEFAULT` / `unverified` component-level rating used only by the
  legacy simulation fallback.
- Coaxial performance provenance is `UNKNOWN` / `unavailable` and explicitly
  states no validated coaxial performance data or two-motor equivalence exists.
- `validateMotorPropellerProfile` detects unsupported `manufacturerVerified` or
  `physicalCompatibilityVerified` claims without real manufacturer-documented
  sources, inconsistent performance classifications, missing provenance/source
  references and catalogue availability inconsistencies.
- `inspectMotorPropellerProfiles` reports 30 profiles (27 standard / 3 coaxial),
  27 catalogue-rating / 3 missing classifications, 0 documented performance
  profiles, 30 digitally fitted / verified-digital-fit profiles, 0
  manufacturer-verified profiles and 0 production issues.

## 8. Remaining limitations and missing performance information

- No combination-specific documented motor-propeller performance tables exist
  for any production combination (`performanceDataAvailable = false` for all
  30 profiles).
- No manufacturer datasheets or real manufacturer source references exist for
  the catalogue; all existing ratings remain project catalogue defaults,
  unverified against manufacturer hardware tests.
- The fixed motor `maxThrustKg` value remains a component-level catalogue
  rating; it is not valid as a verified result for every propeller, and the
  current numerical outputs are clearly identified legacy simulation fallback
  estimates.
- Coaxial motor performance, mass, thrust, current and electrical data remain
  unavailable; coaxial configurations remain conceptual visual configurations
  with the corrected Phase 2.2.1 assets.
- The five global legacy propeller records (P1045/P1240/P1555/P1860/P2480)
  and Aster 960/test-unprofiled pairs are handled by a conservative catalogue
  fallback without verified digital fit or performance data.
- Future phases need validated combination performance data (thrust, current,
  power, efficiency vs throttle/voltage and propeller), real source references,
  documented physical compatibility evidence and a defined treatment of
  multi-rotor/coaxial interactions before replacing the legacy simulation
  fallback.

## 9. Regression and QA

The existing 324-row standard VEGA matrix was regenerated with the Phase 2.2
methodology and is byte-for-byte identical to the Phase 2.3.2 baseline:

- SHA-256: `7e2955ddc74bd7e7ab2d6f2927193627daf8a14266dcbf88daa394f1188f2d3b`
- Empty tanks: **83 valid / 241 invalid** (unchanged).
- Full tanks: **0 valid / 324 invalid** (unchanged).

No numerical status change was introduced by this phase; only displayed
specification/performance provenance indicators and data structures changed.
External QA reports are stored under
`E:\Drone project\mathematical_model_2_3_3_qa\`.

Dedicated tests in `tests/motor-propeller-profiles.mjs` cover profile
resolution, all known combinations, unknown and missing selections, frame
switching, standard/coaxial architecture switching, guarded variants,
specification provenance, digital fit versus performance verification,
catalogue fallback, missing performance data, unsupported manufacturer claims,
non-mutating overrides and catalogue card labels.
