# Mathematical Model 2.3.6 - Electronics Mass and Power Accounting

This phase adds reusable electronics mass/power accounting, catalogue
transparency, optional-component impact previews and an expandable electronics
breakdown inside Mass breakdown. It reuses the existing calculator, validator,
configuration-status, dependency and Phase 2.3.1 provenance architecture. No
motor, propeller, ESC, battery, frame, payload-limit, MTOW, hover-power,
aerodynamic, tank, GLB, animation or demonstration behaviour was changed.

The owner-approved reference-based simulation specifications for the existing
optional Multispectral Camera are included in this phase. All other electronics
specifications remain unchanged.

## 1. Electronics inventory

All eight existing records and their IDs are preserved:
`electronics-flight-controller`, `electronics-gnss`, `electronics-rc-receiver`,
`electronics-camera`, `electronics-thermal-camera`, `electronics-gimbal`,
`electronics-lidar` and `electronics-multispectral-camera`.

| ID | Name | Required | Frame availability | Mission availability | Mass (kg) | Average power (W) | Voltage (V) | Provenance | Dependencies / notes |
| --- | --- | --- | --- | --- | ---: | ---: | ---: | --- | --- |
| `electronics-flight-controller` | Flight Controller | yes | Aster 450, VEGA | all missions | 0.050 | 3 | 5 | `CATALOGUE_DEFAULT` | Required baseline module |
| `electronics-gnss` | GNSS Module | yes | Aster 450, VEGA | all missions | 0.035 | 1.5 | 5 | `CATALOGUE_DEFAULT` | Required baseline module |
| `electronics-rc-receiver` | RC Receiver | yes | Aster 450, VEGA | all missions | 0.018 | 0.8 | 5 | `CATALOGUE_DEFAULT` | RC antenna is a companion visual component only; no separate mass/power record, inclusion unresolved |
| `electronics-camera` | Camera | no (required on VEGA) | Aster optional, VEGA auto-required | all missions | 0.120 | 6 | 12 | `CATALOGUE_DEFAULT` | VEGA auto-installs once; required by Gimbal and Multispectral Camera |
| `electronics-thermal-camera` | Thermal Camera | no | Aster optional only | professional, custom | 0.280 | 12 | 12 | `CATALOGUE_DEFAULT` | Optional; unavailable on VEGA |
| `electronics-gimbal` | Gimbal | no | Aster optional only | agriculture catalogue, professional, custom; Aster frame required | 0.480 | 18 | 12 | `CATALOGUE_DEFAULT` | Requires Camera; unavailable on VEGA |
| `electronics-lidar` | LiDAR | no | Aster optional only | agriculture catalogue, professional, custom; Aster frame required | 0.250 | 28 | 24 | `CATALOGUE_DEFAULT` | Optional; reserved on VEGA |
| `electronics-multispectral-camera` | Multispectral Camera | no | VEGA Quad/Hexa only | agriculture, custom | 0.050 | 1.716 | 5.2 | `PROJECT_ESTIMATE` | Requires Camera; integrated front-camera sensor extension; unavailable on Aster, locked on VEGA Core, unavailable on non-agricultural missions |

Detailed per-field provenance, dependencies, missing fields, frame/mission
availability and exact catalogue values are also captured in
`E:\Drone project\mathematical_model_2_3_6_qa\electronics_catalogue.json`.

### Reference-based Multispectral Camera simulation specifications

The owner approved using the existing optional Multispectral Camera with real
commercial reference values from the official MAPIR Survey3W RGN (NDVI) source:

- Source: https://www.mapir.camera/products/survey3w-camera-red-green-nir-rgn-ndvi
- Weight: 50 g without internal battery -> `weightKg: 0.050`
- Photo-capture current at 5.2 V: 0.33 A -> `averagePowerW: 1.716` (0.33 x 5.2)
- Operating voltage: `operatingVoltage: 5.2`
- Simulation assumption: continuous active photo capture and external power.
- Classification: `PROJECT_ESTIMATE` for `weightKg`, `averagePowerW` and
  `operatingVoltage`, with `verificationStatus: 'estimated'`, `estimated: true`
  and the official URL recorded in `sourceReference`.
- The obsolete `specificationsUnavailable` flag was removed because all three
  required catalogue fields are now populated.
- The conceptual VEGA integrated multispectral sensor extension is not an exact
  commercial MAPIR product; manufacturer verification of the conceptual VEGA
  implementation is not claimed.

Preserved unchanged: component ID, existing camera geometry, multispectral
animation, vegetation analysis demonstration, frame and mission restrictions,
required RGB Camera and existing selection dependencies.

Selecting the Multispectral Camera no longer suppresses calculations solely
because of previously missing specifications. All other invalid, incomplete and
conceptual configuration restrictions remain unchanged.

## 2. Pure electronics accounting helpers

`src/configurator/electronicsAccounting.ts` provides:
`calculateElectronicsAccounting(configuration, options?)` (alias
`getElectronicsAccounting()`).

Returned values:

- Installed electronic component list (`installedComponents` / `components`)
- Known electronics mass subtotal (`knownMassSubtotalKg`)
- Complete electronics mass only when every installed component mass is valid
  (`completeMassKg`, `massComplete`)
- Known electronics power subtotal (`knownPowerSubtotalW`)
- Complete electronics power only when every installed component power is valid
  (`completePowerW`, `powerComplete`)
- Electronics mass share of complete total drone mass
  (`electronicsMassSharePercent`) only when electronics mass, selections and
  total mass accounting are complete
- Missing mass/power/voltage component name arrays (`missingMass`,
  `missingPower`, `missingVoltage`)
- Estimated specification indicators (`estimatedMass`, `estimatedPower`,
  `estimatedComponentIds`, `estimatedSpecificationFields`)
- Per-component specification status/provenance and note information

Helpers reuse existing calculator functions (`calculateElectronicsMassKg()`,
`calculateKnownElectronicsPowerW()`, `calculateElectronicsPowerW()`,
`calculateTotalMass()`, `getMassAccountingStatus()`, `getDisplayResults()`),
validator/status rules and the Phase 2.3.1 provenance registry. No duplicate
mass or power formulas were introduced. Missing, `NaN`, infinite or negative
mass/power values are excluded from known subtotals and never replaced with a
verified zero; `operatingVoltage` must be finite and positive.

Verified baseline totals (floating-point tolerance):

- Flight Controller + GNSS + RC Receiver: **0.103 kg**, **5.3 W**
- Plus RGB Camera: **0.223 kg**, **11.3 W**
- Required VEGA electronics + required RGB Camera + Multispectral Camera:
  **0.273 kg**, **13.016 W** (multispectral fields marked estimated)

Missing-data regression coverage deliberately uses synthetic in-memory records
with missing mass, power or voltage and invalid numerical values; production
electronics records no longer contain missing specifications.

## 3. Required electronics and companion antenna

Existing automatic installation and frame-specific rules are preserved:
Flight Controller, GNSS and RC Receiver are globally required; VEGA
auto-installs the shared `electronics-camera` record once as a required module.
Repeated frame selection, Quad/Hexa switching, standard/coaxial switching and
removal attempts do not duplicate required electronics. The RC antenna remains
an existing companion visual component with no separately invented mass or
power value; its unresolved inclusion status is documented in the catalogue
dependency summary and reports.

## 4. Electronics power transparency

Existing power accounting is preserved:

- **Electronics power consumption** = sum of installed electronics
  `averagePowerW` (available only when all electronics power values are valid).
- **Estimated propulsion power** is derived from the existing simplified
  hover power model (`maxPropulsionPower * (mass/thrust)^1.5`).
- **Estimated total hover power** = estimated propulsion power + electronics
  power consumption, added exactly once.

`calculateCurrentAndPower()` keeps `electronicsPowerW` separate,
`electronicsCurrent = electronicsPowerW / battery.voltage`,
`totalAverageCurrent`/`totalMaxCurrent` include electronics current once, and
`averagePowerW` includes electronics power once. `calculateEstimatedHoverPowerW()`
and `calculateEstimatedFlightTimeMinutes()` remain unchanged formulas.

Accessory `operatingVoltage` is stored and displayed only. It is not compared
with nominal propulsion battery voltage as a standalone compatibility rule.
The project does not independently model voltage regulation hardware; no
regulator efficiency, additional current or conversion-loss coefficient is
invented. This limitation is documented in the UI and reports.

## 5. Catalogue UI

Electronic component cards display applicable values:

- Component name
- Required / Optional installation status
- Mass (kg)
- Average power (W)
- Operating voltage (V)
- Specification status using established provenance labels (Documented /
  Estimated / Derived / Unknown; catalogue baseline/estimate never claimed as
  manufacturer-verified)
- Existing dependency information (including gimbal/camera, multispectral/camera
  and unresolved RC antenna companion)

Unavailable values display **Not specified** and never zero. Existing
availability and dependency behaviour is preserved; no new modification
category was added.

## 6. Optional component impact previews

`evaluateElectronicsImpact(configuration, candidateId, options?)` evaluates a
temporary immutable configuration and returns a compact preview for optional
electronics cards:

- Mass change
- Electronics power change
- Remaining MTOW margin change
- Existing estimated hover-time change
- Complete component/dependency change list

Existing dependencies are accounted for: adding Gimbal without Camera previews
Camera + Gimbal together; removing Camera while Gimbal is installed previews
removal of both. Previews never mutate the configuration/store, trigger
installation animations, load assets, move the camera or start demonstration
playback. Unavailable components, incomplete/missing input data and conceptual
coaxial configurations suppress unsupported numeric deltas; unavailable values
are never compared against zero. Delta tones follow benefit/adverse semantics
(mass increase is adverse; remaining MTOW margin increase and longer estimated
hover time are beneficial).

Examples (Aster 450 baseline):

| Candidate | Action | Dependency change | Mass change | Power change | MTOW margin change |
| --- | --- | --- | ---: | ---: | ---: |
| Camera | add | Camera | +0.120 kg | +6 W | -0.120 kg |
| Thermal Camera | add | Thermal Camera | +0.280 kg | +12 W | -0.280 kg |
| Gimbal | add | Camera + Gimbal | +0.600 kg | +24 W | -0.600 kg |
| LiDAR | add | LiDAR | +0.250 kg | +28 W | -0.250 kg |
| Camera | remove | -Camera | -0.120 kg | -6 W | +0.120 kg |
| Camera (with Gimbal) | remove | -Camera - Gimbal | -0.600 kg | -24 W | +0.600 kg |
| Multispectral Camera (VEGA) | add | Multispectral Camera | +0.050 kg | +1.716 W | -0.050 kg |

VEGA Gimbal preview is unavailable with no numeric deltas; conceptual coaxial
previews omit total-mass, MTOW-margin and hover-time deltas.

## 7. Mass breakdown and results UI

The existing Electronics row in Mass breakdown can expand (collapsed by
default) to inspect individual installed components:

- Individual component mass and average power
- Total electronics mass
- Total electronics power
- Electronics mass share

Incomplete subtotals are clearly labelled (for example
`known subtotal (incomplete)`), missing components are identified, and
unsupported dependent estimates are suppressed without fabricated zero values.
Estimated multispectral values are shown with the existing approximate `~`
indicator and explanatory note. Existing battery energy/mass-share information
and comparison features remain intact.

## 8. Frame-specific behaviour

- Aster 450 preserves optional RGB camera, thermal camera, gimbal and LiDAR
  behaviour and existing flight demonstrations.
- VEGA preserves required RGB Camera, auto-installation and optional
  Multispectral Camera; Thermal Camera and LiDAR are not introduced into VEGA.
- Agricultural module availability and tank capacities are unchanged.
- Coaxial concepts preserve catalogue electronics mass/power information while
  total-mass-dependent and electrical compatibility calculations remain
  unavailable; no coaxial calculations are invented.

## 9. Numerical regression

The standard 324-row VEGA matrix regenerated from the Phase 2.2 methodology
(required electronics + required RGB Camera, no Multispectral Camera) remains
byte-for-byte identical to the Phase 2.3.2 baseline:

- Rows: 324
- SHA-256: `7e2955ddc74bd7e7ab2d6f2927193627daf8a14266dcbf88daa394f1188f2d3b`
- Empty tanks: 83 valid / 241 invalid (unchanged)
- Full tanks: 0 valid / 324 invalid (unchanged)

A separate 324-row multispectral matrix (same combinations plus Multispectral
Camera) was evaluated separately because the camera previously contained
missing data:

- Empty tanks: 82 valid / 242 invalid
- Full tanks: 0 valid / 324 invalid
- All configurations gain exactly +0.050 kg and +1.716 W of electronics power.
- One borderline Hexa empty-tank configuration
  (`Hexa / M4012 / V280 / V70 / B8 12000 / tank-vega-10l`) moves from `valid`
  7.473 kg to `invalid` 7.523 kg solely due to the approved +0.050 kg camera
  reference mass exceeding the 7.5 kg MTOW; this is an expected consequence of
  the owner-approved specification, not a formula/spec change to other
  components.

Full QA outputs, impact cases and specification review are stored in
`E:\Drone project\mathematical_model_2_3_6_qa\`.

## 10. Remaining limitations

- Multispectral values are reference-based simulation assumptions (continuous
  active capture, external power); duty cycle, thermal derating and supply
  regulation are not modeled.
- Mounting bracket/fastener/wiring hardware masses remain unresolved and are
  not included in the 0.050 kg reference mass.
- The conceptual VEGA multispectral implementation is not an exact MAPIR
  product and is not manufacturer-verified.
- Electronics operating voltage is not a standalone compatibility rule; no
  voltage regulator/efficiency/conversion-loss model exists.
- Coaxial total mass, MTOW margin, hover/flight estimates and electrical
  compatibility remain intentionally unavailable.
- No multiple electronics instances or multiple batteries are implemented.
- The RC antenna companion visual has no separate mass/power record; inclusion
  status remains unresolved.
