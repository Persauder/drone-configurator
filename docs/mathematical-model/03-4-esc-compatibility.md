# Mathematical Model 2.3.4 - ESC Catalogue and Dynamic Electrical Compatibility

This phase extends the existing educational ESC catalogue with pure, real-time
compatibility previews and transparent ESC mass details. It reuses the
existing calculator, validator, frame-specific component pools and Phase 2.3.1
provenance metadata. It does not introduce new ESC products, electrical
ratings, formulas, metadata registries, automated selection or optimization.

## 1. ESC catalogue families and preserved semantics

Existing catalogue records are unchanged:

- **Aster 450 (central 4-in-1):** V25 (`esc-v25`, 0.025 kg, 9-16.8 V,
  25 A continuous / 35 A peak), V35 (`esc-v35`, 0.030 kg, 11.1-25.2 V,
  35 A / 45 A), V45 (`esc-v45`, 0.038 kg, 11.1-25.2 V, 45 A / 60 A).
- **VEGA (individual per arm):** V40 (`esc-v40`, 0.040 kg, 11.1-25.2 V,
  40 A / 55 A), V55 (`esc-v55`, 0.055 kg, 11.1-33.6 V, 55 A / 70 A),
  V70 (`esc-v70`, 0.080 kg, 14.8-50.4 V, 70 A / 90 A).
- **Global catalogue preserved:** V90 (`esc-v90`) and V110 (`esc-v110`) remain
  in the global catalogue and are not exposed in Aster 450 or VEGA frame pools.
- Frame pools and ordering remain `Aster 450 -> V25/V35/V45` and
  `VEGA -> V40/V55/V70`, in stable catalogue order. No ESC products were added
  or removed.

### Topology and quantity semantics

- Aster 450 central 4-in-1 uses one physical catalogue module regardless of
  represented rotor count: `calculateEscQuantity()` = 1 for display/calculator
  and mass breakdown, catalogue quantity `1 central module`.
- VEGA standard individual ESC uses one physical unit per arm: 4 for Quad,
  6 for Hexa; catalogue quantity is `4 individual units` / `6 individual units`
  and calculator/mass-breakdown quantities match.
- VEGA coaxial configurations preserve the existing conceptual visual
  representation. Catalogue quantity remains `Not calculated (concept)`; the
  compatibility preview reports `quantity: undefined` and
  `totalMassKg: undefined` for coaxial concepts and does not infer missing
  electrical channel requirements or invent coaxial ESC mass/current values.
  Raw existing `calculateEscQuantity()` and mass-breakdown quantity values are
  exposed separately for diagnostics/consistency verification only.

## 2. Compatibility preview architecture

`evaluateEscCompatibility(configuration, candidateEsc, options?)` is a pure
function added to `src/configurator/escCompatibility.ts`. It evaluates a
catalogue ESC alternative against the current configuration on a temporary
immutable configuration object (`{ ...configuration, esc: candidate }`) and
never mutates the source configuration or store. It has no scene, GLB,
animation, camera or installation side effects.

Returned structured information includes:

- `escId` / `escName`
- `state` / `compatibilityState` / `compatible` / `label` / `icon`
- `validationMessages` and `validationCodes` (applicable existing errors only)
- `missingConfiguration` (`motor`, `battery`, `armLayout`, or `esc`)
- `missingSpecifications` (for example `esc.continuousCurrent`,
  `motor.maxVoltage`, `battery.maxCurrent`)
- `topology` (`4in1` or `individual`)
- effective `quantity`, raw `calculatorQuantity`, `massBreakdownQuantity`
- `individualMassKg` and `totalMassKg` where available
- `supportedByFrame`, `conceptual`, `educationalModelOnly`
- `manufacturerCertified: false`
- concise contextual `explanation`
- `provenance` reusing existing Phase 2.3.1 ESC/motor/battery field metadata

### Compatibility states and precedence

| State | Meaning |
| --- | --- |
| `compatible` | All applicable existing ESC voltage/current checks pass and required catalogue inputs are available. |
| `incompatible` | At least one applicable ESC electrical validation error is confirmed. |
| `incomplete` | Required component selections are missing (`motor`, `battery`, and/or `armLayout`). |
| `unverified` | Required performance/catalogue specifications are unavailable, or the configuration is conceptual coaxial. |

Precedence is **incompatible > incomplete > unverified > compatible**.
Confirmed electrical errors therefore remain visible in `validationMessages`
even when motor/battery/arm-layout selections or specifications are missing.

### Applicable validation rules reused

The preview calls the existing validator functions on the temporary
configuration:

- `validateVoltageRequirements()`:
  - `motor-esc-voltage-incompatible`
  - `battery-voltage-too-low`
  - `battery-voltage-too-high`
- `validateCurrentRequirements()`:
  - `esc-continuous-current-too-low`
  - `battery-continuous-current-too-low`

Only those ESC electrical error codes are included. Unrelated payload, tank,
frame mass, MTOW, propeller, guard or camera/electronics errors and warnings are
not evaluated as ESC incompatibility. No electrical formulas are duplicated.

### Missing specification handling

Required ESC specs: `weightKg`, `minVoltage`, `maxVoltage`,
`continuousCurrent`, `peakCurrent`, and topology. Required motor specs for ESC
checks: `minVoltage`, `maxVoltage`, `maxCurrent`. Required battery specs:
`voltage`, `maxContinuousCurrent`. Missing/invalid values are reported in
`missingSpecifications` and produce `unverified` when no confirmed error or
missing configuration takes precedence. Existing catalogue values are not
modified and missing values are never replaced with invented defaults.

## 3. ESC catalogue UI

ESC cards in `src/ui/contextualCatalogue.ts` now display:

- ESC name (existing title)
- Topology (`4-in-1 central` / `Individual`)
- Required quantity (existing quantity line preserved)
- Individual mass
- Total ESC mass (`Unavailable` / `Unavailable (conceptual)` when not available)
- Catalogue voltage range
- Continuous current rating
- Peak current rating
- Compatibility state with coloured badge, icon and text
- Short contextual explanation / compatibility note

Accessible compatibility badge styling was added to `src/style.css`:

- Green: **Compatible** (`\u2713`)
- Yellow: **Incomplete** (`\u2026`)
- Red: **Incompatible** (`\u2715`)
- Neutral grey: **Unverified** (`?`)

Badges and explanation text state that compatibility refers to the
educational catalogue model and is not manufacturer-certified. No warning
panels or workshop redesign were introduced. Catalogue ordering remains stable
and incompatible catalogue items remain visible/selectable where existing
frame restrictions permit them.

## 4. Dynamic updates and non-mutation

`buildWorkshopCatalogue()` recomputes ESC compatibility previews from the
current configuration every time it is called, so changes to frame, arm count,
motor, battery, propulsion architecture (standard/coaxial), or other relevant
selections immediately update every ESC candidate card. Evaluation uses a
shallow temporary configuration object and never installs an ESC, triggers
animations, reloads assets, resets the camera, modifies selected components,
resets payload/tanks or changes workshop progress. Existing catalogue order
and frame-specific pools are preserved; no ESC is automatically replaced or
upgraded.

## 5. Relationship with the global validator and summary

- The global validator remains authoritative and unchanged. Selecting an
  incompatible ESC continues to produce the corresponding validation errors
  (`battery-voltage-too-high`, `esc-continuous-current-too-low`, etc.).
- Catalogue previews and global validation use the same rules, so preview
  errors match validator electrical errors exactly.
- No validation messages were added to `validateConfiguration()`; the workshop
  summary/status panel and results view are not duplicated or relaxed.
- ESC catalogue compatibility is a component-level preview and never implies
  the whole drone configuration is valid: unrelated payload/tank/MTOW/etc.
  errors may still make the overall configuration invalid while a candidate ESC
  is preview-compatible.
- Missing selections, missing specifications and conceptual coaxial
  unavailability remain distinct from confirmed incompatibility and from
  overall configuration validity.
- Phase 2.3.3 estimated performance indicators and mass-breakdown/estimated
  flight-time distinctions remain intact.

## 6. Data limitations

- All ESC electrical ratings remain project catalogue defaults without
  manufacturer datasheets (`MANUFACTURER_DOCUMENTED = 0`); compatibility is an
  educational catalogue-model check, not manufacturer certification.
- The preview reuses catalogue-level voltage/current rules and does not model
  phase current waveforms, thermal limits, ESC efficiency, throttle response,
  timing, firmware, BEC loads or coaxial channel sharing.
- Coaxial ESC channel requirements, mass and current remain deliberately
  unavailable/conceptual. No two-standard-ESC equivalence, multiplier or
  channel requirement is inferred.
- Peak current ratings are displayed as catalogue information but existing
  validator rules continue to use continuous current and voltage limits.
- Betaflight/firmware-specific motor timing, regenerative braking, wire
  gauges, connectors and battery internal resistance are not modelled.

## 7. Numerical regression and QA

The 324-row standard VEGA configuration matrix was regenerated with the same
Phase 2.2 methodology and is byte-for-byte identical to the Phase 2.3.2/2.3.3
baseline:

- SHA-256:
  `7e2955ddc74bd7e7ab2d6f2927193627daf8a14266dcbf88daa394f1188f2d3b`
- Empty tanks: **83 valid / 241 invalid** (unchanged)
- Full tanks: **0 valid / 324 invalid** (unchanged)

No electrical rating, threshold, formula, overall validation outcome or
numerical result changed. External QA reports are generated under
`E:\Drone project\mathematical_model_2_3_4_qa\`:
`esc_catalogue.json`, `esc_compatibility_preview.json`,
`esc_mass_consistency.json`, `configuration_matrix_after.csv` and
`FINAL_REPORT.md`.

Dedicated tests in `tests/esc-compatibility-preview.mjs` cover all Aster and
VEGA ESC candidates, missing motor/battery/arm layout/specifications,
confirmed-error precedence, known incompatibilities, coaxial concepts, frame
and Quad/Hexa switching, non-mutation/no unrelated selection changes,
validator consistency, unrelated payload/tank error isolation, catalogue card
content and ESC mass/quantity consistency.
