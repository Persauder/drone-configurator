# Mathematical Model 2.2 — Physical Geometry and Catalogue Consistency Audit

This document summarizes the read-only audit of the production 3D geometry,
editable Blender sources, component catalogue, mass accounting and Phase 2.1
configuration math. The full audit reports, machine-readable outputs, annotated
Blender renders and reusable audit scripts are stored outside the application
repository in the audit output folder.

No production TypeScript source, catalogue specification, geometry, GLB asset,
animation, validator threshold or UI rule was changed in this phase. The audit
used Blender 5.3.1 in background mode for all geometry measurements and renders;
no browser automation was used.

## 1. Method and provenance

Measurements are digital-geometry measurements from evaluated Blender
world-space vertices after importing the actual production GLBs. They are not
physical hardware measurements. Coordinate conventions:

- Blender import space: X width, Y longitudinal, Z up (metres converted to mm).
- glTF/Three space: X width, Y up/height, Z front (`Blender Y = -glTF Z`).
- Width = X, length = longitudinal Y/glTF Z, height = Z/glTF Y.

Measurements are classified as `MEASURED_GEOMETRY`, `CATALOGUE_VALUE`,
`DOCUMENTED_ESTIMATE`, `DERIVED_VALUE`, `UNKNOWN` or `INCONSISTENT`. Active
editable Blender frame, propeller, battery, tank and internal-electronics
sources were compared against their exported GLBs and matched exactly in
overall dimensions (0 mm difference); the older top-level Aster legacy GLB is
unreferenced/deprecated and differs from the active Aster frame asset.

## 2. Frame geometry

| Layout | Frame identity | Arms | Width X (mm) | Length Y / glTF Z (mm) | Height Z / glTF Y (mm) |
| --- | --- | ---: | ---: | ---: | ---: |
| Aster 450 Quad | `frame-aster-450` | 4 | 326.52 | 357.10 | 46.80 |
| VEGA Core | `frame-aster-680` | 0 | 576.34 | 605.54 | 541.12 |
| VEGA Quad | `frame-aster-680` | 4 | 1458.87 | 1458.87 | 544.57 |
| VEGA Hexa | `frame-aster-680` | 6 | 2010.00 | 1758.13 | 544.57 |
| Aster 960 | `frame-aster-960` | — | No production geometry exists | — | — |

`frame-aster-960` is a reserved, unimplemented catalogue record. Generic
`quad_frame.glb`, `hexa_frame.glb` and `octo_frame.glb` assets are fallback
placeholders, not Aster 960 production geometry.

### VEGA component dimensions

- Lower chassis: 408 x 520 x 94 mm; arm hub ring: 472 x 472 x 54 mm.
- Upper shell (main object, outer surface only, no wall thickness/inner cavity):
  Neutral 464 x 596 x 87.53 mm; Quad 567.24 x 704.52 x 91 mm; Hexa
  772 x 765.04 x 91 mm. Including trim and panel seam: Neutral
  471.42 x 605.54 x 93.95 mm; Quad 576.32 x 715.80 x 97.40 mm; Hexa
  784.35 x 777.28 x 97.40 mm.
- Landing supports assembly: 576.34 x 545.89 x 412.17 mm; skid ground contact
  plane is z = 9.83 mm in frame-local coordinates.
- Underbody payload cradle envelope (all `VegaCore_Payload*` meshes):
  305 x 514 x 87 mm; payload mounting plate 305 x 468 x 22 mm; clear spacing
  between payload rail inner faces 200 mm. This is an outer digital envelope,
  not a certified payload volume.
- Ground clearance derived from geometry: lower chassis underside z = 374 mm
  gives 364.17 mm above skid ground contact; payload plate underside z = 363 mm
  gives 353.17 mm above ground contact.
- Internal electronics bay tray: 270 x 390 x 12 mm at z = 474..486 mm; clear
  lip-bounded footprint 258 x 378 mm.

### Aster 450 notes

- No landing skids; lowest geometry is arm lower bolt tips at z = 6.30 mm.
  Bottom plate underside is z = 8.00 mm (1.70 mm above the lowest point).
- No enclosed upper shell or underbody payload compartment; open top plate /
  center deck and top battery tray (tray base 62 x 131 x 2.15 mm).
- Active editable source matches all 69 production mesh names and overall
  dimensions.

### Motor-axis distances

| Layout | Mount coordinates (Blender X,Y,Z mm) | Pairwise distances (mm) | Opposite distance (mm) | Minimum adjacent distance (mm) |
| --- | --- | --- | ---: | ---: |
| Aster 450 Quad | (±137.56, ±152.85, 24.00) rectangle | 275.12, 305.70, 411.27 | 411.27 (diagonal) | 275.12 |
| VEGA Quad | 4 mounts at radius 940, 45° clocking | 1329.36, 1880.00 | 1880.00 | 1329.36 |
| VEGA Hexa | 6 mounts at radius 940, 60° clocking | 940.00, 1628.13, 1880.00 | 1880.00 | 940.00 |

Aster 450 is an irregular rectangular motor pattern, not a regular polygon; its
name does not equal the measured 450 mm value. The stable VEGA identity
`frame-aster-680` is historical and does not encode a measured 680 mm wheelbase;
measured VEGA opposite motor-axis distance is 1880 mm. X8/X12 reuse the Quad
and Hexa physical frame layouts with coaxial propulsion visuals.

## 3. Propeller geometry and assembled checks

Measured swept diameters use maximum blade-tip radius from the hub rotation
axis. Runtime propeller scale is 1.0, so displayed diameter equals measured
geometry swept diameter.

| Catalogue item | Nominal | Measured geometry | Difference | Notes |
| --- | ---: | ---: | ---: | --- |
| `propeller-p9045` (2-blade) | 228.60 mm (9 in) | 230.00 mm | +1.40 mm (+0.61%) | Guarded entry reuses same blades |
| `propeller-p8038-3` (3-blade) | 203.20 mm (8 in) | 204.00 mm | +0.80 mm (+0.39%) | Guarded entry reuses same blades |
| `propeller-p9045-3` (3-blade) | 228.60 mm (9 in) | 229.00 mm | +0.40 mm (+0.17%) | Guarded entry reuses same blades |
| `propeller-vega-v240` | 609.60 mm (24 in) | 609.60 mm | 0.00 | CW/CCW/coaxial-lower match |
| `propeller-vega-v280` | 711.20 mm (28 in) | 711.20 mm | 0.00 | CW/CCW/coaxial-lower match |
| `propeller-vega-v300` | 762.00 mm (30 in) | 762.00 mm | 0.00 | CW/CCW/coaxial-lower match |

- Blade counts match catalogue entries (2/2/3 Aster; 2-blade VEGA). Aster
  blade assets are combined single mesh objects; VEGA GLBs contain separate
  `Blade_01`/`Blade_02` meshes.
- Compact guard rings exactly match catalogue inner/outer diameters
  (9 in: 237/243 mm; 8 in: 211/217 mm). Welded mesh volumes at the documented
  1.20 g/cm³ estimate closely reproduce catalogue guard masses (≈19.69 g and
  ≈17.54 g); guard masses are classified documented estimates.
- Five global catalogue propeller records (`p1045`, `p1240`, `p1555`, `p1860`,
  `p2480`) have no active 3D asset mapping; geometry is `UNKNOWN`. The removed
  VEGA three-blade asset exists only in backups and is deprecated.
- Standard assembled checks: Aster standard/guarded configurations and VEGA
  Quad/Hexa standard configurations have positive projected disk edge
  clearances (minimum VEGA Hexa V300 178 mm; minimum Aster guarded 32.12 mm) and
  zero measured triangle intersections with frame/adjacent propellers/guards.
- Coaxial distinction: upper and lower rotor disks share the same axis per arm,
  so their **projected rotor disks overlap intentionally**. Actual measured
  upper-vs-lower mesh triangle intersections are **zero** (seat separation
  136.5 mm). However, two actual mesh intersections were found:
  - **Critical:** coaxial lower open-bore propellers intersect the coaxial motor
    `LowerOutput` (2,104–3,190 triangle pairs per layout/variant). The lower hub
    bore radius is 16.5 mm, while the `LowerOutput` boss radius is 35 mm (max
    radius 46 mm) and extends into the hub/blade-root zone. Blade root radius is
    21.5 mm.
  - **High:** coaxial upper propeller hubs intersect the frame `VegaMotorMount_*`
    mesh (576 pairs per Quad mount, 3,468 total in Hexa; 2,304 total in Quad).
    Upper blades vs frame and full upper prop vs coaxial motor are zero; the
    conflict is the upper hub skirt (lowest z = 490 mm) vs mount top (z = 503 mm).
    Runtime `setVegaStandardMountPlatesVisible` searches child meshes named
    `VegaMotorMount_Template_Mesh`, whereas production GLB mount nodes are single
    mesh nodes whose underlying mesh datablock carries that name; no child node
    is present, so the intended hiding requires verification/correction.

No new engineering safety ratings were derived from visual geometry.

## 4. Battery packaging

VEGA battery models (runtime scale 1.0, conceptual hard-case visuals):

| Battery | Overall W x L x H (mm) | Case W x L x H (mm) | Clearance to neutral shell outer top (mm) | Single visual fit | Dual visual fit |
| --- | --- | --- | ---: | --- | --- |
| B6 10000 | 110.2 x 202.1 x 45.3 | 106 x 188 x 30 | 17.23 (19.66 to seam max) | Yes | No |
| B8 12000 | 116.2 x 229.11 x 50.0 | 112 x 212 x 34 | 12.53 (14.96 to seam max) | Yes | No |
| B12 16000 | 119.4 x 246.12 x 54.0 | 108 x 226 x 38 | 8.53 (10.96 to seam max) | Yes | No |

- Runtime VEGA battery slot is glTF (-0.055, 0.486, 0.020) m, i.e. Blender
  (-55, -20, 486) mm. Batteries sit on tray top z = 486 mm; BVH reports 64
  coplanar/coincident seating-plane triangle pairs with the tray plate (not a
  volumetric penetration). No hard triangle intersection with FC, GNSS, RC
  receiver, RC antenna, selected VESC banks or closed neutral shell; each
  battery centre is inside the closed neutral shell.
- Internal bay measurements: tray plate 270 x 390 x 12 mm; lip-bounded clear
  footprint 258 x 378 mm. Fixed electronics include FC 78 x 80 x 12.9 mm, GNSS
  62 x 62 x 14.45 mm, RC receiver 58 x 39.5 x 14.2 mm, RC antenna
  46.8 x 132.8 x 135.3 mm, and grouped selected ESC banks (V40/V55/V70 in
  4-module Quad or 6-module Hexa layouts).
- Dual-battery assessment: conservative axis-aligned 0°/90° AABB placement
  search inside the 258 x 378 mm clear bay, using the full battery overall
  footprint and avoiding the first battery plus fixed electronics/ESC banks,
  found **no placement for B6, B8 or B12**. No dual-battery hardware, wiring or
  electrical architecture exists or was designed; dual-battery fit is not
  available in the current visual representation.
- Aster 450 battery models: 77.8 x 31.3 x 16.9 mm (B4 4000),
  103.8 x 32.2 x 16.9 mm (B4 6000), 123.8 x 32.2 x 16.9 mm (B6 5000). The
  `SmallQuad_BatteryMount` node carries a 90° yaw; mounted footprints fit the
  62 x 131 mm tray base single, but no two identical footprints fit the tray
  base. Tray stops are adjusted in the runtime by catalog stop values
  39.5/52.5/62.5 mm (base 52.5 mm).

## 5. Agricultural tanks

Body bounds use the `*_Exterior` mesh only (excluding filler cap, molding ribs,
mounting flange/bolts and filling scale). Internal cavity volume uses the
explicit `*_Liquid` mesh. glTF vertex splitting produces seam edges on raw
import; after welding coincident vertices at 1e-6 m both bodies are closed and
watertight (signed mesh volumes measured).

| Tank | Catalogue capacity L | Empty mass kg (estimate) | Overall W x L x H (mm) | Exterior body W x L x H (mm) | External bbox volume L | External enclosed shell volume L | Explicit internal liquid cavity L |
| --- | ---: | ---: | --- | --- | ---: | ---: | ---: |
| Compact 5 L | 5 | 0.28 | 209.43 x 317.00 x 201.00 | 200.74 x 246.48 x 190.00 | 9.4008 | 6.3242 | 4.9569 (−0.86% vs 5 L) |
| Standard 10 L | 10 | 0.45 | 309.61 x 317.00 x 247.00 | 302.21 x 277.92 x 236.00 | 19.8217 | 12.0188 | 10.0398 (+0.40% vs 10 L) |
| Extended 15 L | 15 | 0.65 | 340.88 x 326.09 x 285.00 | 333.25 x 317.12 x 274.00 | 28.9566 | 17.5177 | 15.0427 (+0.28% vs 15 L) |

- Bounding-box volume and external enclosed shell volume are **not** usable
  liquid capacity. All external bounding boxes and shell volumes exceed
  advertised capacities, so no definite "bbox smaller than capacity"
  inconsistency exists. Explicit internal liquid cavities match catalogue
  capacities within <1%; actual validated usable physical capacity remains
  `UNKNOWN` because wall thickness, vent/outlet dead volume, material and
  manufacturing tolerances are not validated.
- Runtime scale 1.0; runtime attachment is frame-local glTF `[0, 0.358, 0]` m
  (Blender z = 358 mm). Ground contact plane is skid bottom z = 9.83 mm.
- Ground clearance by layout: Quad/X8 -> 5 L only, clearance 148.17 mm;
  Hexa/X12 -> 5 L 148.17 mm, 10 L 102.17 mm, 15 L 64.17 mm. All tanks have a
  4.0 mm top gap to the payload plate underside and zero BVH triangle
  intersections with payload cradle, lower chassis, landing supports or shell
  at the runtime attachment transform. Emptied tank masses 0.28/0.45/0.65 kg
  remain documented simulation assumptions.

## 6. Mass accounting

No visual geometry was converted to real mass and no material densities or
generic wiring/fastener percentages were introduced.

- **Catalogue-defined:** frame masses (Aster 450 0.45 kg, VEGA 1.2 kg, Aster
  960 2.8 kg), standard motors, catalog propellers except marked estimates,
  ESCs, batteries, electronics records with specifications, and propeller guard
  entries (guards are documented geometric estimates at 1.20 g/cm³).
- **Documented estimates:** VEGA propeller masses (0.155/0.200/0.235 kg),
  Aster three-blade mesh-volume-derived masses (0.030/0.036 kg), guard masses
  (0.01969/0.01754 kg), tank empty masses (0.28/0.45/0.65 kg), and liquid
  payload conversion 1 L water = 1 kg. Aster battery tray/strap estimate
  7.44 g exists in a Blender report but not as a separate web mass entry.
- **Unverified / potentially duplicated:** whether the 7.44 g Aster tray/strap
  estimate is included in the 0.45 kg frame mass is explicitly unverified;
  whether VEGA 1.2 kg includes arms, landing supports, upper shell, motor
  mounts, payload cradle, internal bay and hardware is undocumented. Propeller
  caps/hubs/adapters and motor housings may or may not be inside parent catalog
  masses; inclusion is unknown.
- **Missing / unknown:** wiring/harnesses, connectors/pins, fasteners
  (screws/bolts/nuts), RC antenna companion mass, VEGA internal bay hardware,
  camera bracket hardware; Multispectral Camera mass and coaxial motor mass are
  intentionally missing. No arbitrary values were assigned.
- Current calculator includes frame, motors x arm/motor-block count,
  propellers x count, guards x count, ESC x physical quantity (4-in-1 once,
  individual per arm), installed electronics, battery once, tank empty mass
  once and payload once. Coaxial outputs remain unavailable rather than using
  fabricated mass or two-standard-motor equivalence.

## 7. Catalogue and configuration consistency

The read-only configuration matrix in the audit folder covers 324 standard
VEGA combinations: Quad (4 arms, compatible tank 5 L only -> 81 rows) and Hexa
(6 arms, tanks 5/10/15 L -> 243 rows), each with 3 standard motors, 3 VEGA
propellers, 3 ESCs and 3 batteries, evaluated for empty tank (0 L / payload 0 kg)
and full tank (capacity L / payload = capacity kg). It preserves distinct
physical tank capacity, selected liquid volume, payload mass, empty tank mass,
frame payload limit, MTOW, known total mass, margins, validation status,
messages and missing-data flags.

- All 324 rows have complete mass accounting for the selected catalog entries
  (estimated entries are still classified as estimates).
- Empty-tank status: 91 valid, 233 invalid. Main reasons include
  battery-voltage-too-high (156 rows), frame-mtow-exceeded (115),
  esc-continuous-current-too-low (108), battery-continuous-current-too-low
  (27), thrust reserve warnings/errors.
- Full-tank status: **324/324 invalid**, with both `frame-payload-exceeded`
  and `frame-mtow-exceeded` in every row because 5/10/15 L of water masses
  5/10/15 kg against the 3 kg frame payload and 7.5 kg MTOW limits. Full-tank
  mass margins range −17.463..−2.013 kg; empty-tank margins range
  −2.463..+2.987 kg.
- Coaxial configurations retain only supported quantities: Quad/X8 4 arms,
  4 motor blocks, 8 represented rotors/propellers; Hexa/X12 6 arms, 6 motor
  blocks, 12 represented rotors/propellers; architecture coaxial; validated
  performance data unavailable; mass/thrust/power/current/voltage/flight time
  unavailable; validation warning only (plus frame-limit checks). Tank
  eligibility remains physical-arm-count based.

## 8. Findings requiring user decisions

1. **Coaxial lower propeller vs coaxial motor `LowerOutput`** actual mesh
   intersection — decide correction before approving coaxial visual geometry or
   Phase 2.3.
2. **Coaxial upper hub vs frame motor mount** actual mesh intersection and
   runtime plate-hide selector mismatch — decide mount geometry or runtime
   hiding correction.
3. **Full tank capacities vs frame payload/MTOW** — all full-tank combinations
   are invalid; decide whether this is intentional educational overload or
   requires future specification revision.
4. **Dual-battery visual packaging** — no axis-aligned placement for B6/B8/B12
   in current bay; decide whether future bay/shell redesign is desired.
5. **Mass accounting inclusion policy** — clarify what frame catalogue masses
   include and how to treat tray/straps 7.44 g, wiring/connectors/fasteners,
   RC antenna and internal bay hardware.
6. **Frame naming/ID/documentation vs measured geometry** — Aster 450 measured
   opposite motor axes 411.27 mm; `frame-aster-680` measured 1880 mm; minor
   Aster propeller nominal diameter offsets (+0.4..+1.4 mm).
7. **Catalogue validity visibility** — many standard selectable combinations
   fail electrical/MTOW validation; decide whether to keep validator authority
   or tighten future compatibility filters.

## 9. Persistent audit outputs

The full audit output folder contains:

- Reports: `FRAME_GEOMETRY_AUDIT.md`, `PROPELLER_GEOMETRY_AUDIT.md`,
  `BATTERY_PACKAGING_AUDIT.md`, `AGRICULTURAL_TANK_AUDIT.md`,
  `MASS_ACCOUNTING_AUDIT.md`, `CATALOGUE_CONSISTENCY_AUDIT.md`,
  `FINAL_REPORT.md`.
- Machine-readable data: `frame_geometry.json`, `propeller_geometry.json`,
  `battery_packaging.json`, `tank_geometry.json`, `mass_accounting.json`,
  `configuration_matrix.csv`, `inconsistencies.json`.
- Reusable scripts: `scripts/measure_geometry.py`, `scripts/measure_assemblies.py`,
  `scripts/audit_math.mjs`, `scripts/build_reports.py`,
  `scripts/render_audit_views.py`.
- Blender background technical renders: `aster450_dimensions_top.png`,
  `aster450_dimensions_side.png`, `vega_quad_dimensions_top.png`,
  `vega_quad_dimensions_side.png`, `vega_hexa_dimensions_top.png`,
  `vega_hexa_dimensions_side.png`, `vega_coaxial_visual_layout.png`,
  `vega_battery_compartment.png`, `vega_battery_family_comparison.png`,
  `vega_tank_family_comparison.png`, `vega_tank_clearance_side.png`.

All findings are advisory and read-only. Specifications and geometry remain
unchanged pending review and explicit user decisions. No Phase 2.3 work was
started and no push or merge was performed.
