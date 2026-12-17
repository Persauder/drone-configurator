# Mathematical Model 2.1 — Frame Layout and Propulsion Profiles

This document describes the architectural refactoring that separates frame
identity, physical arm layout and propulsion architecture. It is a structural
change only: existing validated numerical results for supported configurations
are preserved, and no new aerodynamic, structural or electrical coefficients
are introduced.

## 1. Previous architecture

Before this phase, the configurator used a single `Frame` catalogue record and a
single integer field named `rotorCount`:

- `Frame.weightKg`, `maxPayloadKg`, `maxTakeoffWeightKg` and
  `maxPropellerDiameterInch` were read directly by the calculator, validator,
  payload model, recommendations, catalogue UI and workshop UI.
- `configuration.rotorCount` represented the physical arm layout for some
  calculations (motor, propeller and ESC quantity multipliers), but the same
  field was also displayed and reasoned about as a rotor count.
- Coaxial configurations were detected from the selected motor
  (`motor.coaxial === true`), which made a coaxial module behave as having two
  represented rotors per arm without introducing a separate propulsion profile.
- VEGA (`frame-aster-680`) was one selectable frame with allowed arm counts
  `[4, 6]`. Selecting a coaxial motor changed the represented rotor and
  propeller quantities to 8 or 12, while the physical arm count remained 4 or 6.

This worked for the existing catalogue, but it coupled physical frame layout,
propulsion architecture and component quantity semantics. Changing a layout
limit required touching formulas or UI code directly, and there was no explicit
place to record that a frame identity can have independently specified layouts.

## 2. New architecture

The new architecture introduces two pure, data-driven layers.

### 2.1 Frame layout profiles

`src/configurator/frameLayoutProfiles.ts` defines the reusable
`FrameLayoutProfile` structure, the centralized resolver and the effective
frame specification helpers.

`src/data/frameLayoutProfiles.ts` contains the data-driven layout definitions.
The shared frame defaults are derived from the existing frame catalogue
(`src/data/frames.ts`), so engineering limits are not duplicated unnecessarily.
An explicit `FRAME_LAYOUT_OVERRIDES` map keyed by `frameId:armCount` is
available for future layout-specific specifications. It is initially empty:
all current layouts inherit their frame-wide catalogue values.

Each layout profile contains:

| Field | Meaning |
| --- | --- |
| `frameId` | Stable frame identity (for example `frame-aster-680`) |
| `armCount` | Physical arm count of the layout |
| `frameMassKg` | Frame mass used by mass accounting |
| `maxPayloadKg` | Payload limit used by validation, payload control and advice |
| `maxTakeoffWeightKg` | MTOW limit used by validation, display and advice |
| `maxPropellerDiameterInch` | Maximum fitted propeller diameter |
| `wheelbaseMm` | Optional measured wheelbase; omitted when unmeasured |
| `specificationSource` | Provenance label for the profile values |
| `estimated` | Whether the values are documented estimates |

No wheelbase is inferred from the numeric part of a frame name. The current
definitions intentionally omit `wheelbaseMm`.

The supported profile matrix is:

| Frame identity | Layout | Arms | Frame mass (kg) | Max payload (kg) | MTOW (kg) | Max propeller (in) | Wheelbase |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| `frame-aster-450` (Aster 450) | Quad | 4 | 0.45 | 1 | 3.2 | 12 | Not specified |
| `frame-aster-680` (VEGA) | Quad | 4 | 1.2 | 3 | 7.5 | 30 | Not specified |
| `frame-aster-680` (VEGA) | Hexa | 6 | 1.2 | 3 | 7.5 | 30 | Not specified |
| `frame-aster-960` (Aster 960) | Quad | 4 | 2.8 | 8 | 18 | 24 | Not specified |
| `frame-aster-960` (Aster 960) | Hexa | 6 | 2.8 | 8 | 18 | 24 | Not specified |
| `frame-aster-960` (Aster 960) | Octo | 8 | 2.8 | 8 | 18 | 24 | Not specified |

VEGA remains one selectable frame with the stable ID `frame-aster-680`. Its
Quad and Hexa profiles are separate entries and can be changed independently
through profile data or resolver options without creating separate selectable
frames.

### 2.2 Resolver behaviour

`resolveFrameLayoutProfile(frameId, armCount, options)` performs an exact
lookup using the production profiles, optionally overlaid with synthetic
profiles supplied through `FrameLayoutProfileOptions`. It returns `undefined`
for:

- a missing or unknown frame identity;
- an undefined, non-integer, non-positive or unsupported arm count;
- a layout that is not defined for the selected frame.

`resolveFrameLayoutProfileForConfiguration(selection, options)` resolves the
active layout from the configuration's frame and physical arm count. It checks
the frame's supported arm counts and applies explicit frame-record overrides
used by legacy validation tests where a caller supplies a modified frame
record. Production catalogue values are never mutated.

`resolveFrameSpecificationForConfiguration(selection, options)` returns the
active layout profile when one is selected. For a frame with no selected arm
layout (Core), it returns only shared frame-identity defaults with
`armCount` undefined; it never assumes Quad or Hexa. This keeps known frame
mass and frame-level limits available for existing display and validation
behaviour while preventing layout-dependent estimates and fabricated quantities.

## 3. Propulsion profiles

`src/configurator/propulsionArchitecture.ts` extends the existing propulsion
module with `resolvePropulsionProfile(configuration, options)`. The combined
profile represents:

- the resolved physical frame layout (`frameLayout`);
- the propulsion architecture (`standard` or `coaxial`);
- the physical arm count (`armCount`);
- the physical motor-block count (`motorBlockCount`, also exposed as legacy
  `motorCount`);
- the represented rotor count (`representedRotorCount`);
- the propeller count (`propellerCount`);
- whether validated performance data is available
  (`validatedPerformanceDataAvailable`).

Coaxial architecture is still selected automatically by choosing a coaxial
motor. There is no separate architecture selector or stored architecture field.
The existing APIs (`getArmCount`, `getRepresentedRotorCount`,
`getPropulsionQuantities`, `getPropulsionConfigurationLabel`,
`getPropulsionArchitecture`, `isCoaxialConcept`, `getCoaxialConceptLabel`)
delegate to the resolved profile and preserve their existing shapes and labels.

### 3.1 Physical arms versus represented rotors

Physical arm count describes the frame geometry. Motor-block count describes
physical motor modules. Represented rotor and propeller counts describe how
many rotating elements are represented by the visual/component model.

| Configuration | Architecture | Physical arms | Motor blocks | Represented rotors | Propellers | Validated performance data |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| VEGA Quad | Standard | 4 | 4 | 4 | 4 | Available |
| VEGA Hexa | Standard | 6 | 6 | 6 | 6 | Available |
| VEGA X8 | Coaxial | 4 | 4 | 8 | 8 | Unavailable |
| VEGA X12 | Coaxial | 6 | 6 | 12 | 12 | Unavailable |

For a coaxial module, the physical motor-block count remains one per arm. The
model does not assume that one coaxial motor block has the same mass or
performance as two standard motors, and it introduces no efficiency, thrust or
current coefficients for coaxial operation. All coaxial mass, thrust,
thrust-to-weight, current, voltage, hover-power and flight-time calculations
remain unavailable, and the existing warning/validation behaviour is preserved.

## 4. Calculation dependencies

The calculator, validator, payload model, recommendations, catalogue and
workshop UI now resolve frame and propulsion profiles instead of reading frame
layout fields directly for layout-dependent behaviour.

| Consumer | Resolved input | Preserved behaviour |
| --- | --- | --- |
| Total mass | layout `frameMassKg`; `armCount` for motor mass; `propellerCount` for propeller and guard mass; ESC quantity from physical arm count | Existing formula and values preserved for standard configurations |
| Total thrust, thrust-to-weight | layout + `representedRotorCount` (standard count equals arms); coaxial returns unavailable | Existing thrust catalogue values and ratio formula unchanged |
| Current, power, hover power, flight time | layout + physical arm count; existing battery reserve ratio and equations | Coaxial returns unavailable; battery energy remains battery-only |
| Frame validation | resolved layout (or shared defaults for Core) for payload, propeller diameter and MTOW | Error codes, messages and equality tolerances unchanged |
| Payload control | resolved `maxPayloadKg` for slider maximum, percentage, remaining capacity and overload errors | Liquid tank capacity logic unchanged |
| Recommendations | resolved payload/MTOW limits and supported arm counts | Thresholds and advice text unchanged |
| Catalogue/UI | layout profiles for frame specs, resolved propulsion profile for quantities and labels, resolved MTOW for mass display | Only existing specifications are shown; Core has no fabricated quantities |
| Tank compatibility | physical arm count from the layout profile, never represented rotor count | Quad/X8 accept only 5 L; Hexa/X12 accept 5/10/15 L |
| Dependency/reconciliation rules | resolved arm counts and layout-valid arm selections | Motor/propeller/ESC/battery prerequisite chains unchanged |

The ESC mass semantics remain topology-based: a `4in1` controller is one
physical module, while individual ESCs are counted per physical arm. ESC
current ratings remain per motor channel and are not multiplied by topology.

## 5. Core, missing data and invalid configurations

VEGA without a selected arm count remains in its neutral Core state:

- no Quad or Hexa layout profile is resolved;
- arm, motor-block, represented-rotor and propeller counts are all undefined;
- no layout-dependent thrust, current, hover-power or flight-time estimate is
  produced;
- the configuration remains `incomplete` because a rotor/arm layout is still
  required.

Aster 450 retains its automatic four-arm selection because it has only one
supported layout. Missing frame selections resolve to no profile. Invalid,
non-integer, non-positive or unsupported arm counts resolve to no layout
profile and do not fabricate component quantities. Cross-frame and
standard/coaxial switching continue to use the existing configuration
controller and dependency reconciliation rules.

Missing component data is still excluded from numeric totals rather than
invented. Missing mass or power marks mass/power accounting incomplete and
surfaces `calculation-data-missing`; missing coaxial specifications remain
unavailable. Existing estimates (such as propeller mass flags and simulated
tank empty masses) keep their indicators.

## 6. Current limitations

- Layout profiles and propulsion profiles model component quantities and frame
  limits only; they are not structural, aerodynamic or thermal models.
- Coaxial propulsion performance, mass and electrical calculations remain
  deliberately unavailable. No coaxial efficiency or equivalent two-motor
  assumptions are made.
- No measured wheelbase, arm geometry, centre-of-gravity or thrust-vector data
  is currently available for any frame layout.
- The existing frame catalogue records remain in `src/data/frames.ts` for
  compatibility; layout profiles derive their shared defaults from those
  records and currently contain no explicit layout overrides.
- Frame-less synthetic configurations with a positive `rotorCount` retain
  legacy dimension-only calculation behaviour for existing tests; they have no
  resolved physical frame layout.
- Multiple batteries, new aerodynamic modelling and coaxial performance
  calculations are out of scope for this phase.

## 7. Future specification requirements

Before layout-specific values replace the shared defaults, the project needs:

1. Measured or manufacturer-verified frame mass, payload and MTOW for each
   physical layout, with source notes and uncertainty/estimate classification.
2. Measured wheelbase, arm length, motor-mount geometry and propeller clearance
   for each layout, recorded in `FRAME_LAYOUT_OVERRIDES` or equivalent data.
3. Validated coaxial motor/module mass, thrust, current, voltage and thermal
   specifications, plus a documented test basis before enabling coaxial
   performance calculations.
4. A formal specification for coaxial power sharing, efficiency and propeller
   interaction if those effects are to be modelled.
5. Additional frame-layout profiles (such as larger Aster 960 layouts) only when
   the corresponding visual/component assets and compatibility rules are
   implemented and tested.
