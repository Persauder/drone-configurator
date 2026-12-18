# Mathematical Model 2.3.5 - Battery Catalogue and Dynamic Comparison System

> Note (Phase 2.3.6): The Multispectral Camera now uses owner-approved
> reference-based `PROJECT_ESTIMATE` specifications (0.050 kg, 1.716 W, 5.2 V)
> and no longer has missing mass/power fields. The battery missing-specification
> handling described below remains valid for any missing/invalid electronics
> fields and is regression-tested with synthetic fixtures. See
> `03-6-electronics-accounting.md`.

This phase extends the educational battery catalogue with pure compatibility
previews, energy and mass-information calculations, and dynamic comparison
against the installed battery. It follows the Phase 2.3.4 ESC preview
architecture and reuses existing calculator, validator, configuration status
and provenance helpers. No battery specifications, IDs, visual mappings,
validation thresholds or mathematical formulas were changed.

## 1. Preserved battery catalogue and energy calculations

Existing catalogue records are unchanged:

| Battery | Frame family | Voltage | Capacity | Mass | Max continuous current | Energy | Usable energy (20% reserve) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Light B4 4000 | Aster 450 | 14.8 V | 4 Ah (4000 mAh) | 0.40 kg | 110 A | 59.2 Wh | 47.36 Wh |
| Balanced B4 6000 | Aster 450 | 14.8 V | 6 Ah (6000 mAh) | 0.58 kg | 160 A | 88.8 Wh | 71.04 Wh |
| Endurance B6 5000 | Aster 450 | 22.2 V | 5 Ah (5000 mAh) | 0.72 kg | 200 A | 111.0 Wh | 88.8 Wh |
| B6 10000 | VEGA | 22.2 V | 10 Ah (10000 mAh) | 1.35 kg | 320 A | 222.0 Wh | 177.6 Wh |
| B8 12000 | VEGA | 29.6 V | 12 Ah (12000 mAh) | 2.05 kg | 400 A | 355.2 Wh | 284.16 Wh |
| B12 16000 | VEGA | 44.4 V | 16 Ah (16000 mAh) | 3.90 kg | 640 A | 710.4 Wh | 568.32 Wh |

- **Total energy:** `batteryEnergyWh = voltage * capacityAh`, reusing
  `calculateBatteryEnergyWh()`.
- **Usable energy:** `usableBatteryEnergyWh = batteryEnergyWh * (1 - 0.20)`,
  reusing `calculateUsableBatteryEnergyWh()` and the existing single
  `BATTERY_RESERVE_RATIO = 0.20`; no second reserve constant was introduced.
- **Capacity mAh:** `capacityAh * 1000`.
- **Specific energy:** `specificEnergyWhPerKg = batteryEnergyWh / batteryMassKg`,
  returning unavailable for invalid/missing/zero denominators.
- **Battery mass contribution:** individual battery mass × supported quantity
  (currently exactly one).
- **Battery mass share:** `batteryMassContributionKg / totalMassKg * 100`,
  only when battery mass is valid and both total mass and mass accounting are
  complete. It is never calculated from an incomplete mass subtotal.

B12 16000 remains in the VEGA catalogue despite zero valid standard
combinations; its specifications were not adjusted to improve pass rates.

## 2. Compatibility previews

`evaluateBatteryCompatibility(configuration, candidateBattery, options?)` is a
pure function in `src/configurator/batteryCompatibility.ts`.

### States and precedence

The same states, labels, icons and accessible CSS badge styles as Phase 2.3.4
are reused:

- `compatible` (green, check icon): all applicable battery voltage/current
  checks pass and required catalogue inputs are available.
- `incompatible` (red, cross icon): at least one applicable battery electrical
  validation error is confirmed.
- `incomplete` (yellow, ellipsis icon): required selections are missing
  (`motor`, `esc`, `armLayout`, or candidate `battery`).
- `unverified` (neutral grey, question icon): required catalogue
  specifications are unavailable or the configuration is conceptual coaxial.

Precedence is **incompatible > incomplete > unverified > compatible**, matching
the ESC preview architecture. Confirmed battery errors remain visible even
when other information is missing.

### Applicable validation rules

The preview calls existing validator functions on a temporary immutable
configuration object and keeps only battery-related errors:

- `validateVoltageRequirements()`:
  - `battery-voltage-too-low`
  - `battery-voltage-too-high`
- `validateCurrentRequirements()`:
  - `battery-continuous-current-too-low`

Unrelated ESC errors (`motor-esc-voltage-incompatible`,
`esc-continuous-current-too-low`), payload/tank errors, frame payload limits
and other component errors are not attributed to the candidate battery.
Overall configuration validity remains separate.

### MTOW / frame mass findings

`validateFrameLimits()` is filtered to `frame-mtow-exceeded` and returned as
`frameMassLimitations` plus `mtowExceeded`, separate from battery electrical
compatibility. An electrically compatible battery can still make the total
configuration exceed MTOW; the preview remains `compatible` while reporting
the separate frame mass finding. Selected battery errors continue to be
reported by the global validator as before.

### Missing/invalid specification handling

Required battery fields: `weightKg`, `voltage`, `capacityAh`,
`maxContinuousCurrent`. Required partner fields for battery electrical checks:
motor `minVoltage`, `maxVoltage`, `maxCurrent`; ESC `minVoltage`,
`maxVoltage`. Installed electronics missing `weightKg` or `averagePowerW`
(e.g. conceptual multispectral camera) are recorded as missing specifications
and prevent `compatible` / complete mass share / flight-time estimates. Missing
or invalid values are never replaced with fabricated zeros.

## 3. Dynamic comparison against installed battery

`compareBatteryCandidate(configuration, candidateBattery, options?)` (also
attached as `evaluation.comparison`) produces a pure comparison only when a
battery is installed and the candidate is a different battery. For the
installed battery card and before the first battery is selected, no comparison
is produced.

When both underlying values are available, comparison includes:

- Battery mass change (kg)
- Total energy change (Wh)
- Usable energy change (Wh)
- Total drone mass change (kg)
- Remaining MTOW margin change (kg)
- Estimated hover / flight time change (min), only when both configurations
  are valid/non-incomplete/non-conceptual, have complete mass accounting, and
  both existing estimated flight-time values are available

Each delta has a signed numeric value, formatted text (for example
`+0.320 kg`, `+51.8 Wh`, `-0.8 min`), direction and meaningful tone:

- Additional energy (total/usable) is positive tone for an increase.
- Additional battery/drone mass is negative tone for an increase.
- Increased MTOW margin and increased hover time are positive tone.
- Decreased mass is positive tone; reduced margin/energy/hover time is negative.
- No voltage-based improvement classification is made.

Never compares unavailable values against zero: deltas are omitted/unavailable
when either side lacks the required value. Unavailable flight-time deltas are
hidden if either configuration is invalid, incomplete, conceptual or lacks
mass/power data; energy/mass deltas can still appear where their underlying
battery values are known.

## 4. Workshop UI and mass breakdown

- Battery catalogue cards extend the existing card layout with:
  - Nominal voltage
  - Capacity in Ah and mAh
  - Total energy and usable energy in Wh
  - Individual mass
  - Specific energy in Wh/kg
  - Catalogue continuous current rating
  - Battery mass contribution and mass share
  - Compatibility badge (same green/yellow/red/grey style, icon and text as ESC)
  - Short compatibility note
  - Separate frame mass finding when MTOW is exceeded
- Alternative battery cards render a compact `Compared to installed battery`
  section with signed delta rows and positive/negative/neutral colour tones.
  The installed battery card does not display comparison; neither do cards
  before a first battery is installed.
- The existing expandable mass-breakdown section exposes installed-battery
  information: `Battery energy`, `Usable battery energy`,
  `Battery mass contribution`, `Battery mass share`, using consistent Wh and
  kg units and `Unavailable` for missing values.
- `resultsView.ts` already exposes battery energy/usable energy consistently;
  existing validation messages, estimated performance indicators,
  compatibility previews and overall status behavior are unchanged. No
  duplicate warning messages were added.

## 5. Non-mutating preview behavior

Candidate battery evaluation and comparison are pure: they use temporary
configuration objects and existing helpers, never mutate the configuration or
store, never install a battery, trigger animation, load GLB assets, change
mission/payload/liquid volume/camera/workshop progress or open/close the VEGA
shell. Only explicit user selection installs a different battery. Existing
animation/controller logic is untouched.

## 6. Camera and coaxial handling

- With the Multispectral Camera installed and its mass/power unavailable,
  battery energy, usable energy, individual mass and specific energy remain
  available from battery catalogue data; battery mass share, total drone mass
  deltas, MTOW margin deltas and flight-time estimates are suppressed rather
  than substituting zero. Compatibility is explicitly `unverified` due missing
  specifications.
- For VEGA X8/X12 conceptual coaxial configurations, catalogue energy and
  individual battery mass remain available, while electrical compatibility is
  `unverified`, mass share/mass deltas requiring complete coaxial mass are
  unavailable, and flight-time comparison is hidden. No coaxial electrical or
  performance calculation is invented.

## 7. Future multiple-battery extension points

Current supported quantity is exactly one (`BATTERY_SUPPORTED_QUANTITY = 1`,
`evaluation.quantity = 1`). `batteryMassContributionKg` is computed as mass ×
supported quantity and comparison mass deltas use mass contribution, leaving a
clean extension point for future pack-quantity support. No quantity selector
is exposed, no second physical battery is introduced, no pack electrical
combinations are implemented and no extra geometry is duplicated. Future work
must define parallel pack voltage/capacity/current rules and pack-level mass
scaling before allowing quantity > 1.

## 8. Existing simulation limitations

- All battery voltage, capacity, continuous current and mass values remain
  project catalogue defaults without manufacturer datasheets.
- Energy/usable energy are nominal voltage × capacity and the existing 20%
  reserve; temperature, discharge curve, voltage sag, age, C-rating derating,
  connector losses and usable depth-of-discharge are not modelled.
- Specific energy and mass share are educational catalogue-model derived values,
  not certified engineering data; mass share requires complete mass accounting.
- Battery electrical compatibility reuses existing catalogue voltage/current
  checks only and does not model transient/thermal behavior, firmware settings
  or BEC loads.
- Overall configuration validity, MTOW and payload/tank limits remain owned by
  the existing validator; compatible battery previews do not guarantee overall
  validity.

## 9. Regression and QA

The standard 324-row VEGA configuration matrix was regenerated with the Phase
2.2 methodology and is byte-for-byte identical to the Phase 2.3.2/2.3.3/2.3.4
baseline:

- SHA-256:
  `7e2955ddc74bd7e7ab2d6f2927193627daf8a14266dcbf88daa394f1188f2d3b`
- Empty tanks: **83 valid / 241 invalid** (unchanged)
- Full tanks: **0 valid / 324 invalid** (unchanged)
- Unexpected differences: none.

External QA reports live under
`E:\Drone project\mathematical_model_2_3_5_qa\`:
`battery_catalogue.json`, `battery_energy_validation.json`,
`battery_compatibility_preview.json`, `battery_comparison_matrix.json`,
`configuration_matrix_after.csv` and `FINAL_REPORT.md`.

Dedicated tests in `tests/battery-comparison.mjs` cover every Aster and VEGA
battery, exact energy/usable/specific/mass-share calculations, missing
selections/specifications, invalid numerical values, unknown electronics
mass/power, coaxial concept, comparison deltas/tones/same-battery/unavailable
rules, electrical compatibility versus MTOW and unrelated errors, non-mutation,
catalogue card content, mass breakdown battery info and ESC preview
preservation.
