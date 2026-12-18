# Mathematical Model 2.4.1 - Dynamic Payload and MTOW Accounting

This phase introduces dynamic mass-based payload accounting for the
educational drone configurator. It separates the frame payload rating, MTOW
mass budget, current payload, remaining payload and installed tank capacity
while reusing existing frame profiles, structural/frame mass accounting,
component provenance, calculator helpers and agricultural-module rules.

No hardware ratings, frame payload limits, MTOW values, thrust thresholds,
electrical validation, hover-power equations, aerodynamic coefficients, tank
geometry, GLB assets, animations or demonstrations were changed.

## 1. Module and structured result

`src/configurator/payloadAccounting.ts` exports the pure non-mutating
`calculatePayloadAccounting(configuration, options?)` function with clear
TypeScript interfaces plus `PAYLOAD_TOLERANCE = 1e-9` and
`PAYLOAD_LIMITING_FACTOR_INFO`.

Main result fields:

- `dryMassKg`, `knownDryMassSubtotalKg`, `knownCurrentMassSubtotalKg`
- `currentPayloadKg`
- `framePayloadLimitKg`, `maximumTakeoffMassKg`
- `mtowPayloadBudgetKg`, `availablePayloadKg`
- `remainingPayloadKg`, `payloadExcessKg`
- `currentTotalMassKg`, `mtowMarginKg`
- `framePayloadUsagePercent`, `availablePayloadUsagePercent`, `mtowUsagePercent`
- `limitingFactors`, `limitingFactorDetails`, `limitingFactor`,
  `limitingFactorLabel`, `limitingFactorExplanation`, `explanation`
- `massComplete`, `selectionComplete`, `conceptual`, `estimated`, `overloaded`,
  `status`, `missingData`, `missingMassData`, `missingSelections`
- Tank fields (`tank` subobject and direct aliases): `tankCapacityL`,
  `currentLiquidVolumeL`, `liquidMassKg`, `currentFillPercent`,
  `maximumFillByMassL`, `maximumFillByMassKg`, `maximumFillByMassPercent`,
  `waterKgPerLitre`.

## 2. Mathematical definitions and derivation

All internal calculations use full floating-point precision; rounding is only
performed in UI formatting or external report output.

### Dry mass

Dry mass is the current configured assembly without variable cargo/liquid
contents:

```text
dryConfiguration = { ...configuration, payloadKg: 0 }
dryMassKg = calculateTotalMass(dryConfiguration)
```

It includes frame structure, motors, propellers, propeller guards, ESC,
battery, electronics/accessories (including camera/gimbal/thermal/LiDAR and
multispectral extension) and the empty agricultural tank. It excludes only
variable payload/liquid contents. Setting `payloadKg: 0` on a temporary
configuration leaves the empty tank counted exactly once and never subtracts
payload twice. Payload changes alone therefore never change dry mass;
installed component changes update dry mass through existing mass helpers.

### Available payload and MTOW margin

Using the resolved frame layout profile:

```text
mtowPayloadBudgetKg = maximumTakeoffMassKg - dryMassKg
availablePayloadKg  = max(0, min(framePayloadLimitKg, mtowPayloadBudgetKg))
remainingPayloadKg  = max(0, availablePayloadKg - currentPayloadKg)
payloadExcessKg     = max(0, currentPayloadKg - availablePayloadKg)
mtowMarginKg        = maximumTakeoffMassKg - currentTotalMassKg
```

- `mtowPayloadBudgetKg` is signed; it becomes negative when dry mass already
  exceeds MTOW.
- `availablePayloadKg` is the total mass-based payload budget for the current
  assembly and is independent of the payload slider position.
- Signed `mtowMarginKg` is preserved when overloaded (for example `-0.053 kg`);
  it is never clamped to zero.
- `availablePayloadKg` is an educational mass budget, not a guarantee of physical
  flight capability. Electrical, thrust and other validation rules remain
  independent and authoritative.
- Numerical comparisons use the existing validator tolerance `1e-9` for
  floating-point boundary behaviour.

### Usage percentages

```text
framePayloadUsagePercent     = currentPayloadKg / framePayloadLimitKg * 100
availablePayloadUsagePercent = currentPayloadKg / availablePayloadKg * 100
mtowUsagePercent             = currentTotalMassKg / maximumTakeoffMassKg * 100
```

Percentages are omitted (`undefined`) when the denominator is zero/invalid.
When `availablePayloadKg === 0` and `currentPayloadKg > 0`, the result is marked
`overloaded` and `availablePayloadUsagePercent` is `undefined` rather than
`Infinity`; zero current payload with zero available payload reports `0%`.

### Agricultural tank mode

Tank availability is unchanged (VEGA Quad/X8: 5 L only; VEGA Hexa/X12: 5 L,
10 L, 15 L). Tank capacity is independent from the mass-based payload budget.
Using the existing `WATER_KG_PER_LITRE = 1 kg/L` constant:

```text
currentLiquidVolumeL     = currentPayloadKg / WATER_KG_PER_LITRE
liquidMassKg             = currentLiquidVolumeL * WATER_KG_PER_LITRE
currentFillPercent       = currentLiquidVolumeL / tankCapacityL * 100
maximumFillByMassL       = min(tankCapacityL,
                               availablePayloadKg / WATER_KG_PER_LITRE)
maximumFillByMassKg      = maximumFillByMassL * WATER_KG_PER_LITRE
maximumFillByMassPercent = maximumFillByMassL / tankCapacityL * 100
```

The payload slider is not restricted to `availablePayloadKg`; users can still
explore overload conditions in the educational simulator. Custom liquid density
is not implemented in this phase.

### Units

| Quantity | Unit |
| --- | --- |
| Mass, dry mass, payload, tank empty mass, liquid mass | kg |
| MTOW, payload limit, margins, excess | kg |
| Tank/liquid volume and capacity | L |
| Water conversion | kg/L (currently fixed at 1) |
| Usage/fill percentages | % |

## 3. Limiting factors

`limitingFactors` is an ordered code array; `limitingFactorDetails` supplies
concise educational labels/explanations. Multiple factors can apply
simultaneously.

| Code | Meaning / example explanation |
| --- | --- |
| `frame-payload-limit` | Frame payload rating binds or is exceeded: "Limited by frame payload rating." |
| `maximum-takeoff-mass` | MTOW budget binds or current mass exceeds MTOW: "Limited by maximum takeoff mass." |
| `tank-capacity` | Installed tank capacity limits maximum fill or current liquid exceeds capacity: "Limited by installed tank capacity." |
| `dry-mass-exceeds-mtow` | Installed components alone exceed MTOW: "Installed components already exceed MTOW." |
| `missing-mass-data` | Component mass data incomplete: "Available payload cannot be calculated because component mass data is incomplete." |
| `incomplete-configuration` | Required selections missing: "Available payload cannot be calculated until required selections are complete." |
| `conceptual-propulsion` | Coaxial concept: "Coaxial propulsion is conceptual; dependent mass-based payload calculations remain unavailable." |

Equal frame/MTOW limits report both; dry-mass overload reports
`dry-mass-exceeds-mtow` and `maximum-takeoff-mass`; a small tank with a higher
mass budget reports `tank-capacity` with the binding mass factor.

## 4. Incomplete, unknown and conceptual data handling

- **Incomplete mass accounting:** known component subtotals are preserved via
  `knownDryMassSubtotalKg` / `knownCurrentMassSubtotalKg`; definitive dry mass,
  available payload, remaining/excess, MTOW budget/margin and dependent usage
  percentages are omitted; missing component names are reported in
  `missingData`/`missingMassData`. Missing values are never substituted with a
  fabricated zero in `dryMassKg`.
- **Missing required selections:** `selectionComplete = false`; frame payload
  limit and configured component dry mass remain available where known, but
  available payload and dependent percentages/margin are omitted; missing
  selection keys are reported and `incomplete-configuration` is active.
- **Conceptual coaxial propulsion:** known frame payload limit/MTOW, tank
  capacity, current liquid volume/liquid mass/fill percentage and known
  subtotals are preserved; dry mass, total mass, MTOW budget/margin, available
  payload and dependent percentages/max fill by mass remain unavailable;
  `conceptual-propulsion` and `missing-mass-data` are reported.
- **Invalid numbers / zero denominators:** NaN, Infinity, negative payload and
  invalid frame/component numerical inputs produce finite outputs or `undefined`,
  never NaN/Infinity display values. Zero frame limit or zero MTOW is handled
  without division by zero.

## 5. Numerical examples

Synthetic fixture: MTOW = 7.5 kg, dry mass = 5.553 kg, frame payload limit =
3 kg, tank capacity = 5 L, water density = 1 kg/L.

```text
mtowPayloadBudgetKg = 7.5 - 5.553 = 1.947 kg
availablePayloadKg  = max(0, min(3, 1.947)) = 1.947 kg
maximumFillByMassL  = min(5, 1.947 / 1) = 1.947 L
maximumFillByMassPercent = 1.947 / 5 * 100 = 38.94 %
```

| Current payload | Remaining payload | Payload excess | MTOW margin |
| ---: | ---: | ---: | ---: |
| 0 kg | 1.947 kg | 0 kg | +1.947 kg |
| 1 kg | 0.947 kg | 0 kg | +0.947 kg |
| 2 kg | 0 kg | 0.053 kg | -0.053 kg |
| 1.947 kg | 0 kg | 0 kg | 0 kg |

Additional examples:

- Aster 450 baseline: dry 1.463 kg, frame limit 1 kg, MTOW budget 1.737 kg ->
  available 1 kg, limited by `frame-payload-limit`.
- VEGA Quad baseline: dry 4.833 kg, frame limit 3 kg, MTOW budget 2.667 kg ->
  available 2.667 kg, limited by `maximum-takeoff-mass`.
- VEGA Hexa light tank replacement (payload 1 L): empty-tank mass is counted
  once (0.28 / 0.45 / 0.65 kg), changing dry mass and MTOW budget while nominal
  capacity changes 5 / 10 / 15 L and maximum fill by mass stays mass-limited.

## 6. Workshop UI integration

The existing compact payload panel (`src/ui/payloadControl.ts`) uses the pure
display formatter `src/ui/payloadAccountingView.ts` and refreshes whenever the
workshop update runs (frame/layout/motor/propeller/guard/ESC/battery/electronics/
tank/payload changes). It keeps existing input/slider/error markup, typography
and colours; no installation animation, camera reset or payload reset is added.

- Standard mode displays frame payload usage, remaining payload, available
  payload by mass, frame payload limit, signed MTOW margin and limiting factor,
  with expandable compact details for current payload, dry mass, excess, frame
  usage, available usage and MTOW usage.
- Tank mode additionally displays tank capacity, tank fill percentage, liquid
  mass and maximum fill by mass/percentage alongside liquid volume, remaining
  payload and limiting factor.
- Overload state uses the existing `is-overloaded` styling and textual
  over-excess; no duplicate overload warning paragraph was added.
- The Phase 2.4.2 multicolour slider redesign is intentionally not implemented.

## 7. Regression matrix

The existing 3,240-row VEGA scenario matrix was regenerated and extended with
dry mass, available payload, remaining payload, payload excess, MTOW
margin/budget, limiting factors/details, maximum tank fill by mass and
percentage, and payload-accounting estimated/status/overload fields. Existing
base columns and validation results match Phase 2.3.7 exactly:

- Rows: **3,240**
- Valid: **217** / Warning: **35** / Invalid: **2,988** / Incomplete: 0
- Existing-column discrepancies: **0**
- Limiting-factor frequency in matrix: `maximum-takeoff-mass` 3240,
  `frame-payload-limit` 1782, `dry-mass-exceeds-mtow` 1365.

## 8. Verification and limitations

Permanent tests live in `tests/payload-accounting.mjs`. External QA reports are
under `E:\Drone project\mathematical_model_2_4_1_qa\`:
`payload_accounting_examples.json`, `payload_boundary_tests.json`,
`limiting_factors.json`, `extended_configuration_matrix.csv`,
`regression_comparison.json`, `FINAL_REPORT.md` and the generator script.

Remaining limitations are intentionally preserved: provisional VEGA structural
mass/payload/MTOW values; simplified hover model; legacy motor-only thrust;
unavailable coaxial performance; single battery; fixed 1 L = 1 kg water
conversion; no custom liquid density; unverified structural/accessory/RC-antenna
masses and electrical conversion losses; available payload is a mass budget, not
a physical flight guarantee. No Visual QA agents, Playwright MCP or browser
automation were used.
