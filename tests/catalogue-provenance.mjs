import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const modules = [
  'configurator/specificationProvenance',
  'configurator/catalogueQuality',
  'configurator/massAccountingProvenance',
  'configurator/calculator',
  'configurator/validator',
  'configurator/configurationStatus',
  'configurator/configuration',
  'configurator/agriculturalModules',
  'configurator/propulsionArchitecture',
  'configurator/frameLayoutProfiles',
  'data/specificationProvenance',
  'data/massAccountingProvenance',
  'data/frames',
  'data/frameLayoutProfiles',
  'data/motors',
  'data/propellers',
  'data/propellerGuards',
  'data/escs',
  'data/batteries',
  'data/electronics',
  'data/agriculturalModules',
];
const bundle = await build({
  stdin: {
    contents: modules.map((module) => `export * from './src/${module}';`).join('\n'),
    resolveDir: root,
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
});
const api = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`
);

const byId = (items, id) => items.find((item) => item.id === id);
const required = api.electronics.filter((item) => item.required);
const vegaCamera = byId(api.electronics, 'electronics-camera');

function metadataView(metadata) {
  return {
    sourceType: metadata.sourceType,
    sourceReference: metadata.sourceReference,
    estimated: metadata.estimated,
    verificationStatus: metadata.verificationStatus,
    note: metadata.note,
    unit: metadata.unit,
  };
}

test('specification metadata lookup centralizes per-field provenance and preserves legacy catalogue keys', () => {
  const entries = api.getSpecificationMetadataEntries();
  assert.equal(entries.length, 230);
  assert.equal(new Set(entries.map((entry) =>
    api.specificationMetadataKey(entry.category, entry.componentId, entry.field))).size, 230);
  for (const entry of entries) {
    assert.ok(entry.metadata.sourceReference.trim().length > 0);
    assert.equal(typeof entry.metadata.estimated, 'boolean');
    assert.ok(entry.metadata.note.trim().length > 0);
    assert.equal(api.SPECIFICATION_SOURCE_TYPES.includes(entry.metadata.sourceType), true);
  }

  const frameMass = api.resolveSpecificationMetadata('frame', 'frame-aster-450', 'weightKg');
  assert.equal(frameMass.sourceType, 'CATALOGUE_DEFAULT');
  assert.equal(frameMass.unit, 'kg');
  assert.equal(frameMass.estimated, false);
  assert.equal(frameMass.verificationStatus, 'unverified');
  assert.match(frameMass.note, /7\.44 g/);

  const motorThrust = api.resolveSpecificationMetadata('motor', 'motor-m5010', 'maxThrustKg');
  assert.equal(motorThrust.sourceType, 'CATALOGUE_DEFAULT');
  assert.equal(motorThrust.unit, 'kgf');
  assert.match(motorThrust.note, /manufacturer datasheet/i);
  assert.match(motorThrust.note, /catalogue rating/i);
  const motorKv = api.resolveSpecificationMetadata('motor', 'motor-m4012', 'kv');
  assert.equal(motorKv.sourceType, 'CATALOGUE_DEFAULT');
  assert.equal(motorKv.unit, 'KV');
  assert.equal(motorKv.estimated, false);
  assert.match(motorKv.note, /existing project catalogue display name/i);
  const coaxialKv = api.resolveSpecificationMetadata('motor', 'motor-vega-coaxial-reinforced', 'kv');
  assert.equal(coaxialKv.sourceType, 'UNKNOWN');
  assert.equal(coaxialKv.verificationStatus, 'unavailable');
  assert.equal(coaxialKv.unit, 'KV');
  assert.equal(byId(api.motors, 'motor-m4012').kv, 400);
  assert.equal(byId(api.motors, 'motor-m2216').kv, 880);
  assert.equal(byId(api.motors, 'motor-m6215').kv, 170);
  assert.equal(byId(api.motors, 'motor-vega-coaxial-reinforced').kv, undefined);

  const coaxialMass = api.resolveSpecificationMetadata(
    'motor', 'motor-vega-coaxial-reinforced', 'weightKg',
  );
  assert.equal(coaxialMass.sourceType, 'UNKNOWN');
  assert.equal(coaxialMass.verificationStatus, 'unavailable');
  assert.equal(coaxialMass.unit, 'kg');

  const vegaPropellerMass = api.resolveSpecificationMetadata(
    'propeller', 'propeller-vega-v280', 'weightKg',
  );
  assert.equal(vegaPropellerMass.sourceType, 'PROJECT_ESTIMATE');
  assert.equal(vegaPropellerMass.estimated, true);
  assert.equal(vegaPropellerMass.unit, 'kg');
  const vegaPropellerPitch = api.resolveSpecificationMetadata(
    'propeller', 'propeller-vega-v280', 'pitchInch',
  );
  assert.equal(vegaPropellerPitch.sourceType, 'PROJECT_ESTIMATE');
  assert.equal(vegaPropellerPitch.estimated, true);
  const vegaPropellerDiameter = api.resolveSpecificationMetadata(
    'propeller', 'propeller-vega-v280', 'diameterInch',
  );
  assert.equal(vegaPropellerDiameter.sourceType, 'CATALOGUE_DEFAULT');
  assert.equal(vegaPropellerDiameter.estimated, false);

  const threeBladeMass = api.resolveSpecificationMetadata(
    'propeller', 'propeller-p8038-3', 'weightKg',
  );
  assert.equal(threeBladeMass.sourceType, 'DERIVED_VALUE');
  assert.equal(threeBladeMass.verificationStatus, 'derived');
  assert.equal(threeBladeMass.estimated, true);

  const guardMass = api.resolveSpecificationMetadata(
    'propellerGuard', 'propguard-compact-9in', 'weightKg',
  );
  assert.equal(guardMass.sourceType, 'PROJECT_ESTIMATE');
  assert.equal(guardMass.estimated, true);
  for (const field of ['innerDiameterMm', 'outerDiameterMm']) {
    const guardDimension = api.resolveSpecificationMetadata(
      'propellerGuard', 'propguard-compact-9in', field,
    );
    assert.equal(guardDimension.sourceType, 'MEASURED_DIGITAL_GEOMETRY');
    assert.equal(guardDimension.unit, 'mm');
    assert.equal(guardDimension.verificationStatus, 'measured-digital');
  }

  const multispectralMass = api.resolveSpecificationMetadata(
    'electronics', 'electronics-multispectral-camera', 'weightKg',
  );
  assert.equal(multispectralMass.sourceType, 'PROJECT_ESTIMATE');
  assert.equal(multispectralMass.verificationStatus, 'estimated');
  assert.equal(multispectralMass.estimated, true);
  assert.match(multispectralMass.sourceReference, /mapir\.camera\/products\/survey3w/);
  assert.match(multispectralMass.note, /MAPIR Survey3W RGN/i);
  assert.match(multispectralMass.note, /not an exact MAPIR product/i);
  assert.match(multispectralMass.note, /manufacturer verification.*not claimed/i);
  const multispectralPower = api.resolveSpecificationMetadata(
    'electronics', 'electronics-multispectral-camera', 'averagePowerW',
  );
  assert.equal(multispectralPower.unit, 'W');
  assert.equal(multispectralPower.sourceType, 'PROJECT_ESTIMATE');
  const multispectralVoltage = api.resolveSpecificationMetadata(
    'electronics', 'electronics-multispectral-camera', 'operatingVoltage',
  );
  assert.equal(multispectralVoltage.unit, 'V');
  assert.equal(multispectralVoltage.sourceType, 'PROJECT_ESTIMATE');

  const tankMass = api.resolveSpecificationMetadata(
    'agriculturalModule', 'tank-vega-10l', 'emptyMassKg',
  );
  assert.equal(tankMass.sourceType, 'PROJECT_ESTIMATE');
  assert.equal(tankMass.estimated, true);
  const tankCapacity = api.resolveSpecificationMetadata(
    'agriculturalModule', 'tank-vega-10l', 'capacityL',
  );
  assert.equal(tankCapacity.sourceType, 'CATALOGUE_DEFAULT');
  assert.equal(tankCapacity.unit, 'L');

  // Frame layout profiles resolve through the central frame metadata alias.
  const layoutMass = api.resolveSpecificationMetadata(
    'frameLayout', 'frame-aster-680', 'frameMassKg',
  );
  assert.deepEqual(metadataView(layoutMass), metadataView(
    api.resolveSpecificationMetadata('frame', 'frame-aster-680', 'weightKg'),
  ));
  const layoutLimit = api.resolveSpecificationMetadata(
    'frameLayout', 'frame-aster-680', 'maxPropellerDiameterInch',
  );
  assert.equal(layoutLimit.unit, 'in');
  const wheelbase = api.resolveSpecificationMetadata(
    'frameLayout', 'frame-aster-680', 'wheelbaseMm',
  );
  assert.equal(wheelbase.sourceType, 'UNKNOWN');
  assert.equal(wheelbase.unit, 'mm');
  assert.match(wheelbase.note, /not a measurement/i);

  assert.equal(api.resolveSpecificationMetadata('frame', 'frame-does-not-exist', 'weightKg'), undefined);
  assert.equal(api.resolveSpecificationMetadata('motor', 'motor-m4012', 'unknownField'), undefined);
  assert.equal(api.resolveSpecificationMetadata('frameLayout', 'frame-aster-680', 'unknownField'), undefined);
});

test('display transparency helpers map provenance to documented, estimated, derived and unknown', () => {
  const documented = api.resolveSpecificationMetadata('frame', 'frame-aster-450', 'weightKg');
  const estimated = api.resolveSpecificationMetadata('propeller', 'propeller-vega-v280', 'weightKg');
  const derived = api.resolveSpecificationMetadata('propeller', 'propeller-p8038-3', 'weightKg');
  const measured = api.resolveSpecificationMetadata(
    'propellerGuard', 'propguard-compact-8in', 'innerDiameterMm',
  );
  const unknown = api.resolveSpecificationMetadata(
    'motor', 'motor-vega-coaxial-reinforced', 'maxThrustKg',
  );
  const syntheticManufacturer = {
    ...documented,
    sourceType: 'MANUFACTURER_DOCUMENTED',
    verificationStatus: 'source-documented',
  };
  assert.equal(api.getSpecificationDisplayStatus(documented), 'documented');
  assert.equal(api.getSpecificationDisplayStatus(syntheticManufacturer), 'documented');
  assert.equal(api.getSpecificationDisplayStatus(estimated), 'estimated');
  assert.equal(api.getSpecificationDisplayStatus(derived), 'derived');
  assert.equal(api.getSpecificationDisplayStatus(measured), 'derived');
  assert.equal(api.getSpecificationDisplayStatus(unknown), 'unknown');
  assert.equal(api.getSpecificationDisplayStatus(undefined), 'unknown');

  assert.equal(api.isDocumentedSpecification(documented), true);
  assert.equal(api.isEstimatedSpecification(estimated), true);
  assert.equal(api.isDerivedSpecification(measured), true);
  assert.equal(api.isUnknownSpecification(unknown), true);
  assert.equal(api.isUnavailableSpecification(unknown), true);
  assert.equal(api.isUnavailableSpecification(documented), false);
  for (const status of api.SPECIFICATION_DISPLAY_STATUSES) {
    assert.ok(api.getSpecificationDisplayLabel(status).length > 0);
  }
  const transparency = api.getSpecificationTransparency(
    'propeller', 'propeller-vega-v240', 'weightKg',
  );
  assert.equal(transparency.status, 'estimated');
  assert.equal(transparency.label, 'Estimated');
  assert.equal(Object.isFrozen(transparency), true);
});

test('catalogue coverage inventory has complete provenance and no invalid production values', () => {
  const report = api.inspectCatalogueQuality();
  assert.equal(report.totalComponents, 52);
  assert.deepEqual(report.componentsByCategory, {
    frame: 3,
    motor: 8,
    propeller: 14,
    propellerGuard: 2,
    esc: 8,
    battery: 6,
    electronics: 8,
    agriculturalModule: 3,
  });
  assert.equal(report.specifications.total, 230);
  assert.equal(report.specifications.populated, 223);
  assert.equal(report.specifications.missing, 7);
  assert.equal(report.specifications.frameLayoutEntries.length, 24);
  assert.equal(report.specifications.entries.every((entry) => Boolean(entry.metadata)), true);
  assert.equal(report.specifications.frameLayoutEntries.every((entry) => Boolean(entry.metadata)), true);
  assert.equal(Object.values(report.specifications.sourceTypeCounts).reduce((a, b) => a + b, 0), 230);
  assert.equal(Object.values(report.specifications.displayStatusCounts).reduce((a, b) => a + b, 0), 230);
  assert.deepEqual(report.specifications.sourceTypeCounts, {
    CATALOGUE_DEFAULT: 198,
    MEASURED_DIGITAL_GEOMETRY: 4,
    MANUFACTURER_DOCUMENTED: 0,
    PROJECT_ESTIMATE: 17,
    DERIVED_VALUE: 4,
    UNKNOWN: 7,
  });
  assert.deepEqual(report.specifications.displayStatusCounts, {
    documented: 198,
    estimated: 17,
    derived: 8,
    unknown: 7,
  });
  assert.equal(report.missingProvenance.length, 0);
  assert.equal(report.invalidNumericValues.length, 0);
  assert.equal(report.inconsistentUnits.length, 0);
  assert.equal(report.duplicateComponentIds.length, 0);
  assert.equal(report.missingSourceReferences.length, 0);
  assert.equal(report.unsupportedPerformanceClaims.length, 0);
  assert.equal(report.missingSpecifications.length, 7);
  assert.equal(report.missingGeometrySpecifications.length, 6);
  assert.deepEqual(
    report.missingAssetMappings.map((entry) => `${entry.category}:${entry.componentId}`).sort(),
    [
      'electronics:electronics-lidar',
      'electronics:electronics-multispectral-camera',
      'electronics:electronics-thermal-camera',
      'esc:esc-v110',
      'esc:esc-v90',
      'frame:frame-aster-960',
      'motor:motor-m6215',
      'propeller:propeller-p1045',
      'propeller:propeller-p1240',
      'propeller:propeller-p1555',
      'propeller:propeller-p1860',
      'propeller:propeller-p2480',
    ],
  );
  assert.equal(report.conceptualComponentRecords.length, 14);
  assert.equal(report.massAccounting.entries.length, 65);
  assert.equal(report.massAccounting.summary.missingMassDataIds.length, 12);
  assert.equal(report.massAccounting.summary.potentiallyDuplicatedIds.length, 6);
});

test('missing and unknown data are explicit and never fabricated', () => {
  const report = api.inspectCatalogueQuality();
  assert.deepEqual(
    report.missingSpecifications.map((entry) => `${entry.category}:${entry.componentId}.${entry.field}`).sort(),
    [
      'motor:motor-vega-coaxial-reinforced.averageCurrent',
      'motor:motor-vega-coaxial-reinforced.kv',
      'motor:motor-vega-coaxial-reinforced.maxCurrent',
      'motor:motor-vega-coaxial-reinforced.maxThrustKg',
      'motor:motor-vega-coaxial-reinforced.maxVoltage',
      'motor:motor-vega-coaxial-reinforced.minVoltage',
      'motor:motor-vega-coaxial-reinforced.weightKg',
    ],
  );
  for (const missing of report.missingSpecifications) {
    assert.equal(missing.metadata.sourceType, 'UNKNOWN');
    assert.equal(missing.metadata.verificationStatus, 'unavailable');
    assert.equal(api.isUnknownSpecification(missing.metadata), true);
  }
  const coaxial = byId(api.motors, 'motor-vega-coaxial-reinforced');
  for (const field of ['weightKg', 'kv', 'minVoltage', 'maxVoltage', 'averageCurrent', 'maxCurrent', 'maxThrustKg']) {
    assert.equal(coaxial[field], undefined);
  }
  const multispectral = byId(api.electronics, 'electronics-multispectral-camera');
  assert.equal(multispectral.weightKg, 0.050);
  assert.equal(multispectral.averagePowerW, 1.716);
  assert.equal(multispectral.operatingVoltage, 5.2);
  assert.equal(multispectral.specificationsUnavailable, undefined);
  assert.deepEqual(
    report.missingGeometrySpecifications.map((entry) => `${entry.category}:${entry.componentId}:${entry.availability}`).sort(),
    [
      'frame:frame-aster-960:unavailable',
      'propeller:propeller-p1045:unavailable',
      'propeller:propeller-p1240:unavailable',
      'propeller:propeller-p1555:unavailable',
      'propeller:propeller-p1860:unavailable',
      'propeller:propeller-p2480:unavailable',
    ],
  );
  assert.match(report.issuesByCode['missing-specification-value'][0].message, /missing|omitted|Intentionally/i);
});

test('estimated and derived specification values are classified truthfully', () => {
  const report = api.inspectCatalogueQuality();
  assert.equal(report.estimatedValues.length, 21);
  const vegaFrameEstimates = report.estimatedValues.filter((entry) =>
    entry.category === 'frame' && entry.componentId === 'frame-aster-680');
  assert.equal(vegaFrameEstimates.length, 3);
  assert.equal(vegaFrameEstimates.map((entry) => entry.field).sort().join(','),
    'maxPayloadKg,maxTakeoffWeightKg,weightKg');
  assert.equal(vegaFrameEstimates.every((entry) => entry.sourceType === 'PROJECT_ESTIMATE'
    && entry.metadata.estimated === true && entry.metadata.verificationStatus === 'estimated'), true);
  const multispectralEstimates = report.estimatedValues.filter((entry) =>
    entry.category === 'electronics' && entry.componentId === 'electronics-multispectral-camera');
  assert.equal(multispectralEstimates.length, 3);
  assert.equal(multispectralEstimates.every((entry) => entry.sourceType === 'PROJECT_ESTIMATE'
    && entry.metadata.estimated === true && entry.metadata.verificationStatus === 'estimated'), true);
  const vegaMasses = report.estimatedValues.filter((entry) =>
    entry.category === 'propeller' && entry.componentId.startsWith('propeller-vega-')
    && entry.field === 'weightKg');
  assert.equal(vegaMasses.length, 3);
  assert.equal(vegaMasses.every((entry) => entry.sourceType === 'PROJECT_ESTIMATE'
    && entry.metadata.estimated === true), true);
  const vegaPitches = report.estimatedValues.filter((entry) =>
    entry.category === 'propeller' && entry.componentId.startsWith('propeller-vega-')
    && entry.field === 'pitchInch');
  assert.equal(vegaPitches.length, 3);
  assert.equal(vegaPitches.every((entry) => entry.sourceType === 'PROJECT_ESTIMATE'), true);
  const threeBlade = report.estimatedValues.filter((entry) =>
    entry.category === 'propeller' && entry.sourceType === 'DERIVED_VALUE');
  assert.equal(threeBlade.length, 4);
  assert.equal(threeBlade.every((entry) => entry.field === 'weightKg'
    && entry.metadata.verificationStatus === 'derived'), true);
  const guards = report.estimatedValues.filter((entry) => entry.category === 'propellerGuard');
  assert.equal(guards.length, 2);
  assert.equal(guards.every((entry) => entry.field === 'weightKg'
    && entry.sourceType === 'PROJECT_ESTIMATE'), true);
  const tanks = report.estimatedValues.filter((entry) => entry.category === 'agriculturalModule');
  assert.equal(tanks.length, 3);
  assert.equal(tanks.every((entry) => entry.field === 'emptyMassKg'
    && entry.sourceType === 'PROJECT_ESTIMATE'), true);

  // Existing estimate flags remain aligned with catalogue conventions.
  assert.equal(api.propellers.filter((p) => p.estimated === true).length, 3);
  assert.equal(api.agriculturalModules.every((m) => m.massEstimated === true), true);
});

test('frame layout digital geometry metadata records Phase 2.2 measurements without new ratings', () => {
  const aster450 = api.getFrameGeometryMetadata('frame-aster-450', 4);
  assert.equal(aster450.layout, 'Quad');
  assert.equal(aster450.layoutShape, 'rectangular');
  assert.equal(aster450.oppositeMotorAxisDistanceMm, 411.27);
  assert.deepEqual([...aster450.adjacentMotorAxisDistancesMm], [275.12, 305.70]);
  assert.equal(aster450.geometryAvailability, 'available');
  assert.equal(aster450.metadata.sourceType, 'MEASURED_DIGITAL_GEOMETRY');
  assert.equal(aster450.metadata.unit, 'mm');
  assert.equal(aster450.metadata.estimated, false);
  assert.match(aster450.metadata.note, /digital/i);
  assert.match(aster450.metadata.note, /not physical|not a structural rating/i);

  const vegaQuad = api.getFrameGeometryMetadata('frame-aster-680', 4);
  assert.equal(vegaQuad.layout, 'Quad');
  assert.equal(vegaQuad.oppositeMotorAxisDistanceMm, 1880);
  assert.equal(vegaQuad.metadata.sourceType, 'MEASURED_DIGITAL_GEOMETRY');
  const vegaHexa = api.getFrameGeometryMetadata('frame-aster-680', 6);
  assert.equal(vegaHexa.layout, 'Hexa');
  assert.equal(vegaHexa.oppositeMotorAxisDistanceMm, 1880);
  assert.equal(vegaHexa.metadata.sourceType, 'MEASURED_DIGITAL_GEOMETRY');

  const vegaCore = api.getFrameGeometryMetadata('frame-aster-680');
  assert.equal(vegaCore.layout, 'Core');
  assert.equal(vegaCore.geometryAvailability, 'not-applicable');
  assert.equal(vegaCore.oppositeMotorAxisDistanceMm, undefined);
  assert.equal(api.getFrameGeometryMetadata('frame-aster-680', 0).layout, 'Core');
  assert.equal(vegaCore.metadata.verificationStatus, 'not-applicable');

  const aster960 = api.getFrameGeometryMetadata('frame-aster-960');
  assert.equal(aster960.geometryAvailability, 'unavailable');
  assert.equal(aster960.oppositeMotorAxisDistanceMm, undefined);
  assert.equal(aster960.metadata.sourceType, 'UNKNOWN');
  assert.equal(aster960.metadata.verificationStatus, 'unavailable');
  assert.match(aster960.metadata.note, /No dimensions|unavailable/i);

  assert.equal(api.getFrameGeometryMetadata('frame-unknown', 4), undefined);
  assert.equal(api.getFrameGeometryMetadata(undefined, 4), undefined);

  // Catalogue frame limits and layout profiles are unchanged; no invented wheelbase.
  assert.equal(byId(api.frames, 'frame-aster-450').weightKg, 0.45);
  assert.equal(byId(api.frames, 'frame-aster-450').maxPayloadKg, 1);
  assert.equal(byId(api.frames, 'frame-aster-450').maxTakeoffWeightKg, 3.2);
  assert.equal(byId(api.frames, 'frame-aster-680').weightKg, 1.5);
  assert.equal(byId(api.frames, 'frame-aster-680').maxPayloadKg, 5);
  assert.equal(byId(api.frames, 'frame-aster-680').maxTakeoffWeightKg, 12);
  assert.equal(api.frameLayoutProfiles.every((profile) => !Object.hasOwn(profile, 'wheelbaseMm')), true);
});

test('digital geometry metadata for propellers and tanks stays distinct from physical specifications', () => {
  const samples = {
    'propeller-p9045': 230,
    'propeller-p8038-3': 204,
    'propeller-p9045-3': 229,
    'propeller-vega-v240': 609.6,
    'propeller-vega-v280': 711.2,
    'propeller-vega-v300': 762,
  };
  for (const [id, diameter] of Object.entries(samples)) {
    const geometry = api.getPropellerGeometryMetadata(id);
    assert.equal(geometry.measuredSweptDiameterMm, diameter);
    assert.equal(geometry.availability, 'available');
    assert.equal(geometry.metadata.sourceType, 'MEASURED_DIGITAL_GEOMETRY');
    assert.equal(geometry.metadata.unit, 'mm');
    assert.equal(api.getSpecificationDisplayStatus(geometry.metadata), 'derived');
    assert.match(geometry.metadata.note, /Digital|simulator|not a measured physical/i);
  }
  for (const id of ['propeller-p1045', 'propeller-p1240', 'propeller-p1555', 'propeller-p1860', 'propeller-p2480']) {
    const geometry = api.getPropellerGeometryMetadata(id);
    assert.equal(geometry.availability, 'unavailable');
    assert.equal(geometry.measuredSweptDiameterMm, undefined);
    assert.equal(geometry.metadata.sourceType, 'UNKNOWN');
  }
  assert.equal(api.getPropellerGeometryMetadata('propeller-unknown'), undefined);

  const tank = api.getTankGeometryMetadata('tank-vega-10l');
  assert.equal(tank.modelledLiquidCavityLitres, 10.0398);
  assert.equal(tank.metadata.sourceType, 'MEASURED_DIGITAL_GEOMETRY');
  assert.equal(tank.metadata.unit, 'L');
  assert.match(tank.metadata.note, /not usable liquid capacity|usable capacity/i);
  assert.equal(api.getTankGeometryMetadata('tank-unknown'), undefined);

  // Catalogue values remain unchanged and are not replaced by geometry measurements.
  assert.equal(byId(api.propellers, 'propeller-vega-v280').diameterInch, 28);
  assert.equal(byId(api.propellers, 'propeller-vega-v280').weightKg, 0.2);
  assert.equal(byId(api.agriculturalModules, 'tank-vega-10l').capacityL, 10);
  assert.equal(byId(api.agriculturalModules, 'tank-vega-10l').emptyMassKg, 0.45);
  assert.equal(api.resolveSpecificationMetadata('propeller', 'propeller-vega-v280', 'diameterInch').sourceType,
    'CATALOGUE_DEFAULT');
  assert.equal(api.resolveSpecificationMetadata('agriculturalModule', 'tank-vega-10l', 'capacityL').sourceType,
    'CATALOGUE_DEFAULT');
});

test('metadata resolution is non-mutating and request-local overrides do not alter production data', () => {
  const productionSnapshot = JSON.stringify({
    entries: api.getSpecificationMetadataEntries(),
    frameGeometry: api.frameGeometryProvenance,
    propellerGeometry: api.propellerGeometryProvenance,
    tankGeometry: api.tankGeometryProvenance,
    frames: api.frames,
    frameLayoutProfiles: api.frameLayoutProfiles,
    mass: api.getMassAccountingProvenanceEntries(),
  });
  const original = api.resolveSpecificationMetadata('frame', 'frame-aster-450', 'weightKg');
  assert.equal(Object.isFrozen(original), true);
  const override = {
    category: 'frame',
    componentId: 'frame-aster-450',
    field: 'weightKg',
    metadata: {
      ...original,
      sourceType: 'PROJECT_ESTIMATE',
      unit: 'V',
      sourceReference: '',
    },
  };
  const options = { overrides: [override] };
  const resolved = api.resolveSpecificationMetadata(
    'frame', 'frame-aster-450', 'weightKg', options,
  );
  assert.equal(resolved.sourceType, 'PROJECT_ESTIMATE');
  assert.equal(resolved.unit, 'V');
  assert.equal(api.resolveSpecificationMetadata('frame', 'frame-aster-450', 'weightKg').unit, 'kg');
  const report = api.inspectCatalogueQuality({ provenance: options });
  assert.ok(report.inconsistentUnits.some((issue) => issue.category === 'frame'
    && issue.componentId === 'frame-aster-450' && issue.field === 'weightKg'));
  assert.ok(report.missingSourceReferences.some((issue) => issue.category === 'frame'
    && issue.componentId === 'frame-aster-450' && issue.field === 'weightKg'));
  const productionReport = api.inspectCatalogueQuality();
  assert.equal(productionReport.inconsistentUnits.length, 0);
  assert.equal(productionReport.missingSourceReferences.length, 0);
  assert.equal(JSON.stringify({
    entries: api.getSpecificationMetadataEntries(),
    frameGeometry: api.frameGeometryProvenance,
    propellerGeometry: api.propellerGeometryProvenance,
    tankGeometry: api.tankGeometryProvenance,
    frames: api.frames,
    frameLayoutProfiles: api.frameLayoutProfiles,
    mass: api.getMassAccountingProvenanceEntries(),
  }), productionSnapshot);
});

test('quality utility detects invalid, duplicate, unknown and unsupported synthetic fixtures', () => {
  const productionMotorsSnapshot = JSON.stringify(api.motors);

  // Unknown component ID and conceptual no-data record exposing a performance value.
  const unknownMotor = {
    id: 'motor-unknown',
    name: 'Unknown Motor',
    conceptual: true,
    weightKg: 1,
    maxThrustKg: 5,
  };
  const unknownReport = api.inspectCatalogueQuality({
    motors: [...api.motors, unknownMotor],
  });
  assert.ok(unknownReport.missingProvenance.some((issue) => issue.category === 'motor'
    && issue.componentId === 'motor-unknown'));
  assert.ok(unknownReport.unsupportedPerformanceClaims.some((issue) =>
    issue.category === 'motor' && issue.componentId === 'motor-unknown' && issue.field === 'maxThrustKg'));
  assert.ok(unknownReport.missingAssetMappings.some((entry) =>
    entry.category === 'motor' && entry.componentId === 'motor-unknown'));
  assert.equal(JSON.stringify(api.motors), productionMotorsSnapshot);

  // Duplicate component IDs.
  const duplicateReport = api.inspectCatalogueQuality({
    frames: [...api.frames, { ...api.frames[0] }],
  });
  assert.ok(duplicateReport.duplicateComponentIds.some((entry) =>
    entry.category === 'frame' && entry.componentId === 'frame-aster-450'));
  assert.ok(duplicateReport.issuesByCode['duplicate-component-id'].length >= 1);

  // Invalid numeric values.
  const invalidReport = api.inspectCatalogueQuality({
    frames: [{ ...api.frames[0], weightKg: -1, maxPayloadKg: Number.NaN }, ...api.frames.slice(1)],
  });
  assert.ok(invalidReport.invalidNumericValues.some((issue) =>
    issue.componentId === 'frame-aster-450' && issue.field === 'weightKg'));
  assert.ok(invalidReport.invalidNumericValues.some((issue) =>
    issue.componentId === 'frame-aster-450' && issue.field === 'maxPayloadKg'));

  // Unsupported manufacturer claim without a real source reference.
  const documented = api.resolveSpecificationMetadata('frame', 'frame-aster-450', 'weightKg');
  const claimReport = api.inspectCatalogueQuality({
    provenance: {
      overrides: [{
        category: 'frame',
        componentId: 'frame-aster-450',
        field: 'weightKg',
        metadata: {
          ...documented,
          sourceType: 'MANUFACTURER_DOCUMENTED',
          sourceReference: 'unknown',
        },
      }],
    },
  });
  assert.ok(claimReport.unsupportedPerformanceClaims.some((issue) =>
    issue.category === 'frame' && issue.componentId === 'frame-aster-450' && issue.field === 'weightKg'));
  assert.ok(claimReport.missingSourceReferences.some((issue) =>
    issue.category === 'frame' && issue.componentId === 'frame-aster-450' && issue.field === 'weightKg'));
  assert.equal(api.inspectCatalogueQuality().unsupportedPerformanceClaims.length, 0);
  assert.equal(api.getSpecificationMetadataEntries().filter((entry) =>
    entry.metadata.sourceType === 'MANUFACTURER_DOCUMENTED').length, 0);
});

test('legacy catalogue records keep flat numeric APIs and existing IDs', () => {
  assert.equal(api.frames.length, 3);
  assert.equal(api.motors.length, 8);
  assert.equal(api.propellers.length, 14);
  assert.equal(api.propellerGuards.length, 2);
  assert.equal(api.escs.length, 8);
  assert.equal(api.batteries.length, 6);
  assert.equal(api.electronics.length, 8);
  assert.equal(api.agriculturalModules.length, 3);
  for (const list of [
    api.frames, api.motors, api.propellers, api.propellerGuards,
    api.escs, api.batteries, api.electronics, api.agriculturalModules,
  ]) {
    for (const item of list) {
      assert.equal(typeof item.id, 'string');
      assert.equal(typeof item.name, 'string');
      assert.equal(Object.hasOwn(item, 'metadata'), false);
      assert.equal(Object.hasOwn(item, 'provenance'), false);
    }
  }
  assert.deepEqual(api.frames.map((frame) => frame.id), [
    'frame-aster-450', 'frame-aster-680', 'frame-aster-960',
  ]);
  assert.deepEqual(api.motors.map((motor) => motor.id), [
    'motor-m2216', 'motor-m2814', 'motor-m3110', 'motor-m3508',
    'motor-m4012', 'motor-m5010', 'motor-m6215', 'motor-vega-coaxial-reinforced',
  ]);
  assert.equal(api.frames[0].weightKg, 0.45);
  assert.equal(api.motors.find((motor) => motor.id === 'motor-m5010').weightKg, 0.35);
  assert.equal(api.propellers.find((propeller) => propeller.id === 'propeller-vega-v300').weightKg, 0.235);
  assert.equal(api.batteries.find((battery) => battery.id === 'battery-b12-16000').voltage, 44.4);
  assert.equal(api.agriculturalModules.find((module) => module.id === 'tank-vega-15l').capacityL, 15);
});

function buildVegaMatrixCsv() {
  const csvEscape = (value) => {
    if (value === undefined || value === null) return '';
    const text = String(value);
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  const makeConfiguration = ({
    frameId, armCount, motorId, propellerId, escId, batteryId, tankId, payloadKg,
  }) => ({
    mission: 'custom',
    frame: byId(api.frames, frameId),
    rotorCount: armCount,
    motor: byId(api.motors, motorId),
    propeller: byId(api.propellers, propellerId),
    esc: byId(api.escs, escId),
    battery: byId(api.batteries, batteryId),
    electronics: [...required, vegaCamera],
    agriculturalModule: tankId ? byId(api.agriculturalModules, tankId) : undefined,
    savedPayloadKg: 0,
    payloadKg,
  });
  const layouts = [
    { frameId: 'frame-aster-680', layout: 'Quad', armCount: 4, tankIds: ['tank-vega-5l'] },
    { frameId: 'frame-aster-680', layout: 'Hexa', armCount: 6, tankIds: ['tank-vega-5l', 'tank-vega-10l', 'tank-vega-15l'] },
  ];
  const matrixRows = [];
  for (const layout of layouts) {
    for (const motorId of ['motor-m3508', 'motor-m4012', 'motor-m5010']) {
      for (const propellerId of ['propeller-vega-v240', 'propeller-vega-v280', 'propeller-vega-v300']) {
        for (const escId of ['esc-v40', 'esc-v55', 'esc-v70']) {
          for (const batteryId of ['battery-b6-10000', 'battery-b8-12000', 'battery-b12-16000']) {
            for (const tankId of layout.tankIds) {
              const tank = byId(api.agriculturalModules, tankId);
              const base = { frameId: layout.frameId, armCount: layout.armCount, motorId, propellerId, escId, batteryId, tankId };
              const emptyConfig = makeConfiguration({ ...base, payloadKg: 0 });
              const fullConfig = makeConfiguration({ ...base, payloadKg: tank.capacityL });
              const noTankConfig = { ...emptyConfig, agriculturalModule: undefined, savedPayloadKg: undefined, payloadKg: 0 };
              const emptyStatus = api.getConfigurationStatus(emptyConfig);
              const fullStatus = api.getConfigurationStatus(fullConfig);
              const emptyValidation = api.validateConfiguration(emptyConfig);
              const fullValidation = api.validateConfiguration(fullConfig);
              const emptyMassStatus = api.getMassAccountingStatus(emptyConfig);
              const fullMassStatus = api.getMassAccountingStatus(fullConfig);
              const emptyTotalMass = api.calculateTotalMass(emptyConfig);
              const fullTotalMass = api.calculateTotalMass(fullConfig);
              const noTankMass = api.calculateTotalMass(noTankConfig);
              const frameSpecification = api.resolveFrameSpecificationForConfiguration(emptyConfig);
              const mtow = frameSpecification.maxTakeoffWeightKg;
              const maxPayload = frameSpecification.maxPayloadKg;
              matrixRows.push({
                architecture: 'standard',
                frame_id: layout.frameId,
                frame_layout: layout.layout,
                arm_count: layout.armCount,
                motor_id: motorId,
                propeller_id: propellerId,
                esc_id: escId,
                battery_id: batteryId,
                tank_id: tankId,
                tank_capacity_l: tank.capacityL,
                selected_liquid_volume_empty_l: 0,
                selected_liquid_volume_full_l: tank.capacityL,
                payload_mass_empty_kg: 0,
                payload_mass_full_kg: tank.capacityL,
                empty_tank_mass_kg: tank.emptyMassKg,
                known_mass_without_tank_kg: noTankMass,
                known_total_mass_empty_tank_kg: emptyTotalMass,
                known_total_mass_full_tank_kg: fullTotalMass,
                max_payload_catalogue_kg: maxPayload,
                current_mtow_kg: mtow,
                remaining_mass_margin_empty_tank_kg: Number((mtow - emptyTotalMass).toFixed(6)),
                remaining_mass_margin_full_tank_kg: Number((mtow - fullTotalMass).toFixed(6)),
                mass_accounting_complete_empty_tank: emptyMassStatus.complete,
                mass_accounting_complete_full_tank: fullMassStatus.complete,
                missing_data_empty_tank: emptyMassStatus.missing.join('; '),
                missing_data_full_tank: fullMassStatus.missing.join('; '),
                empty_tank_validation_status: emptyStatus.state,
                full_tank_validation_status: fullStatus.state,
                empty_tank_validation_codes: emptyValidation.map((m) => m.code).join('; '),
                full_tank_validation_codes: fullValidation.map((m) => m.code).join('; '),
                empty_tank_messages: emptyValidation.map((m) => `${m.level}:${m.code}:${m.message}`).join(' | '),
                full_tank_messages: fullValidation.map((m) => `${m.level}:${m.code}:${m.message}`).join(' | '),
              });
            }
          }
        }
      }
    }
  }
  const headers = Object.keys(matrixRows[0]);
  return {
    rows: matrixRows,
    csv: [headers.join(','), ...matrixRows.map((row) => headers.map((h) => csvEscape(row[h])).join(','))].join('\n') + '\n',
  };
}

test('complete 324-row VEGA matrix matches the Phase 2.3.2 provisional baseline and Aster results remain unchanged', () => {
  const { rows, csv } = buildVegaMatrixCsv();
  assert.equal(rows.length, 324);
  assert.equal(createHash('sha256').update(csv).digest('hex'),
    'd4b0ddb58b1df212582e22f489c78c3924da873a3989d16df9db893f29c2852d');
  assert.equal(rows.filter((row) => row.empty_tank_validation_status === 'valid').length, 111,
    'Phase 2.4.4 recalibrated limits make 111 of 324 empty-tank VEGA rows valid');
  assert.equal(rows.filter((row) => row.empty_tank_validation_status === 'invalid').length, 213);
  assert.equal(rows.filter((row) => row.full_tank_validation_status === 'valid').length, 12);
  assert.equal(rows.filter((row) => row.full_tank_validation_status === 'warning').length, 54);
  assert.equal(rows.filter((row) => row.full_tank_validation_status === 'invalid').length, 258);

  // Aster 450 calculation baseline remains unchanged: frame 0.45 + 4*0.075
  // motors + 4*0.015 propellers + 1*0.025 ESC + required electronics
  // (0.05 + 0.035 + 0.018) + 0.4 battery = 1.338 kg; 4*0.85 = 3.4 kgf.
  const asterConfig = {
    mission: 'custom',
    frame: byId(api.frames, 'frame-aster-450'),
    rotorCount: 4,
    motor: byId(api.motors, 'motor-m2216'),
    propeller: byId(api.propellers, 'propeller-p9045'),
    esc: byId(api.escs, 'esc-v25'),
    battery: byId(api.batteries, 'battery-b4-4000'),
    electronics: [...required],
    payloadKg: 0,
  };
  assert.ok(Math.abs(api.calculateTotalMass(asterConfig) - 1.338) < 1e-9);
  assert.equal(api.calculateTotalThrustKg(asterConfig), 3.4);
  assert.equal(api.getConfigurationStatus(asterConfig).state, 'valid');
});
