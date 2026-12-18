# Mathematical Model 2.4.4 - VEGA Frame Recalibration and Agricultural Equipment Accounting Support

This phase implements the approved modified Scenario B from the Phase 2.4.3
engineering analysis. It recalibrates only the VEGA frame profiles and frame
provenance, adds minimal reusable accounting support for future agricultural
equipment mass/power, and corrects the documented M5010 + B6 contradiction
without relaxing any electrical rule. All new frame values are
`PROJECT_ESTIMATE` simulation values, not measured or manufacturer-verified
physical specifications.

- Project: `E:\drone-configurator-math`
- Branch: `feature/mathematical-model-2.0`
- Starting HEAD: `4800f266db3d46d3a505c60869f350ecc9879316` (Phase 2.4.3, 399 passing tests)
- External QA reports: `E:\Drone project\mathematical_model_2_4_4_qa\`
- No browser automation, Visual QA agents, 3D assets, animations, UI design or
  independent 3D worktree were touched.

## 1. Implemented VEGA frame profiles

| Layout | Structural mass | Max payload | MTOW | Max propeller | Status |
| --- | ---: | ---: | ---: | ---: | --- |
| VEGA Quad (4 arms) | 1.50 kg | 5 kg | 12 kg | 30 in | PROJECT_ESTIMATE, provisional |
| VEGA Hexa (6 arms) | 1.95 kg | 15 kg | 24 kg | 30 in | PROJECT_ESTIMATE, provisional |

- `src/data/frames.ts`: VEGA catalogue record updated to `1.5 kg`, `5 kg`
  payload and `12 kg` MTOW (base/Core default and Quad-aligned catalogue base).
- `src/data/frameLayoutProfiles.ts`: Explicit Quad and Hexa overrides implement
  the independent layout limits and Phase 2.4.4 specification source text.
- `src/data/frameMassProfiles.ts`: New active structural scenario
  `recalibrated-provisional-2-4-4`; the Phase 2.3.2 review-only scenarios
  (`conservative-provisional`, `heavier-hexa-review`) are preserved unchanged.
- `src/data/specificationProvenance.ts`: VEGA `weightKg`, `maxPayloadKg` and
  `maxTakeoffWeightKg` are marked `PROJECT_ESTIMATE` / `estimated` with updated
  notes. Other VEGA fields (`maxPropellerDiameterInch`, `allowedRotorCounts`)
  remain catalogue defaults.
- `src/data/massAccountingProvenance.ts`: VEGA frame mass entry is classified
  as estimated with updated Phase 2.4.4 source reference and note.

## 2. Modular structural mass breakdown (PROJECT_ESTIMATE)

Shared structure:

| Entry | Unit mass | Quantity | Total |
| --- | ---: | ---: | ---: |
| Central chassis | 0.300 kg | 1 | 0.300 kg |
| Internal electronics tray | 0.050 kg | 1 | 0.050 kg |
| Landing supports | 0.140 kg | 1 | 0.140 kg |
| Payload cradle | 0.090 kg | 1 | 0.090 kg |
| **Shared subtotal** | | | **0.580 kg** |

Layout-specific structure:

| Entry | Quad unit / qty / total | Hexa unit / qty / total |
| --- | --- | --- |
| Upper shell | 0.300 kg / 1 / 0.300 kg | 0.440 kg / 1 / 0.440 kg |
| Arms | 0.120 kg / 4 / 0.480 kg | 0.120 kg / 6 / 0.720 kg |
| Motor mounting structures | 0.035 kg / 4 / 0.140 kg | 0.035 kg / 6 / 0.210 kg |
| Layout subtotal | 0.920 kg | 1.370 kg |
| **Total** | **1.500 kg** | **1.950 kg** |

Hexa differential = 0.450 kg (two extra arms 0.240 + two extra mounts 0.070
+ shell difference 0.140). Every structural entry carries `PROJECT_ESTIMATE`
and `estimated: true` provenance. X8 inherits the Quad physical arm profile
and X12 inherits the Hexa profile without multiplying arms by propellers.

## 3. Preserved specifications and behaviour

All motor, propeller, ESC, battery, electronics and tank specifications are
unchanged. In particular **M5010 remains 4.5 kgf** (0.35 kg, 320 KV, 22.2-50.4 V,
20 A average / 60 A max), and the tanks remain 5 L / 10 L / 15 L at
0.28 / 0.45 / 0.65 kg empty mass. No production equipment module was added.
Aster 450 behaviour, calculator formulas, validation thresholds, 3D assets,
animations and UI design are preserved.

Propagation covered by the implementation and updated tests:

- Calculator and mass breakdown use the resolved layout profile.
- Validator applies the new frame payload/MTOW limits; frame payload error is
  absent for full supplied tanks, while MTOW remains enforced.
- Payload slider/zones use the new profiles (e.g. Quad M4012 valid to 2.55 L
  warning-free and error-free to 5 L on the 5 L tank; MTOW-limited Quad
  M5010/V300/V70/B12 has a 3.717 kg marker).
- Recommendations use resolved layout payload limits (VEGA Quad 5 kg meets the
  agriculture/delivery 5 kg / 3 kg thresholds; the heavier 1.50 kg airframe
  lowers the professional dataset example flight time to ~14.136 min).
- Component previews/catalogue/provenance and mission profile highlights show
  the provisional new values.
- Tank availability rules are unchanged: Quad/X8 5 L only; Hexa/X12 5/10/15 L.
  Coaxial performance remains unavailable (X8/X12 inherit physical arm layout
  and tank rules only; mass, thrust, flight time and current remain undefined).

## 4. Hexa M5010 + B6 contradiction investigation

Finding: the Phase 2.4.3 analysis text claiming full 10 L Hexa validity with
M5010/B6 was a documentation error. The production validator was already
correct and continues to flag it:

- M5010 max current: 6 x 60 A = 360 A motor demand.
- Required battery current with electronics (RGB + multispectral, 10 L tank):
  360 + 13.016 W / 22.2 V = **360.586 A** (standard RGB only: **360.509 A**).
- B6 continuous rating: **320 A**, so `battery-continuous-current-too-low` is
  emitted and the configuration state is `invalid`.
- Full 10 L B6 total mass is 17.963 kg (standard RGB) / 18.013 kg (RGB+MS),
  below the 24 kg MTOW; the failure is electrical, not mass/MTOW.
- B8 (400 A) and B12 (640 A) with M5010/V70 have no current error and the full
  10 L cases are warning only due to thrust reserve at M5010 4.5 kgf.

No current limit was changed. The Phase 2.4.3 repo document and external 2.4.3
report/summary/scenario description were corrected to remove the false claim.

## 5. Future agricultural equipment mass and power support

Minimal reusable support was added without adding any actual equipment record:

- `AgriculturalModuleFamily` now accepts `'liquid-tank' | 'equipment'`.
- Optional fields on `AgriculturalModule`: `averagePowerW` and `powerEstimated`.
- `calculateAgriculturalModuleMassKg`: 0 when no module; `emptyMassKg` when
  valid; `undefined` for missing/invalid mass (existing tanks unchanged).
- `calculateAgriculturalModulePowerW`: 0 W for passive liquid tanks with omitted
  power (preserves existing behaviour); valid `averagePowerW` when supplied;
  `undefined` (not invented 0) for equipment with missing/invalid power.
- `calculateAuxiliaryPowerW`: electronics + agricultural module power; undefined
  if either is missing/invalid.
- `missingPowerComponents` includes equipment with missing/invalid power, and
  validator marks `calculation-data-missing` warning.
- `calculateCurrentAndPower` adds `agriculturalModulePowerW`,
  `auxiliaryPowerW` and `auxiliaryCurrent`; total average/max current and
  average power include powered equipment auxiliary load. Estimated hover power
  includes the same auxiliary power.
- Mass breakdown and mass accounting status use "mass" (instead of "empty
  mass") for equipment and mark estimated mass/power when flagged.
- Equipment mass is counted once in its own category; liquid payload remains
  separately counted as before.

## 6. Screenshot configuration verification

Hexa (6 arms), M5010, V300, V70, B12, required RGB + Multispectral Camera,
Standard 10 L tank, 7.3 L water:

| Metric | Result |
| --- | ---: |
| Dry mass | 10.563 kg |
| Total mass | 17.863 kg |
| MTOW margin (24 kg) | +6.137 kg |
| Available payload | 13.437 kg |
| Total thrust (6 x 4.5 kgf) | 27 kgf |
| Thrust-to-weight | 1.5115 |
| State | `warning` - `thrust-reserve-moderate` |

Limiting factors for payload are maximum takeoff mass and tank capacity;
current fill is 73% and frame payload usage is 48.67%.

## 7. Regenerated 3,240-scenario matrix

Production Phase 2.4.4 matrix (3240 rows): **548 valid / 395 warning / 2,297
invalid / 0 unknown**.

| Model | Valid | Warning | Invalid | Unknown |
| --- | ---: | ---: | ---: | ---: |
| Phase 2.4.3 baseline (old production) | 217 | 35 | 2,988 | 0 |
| Phase 2.4.3 Scenario B (simulation, M5010 5.0) | 573 | 370 | 2,297 | 0 |
| **Phase 2.4.4 production (modified B, M5010 4.5)** | **548** | **395** | **2,297** | **0** |

By fill fraction (valid / warning / invalid): 0% 222/0/426; 25% 166/56/426;
50% 82/122/444; 75% 54/109/485; 100% 24/108/516. By layout: Quad 144/117/549,
Hexa 404/278/1748. Error counts: thrust insufficient 556, battery voltage 1560,
frame MTOW 120, ESC current 1080, battery current 270; `frame-payload-exceeded`
is now absent. The 25-row valid-to-warning shift versus Phase 2.4.3 Scenario B
is caused by holding M5010 at 4.5 kgf rather than the scenario-only 5.0 kgf.

### Maximum usable liquid volume by layout and tank

Exhaustive 0.05 L slider-grid scan over all 162 standard component/electronics
combinations per layout-tank group (coaxial excluded):

| Layout | Tank | Max usable (no errors) | Max warning-free | Full-tank error-free configs |
| --- | --- | ---: | ---: | ---: |
| Quad | 5 L Compact | 5 L | 5 L | 36 / 162 |
| Hexa | 5 L Compact | 5 L | 5 L | 54 / 162 |
| Hexa | 10 L Standard | 10 L | 8.65 L | 36 / 162 |
| Hexa | 15 L Extended | 15 L | 8.45 L | 6 / 162 |

Best usable full-tank and warning-free configurations, ranges and all grouped
matrix statistics are in `maximum_usable_liquid_volume.md/.json` and
`matrix_comparison.md` under the external QA folder. "Usable" means no
validation errors (valid or warning); warning-free means fully valid. Full
15 L green feasibility still depends on thrust/electrical pairing, and all
values remain simulation estimates.

## 8. Tests and verification

- New `tests/vega-frame-recalibration.mjs`: profile/breakdown/provenance,
  preserved component specs, screenshot values, M5010+B6 rule and B8/B12
  compatibility, tank/coaxial rules, future equipment mass/power semantics.
- Updated existing regression expectations for frame profiles, payload
  accounting/zones/slider, recommendations, validation, tanks, catalogue
  provenance/audit, frame integration, workshop UI and analysis utilities.
- Full suite: `npm test` (405 tests), `npm run typecheck`, `npm run build`.
- QA report outputs:
  - `EXECUTIVE_SUMMARY.md`, `FINAL_REPORT.md`
  - `matrix_comparison.md`, `matrix_summary.json`, `vega_matrix_3240.csv`
  - `maximum_usable_liquid_volume.md/.json`
  - `verification_facts.json`
  - reproducible generator script under `scripts/`.

## 9. Remaining limitations

- Structural masses (1.50 / 1.95 kg), payload ratings (5 / 15 kg) and MTOW
  (12 / 24 kg) are provisional `PROJECT_ESTIMATE` values pending physical
  measurement and structural/load verification. They are not certified limits.
- M5010 remains at catalogue 4.5 kgf (unverified catalogue rating); full 15 L
  cases are warning-limited by thrust reserve and do not represent validated
  flight performance.
- Hexa M5010 + B6 remains electrically invalid (~360.5 A > 320 A); B8/B12 or
  lower-current motors are required. Electrical and voltage rules are unchanged.
- Electrical/sensor/motor/propeller/tank masses and power values are catalogue
  estimates; future powered agricultural equipment requires verified mass,
  power, voltage and thermal data before use. No equipment is added yet.
- Coaxial X8/X12 performance remains unavailable; only physical arm layout and
  tank compatibility are inherited.
- QA maximum liquid volumes use the 0.05 L slider grid and best-case component
  pairings; they are not guarantees for every selection or real-world payload.
