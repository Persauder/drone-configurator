import type {
  CatalogueComponentCategory,
  FrameGeometryProvenance,
  PropellerGeometryProvenance,
  SpecificationMetadata,
  SpecificationMetadataEntry,
  SpecificationUnit,
  TankGeometryProvenance,
  ConceptualComponentRecord,
} from '../configurator/specificationProvenance';
import { frames } from './frames';
import { motors } from './motors';
import { propellers } from './propellers';
import { propellerGuards } from './propellerGuards';
import { escs } from './escs';
import { batteries } from './batteries';
import { electronics } from './electronics';
import { agriculturalModules } from './agriculturalModules';

const freezeMetadata = (metadata: SpecificationMetadata): SpecificationMetadata =>
  Object.freeze({ ...metadata });

const entries: SpecificationMetadataEntry[] = [];

function add(
  category: CatalogueComponentCategory,
  componentId: string,
  field: string,
  metadata: SpecificationMetadata,
): void {
  entries.push(Object.freeze({
    category,
    componentId,
    field,
    metadata: freezeMetadata(metadata),
  }));
}

function meta(
  sourceType: SpecificationMetadata['sourceType'],
  sourceReference: string,
  unit: SpecificationUnit,
  verificationStatus: SpecificationMetadata['verificationStatus'],
  note: string,
  estimated = false,
): SpecificationMetadata {
  return {
    sourceType,
    sourceReference,
    estimated,
    verificationStatus,
    note,
    unit,
  };
}

const FRAME_SOURCE = 'src/data/frames.ts';
const MOTOR_SOURCE = 'src/data/motors.ts';
const PROPELLER_SOURCE = 'src/data/propellers.ts';
const GUARD_SOURCE = 'src/data/propellerGuards.ts';
const ESC_SOURCE = 'src/data/escs.ts';
const BATTERY_SOURCE = 'src/data/batteries.ts';
const ELECTRONICS_SOURCE = 'src/data/electronics.ts';
const AGRICULTURAL_SOURCE = 'src/data/agriculturalModules.ts';

const FRAME_FIELDS: readonly [string, SpecificationUnit][] = [
  ['weightKg', 'kg'],
  ['allowedRotorCounts', 'count'],
  ['maxPayloadKg', 'kg'],
  ['maxTakeoffWeightKg', 'kg'],
  ['maxPropellerDiameterInch', 'in'],
];

for (const frame of frames) {
  for (const [field, unit] of FRAME_FIELDS) {
    let note = 'Project catalogue baseline; no external manufacturer datasheet or physical test source is recorded.';
    if (field === 'weightKg' && frame.id === 'frame-aster-450') {
      note = 'Project catalogue baseline ("Approved catalog mass"). The 7.44 g battery tray/strap estimate is not a separate web mass entry; whether it is included is unverified.';
    } else if (field === 'weightKg' && frame.id === 'frame-aster-680') {
      add('frame', frame.id, field, meta(
        'PROJECT_ESTIMATE',
        `${FRAME_SOURCE}; src/data/frameMassProfiles.ts; src/data/frameLayoutProfiles.ts; Phase 2.4.4 recalibration`,
        unit,
        'estimated',
        'Phase 2.4.4 PROJECT_ESTIMATE modular structural mass: VEGA Quad 1.50 kg (shared 0.58 + layout 0.92) and Hexa 1.95 kg (shared 0.58 + layout 1.37). Rounded provisional simulation values, not a measured physical mass; no published breakdown confirms whether arms, landing supports, shell, mounts, payload cradle, internal bay, wiring or fasteners are included.',
        true,
      ));
      continue;
    } else if (field === 'maxPayloadKg' && frame.id === 'frame-aster-680') {
      add('frame', frame.id, field, meta(
        'PROJECT_ESTIMATE',
        `${FRAME_SOURCE}; src/data/frameLayoutProfiles.ts; Phase 2.4.4 recalibration`,
        unit,
        'estimated',
        'Phase 2.4.4 PROJECT_ESTIMATE payload rating: VEGA Quad 5 kg / Hexa 15 kg, aligned to full 5 L Compact and 15 L Extended tank liquid mass at 1 kg/L. Provisional simulation rating, not a verified physical specification.',
        true,
      ));
      continue;
    } else if (field === 'maxTakeoffWeightKg' && frame.id === 'frame-aster-680') {
      add('frame', frame.id, field, meta(
        'PROJECT_ESTIMATE',
        `${FRAME_SOURCE}; src/data/frameLayoutProfiles.ts; Phase 2.4.4 recalibration`,
        unit,
        'estimated',
        'Phase 2.4.4 PROJECT_ESTIMATE MTOW: VEGA Quad 12 kg / Hexa 24 kg. Provisional simulation limits pending structural/load verification; not manufacturer or certified limits.',
        true,
      ));
      continue;
    } else if (frame.id === 'frame-aster-960') {
      note = 'Reserved catalogue entry with no production geometry. Catalogue baseline is retained; no dimensions are inferred from the frame name or ID.';
    } else if (field === 'maxPropellerDiameterInch' && frame.id === 'frame-aster-680') {
      note = 'Project catalogue limit aligned to the fitted VEGA 24/28/30 in propeller family; no manufacturer datasheet is recorded.';
    } else if (field === 'allowedRotorCounts') {
      note = 'Catalogue layout-availability list used by frame layout profiles; not a measured dimension.';
    }
    add('frame', frame.id, field, meta(
      'CATALOGUE_DEFAULT',
      FRAME_SOURCE,
      unit,
      'unverified',
      note,
    ));
  }
}

const MOTOR_FIELDS: readonly [string, SpecificationUnit][] = [
  ['weightKg', 'kg'],
  ['kv', 'KV'],
  ['minVoltage', 'V'],
  ['maxVoltage', 'V'],
  ['averageCurrent', 'A'],
  ['maxCurrent', 'A'],
  ['maxThrustKg', 'kgf'],
];

for (const motor of motors) {
  const isConceptualCoaxial = motor.coaxial === true || motor.conceptual === true;
  for (const [field, unit] of MOTOR_FIELDS) {
    if (isConceptualCoaxial) {
      add('motor', motor.id, field, meta(
        'UNKNOWN',
        `${MOTOR_SOURCE} (${motor.id} conceptual entry)`,
        unit,
        'unavailable',
        'Intentionally omitted: the reinforced coaxial module is a visual concept without validated mass, KV, voltage, current or thrust specifications. Calculations must remain unavailable; no equivalent two-motor or arbitrary values are substituted.',
      ));
    } else if (field === 'kv') {
      add('motor', motor.id, field, meta(
        'CATALOGUE_DEFAULT',
        `${MOTOR_SOURCE} (existing motor display name/catalogue entry)`,
        unit,
        'unverified',
        'Structured KV field populated from the existing project catalogue display name; no new manufacturer rating or KV value was inferred. Catalogue baseline only.',
      ));
    } else {
      add('motor', motor.id, field, meta(
        'CATALOGUE_DEFAULT',
        MOTOR_SOURCE,
        unit,
        'unverified',
        'Project catalogue baseline ("Project-level consistent values" for the medium VEGA family); no external manufacturer datasheet or independent test source is recorded. maxThrustKg is a component-level catalogue rating, not combination-specific motor-propeller performance.',
      ));
    }
  }
}

const threeBladeDerivedMassIds = new Set([
  'propeller-p8038-3',
  'propeller-p8038-3-guarded',
  'propeller-p9045-3',
  'propeller-p9045-3-guarded',
]);

const PROPELLER_FIELDS: readonly [string, SpecificationUnit][] = [
  ['weightKg', 'kg'],
  ['diameterInch', 'in'],
  ['pitchInch', 'in'],
  ['bladeCount', 'count'],
];

for (const propeller of propellers) {
  for (const [field, unit] of PROPELLER_FIELDS) {
    let metadata: SpecificationMetadata;
    if (field === 'weightKg') {
      if (propeller.estimated === true) {
        metadata = meta(
          'PROJECT_ESTIMATE',
          PROPELLER_SOURCE,
          unit,
          'estimated',
          'Project mass estimate for the conceptual VEGA propeller family; not manufacturer data.',
          true,
        );
      } else if (threeBladeDerivedMassIds.has(propeller.id)) {
        metadata = meta(
          'DERIVED_VALUE',
          `${PROPELLER_SOURCE} (three-blade mesh-volume derivation comment)`,
          unit,
          'derived',
          'Derived from approved mesh volumes relative to the P9045 reference mass (0.015 kg at equal effective density); not manufacturer data.',
          true,
        );
      } else {
        metadata = meta(
          'CATALOGUE_DEFAULT',
          PROPELLER_SOURCE,
          unit,
          'unverified',
          'Project catalogue baseline; no external manufacturer datasheet or measured physical mass source is recorded.',
        );
      }
    } else if (field === 'pitchInch' && propeller.estimated === true) {
      metadata = meta(
        'PROJECT_ESTIMATE',
        PROPELLER_SOURCE,
        unit,
        'estimated',
        'Nominal catalogue/geometry pitch assumption for the simplified calculator; not manufacturer data.',
        true,
      );
    } else if (field === 'diameterInch') {
      metadata = meta(
        'CATALOGUE_DEFAULT',
        PROPELLER_SOURCE,
        unit,
        'unverified',
        'Nominal project catalogue inch diameter. Digital-geometry swept diameter is recorded separately as MEASURED_DIGITAL_GEOMETRY metadata where a production GLB exists.',
      );
    } else if (field === 'bladeCount') {
      metadata = meta(
        'CATALOGUE_DEFAULT',
        PROPELLER_SOURCE,
        unit,
        'unverified',
        'Project catalogue blade count; matches measured digital mesh blade objects for assets that have a model mapping.',
      );
    } else {
      metadata = meta(
        'CATALOGUE_DEFAULT',
        PROPELLER_SOURCE,
        unit,
        'unverified',
        'Project catalogue baseline; no external manufacturer datasheet is recorded.',
      );
    }
    add('propeller', propeller.id, field, metadata);
  }
}

for (const guard of propellerGuards) {
  const isEightInch = guard.id === 'propguard-compact-8in';
  const glb = isEightInch
    ? 'public/models/prop-guards/small/compact_prop_guard_8in.glb'
    : 'public/models/prop-guards/small/compact_prop_guard_9in.glb';
  add('propellerGuard', guard.id, 'weightKg', meta(
    'PROJECT_ESTIMATE',
    `${GUARD_SOURCE}; Phase 2.2 geometry audit (${glb})`,
    'kg',
    'estimated',
    'Geometric mass estimate at an assumed 1.20 g/cm3 density from the approved ring/strut mesh topology; not a measured production mass.',
    true,
  ));
  for (const field of ['innerDiameterMm', 'outerDiameterMm'] as const) {
    add('propellerGuard', guard.id, field, meta(
      'MEASURED_DIGITAL_GEOMETRY',
      `Phase 2.2 geometry audit / ${glb}`,
      'mm',
      'measured-digital',
      'Catalogue ring dimension matches the measured digital mesh ring; this is simulator geometry, not a measured physical hardware dimension.',
    ));
  }
}

const ESC_FIELDS: readonly [string, SpecificationUnit][] = [
  ['weightKg', 'kg'],
  ['minVoltage', 'V'],
  ['maxVoltage', 'V'],
  ['continuousCurrent', 'A'],
  ['peakCurrent', 'A'],
];

for (const esc of escs) {
  const vegaFamily = esc.id === 'esc-v40' || esc.id === 'esc-v55' || esc.id === 'esc-v70';
  for (const [field, unit] of ESC_FIELDS) {
    add('esc', esc.id, field, meta(
      'CATALOGUE_DEFAULT',
      ESC_SOURCE,
      unit,
      'unverified',
      vegaFamily
        ? 'Project catalogue baseline; the VEGA visual asset is conceptual, while electrical and mass values remain project catalogue defaults without a manufacturer datasheet.'
        : 'Project catalogue baseline; no external manufacturer datasheet or independent electrical test source is recorded. Topology determines physical quantity semantics only.',
    ));
  }
}

const BATTERY_FIELDS: readonly [string, SpecificationUnit][] = [
  ['weightKg', 'kg'],
  ['voltage', 'V'],
  ['capacityAh', 'Ah'],
  ['maxContinuousCurrent', 'A'],
];

for (const battery of batteries) {
  const vegaConcept = battery.id === 'battery-b6-10000'
    || battery.id === 'battery-b8-12000'
    || battery.id === 'battery-b12-16000';
  for (const [field, unit] of BATTERY_FIELDS) {
    add('battery', battery.id, field, meta(
      'CATALOGUE_DEFAULT',
      BATTERY_SOURCE,
      unit,
      'unverified',
      vegaConcept
        ? 'Project catalogue baseline; VEGA hard-case geometry is a conceptual visual representation only and does not derive or validate electrical/mass specifications. No manufacturer datasheet is recorded.'
        : 'Project catalogue baseline; no external manufacturer datasheet is recorded. Visual pack geometry does not derive electrical or mass values.',
    ));
  }
}

const ELECTRONICS_FIELDS: readonly [string, SpecificationUnit][] = [
  ['weightKg', 'kg'],
  ['averagePowerW', 'W'],
  ['operatingVoltage', 'V'],
];

const MAPIR_MULTISPECTRAL_REFERENCE =
  'https://www.mapir.camera/products/survey3w-camera-red-green-nir-rgn-ndvi';

for (const component of electronics) {
  const unavailable = component.specificationsUnavailable === true;
  const referenceEstimated = component.id === 'electronics-multispectral-camera';
  for (const [field, unit] of ELECTRONICS_FIELDS) {
    if (referenceEstimated) {
      add('electronics', component.id, field, meta(
        'PROJECT_ESTIMATE',
        `${MAPIR_MULTISPECTRAL_REFERENCE}; ${ELECTRONICS_SOURCE}; docs/mathematical-model/03-6-electronics-accounting.md`,
        unit,
        'estimated',
        'Reference-based project-estimate simulation specification using the official MAPIR Survey3W RGN (NDVI) reference: 50 g without internal battery, 0.33 A at 5.2 V during photo capture (1.716 W), assuming continuous active capture and external power. The conceptual VEGA integrated multispectral extension is not an exact MAPIR product; manufacturer verification of the VEGA implementation is not claimed.',
        true,
      ));
    } else if (unavailable) {
      add('electronics', component.id, field, meta(
        'UNKNOWN',
        `${ELECTRONICS_SOURCE} (${component.id} specificationsUnavailable entry)`,
        unit,
        'unavailable',
        'Intentionally omitted for a conceptual integrated sensor extension; mass, power and voltage remain unavailable and must not be treated as verified zero.',
      ));
    } else {
      add('electronics', component.id, field, meta(
        'CATALOGUE_DEFAULT',
        ELECTRONICS_SOURCE,
        unit,
        'unverified',
        'Project catalogue baseline; no external manufacturer datasheet is recorded. No mass or power is derived from visual geometry.',
      ));
    }
  }
}

for (const module of agriculturalModules) {
  add('agriculturalModule', module.id, 'compatibleRotorCounts', meta(
    'CATALOGUE_DEFAULT',
    AGRICULTURAL_SOURCE,
    'count',
    'unverified',
    'Catalogue arm-count availability list for simulator product-selection compatibility (physical arm count, not represented rotor count).',
  ));
  add('agriculturalModule', module.id, 'capacityL', meta(
    'CATALOGUE_DEFAULT',
    AGRICULTURAL_SOURCE,
    'L',
    'unverified',
    'Nominal project catalogue capacity for a conceptual simulator tank. Digital liquid-cavity geometry is recorded separately; validated usable physical capacity remains UNKNOWN.',
  ));
  add('agriculturalModule', module.id, 'emptyMassKg', meta(
    'PROJECT_ESTIMATE',
    AGRICULTURAL_SOURCE,
    'kg',
    'estimated',
    module.assumptionNote
      ?? 'Estimated empty mass is a simulation assumption for the educational configurator, not a manufacturer specification.',
    true,
  ));
}

export const specificationMetadataEntries: readonly SpecificationMetadataEntry[] =
  Object.freeze(entries);

// ---------------------------------------------------------------------------
// Supplemental digital geometry metadata (not physical hardware measurements)
// ---------------------------------------------------------------------------

const GEOMETRY_AUDIT_SOURCE = 'Phase 2.2 geometry audit';

const frameGeometry: readonly FrameGeometryProvenance[] = Object.freeze([
  Object.freeze({
    frameId: 'frame-aster-450',
    armCount: 4,
    layout: 'Quad',
    layoutShape: 'rectangular',
    oppositeMotorAxisDistanceMm: 411.27,
    adjacentMotorAxisDistancesMm: Object.freeze([275.12, 305.70]),
    geometryAvailability: 'available',
    metadata: freezeMetadata(meta(
      'MEASURED_DIGITAL_GEOMETRY',
      `${GEOMETRY_AUDIT_SOURCE} / public/models/frames/aster-450/aster_450_quad.glb`,
      'mm',
      'measured-digital',
      'Measured between evaluated world-space digital motor-mount node origins. Rectangular pattern 275.12 x 305.70 mm; opposite diagonal 411.27 mm. Digital simulation geometry only, not physical hardware measurement or a structural rating; no 450 mm wheelbase is inferred.',
    )),
  }),
  Object.freeze({
    frameId: 'frame-aster-680',
    armCount: undefined,
    layout: 'Core',
    layoutShape: 'none',
    geometryAvailability: 'not-applicable',
    metadata: freezeMetadata(meta(
      'MEASURED_DIGITAL_GEOMETRY',
      `${GEOMETRY_AUDIT_SOURCE} / public/models/frames/vega/vega_core.glb`,
      'mm',
      'not-applicable',
      'VEGA Core has no installed arms or motor mounts, so no motor-axis geometry exists. No wheelbase or arm spacing is fabricated.',
    )),
  }),
  Object.freeze({
    frameId: 'frame-aster-680',
    armCount: 4,
    layout: 'Quad',
    layoutShape: 'regular-square',
    oppositeMotorAxisDistanceMm: 1880,
    geometryAvailability: 'available',
    metadata: freezeMetadata(meta(
      'MEASURED_DIGITAL_GEOMETRY',
      `${GEOMETRY_AUDIT_SOURCE} / public/models/frames/vega/vega_quad.glb`,
      'mm',
      'measured-digital',
      'Measured opposite motor-axis distance between evaluated world-space digital mount nodes. Stable ID frame-aster-680 is historical and does not encode a 680 mm wheelbase. Digital simulator geometry only.',
    )),
  }),
  Object.freeze({
    frameId: 'frame-aster-680',
    armCount: 6,
    layout: 'Hexa',
    layoutShape: 'regular-hexagon',
    oppositeMotorAxisDistanceMm: 1880,
    geometryAvailability: 'available',
    metadata: freezeMetadata(meta(
      'MEASURED_DIGITAL_GEOMETRY',
      `${GEOMETRY_AUDIT_SOURCE} / public/models/frames/vega/vega_hexa.glb`,
      'mm',
      'measured-digital',
      'Measured opposite motor-axis distance between evaluated world-space digital mount nodes. Stable ID frame-aster-680 is historical and does not encode a 680 mm wheelbase. Digital simulator geometry only.',
    )),
  }),
  Object.freeze({
    frameId: 'frame-aster-960',
    armCount: undefined,
    layout: 'Unavailable',
    geometryAvailability: 'unavailable',
    metadata: freezeMetadata(meta(
      'UNKNOWN',
      `${GEOMETRY_AUDIT_SOURCE}; no Aster 960 production geometry asset exists`,
      'mm',
      'unavailable',
      'Production geometry unavailable. Generic quad/hexa/octo fallback assets are placeholders, not Aster 960 production geometry. No dimensions are inferred from the name or reserved catalogue record.',
    )),
  }),
]);

export const frameGeometryProvenance: readonly FrameGeometryProvenance[] = frameGeometry;

const propellerGeometryRows: readonly {
  propellerId: string;
  measuredSweptDiameterMm?: number;
  asset: string;
  available: boolean;
}[] = [
  { propellerId: 'propeller-p9045', measuredSweptDiameterMm: 230, asset: 'public/models/propellers/small/small_propeller_cw.glb', available: true },
  { propellerId: 'propeller-p9045-guarded', measuredSweptDiameterMm: 230, asset: 'public/models/propellers/small/small_propeller_cw.glb', available: true },
  { propellerId: 'propeller-p8038-3', measuredSweptDiameterMm: 204, asset: 'public/models/propellers/small/8in-3blade/cw.glb', available: true },
  { propellerId: 'propeller-p8038-3-guarded', measuredSweptDiameterMm: 204, asset: 'public/models/propellers/small/8in-3blade/cw.glb', available: true },
  { propellerId: 'propeller-p9045-3', measuredSweptDiameterMm: 229, asset: 'public/models/propellers/small/9in-3blade/cw.glb', available: true },
  { propellerId: 'propeller-p9045-3-guarded', measuredSweptDiameterMm: 229, asset: 'public/models/propellers/small/9in-3blade/cw.glb', available: true },
  { propellerId: 'propeller-vega-v240', measuredSweptDiameterMm: 609.6, asset: 'public/models/propellers/vega/v240_cw.glb', available: true },
  { propellerId: 'propeller-vega-v280', measuredSweptDiameterMm: 711.2, asset: 'public/models/propellers/vega/v280_cw.glb', available: true },
  { propellerId: 'propeller-vega-v300', measuredSweptDiameterMm: 762, asset: 'public/models/propellers/vega/v300_cw.glb', available: true },
  { propellerId: 'propeller-p1045', asset: '/models/propellers (no active mapping)', available: false },
  { propellerId: 'propeller-p1240', asset: '/models/propellers (no active mapping)', available: false },
  { propellerId: 'propeller-p1555', asset: '/models/propellers (no active mapping)', available: false },
  { propellerId: 'propeller-p1860', asset: '/models/propellers (no active mapping)', available: false },
  { propellerId: 'propeller-p2480', asset: '/models/propellers (no active mapping)', available: false },
];

export const propellerGeometryProvenance: readonly PropellerGeometryProvenance[] =
  Object.freeze(propellerGeometryRows.map((row) => Object.freeze({
    propellerId: row.propellerId,
    measuredSweptDiameterMm: row.measuredSweptDiameterMm,
    availability: row.available ? 'available' : 'unavailable',
    metadata: freezeMetadata(row.available
      ? meta(
        'MEASURED_DIGITAL_GEOMETRY',
        `${GEOMETRY_AUDIT_SOURCE} / ${row.asset}`,
        'mm',
        'measured-digital',
        `Maximum blade-tip radius from the hub rotation axis multiplied by two; runtime scale 1.0. Digital simulator geometry only, not a measured physical diameter.${row.propellerId.includes('guarded') ? ' Guarded catalogue entry reuses the same blade GLB pair plus a separate guard asset.' : ''}`,
      )
      : meta(
        'UNKNOWN',
        `${GEOMETRY_AUDIT_SOURCE}; no active propeller GLB mapping`,
        'mm',
        'unavailable',
        'No active 3D model mapping exists for this global catalogue record; actual geometry diameter is UNKNOWN and no dimension is inferred from the catalogue name.',
      )),
  })));

export const tankGeometryProvenance: readonly TankGeometryProvenance[] = Object.freeze([
  Object.freeze({
    tankId: 'tank-vega-5l',
    modelledLiquidCavityLitres: 4.9569,
    externalBoundingBoxLitres: 9.4008,
    externalShellLitres: 6.3242,
    availability: 'available',
    metadata: freezeMetadata(meta(
      'MEASURED_DIGITAL_GEOMETRY',
      `${GEOMETRY_AUDIT_SOURCE} / public/models/agricultural/tanks/vega_tank_compact_5l.glb`,
      'L',
      'measured-digital',
      'Digital mesh volumes: explicit liquid cavity measured after welding glTF seam vertices; exterior bbox and shell volumes are not usable liquid capacity. Validated physical usable capacity remains UNKNOWN.',
    )),
  }),
  Object.freeze({
    tankId: 'tank-vega-10l',
    modelledLiquidCavityLitres: 10.0398,
    externalBoundingBoxLitres: 19.8217,
    externalShellLitres: 12.0188,
    availability: 'available',
    metadata: freezeMetadata(meta(
      'MEASURED_DIGITAL_GEOMETRY',
      `${GEOMETRY_AUDIT_SOURCE} / public/models/agricultural/tanks/vega_tank_standard_10l.glb`,
      'L',
      'measured-digital',
      'Digital mesh volumes: explicit liquid cavity measured after welding glTF seam vertices; exterior bbox and shell volumes are not usable liquid capacity. Validated physical usable capacity remains UNKNOWN.',
    )),
  }),
  Object.freeze({
    tankId: 'tank-vega-15l',
    modelledLiquidCavityLitres: 15.0427,
    externalBoundingBoxLitres: 28.9566,
    externalShellLitres: 17.5177,
    availability: 'available',
    metadata: freezeMetadata(meta(
      'MEASURED_DIGITAL_GEOMETRY',
      `${GEOMETRY_AUDIT_SOURCE} / public/models/agricultural/tanks/vega_tank_extended_15l.glb`,
      'L',
      'measured-digital',
      'Digital mesh volumes: explicit liquid cavity measured after welding glTF seam vertices; exterior bbox and shell volumes are not usable liquid capacity. Validated physical usable capacity remains UNKNOWN.',
    )),
  }),
]);

export const conceptualComponentRecords: readonly ConceptualComponentRecord[] = Object.freeze([
  Object.freeze({
    category: 'motor', componentId: 'motor-vega-coaxial-reinforced',
    sourceReference: 'src/data/motors.ts; docs/mathematical-model/01-frame-profiles.md',
    note: 'Conceptual integrated coaxial motor hardware; validated mass/electrical/thrust specifications intentionally unavailable.',
  }),
  ...propellers.filter((p) => p.estimated === true).map((p) => Object.freeze({
    category: 'propeller' as const, componentId: p.id,
    sourceReference: 'src/data/propellers.ts; DOCUMENTATION.md propeller section',
    note: 'Project-specific conceptual VEGA propeller model; mass and pitch are project estimates/nominal assumptions, not manufacturer data.',
  })),
  ...escs.filter((e) => e.id === 'esc-v40' || e.id === 'esc-v55' || e.id === 'esc-v70').map((e) => Object.freeze({
    category: 'esc' as const, componentId: e.id,
    sourceReference: 'THIRD_PARTY_ASSETS.md VEGA ESC section; src/data/escs.ts',
    note: 'Conceptual VEGA visual ESC asset; electrical and mass values remain project catalogue defaults.',
  })),
  ...batteries.filter((b) => b.id === 'battery-b6-10000' || b.id === 'battery-b8-12000' || b.id === 'battery-b12-16000').map((b) => Object.freeze({
    category: 'battery' as const, componentId: b.id,
    sourceReference: 'THIRD_PARTY_ASSETS.md VEGA battery section; src/data/batteries.ts',
    note: 'Conceptual VEGA hard-case visual battery asset; electrical and mass values remain project catalogue defaults.',
  })),
  Object.freeze({
    category: 'electronics', componentId: 'electronics-multispectral-camera',
    sourceReference: `${MAPIR_MULTISPECTRAL_REFERENCE}; src/data/electronics.ts; docs/mathematical-model/03-6-electronics-accounting.md`,
    note: 'Conceptual optional integrated multispectral sensor extension; reference-based PROJECT_ESTIMATE simulation specifications from the MAPIR Survey3W RGN (NDVI) reference (not an exact MAPIR product; no manufacturer verification of the conceptual VEGA implementation claimed).',
  }),
  ...agriculturalModules.map((m) => Object.freeze({
    category: 'agriculturalModule' as const, componentId: m.id,
    sourceReference: 'src/data/agriculturalModules.ts; DOCUMENTATION.md tank section',
    note: 'Conceptual simulator agricultural tank option; empty mass is a simulation assumption, not manufacturer data.',
  })),
]);
