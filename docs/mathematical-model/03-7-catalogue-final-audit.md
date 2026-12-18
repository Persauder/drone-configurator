# Mathematical Model 2.3.7 - Final Catalogue Integration and Regression Audit

This final quality gate audits the integration of Mathematical Model phases 2.1
through 2.3.6 in `E:\drone-configurator-math` on
`feature/mathematical-model-2.0`. Baseline HEAD was
`e018be18c269ce1c8a98c4f03f608e9a17712e76` with 364 passing tests.

No hardware catalogue numerical specifications, payload limits, MTOW, TWR
thresholds, hover-power equations, aerodynamic coefficients, Blender geometry,
GLB assets, installation animations or flight demonstrations were modified. No
new architectural layer or component product was introduced. This phase adds
permanent audit regression tests, documentation and external QA reports only.

## 1. Overall audit verdict

**PASS - consistent integration; zero confirmed software defects; zero
preview-versus-actual discrepancies.** No source-code bug fixes were required
and no fix commits were needed.

Known limitations (provisional VEGA limits, simplified hover model, coaxial
unavailability, single battery, fixed 1 L = 1 kg conversion, unresolved
structural/accessory masses, no voltage-regulator loss model, unverified
commercial hardware) remain intentional and were not altered to improve pass
rates.

## 2. Catalogue integration consistency

Audited categories (52 component records, all IDs globally unique):

| Category | Count |
| --- | ---: |
| Frames | 3 |
| Frame layout profiles | 6 (Quad/Hexa for Aster 450/VEGA, reserved Aster 960 profiles) |
| Motors | 8 |
| Propellers | 14 |
| Propeller guards | 2 |
| ESCs | 8 |
| Batteries | 6 |
| Electronics | 8 |
| Agricultural modules | 3 |

- Specifications: 230 total / 223 populated / 7 missing. The 7 missing fields
  belong only to the intentionally conceptual coaxial motor
  (`motor-vega-coaxial-reinforced`: mass, KV, min/max voltage, average/max
  current, thrust), classified `UNKNOWN` and not treated as implementation bugs.
- Provenance: 18 estimated values, 14 conceptual records, 65 mass-accounting
  entries (12 missing separate mass items, 6 potential-duplication warnings).
  No invalid numeric values, duplicate IDs, missing provenance, missing source
  references, inconsistent units or unsupported performance claims.
- References verified: guarded propeller `guardId` values resolve to guards,
  coaxial `baseMotorId` resolves to M5010, tank model assets exist, tank frame
  references exist, removed three-blade VEGA propeller is absent, and
  `specificationsUnavailable` is no longer present on electronics.
- 12 missing asset mappings remain documented/intentional (reserved Aster 960,
  M6215, P1045-P2480, V90/V110, thermal camera, LiDAR, multispectral extension).
- Frame/mission availability verified: agriculture/delivery VEGA only,
  professional Aster 450 only, custom both; required electronics are 3 on Aster
  450 and 3 + auto-installed RGB Camera on VEGA. Motor/propeller/ESC/battery
  pools are frame-scoped with no cross-family leakage; tanks are VEGA
  agriculture/custom only; Aster has no selectable VEGA-exclusive components and
  VEGA has no Aster-specific components.

Full inventory and availability matrix:
`E:\Drone project\mathematical_model_2_3_7_qa\catalogue_final_inventory.json`.

## 3. Preview versus actual selection consistency

A permanent test and external audit evaluate every supported candidate preview
on a temporary configuration, then apply the same selection through the real
`configurationStore` on an independent copy and compare results with 1e-9/1e-7
numeric tolerances:

- ESC previews: **18 checks** - state/validation codes, selectability, quantity
  and ESC mass breakdown all match actual selection; Aster 4-in-1 remains
  quantity 1; VEGA individual ESC quantities are 4 (Quad) / 6 (Hexa).
- Battery previews: **18 checks** - validation codes, energy, total mass and
  mass share match actual selection.
- Battery comparison deltas: **12 comparisons** - battery mass, total/usable
  energy, total drone mass, remaining MTOW margin and estimated hover-time
  deltas match recomputed actual values.
- Electronics impact previews: **23 checks** - component/dependency changes,
  mass, electronics power, total mass, MTOW margin and estimated hover time
  match actual store results after applying the predicted closure.
- All evaluations are non-mutating. Reported discrepancies: **0**.
- Gimbal dependency closure: when Camera is absent, direct Gimbal-only
  selection is rejected by the existing prerequisite rule (intended), while
  the preview's complete Camera + Gimbal closure applied through the real store
  in order matches all predicted deltas. This is documented as intended
  behaviour, not a defect.

Report: `preview_actual_consistency.json`.

## 4. Mass accounting consistency

Verified across `calculator.ts`, `frameMass.ts`, `massBreakdown.ts`,
`electronicsAccounting.ts`, `configurationStatus.ts`, `payloadMode.ts` and the
shared view models consumed by `workshopUI.ts` / `resultsView.ts`:

- Resolved frame structural profile mass equals mass-breakdown frame structure;
  selected category subtotals sum to calculator total mass within 1e-7.
- Required electronics, battery mass, tank empty mass and liquid payload are
  each counted exactly once; electron subtotals match breakdown.
- ESC quantities match topology/layout (Aster central 4-in-1 = 1; VEGA
  individual = arm count); propeller guards count per represented propeller and
  appear/disappear on guarded/plain selection.
- Unknown/invalid values never become fabricated zero (incomplete/known subtotal
  surfaced); estimated provenance is preserved (frame structure, VEGA
  propellers, tank estimates, multispectral reference estimates).
- Coaxial concepts preserve electronics catalogue mass/power but total mass and
  displayed flight time remain unavailable.
- Payload control model agrees at 0/25/50/75/100% tank fill; displayed flight
  time is suppressed whenever invalid/incomplete/mass-incomplete.

Report: `mass_accounting_validation.json`.

## 5. Multispectral boundary regression fixture

Permanent test:
`Multispectral boundary fixture: VEGA Hexa 7.473 kg valid vs 7.523 kg MTOW-invalid and reversible`
in `tests/catalogue-final-audit.mjs`.

Confirmed scenario: VEGA Hexa, M4012, V280, V70, B8 12000, 10 L tank, 0 L liquid,
required VEGA electronics installed:

| Condition | Total mass | Status | MTOW margin (7.5 kg) |
| --- | ---: | --- | ---: |
| Without Multispectral Camera | 7.473 kg | valid | +0.027 kg |
| With Multispectral Camera | 7.523 kg | invalid (`frame-mtow-exceeded`) | -0.023 kg |

With the sensor installed, displayed flight time is unavailable; removing it
restores 7.473 kg, valid status, +0.027 kg margin and the original displayed
flight time. This test locks the current provisional frame limits; future
intentional specification/limit revisions may require updating this fixture
deliberately.

## 6. Configuration matrices

### Standard RGB and RGB + Multispectral 324-row matrices

| Matrix | Rows | SHA-256 | Empty tank | Full tank |
| --- | ---: | --- | --- | --- |
| Standard RGB | 324 | `7e2955ddc74bd7e7ab2d6f2927193627daf8a14266dcbf88daa394f1188f2d3b` | 83 valid / 241 invalid | 0 valid / 324 invalid |
| RGB + Multispectral | 324 | `7118562a28906291bbd5e3616efc2880efd2874b0328bf64d37971bb452a48e4` | 82 valid / 242 invalid | 0 valid / 324 invalid |

Standard matrix is byte-for-byte identical to the Phase 2.3.2 baseline. Every
multispectral configuration gains exactly 0.050 kg mass and 1.716 W electronics
power. One borderline Hexa standard configuration changes from valid 7.473 kg
to invalid 7.523 kg due to the approved 0.050 kg reference camera mass crossing
the provisional 7.5 kg MTOW; expected, not a formula/spec change.

### Combined 3,240 scenarios (0/25/50/75/100% tank levels)

All 324 standard combinations x 2 electronics variants x 5 fill levels = **3,240
scenarios** recorded in `combined_3240_scenarios.csv` with configuration IDs,
tank capacity, selected liquid volume, liquid mass, structural mass, total
mass, remaining MTOW margin, payload/fill percentages, validation state/codes,
displayed-result availability and estimated-data status.

| Fill level | Standard RGB states | RGB + Multispectral states |
| --- | --- | --- |
| 0% | 83 valid / 241 invalid | 82 valid / 242 invalid |
| 25% | 25 valid / 9 warning / 290 invalid | 25 valid / 9 warning / 290 invalid |
| 50% | 1 valid / 9 warning / 314 invalid | 1 valid / 8 warning / 315 invalid |
| 75% | 0 valid / 324 invalid | 0 valid / 324 invalid |
| 100% | 0 valid / 324 invalid | 0 valid / 324 invalid |

All displayed-flight-time availability rules hold (invalid configurations show
no displayed flight time), no scenario reports `calculation-data-missing` for
the populated catalogue, and estimated-provisional data status is preserved.

## 7. Aster 450 regression and transitions

- All **162** Aster 450 motor (3) x propeller (6) x ESC (3) x battery (3)
  combinations were assembled through the store; all masses match the expected
  component-quantity formula and all breakdowns match the calculator. State
  counts: 36 valid / 72 warning / 54 invalid (existing limits/thresholds).
- Optional RGB Camera, Gimbal (requires Camera), Thermal Camera and LiDAR work
  and total 1.233 kg / 69.3 W when all fitted; removing Camera removes dependent
  Gimbal. No VEGA-exclusive components are available on Aster 450 and no
  Aster-specific component leaks into VEGA.
- Store-driven transitions pass (7/7): Aster -> VEGA -> Aster, VEGA Core ->
  Quad -> Hexa -> Core, Standard -> Coaxial -> Standard, Agriculture -> Custom
  -> Agriculture, battery/ESC/motor/propeller replacements, tank
  installation/resize/removal (with clamp notice and restored saved payload),
  and Multispectral installation/removal. No stale components, duplicate mass,
  wrong quantities or obsolete warnings remain; intended dependency warnings
  and reconciliation notices are preserved.

Reports: `aster450_regression.json`, `configuration_transition_tests.json`.

## 8. Architecture review

- Runtime import cycles: **0**. Full import graph has 8 compile-time/type-only
  registry-alias cycles (safe).
- Module size/responsibility: `src/main.ts` 47 lines (small bootstrap);
  `src/three/scene.ts` 1365 lines / 60.5 KB (large tightly coupled orchestrator);
  `src/ui/contextualCatalogue.ts` 1200 lines / 48.6 KB (large mixed data/UI
  module); `src/configurator/calculator.ts` 450 lines (coherent);
  `src/configurator/validator.ts` 275 lines (coherent). `scene.ts` and
  `contextualCatalogue.ts` are future modularization candidates, not refactored
  in this audit.
- No duplicate mathematical formulas were introduced; small numeric-validity
  guards and presentation formatters repeat locally at low risk; shared math
  delegates to calculator/validator/frame mass helpers.
- 12 recently introduced/updated math-module exports are test/extension/API
  aliases without external references; no runtime defect.
- Narrow type assertions reviewed; no unsafe mutation found in previews; one
  harmless empty conditional branch in `catalogueQuality.ts` noted without
  behaviour impact. Hardcoded frame-specific policy exceptions are localized
  and consistent with the catalogue rules.

Report: `architecture_review.json`.

## 9. Confirmed defects and remaining limitations

Confirmed software defects: **none**; resolved fix commits: **none**. Notes on
the intentional Gimbal prerequisite path and multispectral boundary fixture are
recorded in `confirmed_bugs.json`.

Known deferred limitations documented in `remaining_limitations.json`:
provisional VEGA payload/MTOW and structural mass profiles; simplified hover
power; legacy motor-only thrust estimates; unavailable coaxial performance;
single battery; fixed water density (1 L = 1 kg); unverified structural
accessory/RC antenna masses; no electrical conversion/voltage-regulator loss
model; unverified commercial hardware compatibility; multispectral
reference-based assumptions; no multiple electronics instances.

## 10. Automated verification

- `npm test`: 371 tests, 371 pass, 0 fail (364 baseline + 7 new final-audit tests)
- `npm run typecheck`: passed
- `npm run build`: passed (existing Vite chunk-size advisory only)
- Dedicated suites: `vega-math-regression.mjs` 8/8, `catalogue-provenance.mjs`
  11/11, `motor-propeller-profiles.mjs` 12/12, `esc-compatibility-preview.mjs`
  10/10, `battery-comparison.mjs` 10/10, `electronics-accounting.mjs` 16/16,
  `catalogue-final-audit.mjs` 7/7.

No Visual QA agents, Playwright MCP or browser automation were used; no visual
browser verification is claimed.

External QA directory:
`E:\Drone project\mathematical_model_2_3_7_qa\` containing
`catalogue_final_inventory.json`, `preview_actual_consistency.json`,
`mass_accounting_validation.json`, `standard_configuration_matrix.csv`,
`multispectral_configuration_matrix.csv`, `combined_3240_scenarios.csv`,
`aster450_regression.json`, `configuration_transition_tests.json`,
`architecture_review.json`, `confirmed_bugs.json`,
`remaining_limitations.json`, `configuration_matrix_summary.json`,
`FINAL_REPORT.md` and `scripts/generate_qa_reports.mjs`.
