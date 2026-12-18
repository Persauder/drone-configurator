# Mathematical Model 2.3.1 - Catalogue Data Provenance and Specification Consistency

> Note (Phase 2.3.6): The Multispectral Camera fields formerly listed as
> unavailable are now owner-approved reference-based `PROJECT_ESTIMATE`
> specifications; see `03-6-electronics-accounting.md` for current counts.

This phase introduces a data-provenance architecture and reusable catalogue
quality inspection for the educational drone configurator. It does not change
any existing component numerical specification, electrical rating, frame
limit, selection rule, calculation formula, validator threshold, Blender
geometry, GLB asset, animation or mission availability. Existing calculator
and validator results are preserved, including the complete 324-row standard
VEGA configuration matrix.

## 1. Architecture

New modules:

- `src/configurator/specificationProvenance.ts` - metadata types, centralized
  lookup, frame/propeller/tank digital geometry lookup and display
  transparency helpers.
- `src/data/specificationProvenance.ts` - data-driven metadata registry for
  every component specification slot, plus supplemental digital geometry and
  conceptual-record metadata. No numerical values are duplicated in metadata.
- `src/configurator/massAccountingProvenance.ts` /
  `src/data/massAccountingProvenance.ts` - mass source classification and
  uncertainty registry.
- `src/configurator/catalogueQuality.ts` - reusable, browser-free catalogue
  inspection utility.

Existing component records keep their flat, legacy numeric API. No records
are wrapped in nested metadata objects and no metadata fields are added to
catalogue records. A separate registry keyed by
`category:componentId:field` is resolved centrally. Frame layout profile
fields resolve through the frame metadata alias (plus an explicit `UNKNOWN`
wheelbase lookup), so layout profiles do not duplicate numerical values or
provenance entries.

Request-local metadata overrides can be supplied for tests without mutating
production data. Production metadata entries and geometry records are frozen;
resolution is non-mutating.

## 2. Specification classification system

Every inspected specification has one of six source classifications:

| Source type | Meaning | Display transparency status |
| --- | --- | --- |
| `CATALOGUE_DEFAULT` | Existing project catalogue baseline; no manufacturer source implied | Documented (project baseline) |
| `MEASURED_DIGITAL_GEOMETRY` | Measured from production digital model geometry, not physical hardware | Derived |
| `MANUFACTURER_DOCUMENTED` | Actual manufacturer/datasheet source reference required | Documented |
| `PROJECT_ESTIMATE` | Explicit project or simulation estimate/assumption | Estimated |
| `DERIVED_VALUE` | Computed from stated project/geometry basis | Derived |
| `UNKNOWN` | Intentionally unavailable/missing or unmeasured | Unknown |

Metadata fields: `sourceType`, `sourceReference`, `estimated`,
`verificationStatus`, `note`, `unit`. Different properties of one component
can have different classifications (for example a VEGA propeller has nominal
catalogue diameter, estimated mass/pitch and a separately measured digital
swept diameter).

Display helpers (`getSpecificationDisplayStatus`,
`getSpecificationDisplayLabel`, `getSpecificationTransparency`,
`isDocumentedSpecification`, `isEstimatedSpecification`,
`isDerivedSpecification`, `isUnknownSpecification`,
`isUnavailableSpecification`) prepare future UI transparency indicators
without changing the current UI or numerical display.

**No value is classified as `MANUFACTURER_DOCUMENTED`.** The repository
contains no actual manufacturer datasheet references for component
engineering values. Existing catalogue records are project baselines and are
classified as `CATALOGUE_DEFAULT` unless a documented header/comment provides
a more specific basis.

## 3. Catalogue data sources and inventory

Production inspection covers **52 component records**:

| Category | Records | Inspected specification slots | Source file |
| --- | ---: | ---: | --- |
| Frames | 3 | 15 | `src/data/frames.ts` |
| Motors | 8 | 48 | `src/data/motors.ts` |
| Propellers | 14 | 56 | `src/data/propellers.ts` |
| Propeller guards | 2 | 6 | `src/data/propellerGuards.ts` |
| ESCs | 8 | 40 | `src/data/escs.ts` |
| Batteries | 6 | 24 | `src/data/batteries.ts` |
| Electronics | 8 | 24 | `src/data/electronics.ts` |
| Agricultural modules | 3 | 9 | `src/data/agriculturalModules.ts` |
| **Total** | **52** | **222** | |

- 213 slots are populated; 9 are intentionally unavailable component slots.
- Source-type counts: `CATALOGUE_DEFAULT` 194, `PROJECT_ESTIMATE` 11,
  `DERIVED_VALUE` 4, `MEASURED_DIGITAL_GEOMETRY` 4,
  `MANUFACTURER_DOCUMENTED` 0, `UNKNOWN` 9.
- Six frame layout profiles (24 profile field entries) resolve through the
  central frame metadata alias and declare expected units.
- Supplemental records: 5 frame geometry records (including VEGA Core and
  unavailable Aster 960), 14 propeller geometry records (9 measured/available,
  5 unavailable), 3 tank geometry records, and 65 mass accounting entries.
- Catalogue quality found zero missing provenance, invalid numeric values,
  inconsistent units, duplicate component IDs, missing source references or
  unsupported performance claims in production data.

`inspectCatalogueQuality()` also detects and categorizes: missing
specification values, missing provenance, estimated values, invalid numeric
values, inconsistent units, duplicate component IDs (within and across
categories), missing asset mappings, conceptual component records, missing
source references and unsupported performance claims. It does not duplicate
configurator electrical/thrust/MTOW validator logic and introduces no
fabricated defaults.

## 4. Digital versus physical measurements

Digital geometry metadata records simulator model measurements separately from
catalogue values. None of these are physical hardware measurements or
structural ratings:

- **Frame motor-axis geometry (Phase 2.2 audit, millimetres):**
  - Aster 450 Quad: rectangular layout; opposite motor-axis distance
    **411.27 mm**; adjacent distances **275.12 mm** and **305.70 mm**.
  - VEGA Quad: opposite motor-axis distance **1880 mm**.
  - VEGA Hexa: opposite motor-axis distance **1880 mm**.
  - VEGA Core: no motor-axis geometry (`not-applicable`).
  - Aster 960: production geometry unavailable (`UNKNOWN`); no dimensions are
    inferred from its name or ID.
  - No measured wheelbase is defined for any frame layout. The numeric part
    of Aster 450 / Aster 960 or the historical ID `frame-aster-680` is not a
    measurement.
- **Propellers:** measured digital swept diameters are recorded separately
  from nominal catalogue `diameterInch` values (for example V300 = 762 mm,
  V280 = 711.2 mm, V240 = 609.6 mm; Aster P9045 = 230 mm, P8038-3 = 204 mm,
  P9045-3 = 229 mm). Five unmapped global propeller records have `UNKNOWN`
  measured geometry.
- **Guards:** catalogue ring inner/outer diameters match measured digital ring
  geometry (classified `MEASURED_DIGITAL_GEOMETRY`). Guard mass remains a
  density-based `PROJECT_ESTIMATE`.
- **Tanks:** explicit digital liquid-cavity mesh volumes (4.9569 / 10.0398 /
  15.0427 L) and exterior bounding/shell volumes are recorded separately as
  `MEASURED_DIGITAL_GEOMETRY`. Bounding-box/shell volumes are not usable
  capacity; catalogue nominal capacities remain `CATALOGUE_DEFAULT`, and
  validated physical usable capacity remains `UNKNOWN`.

Frame layout values, masses, payload limits and MTOW are unchanged.

## 5. Estimated and missing data

Estimated/derived specifications:

- VEGA V240/V280/V300 propeller mass and pitch assumptions:
  `PROJECT_ESTIMATE` (existing `estimated: true` flags unchanged).
- Aster three-blade propeller masses (P8038-3, P9045-3 and guarded variants):
  `DERIVED_VALUE` from mesh-volume relation to the P9045 reference mass at
  equal assumed density.
- Compact guard masses: `PROJECT_ESTIMATE` at assumed 1.20 g/cm3 density.
- Agricultural tank empty masses: `PROJECT_ESTIMATE` simulation assumptions.
- No automatic confidence intervals (such as ±15%) or fabricated default
  values were introduced.

Explicitly unavailable component specifications (`UNKNOWN`, 9 slots):

- `motor-vega-coaxial-reinforced`: mass, min/max voltage, average/maximum
  current and max thrust (6 fields). Coaxial performance and mass calculations
  remain unavailable.
- `electronics-multispectral-camera`: mass, average power and operating
  voltage (3 fields). The calculator continues to report missing mass and
  mark mass accounting incomplete rather than treating it as verified zero.

Supplemental unavailable geometry: Aster 960 production motor-axis geometry
and measured swept diameter for P1045, P1240, P1555, P1860 and P2480.

## 6. Mass accounting uncertainties

The mass provenance registry has 65 entries and preserves existing calculator
terms and results. It distinguishes missing separate mass data from uncertain
inclusion in parent components; no arbitrary density, percentage allowance or
silent verified zero is introduced.

- **Individually counted:** catalog frame mass, standard motors, propellers,
  guards (only for guarded configurations), ESCs with topology semantics,
  batteries, specified electronics and tanks (estimated empty mass).
- **Estimated:** VEGA propellers, three-blade derived masses, guards, tank
  empty masses, and the external Aster 450 Blender tray/strap estimate
  (7.44 g, not a separate web mass entry).
- **Missing separate mass data (13 entries):** coaxial motor, multispectral
  camera, Aster 450 structural accessories/arms/housings/mounts, VEGA
  structural accessories (arms, landing supports, shell, mounts, payload
  cradle, internal bay/hardware), motor housings/mounts, propeller
  hubs/caps/adapters, RC antenna companion geometry, VEGA internal kit
  hardware, VEGA front camera bracket hardware, wiring harnesses, connectors/
  pins, fasteners, and tank mounting brackets/flange/bolts.
- **Unverified parent inclusion (30 entries):** catalogue masses do not state
  whether arms/landing supports/shell/cradle/internal bay are inside the VEGA
  frame mass, whether the Aster 450 7.44 g tray/strap estimate is inside
  0.45 kg, whether hubs/caps/adapters are inside propeller mass, or whether
  motor housings are inside motor/frame mass.
- **Potentially duplicated if added separately (6 entries):** Aster 450 frame
  structural accessories, VEGA frame structural accessories, Aster 450
  battery tray/straps, motor housings/mounts, propeller hubs/caps/adapters,
  and tank mounting brackets.

The existing calculator remains unchanged, so every numerical mass result is
identical to the Phase 2.3.1 baseline.

## 7. Components requiring future review

- No component currently has a verified manufacturer datasheet source; future
  manufacturer documentation must be added with explicit references before
  any value is upgraded to `MANUFACTURER_DOCUMENTED`.
- Frame mass inclusion policy (Aster 450 tray/strap 7.44 g and structural
  subcomponents; VEGA 1.2 kg breakdown) requires user/engineering decisions.
- Missing hardware mass entries (wiring, connectors, fasteners, antenna
  companion, internal kit/camera hardware, motor housings, propeller caps,
  tank brackets) remain unknown.
- Aster 960 has no production geometry, its frame is unimplemented/reserved,
  and no dimensions may be inferred from its name.
- Missing asset mappings detected for 12 catalogue records: Aster 960 frame,
  motor M6215, five global propellers (P1045/P1240/P1555/P1860/P2480), ESCs
  V90/V110, and electronics thermal camera/LiDAR/multispectral camera (no
  dedicated catalogue hardware GLB).
- Coaxial motor and multispectral camera specifications require validated
  engineering data before enabling unavailable calculations.
- No measured wheelbase or physical frame/hardware dimensions exist; digital
  geometry measurements must not be treated as manufacturing specifications.

## 8. Current compatibility limitations

The regenerated 324-row standard VEGA configuration matrix is byte-for-byte
identical to the Phase 2.2 baseline (SHA-256
`7f7843fc2199f94a7a0247adb4913082cbabd92468e1bc9af03d1ca199bcd619`):

- Empty-tank baseline (payload = 0 kg): **91 valid**, **233 invalid**
  configurations; 30 warning messages (thrust reserve) occur alongside other
  validation outcomes.
- Full-tank baseline (payload = tank capacity): **0 valid**, **324 invalid**
  configurations; all rows violate frame payload and MTOW limits.
- Strict "both empty and full valid" result: 0 valid rows.
- In the empty-tank matrix, **`battery-b12-16000`** has zero valid
  combinations (all 108 rows invalid due to voltage/current/MTOW limits).
  Under the strict both-scenario definition all grouped catalogue items have
  zero valid combinations because full tanks are always invalid.
- The selectable catalogue is broader than the standard VEGA matrix universe
  (Aster frames/components, global propellers/ESCs, coaxial motor and
  optional electronics). Being selectable does not imply a valid complete
  configuration in this matrix. No catalogue entry was removed, no
  specification was changed, and no validator threshold was relaxed.
- Coaxial configurations remain conceptual with unavailable mass/performance
  calculations and conceptual warning behavior preserved.

## 9. Quality utility coverage

`inspectCatalogueQuality()` on production data reports:

- 52 components, 222 specification slots, 9 missing component values and 6
  unavailable supplemental geometry records.
- 12 missing asset mappings, 14 conceptual component records (coaxial motor,
  VEGA conceptual propellers, VEGA ESCs/batteries, multispectral extension and
  three tanks).
- 15 estimated/derived-estimate slots; 65 mass provenance entries with 13
  missing-mass-data, 30 unverified-inclusion and 6 potential-duplication
  entries.
- Zero missing provenance, invalid numeric values, inconsistent units,
  duplicate IDs, missing source references or unsupported performance claims
  in production catalogue data.

Dedicated tests in `tests/catalogue-provenance.mjs` cover metadata lookup,
coverage, missing/unknown data, estimates, digital geometry classification,
frame layout metadata, unsupported manufacturer claims, unknown IDs, legacy
catalogue compatibility, non-mutating overrides, quality issue detection,
Aster results and the complete 324-row baseline comparison.
