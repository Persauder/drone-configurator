# Mathematical Model 2.4.3 - VEGA Engineering Analysis and Specification Recalibration

This phase is a research, simulation, feasibility-analysis and recommendation
phase. It performs a complete engineering and mathematical assessment of the
existing VEGA agricultural configurator and proposes three independent
simulation-only recalibration models (A Conservative, B Balanced Agricultural,
C High-Capacity Agricultural).

**No production hardware specification, frame profile, payload/MTOW limit,
calculator formula, validator threshold, component availability rule, geometry,
GLB asset, animation, demo, camera pipeline or UI behaviour was changed.** The
recommended Scenario B values are PROPOSED FOR OWNER APPROVAL and are not
applied. Coaxial calculations remain unavailable. No Phase 2.4.3 production
implementation was started.

- Project: `E:\drone-configurator-math`
- Branch: `feature/mathematical-model-2.0`
- Starting HEAD: `8ff0414d578740d8ffa341429e68eee3f57207ae` (Phase 2.4.2, 393 passing tests)
- External QA reports: `E:\Drone project\mathematical_model_2_4_3_qa\`
- Isolated reusable utilities: `scripts/analysis/vega-analysis.mjs` (not imported by production; tested by `tests/vega-analysis-utilities.mjs`)
- No browser automation, Playwright MCP or Visual QA agents were used; manual visual approval remains with the project owner.

## 1. Baseline verification and production preservation

Verified before and after analysis generation:

- Baseline 3,240-scenario VEGA matrix: **217 valid / 35 warning / 2,988 invalid / 0 unknown**.
- Discrepancies against Phase 2.4.1 numeric matrix: **0 / 3,240 rows**.
- Discrepancies against Phase 2.4.2 zone matrix state/codes: **0 / 3,240 rows**.
- Aster 450 canonical configuration: **1.338 kg / 3.4 kgf** (expected 1.338 / 3.4); all 162 standard combinations **36 valid / 72 warning / 54 invalid**.
- Production catalogue JSON snapshot unchanged before/after generator (SHA-256 `e54c315c8a58215b9f4d6963d4c492115ec1f1aa73376b33c844fbc17403bbe5`).
- All scenario evaluations use temporary immutable `DroneConfiguration` copies and request-local `FrameLayoutProfileOptions`/component overrides. Production catalogue and profiles are never mutated.

## 2. Main causes of the current VEGA feasibility problem

The representative reported Hexa configuration (M5010, V300, V70, B12 16000,
10 L tank empty mass 0.45 kg, required RGB + multispectral electronics, 7.3 L
liquid) is reproduced exactly: dry mass **10.123 kg**, total mass **17.423 kg**,
MTOW margin **-9.923 kg** at the provisional 7.5 kg MTOW.

Baseline matrix state breakdown:

| Fill | Rows | Valid / Warning / Invalid / Unknown |
| --- | ---: | --- |
| 0% | 648 | 165 / 0 / 483 / 0 |
| 25% | 648 | 50 / 18 / 580 / 0 |
| 50% | 648 | 2 / 17 / 629 / 0 |
| 75% | 648 | 0 / 0 / 648 / 0 |
| 100% | 648 | 0 / 0 / 648 / 0 |

Error codes (rows of 3,240): `frame-payload-exceeded` 1,782;
`frame-mtow-exceeded` 2,724; `thrust-to-weight-insufficient` 498;
`battery-voltage-too-high` 1,560; `esc-continuous-current-too-low` 1,080;
`battery-continuous-current-too-low` 270. Warnings: `thrust-reserve-moderate`
596; `thrust-reserve-very-low` 584. Limiting factors: `maximum-takeoff-mass`
3,240; `frame-payload-limit` 1,782; `dry-mass-exceeds-mtow` 1,365.

Causes:

1. **Provisional legacy limits are inconsistent with the tanks.** Payload rating
   3 kg is below every full tank (5/10/15 kg water), and MTOW 7.5 kg is exceeded
   by every full tank and by empty heavy assemblies. All 75% and 100% fill rows
   are invalid (3.75-11.25 kg liquid exceeds 3 kg payload rating).
2. **B12 16000 is mass-limited under 7.5 kg MTOW.** Dry mass with B12, six
   M5010 motors/props/ESCs, electronics and an empty 5-10 L tank is 9.4-10.6 kg
   before liquid; B12 has zero valid baseline matrix rows. B12 is also a 12S
   niche: 44.4 V is compatible only with M5010 + V70 (not M3508/M4012 or
   V40/V55).
3. **Electrical compatibility is an independent hard gate.** V40 40 A <
   M4012 max 48 A / M5010 max 60 A; V55 55 A < M5010 max 60 A; B8/B12 voltage
   exceeds M3508 max 25.2 V and V40 max 25.2 V; M4012 max 33.6 V and V55 max
   33.6 V reject B12; Hexa M5010 total max current ~360 A exceeds B6 320 A.
   Raising MTOW does not remove these errors.
4. **Thrust is a third gate.** The model uses motor catalogue maxThrustKg for
   every propeller with no combination-specific manufacturer performance data.
   Raising MTOW/structural mass without stronger propulsion converts saved MTOW
   errors into thrust warnings/errors (see attribution in Section 9).
5. **Raising MTOW alone does not solve the problem.** Payload rating, electrical
   pairing, propulsion evidence/tier and structural mass must be reconciled
   coherently; the model is a lightweight conceptual component platform inside
   a large 1.88 m motor-span airframe.

## 3. Component mass audit

Full audit: `component_mass_audit.json` (48 rows; contributions reconcile to
Quad reference dry 5.113 kg and representative Hexa dry 10.123 kg within
<1e-6 kg). Reference configurations: Quad = frame 1.20 + M4012 4x0.26 + V280
4x0.20 + V55 4x0.055 + B6 1.35 + electronics 0.223 + 5 L tank 0.28; Hexa =
frame 1.51 + M5010 6x0.35 + V300 6x0.235 + V70 6x0.08 + B12 3.9 + electronics
0.273 + 10 L tank 0.45.

Key findings:

- **Structural frame:** 1.20 kg Quad / 1.51 kg Hexa is a rounded
  PROJECT_ESTIMATE anchored to the legacy 1.2 kg VEGA frame value. Entries:
  shared chassis 0.26, electronics tray 0.04, landing supports 0.12, cradle
  0.08; upper shell 0.16/0.20; arms 0.105 x4/x6; motor mounts 0.03 x4/x6.
  0.105 kg per arm and 576-784 mm shells are likely light for a 1.88 m airframe;
  physical measurement required. No generic material density was applied to
  Blender geometry.
- **VEGA propellers:** V240/V280/V300 0.155/0.200/0.235 kg are explicit project
  estimates. Comparable 30 in pairs: T-Motor P30x10 single blade 93 g (~186 g
  pair); Hobbywing X8 30x11 191 +/-5 g; X8-G2 30x11S 193 g including adapter.
  V300 is ~22-26% heavier, plausible if hub/adapter is included; preserve
  pending physical weighing. No silent reduction.
- **M5010:** 0.35 kg plausible for 50 mm-class motor; 4.5 kgf max thrust with
  30 in propellers is a motor-only catalogue default. Comparable 30 in
  references: T-Motor HEP-L recommended 3.0-5.2 kgf, HEP-S 3.9-8.7 kgf;
  Hobbywing X8 max 15 kgf integrated. Combination test needed; low-confidence
  review range 4.5-5.5 kgf (central 5.0) is proposed in Scenarios B/C.
- **V70 ESC:** 0.080 kg for 70 A continuous/90 A peak is plausible but lacks a
  direct individual manufacturer mass reference (Hobbywing X8 integrated axis
  1.15 kg includes motor+ESC+prop, ESC 20 A continuous/80 A peak).
- **Batteries:** B6 1.35 kg / 222 Wh matches Tattu G-Tech 6S 10 Ah 1360 g.
  B12 3.9 kg / 710.4 Wh matches Tattu standard 12S 16 Ah 4000 g +/-100 g
  (177.6 Wh/kg) and is lighter than Tattu Plus Compact 4250 g; its 182 Wh/kg is
  high versus integrated ag smart packs (DJI T50 129.5 Wh/kg, XAG P100 Pro
  143.6 Wh/kg, T25 122.6 Wh/kg) but plausible for standalone LiPo. B8 exact
  8S 12 Ah reference not found. Preserve masses.
- **Tanks:** empty masses 0.28/0.45/0.65 kg are simulation assumptions; external
  liquid cavities measure 4.9569/10.0398/15.0427 L (within <1% of 5/10/15 L).
  Mounting flange/bolts and actual usable volume remain unresolved.
- **Unresolved/missing/duplicated:** 25 questionable/unresolved rows, 47
  require additional evidence, 13 potentially duplicated, 21 potentially
  missing. Includes motor housings/mounts, propeller hubs/caps/adapters, RC
  antenna companion, internal electronics bay hardware, camera bracket, wiring
  harnesses, connectors/pins, fasteners and tank mounting brackets/bolts.

## 4. Real-world engineering references

Public manufacturer sources accessed **2026-12-18** (full definitions and URLs
in `manufacturer_references.json`; not copied into production specs):

| Manufacturer | Exact model | Key published values |
| --- | --- | --- |
| DJI | Agras T10 (3WWDZ-10A) | 4 rotors, 33 in props, 13 kg without battery / BAX501 9500 mAh 51.8 V ~3.8 kg, MTOW 24.8 kg, 8 L tank / 8 kg payload, 100x10 mm 84 KV motor 527 g 11.2 kgf/rotor, 32 A cont ESC, 17 min @16 kg / 9 min @24.8 kg |
| DJI | Agras T20P | 4 rotors, 54 in props, 26 kg without / 32 kg with 6 kg 13 Ah 52.22 V battery, MTOW 52 kg spray / 58 spread, 20 L / 20 kg, 100x33 mm 48 KV 4000 W/rotor, 14.5 min @32 kg / 7 min @52 kg |
| DJI | Agras T25 (3WWDZ-20B) | 4 rotors, 50 in props, 25.4 kg without / 32 kg with 6.6 kg 15.5 Ah 52.22 V 809 Wh battery, MTOW 52/58 kg, 20 L / 20 kg, 100x28 mm 59 KV 4600 W/rotor, 14.5 min @32 kg / 7 min @52 kg |
| DJI | Agras T30 (3WWDZ-30A) | 6 rotors, 38x20 in props (106 g single blade), 26.4 kg without batteries / 36.5 kg manual basic empty, 14S 29 Ah 1502 Wh, MTOW 66.5 kg spray manual / 78 kg spec / 73 kg spread, 30 L / 30 kg, 100x18 mm 77 KV 756 g 18.7 kgf/rotor, 60 A/60.9 V ESC; max TWR 1.70 @66.5 kg; 20.5 min @36.5 kg / 7.8 min @66.5 kg |
| DJI | Agras T50 (3WWDZ-40B) | 8 rotors coaxial twin-rotor, 54 in props, 39.9 kg excl / 52 kg incl 12.1 kg 30 Ah 52.22 V 1567 Wh battery, MTOW 92 kg spray / 103 kg spread, 40 L / 40 kg, 100x33 mm 48 KV 4000 W/rotor, 16.5 min @52 kg / 7 min @92 kg / 5.5 min @103 kg |
| XAG | P100 Pro (3WWDZ-50AH) | 4 rotors, 55 in 1420 mm props, 46 kg with battery (payload system excl), 54 kg empty with RevoSpray P3 (50 L tank module 7.83 kg), MTOW 104 kg spray / 110 kg cast, 50 L / 50 kg, A50 136x30 mm 68 KV 4100 W 52 kgf max, VC13200 110 A cont / 230 A max, 2x B13960S 13S 20000 mAh 962 Wh 6.7 kg, 16.5 min @54 kg / 6 min @104 kg |
| Hobbywing | XRotor X8 / X8-G2 (8120 100KV + XRotor 80A-FOC + 30x11) | Integrated single-axis; max thrust 15 / 17.5 kgf, recommended load 5-7 / 5-7.5 kgf, total weight 1150 g / 1095 g incl prop; 30x11 prop 191 +/-5 g (G2 193 g incl adapter, single blade 54.5 g); ESC 20 A cont / 80 A peak 30 s, 18-63 V; efficiency 9.5-8.6 / 9.7-8.4 g/W |
| T-Motor | HEP-L / HEP-S / P30x10 / NS30x10 30 in | HEP-L: single blade 72 g, recommended 3.0-5.2 kgf, max 22 kgf, limit 28 kgf; HEP-S: 91 g, recommended 3.9-8.7 kgf, max 26 kgf, limit 33 kgf; P30x10: 93 g, limit 28 kgf; NS30x10: 72 g, recommended 6-10.5 kgf, max 22 kgf; HEP-S test 3.9-33.1 kgf / 303-7069 W |
| Grepow/Tattu | 12S 16 Ah, 12S 22 Ah, 6S 10 Ah, 6S 16 Ah | Tattu 12S 16 Ah 44.4 V 710.4 Wh 30C 4000 g +/-100 g; Tattu Plus 1.0 Compact 12S 16 Ah 4250 g +/-20 g; 6S 10 Ah 222 Wh 1360 g; 6S 16 Ah 355.2 Wh 1974 g; 12S 22 Ah 976.8 Wh 4650 g |

Reference definitions are kept distinct: empty mass without battery, operating
mass with battery, MTOW, rated payload and liquid capacity are not conflated.
Endurance values are manufacturer laboratory/reference conditions, not directly
transferable to VEGA's simplified hover model or smaller 30 in propulsion.

## 5. Frame geometry and size consistency (Phase 2.2 reuse)

| Layout | Measured W x L x H (mm) | Arms | Pairwise motor-axis distances (mm) | Min adjacent | Max opposite |
| --- | --- | ---: | --- | ---: | ---: |
| VEGA Quad | 1458.87 x 1458.87 x 544.57 | 4 | 1329.36 / 1880.00 | 1329.36 | 1880.00 |
| VEGA Hexa | 2010.00 x 1758.13 x 544.57 | 6 | 940.00 / 1628.13 / 1880.00 | 940.00 | 1880.00 |

Propeller disk edge clearance (adjacent center distance minus measured swept
diameter): Quad V240/V280/V300 = **719.8 / 618.2 / 567.4 mm**; Hexa = **330.4 /
228.8 / 178.0 mm**. All positive; Phase 2.2 measured zero triangle intersections
for standard assemblies.

Tank geometry:

| Tank | Rated L | Empty kg | Overall W x L x H mm | External bbox L | External shell L | Explicit liquid cavity L | Cavity vs rated | Ground clearance Hexa |
| --- | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| tank-vega-5l | 5 | 0.28 | 209.43 x 317.00 x 201.00 | 9.4008 | 6.3242 | 4.9569 | -0.86% | 148.17 mm |
| tank-vega-10l | 10 | 0.45 | 309.61 x 317.00 x 247.00 | 19.8217 | 12.0188 | 10.0398 | +0.40% | 102.17 mm |
| tank-vega-15l | 15 | 0.65 | 340.88 x 326.09 x 285.00 | 28.9566 | 17.5177 | 15.0427 | +0.29% | 64.17 mm |

- External bounding-box and external shell volumes are **not** usable liquid
  volumes; explicit internal liquid cavities match nominal capacities within
  <1%, but validated physical usable capacity remains UNKNOWN (wall thickness,
  vent/outlet dead volume, manufacturing tolerances not validated).
- Payload cradle 305 x 514 x 87 mm with 200 mm clear rail spacing; internal bay
  footprint 258 x 378 mm. Single B6/B8/B12 batteries fit with 19.66/14.96/10.96
  mm shell-top clearance; **no dual-pack placement exists** in the current bay.
- Geometry is internally consistent for digital propeller/tank fit, but the
  lightweight component mass model (1.20/1.51 kg structure) is size-inconsistent
  with physical 1.88 m agricultural hardware; it is a conceptual lightweight
  model. No Blender geometry was modified.

## 6. Propulsion capability analysis

Existing standard VEGA motors (catalogue max thrust; no combination-specific
manufacturer performance data): M3508 580KV 0.17 kg / 2.2 kgf; M4012 400KV
0.26 kg / 3.2 kgf; M5010 320KV 0.35 kg / 4.5 kgf. Propellers V240 24 in
0.155 kg, V280 28 in 0.200 kg, V300 30 in 0.235 kg. All 648 rows (2 electronics
variants x 4 layout/tank groups x 81 propulsion/battery combinations) are in
`propulsion_feasibility.csv`.

Theoretical mass boundaries from existing thrust-to-weight thresholds
(simulation estimates from catalogue thrust, not verified continuous hover):

| Motor | Thrust/motor kgf | Quad total kgf | Hexa total kgf | Quad mass boundary TWR 1.0 / 1.3 / 1.6 kg | Hexa mass boundary TWR 1.0 / 1.3 / 1.6 kg |
| --- | ---: | ---: | ---: | --- | --- |
| M3508 | 2.2 | 8.8 | 13.2 | 8.80 / 6.77 / 5.50 | 13.20 / 10.15 / 8.25 |
| M4012 | 3.2 | 12.8 | 19.2 | 12.80 / 9.85 / 8.00 | 19.20 / 14.77 / 12.00 |
| M5010 | 4.5 | 18.0 | 27.0 | 18.00 / 13.85 / 11.25 | 27.00 / 20.77 / 16.88 |

Payload budgets per row: `max(0, MTOW - dry)`; frame rating; and
`max(0, totalThrust/T - dry)` for TWR 1.0/1.3/1.6. Baseline full-tank states by
motor (standard RGB): M3508 0 valid / 0 warning / 108 invalid; M4012 0/0/108;
M5010 0/0/108. Empty-tank: M3508 36/0/72; M4012 41/0/67; M5010 6/0/102.

Limiting categories across baseline standard-RGB rows (324):
`frame-payload-rating` 324; `frame-mtow` 324; `battery-mass-causes-mtow` 324;
`propulsion-evidence-catalogue-rating-only` 324; `battery-voltage-or-motor-esc-voltage`
156; `motor-thrust-reserve` 150; `motor-thrust-insufficient` 121;
`esc-current-rating` 108; `battery-current-rating` 27.

- **Motor-limited:** M3508/M4012 families and any M5010 full 15 L attempt; even
  a 24-28 kg MTOW cannot provide green 15 L with M5010.
- **Frame/rating-limited:** all full tanks >3 kg liquid; baseline MTOW also
  binds.
- **Battery-mass-limited:** B12 3.9 kg alone pushes M5010/V70/V240 Quad dry mass
  to ~7.94 kg and Hexa to ~9.42 kg before liquid (baseline MTOW 7.5 kg).
- **ESC compatibility-limited:** V40/V55 current and V40/V55/M3508/M4012
  voltage combinations; only M5010 + V70 accept B12 44.4 V.
- **Battery current-limited:** Hexa M5010 requires ~360 A > B6 320 A.
- **Evidence gap:** all standard profiles have `performanceDataAvailable:
  false` and `manufacturerVerified: false`; all 648 propulsion rows are
  catalogue-rating-only legacy fallback. Additional high-lift motor tiers are
  necessary for green full 15 L capacity; existing three motors are unchanged
  in production and in the 3,240-row matrix.

## 7. Battery feasibility analysis

| Battery | Mass kg | Voltage V | Capacity Ah | Nominal Wh | Usable Wh | Specific Wh/kg |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| B6 10000 | 1.35 | 22.2 | 10 | 222.0 | 177.6 | 164.44 |
| B8 12000 | 2.05 | 29.6 | 12 | 355.2 | 284.16 | 173.27 |
| B12 16000 | 3.90 | 44.4 | 16 | 710.4 | 568.32 | 182.15 |

Baseline empty-tank battery compatibility (standard RGB; 108 rows per battery
across 4 layout/tank groups x 3 motors x 3 props x 3 ESCs):

| Battery | Electrical compatible rows | Voltage / current incompatible rows | Empty V/W/I | Full V/W/I | Mean mass-limited liquid L |
| --- | ---: | ---: | --- | --- | ---: |
| B6 10000 | 63 / 108 | 0 / 45 | 63 / 0 / 45 | 0 / 0 / 108 | 1.250 |
| B8 12000 | 36 / 108 | 60 / 36 | 20 / 0 / 88 | 0 / 0 / 108 | 0.654 |
| B12 16000 | 12 / 108 | 96 / 36 | 0 / 0 / 108 | 0 / 0 / 108 | 0.018 |

- Larger battery energy can raise estimated hover time when mass-limited fill
  is retained (e.g. Quad M5010/V70/V240 B6->B8 adds 0.70 kg, +133.2 Wh, max
  error-free fill 2.107 -> 1.407 L, hover at mass-limited fill 7.38 -> 8.87 min),
  but it always consumes payload/MTOW margin; B8/B12 can also cause voltage
  errors with M3508/V40 or M4012/V55 and B6 current error with Hexa M5010.
- **B12 16000 verdict:** mass/energy plausible (matches standalone Tattu 12S
  16 Ah ~4.0 kg within tolerance; high specific energy vs integrated ag smart
  packs); zero valid baseline rows due to provisional 7.5 kg MTOW and 3.9 kg
  battery + heavy Hexa propulsion, plus 12S-only compatibility (M5010/V70). It
  is suitable for higher-MTOW 12S configurations (A/B/C partial/full cases) but
  not for current quad/M4012 electrical architecture.
- **Hypothetical dual-battery educational assessment (not implemented):**
  parallel identical packs double mass, capacity, nominal energy and continuous
  current at the same voltage; no selector, wiring/BMS or physical packaging is
  implemented and Phase 2.2 found no dual placement in the current bay. Example
  Quad M4012/V280/V55/B6/5 L: battery 1.35 -> 2.70 kg (+1.35 kg), energy 222 ->
  444 Wh, available liquid 2.387 -> 1.037 L, empty hover time 9.80 -> 13.83 min
  (+41%, **not 2x** because added mass raises hover power). At mass-limited
  fill total mass is held near the MTOW boundary, so energy/hover can approach
  2x only while reducing payload fill. Full dual-pack table is in
  `battery_feasibility.csv`.

## 8. Agricultural payload feasibility (baseline)

Baseline standard Quad/Hexa fill states (valid/warning/invalid) and maximum
feasible fill in 0.05 L increments (`agricultural_payload_feasibility.csv`,
648 rows; 324 standard RGB + 324 RGB+Multispectral):

| Layout | Tank | Configs | 0% | 25% | 50% | 75% | 100% | Max error-free fill range | Max warning-free fill range |
| --- | --- | ---: | --- | --- | --- | --- | --- | --- | --- |
| Quad | 5 L | 81 | 27/0/54 | 16/9/56 | 1/9/71 | 0/0/81 | 0/0/81 | 1.05-2.95 L (mean 2.13) | 0.50-2.55 L (mean 1.46) |
| Hexa | 5 L | 81 | 20/0/61 | 9/0/72 | 0/0/81 | 0/0/81 | 0/0/81 | 0.10-1.90 L (mean 1.07) | 0.10-1.90 L (mean 1.07) |
| Hexa | 10 L | 81 | 19/0/62 | 0/0/81 | 0/0/81 | 0/0/81 | 0/0/81 | 0.00-1.75 L (mean 0.95) | 0.00-1.75 L (mean 0.95) |
| Hexa | 15 L | 81 | 17/0/64 | 0/0/81 | 0/0/81 | 0/0/81 | 0/0/81 | 0.05-1.55 L (mean 0.86) | 0.05-1.55 L (mean 0.86) |

Physical tank installation compatibility is preserved (Quad/X8 5 L only;
Hexa/X12 5/10/15 L), distinct from ability to operate full. All 100% and 75%
baseline rows are invalid; 10 L/15 L at 25% are already invalid (2.5-3.75 kg
liquid > 3 kg rating). Limiting factors are frame payload 3 kg, MTOW 7.5 kg,
thrust (M3508/M4012 and 15 L) and electrical compatibility. No non-monotonic
validation was observed across baseline scans, but the evaluator scans every
selectable value rather than assuming monotonicity.

## 9. Coaxial configuration review (X8/X12)

Current preserved architecture: X8 = 4 physical arms, 4 integrated coaxial
motor blocks, 8 represented propellers, 5 L tank only; X12 = 6 arms, 6 blocks,
12 propellers, 5/10/15 L eligible. Coaxial calculations remain unavailable:
no dry/total mass, thrust, TWR, power, current, voltage compatibility or flight
time; validation emits `coaxial-concept-unavailable` plus frame-limit checks.
Payload zones are grey/unknown except confirmed frame-limit red; no mass-limit
marker/available payload is fabricated.

Missing information required before a coaxial model (`coaxial_missing_data.json`):

1. Motor-block mass and centre of gravity.
2. Individual/combined motor electrical and mechanical specifications.
3. Measured combined upper+lower thrust table vs throttle/voltage/RPM.
4. Combined electrical power/efficiency.
5. Coaxial interference/thrust loss/efficiency vs separation and propeller pair.
6. ESC topology (per-rotor, dual-channel or integrated controller), mass and rating.
7. Effective bus/phase current requirements and thermal limits.
8. Verified propeller separation and structural clearance/deflection.
9. Measured efficiency losses vs isolated rotor and test conditions.
10. Structural, vibration, thermal and failure-mode validation (single-rotor loss, torque imbalance).

Public coaxial reference: DJI T50 is a documented coaxial twin-rotor
agricultural drone (8 rotors, 54 in props, 92 kg spray / 103 kg spread MTOW,
40 L tank) but public specs do not publish individual coaxial motor-block mass,
combined thrust/power split, interference loss tables or ESC topology. Do not
assume double thrust/payload/efficiency or automatic stability improvement; do
not assume two independent full motors inside the conceptual block; no
arbitrary interference coefficient. Keep coaxial unavailable and plan a
dedicated future phase with test evidence.

## 10. Proposed recalibration scenarios (simulation-only, not applied)

| Scenario | Quad structural | Hexa structural | Quad payload | Hexa payload | Quad MTOW | Hexa MTOW | M5010 thrust | Other changes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |
| Baseline | 1.20 kg | 1.51 kg | 3 kg | 3 kg | 7.5 kg | 7.5 kg | 4.5 kgf | none |
| A Conservative | 1.20 kg | 1.51 kg | 5 kg | 5 kg | 11.0 kg | 13.0 kg | 4.5 kgf | none (all other specs preserved) |
| B Balanced Agricultural | 1.50 kg | 1.95 kg | 5 kg | 15 kg | 12.0 kg | 24.0 kg | 5.0 kgf (range 4.5-5.5) | all other specs preserved |
| C High-Capacity Agricultural | 1.80 kg | 2.40 kg | 5 kg | 15 kg | 14.0 kg | 28.0 kg | 5.0 kgf (range 4.5-5.5) | scenario-only M8012 100KV 0.60 kg / 8.0 kgf (range 7-9) supplementary; all other specs preserved |

- **A:** minimal limit correction for full 5 L compact tank; does not enable full
  10/15 L (payload rating 5 kg). Matrix: 534 valid / 237 warning / 2,469 invalid.
- **B (recommended for owner review):** meaningful Quad (5 L, 5 kg) vs Hexa
  (5/10/15 L, 15 kg) differentiation. Under the scenario-only M5010 5.0 kgf
  assumption, additional full 5 L Quad and full 10 L Hexa cases are feasible
  with electrically compatible batteries (B8/B12 with V70); Hexa M5010 + B6
  remains current-limited at ~360 A > B6 320 A and is not valid. Full 15 L is
  feasible with thrust-reserve warnings at 24 kg. Matrix: 573 valid / 370
  warning / 2,297 invalid. **Phase 2.4.4 correction:** the earlier statement
  that full 10 L Hexa becomes valid with M5010/B6 was a documentation error.
  The validator correctly flags the current limit; electrical rules are not
  relaxed and production M5010 remains 4.5 kgf.
- **C:** reinforced structure and higher limits plus scenario-only high-lift
  motor. Existing-motor matrix: 534 valid / 411 warning / 2,295 invalid (full
  15 L still thrust-limited warnings; no green full 15 L without new motor).
  Supplementary M8012 with V70 and existing propellers/batteries: **all 18 full
  15 L configurations valid** (and all 18 full 10 L valid); worst case 15 L B12
  RGB+MS V300 total 27.713 kg, TWR 1.732, margin +0.287 kg, hover ~5.60 min.
- No change is made to propeller masses (0.155/0.200/0.235 kg), ESC masses
  (0.04/0.055/0.08 kg), battery masses (1.35/2.05/3.9 kg) or tank masses
  (0.28/0.45/0.65 kg); each has a documented rationale/range/confidence in
  `recommended_specifications.json` and scenario JSON.
- Every proposed value carries original, proposed/range, absolute/percent
  difference, reason, evidence/source, confidence and provenance in the external
  scenario/recommended JSON. Precision is not manufactured merely to increase
  green counts; ranges and low confidence are explicit.

## 11. Numerical comparison: 12,960 matrix evaluations

Baseline + A/B/C each evaluated on the exact existing 3,240-row matrix (2
electronics variants x 324 standard combos x 5 fills): **12,960 evaluations**.

| Model | Valid | Warning | Invalid | Quad valid | Hexa valid | Quad full V/W/I | Hexa full V/W/I | Max sim payload | Max no-error payload |
| --- | ---: | ---: | ---: | ---: | ---: | --- | --- | ---: | ---: |
| Baseline | 217 | 35 | 2,988 | 88 | 129 | 0/0/162 | 0/0/486 | 2.5 kg | 2.5 kg |
| Scenario A | 534 | 237 | 2,469 | 150 | 384 | 6/21/135 | 18/28/440 | 5 kg | 5 kg |
| Scenario B | 573 | 370 | 2,297 | 151 | 422 | 12/24/126 | 24/72/390 | 15 kg | 15 kg |
| Scenario C | 534 | 411 | 2,295 | 143 | 391 | 12/30/120 | 14/88/384 | 15 kg | 15 kg |

Fill-level states (valid/warning/invalid, all layouts+electronics):

| Model | 0% | 25% | 50% | 75% | 100% |
| --- | --- | --- | --- | --- | --- |
| Baseline | 165/0/483 | 50/18/580 | 2/17/629 | 0/0/648 | 0/0/648 |
| A | 222/0/426 | 163/53/432 | 83/75/490 | 42/60/546 | 24/49/575 |
| B | 222/0/426 | 166/56/426 | 88/116/444 | 61/102/485 | 36/96/516 |
| C | 218/4/426 | 153/69/426 | 78/126/444 | 59/94/495 | 26/118/504 |

(Exact fill arrays are in `scenario_comparison_summary.json`; long 12,960-row
comparison is `scenario_comparison.csv`.)

Change attribution (same 3,240 matrix):

| Intermediate model | Valid | Warning | Invalid |
| --- | ---: | ---: | ---: |
| Baseline | 217 | 35 | 2,988 |
| A conservative | 534 | 237 | 2,469 |
| B limits only (12/24, payload 5/15; original structure; M5010 4.5) | 578 | 386 | 2,276 |
| B limits + structure 1.50/1.95 (M5010 4.5) | 548 | 395 | 2,297 |
| B balanced (with M5010 5.0) | 573 | 370 | 2,297 |
| C limits only (14/28, payload 5/15; original structure; M5010 4.5) | 578 | 400 | 2,262 |
| C limits + reinforced structure 1.80/2.40 (M5010 4.5) | 506 | 439 | 2,295 |
| C high-capacity (with M5010 5.0) | 534 | 411 | 2,295 |

Interpretation: limits removal gives the biggest green gain; added provisional
structural mass reduces greens and increases thrust errors; M5010 5.0 recovers
some greens/warnings. MTOW inflation alone cannot produce green heavy tanks;
new motor tier is required for green full 15 L. Separate Quad/Hexa and RGB vs
RGB+Multispectral results, battery/motor breakdowns, estimated hover-time
distributions and limiting factor counts are in `scenario_comparison_summary.json`
and `limiting_factors.json`.

## 12. Representative configurations and recommended specifications

Eight roles (lightest Quad, strongest Quad, lightest Hexa, strongest Hexa, most
energy-dense battery configuration, best 5 L, best 10 L, best 15 L) were
evaluated for each model with exact component IDs, mass breakdowns, validation
messages and full payload-range scans. Full tables are in
`representative_configurations.json` and rendered in `FINAL_REPORT.md`.

Highlights (standard RGB; full-tank roles use 100% fill):

- **Baseline:** full 5/10/15 L roles have **no feasible full-tank
  configuration** and are explicitly reported infeasible with limiting
  specifications. Best partial-fill fallbacks reach max error-free ~2.95 L
  (5 L Quad M3508/B6), ~1.75 L (10 L Hexa), ~1.55 L (15 L Hexa); full tanks
  fail frame payload/MTOW/thrust. Most energy-dense battery B12 config is
  invalid under 7.5 kg MTOW (dry 9.423 kg Hexa M5010/V70/V240/B12).
- **Scenario A:** best 5 L full = Hexa M5010/V240/V70/B8: valid, total 12.573 kg,
  TWR 2.147, hover ~5.02 min; full 10/15 L remain infeasible (payload 5 kg).
- **Scenario B:** best 5 L full = Hexa M5010/V240/V70/B12: valid, total 14.863 kg,
  TWR 2.018, hover ~6.11 min; best 10 L full = Hexa M5010/V240/V70/B8: valid,
  total 18.183 kg, TWR 1.650, hover ~3.38 min; best 15 L full = Hexa
  M5010/V240/V70/B8: warning (very low thrust reserve), total 23.383 kg,
  TWR 1.283, hover ~2.32 min.
- **Scenario C:** best 5 L full = Hexa M5010/V240/V70/B12 valid (15.313 kg,
  TWR 1.959); best 10 L full = Hexa M5010/V240/V70/B8 valid (18.633 kg, TWR
  1.610, hover ~3.26 min); best 15 L full with existing motors = Hexa
  M5010/V240/V70/B12 warning (25.683 kg, TWR 1.168, hover ~2.69 min). Proposed
  M8012/V70 alternative makes 15 L full valid (worst case B12 RGB+MS V300 total
  27.713 kg, TWR 1.732, margin +0.287 kg, hover ~5.60 min).

Recommended Scenario B specification table (full metadata in
`recommended_specifications.json`; all values PROJECT_ESTIMATE unless noted):

| Parameter | Original | Proposed | Range | Abs Δ | % Δ | Confidence | Provenance | Status |
| --- | ---: | ---: | --- | ---: | ---: | --- | --- | --- |
| Quad structural mass | 1.20 kg | 1.50 kg | 1.40-1.80 kg | +0.30 kg | +25.0% | low | PROJECT_ESTIMATE | proposed |
| Hexa structural mass | 1.51 kg | 1.95 kg | 1.80-2.30 kg | +0.44 kg | +29.14% | low | PROJECT_ESTIMATE | proposed |
| Quad payload rating | 3 kg | 5 kg | — | +2 kg | +66.67% | medium-low | PROJECT_ESTIMATE | proposed |
| Hexa payload rating | 3 kg | 15 kg | — | +12 kg | +400% | low | PROJECT_ESTIMATE | proposed |
| Quad MTOW | 7.5 kg | 12 kg | — | +4.5 kg | +60% | low | PROJECT_ESTIMATE | proposed |
| Hexa MTOW | 7.5 kg | 24 kg | — | +16.5 kg | +220% | low | PROJECT_ESTIMATE | proposed |
| M5010 max thrust | 4.5 kgf | 5.0 kgf | 4.5-5.5 kgf | +0.5 kgf | +11.11% | low | PROJECT_ESTIMATE | proposed |
| M3508 / M4012 thrust | 2.2 / 3.2 kgf | 2.2 / 3.2 kgf | — | 0 | 0% | low | CATALOGUE_DEFAULT | preserved |
| V240/V280/V300 mass | 0.155/0.200/0.235 kg | unchanged | 0.12-0.155 / 0.16-0.20 / 0.185-0.235 | 0 | 0% | low-medium | PROJECT_ESTIMATE | preserved (unresolved) |
| V40/V55/V70 mass | 0.040/0.055/0.080 kg | unchanged | — | 0 | 0% | low | CATALOGUE_DEFAULT | preserved (unresolved) |
| B6/B8/B12 mass | 1.35/2.05/3.90 kg | unchanged | — | 0 | 0% | medium / medium-low / medium | CATALOGUE_DEFAULT | preserved |
| 5/10/15 L tank empty mass | 0.28/0.45/0.65 kg | unchanged | 0.25-0.40 / 0.40-0.60 / 0.55-0.80 | 0 | 0% | low | PROJECT_ESTIMATE | preserved (unresolved) |

**Recommendation:** adopt **Scenario B** as the provisional educational model
for the next owner review, conditional on physical structural measurement,
M5010 bench data and structural/load verification of 12/24 kg MTOW and 5/15 kg
payload ratings. Do not implement Scenario B/C in production until approved.
Additional motor tier is necessary for green full 15 L high-capacity use; no new
battery chemistry is necessary, though B12 remains a 12S niche and dual-battery
support requires physical/electrical redesign.

## 13. Payload slider UI diagnostic

Inspection of `src/ui/payloadControl.ts`, `src/ui/payloadSliderView.ts`,
`src/configurator/payloadZones.ts`, `src/configurator/payloadMode.ts` and
`src/style.css`:

- For 10 L tank at 7.3 L, current code computes the **correct 73% normalized
  position**: model value 7.3, min 0, max 10, sliderPercent 73; zones
  currentSliderValue 7.3, sliderMax 10, liquid step 0.05; display thumbPercent
  73, bubble text 7.3 L; `aria-valuetext` includes 7.3 L and status.
- **No implementation defect was found in the min/max/step/value/bubble path
  that could produce a 58-60% thumb for this state.** A 58.4% value corresponds
  to 7.3/12.5 (different effective max) or a stale render/tank comparison; the
  current code updates max/value synchronously on tank changes and tests cover
  5/10/15 L max, step, quick-fill and switching. The original screenshot/DOM
  state was unavailable and browser automation was prohibited, so the manual
  observation cannot be reproduced/verified here.
- **Genuine minor coordinate defect:** native range thumb center is inset by
  half thumb width (`x = f*W + r*(1-2f)`) while bubble/marker/CSS gradient use
  full-width percentages. At 73% on 180 px this is only ~3.68 px (~2.04%)
  leftward, not 13-15 points; endpoints differ by ~8 px. Proposed future fix:
  use one thumb-center mapping / CSS custom thumb-size variable consistently for
  thumb, bubble, marker and gradient, and explicitly reset range input
  padding/border.
- **Genuine readability defect:** visible overload feedback exposes raw internal
  codes (e.g. `battery-voltage-too-high`). Proposed future fix: map codes to
  existing human-readable validator messages in visible feedback, keeping raw
  codes in details/diagnostics only.
- No UI redesign or code change was made in Phase 2.4.3. Full analysis is in
  `slider_diagnostic.md`.

## 14. Verification, tests and external QA

External QA folder `E:\Drone project\mathematical_model_2_4_3_qa\` contains:

- `FINAL_REPORT.md`, `EXECUTIVE_SUMMARY.md`
- `component_mass_audit.json`, `manufacturer_references.json`, `geometry_consistency.json`
- `propulsion_feasibility.csv`, `battery_feasibility.csv`, `agricultural_payload_feasibility.csv`
- `coaxial_missing_data.json`
- `scenario_a.json`, `scenario_b.json`, `scenario_c.json`
- `scenario_comparison.csv` (12,960 rows), `scenario_comparison_summary.json`
- `representative_configurations.json`, `limiting_factors.json`
- `slider_diagnostic.md`, `recommended_specifications.json`, `unanswered_engineering_questions.md`
- `analysis_context.json` and `scripts/` (reusable generator/library/reference/scenario scripts)

Repository changes: `scripts/analysis/vega-analysis.mjs` (isolated reusable
utilities), `tests/vega-analysis-utilities.mjs` (6 permanent utility tests),
and this document. No production `src/` files changed; no dependencies added.

Final verification includes `npm test` (baseline 393 + 6 new utility tests =
399 passing), `npm run typecheck`, `npm run build`, `git diff --check`, and the
dedicated mathematical regression suites. Baseline matrix/Aster preservation
reports show zero discrepancies and no production catalogue mutation. No push
or merge was performed; Phase 2.4.4/implementation is not started. Manual
visual approval and approval of the proposed numerical model remain with the
project owner.
