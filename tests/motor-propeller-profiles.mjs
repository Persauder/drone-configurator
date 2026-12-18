import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const bundle = await build({
  stdin: {
    contents: [
      'configurator/motorPropellerProfiles',
      'configurator/motorCompatibility',
      'configurator/propellerCompatibility',
      'configurator/specificationProvenance',
      'configurator/configurationStatus',
      'configurator/calculator',
      'data/motorPropellerProfiles',
      'data/frames',
      'data/motors',
      'data/propellers',
      'data/propellerGuards',
      'data/electronics',
      'data/escs',
      'data/batteries',
      'ui/contextualCatalogue',
    ].map((module) => `export * from './src/${module}';`).join('\n'),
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
const vegaFrame = byId(api.frames, 'frame-aster-680');
const aster450 = byId(api.frames, 'frame-aster-450');
const aster960 = byId(api.frames, 'frame-aster-960');
const required = api.electronics.filter((item) => item.required);
const coaxialMotor = byId(api.motors, 'motor-vega-coaxial-reinforced');
const motorById = (id) => byId(api.motors, id);
const propellerById = (id) => byId(api.propellers, id);

function configuration(frame, rotorCount, motorId, propellerId) {
  return {
    mission: 'custom',
    frame,
    rotorCount,
    motor: motorId ? motorById(motorId) : undefined,
    propeller: propellerId ? propellerById(propellerId) : undefined,
    electronics: [...required],
    payloadKg: 0,
  };
}

test('profile registry covers all selectable Aster 450 and VEGA combinations without adding products', () => {
  assert.equal(api.motorPropellerProfiles.length, 30);
  assert.deepEqual(api.motors.map((motor) => motor.id), [
    'motor-m2216', 'motor-m2814', 'motor-m3110', 'motor-m3508',
    'motor-m4012', 'motor-m5010', 'motor-m6215', 'motor-vega-coaxial-reinforced',
  ]);
  assert.deepEqual(api.propellers.map((propeller) => propeller.id), [
    'propeller-p9045', 'propeller-p9045-guarded', 'propeller-p1045', 'propeller-p1240',
    'propeller-p1555', 'propeller-p1860', 'propeller-p2480', 'propeller-p8038-3',
    'propeller-p8038-3-guarded', 'propeller-p9045-3', 'propeller-p9045-3-guarded',
    'propeller-vega-v240', 'propeller-vega-v280', 'propeller-vega-v300',
  ]);

  // KV values are structured from existing catalogue names, never inferred at runtime.
  const expectedKv = {
    'motor-m2216': 880,
    'motor-m2814': 700,
    'motor-m3110': 650,
    'motor-m3508': 580,
    'motor-m4012': 400,
    'motor-m5010': 320,
    'motor-m6215': 170,
  };
  for (const [id, kv] of Object.entries(expectedKv)) {
    const motor = motorById(id);
    assert.equal(motor.kv, kv);
    const metadata = api.resolveSpecificationMetadata('motor', id, 'kv');
    assert.equal(metadata.sourceType, 'CATALOGUE_DEFAULT');
    assert.equal(metadata.unit, 'KV');
    assert.equal(metadata.estimated, false);
    assert.match(metadata.note, /existing project catalogue display name/i);
  }
  assert.equal(coaxialMotor.kv, undefined);
  const coaxialKv = api.resolveSpecificationMetadata('motor', coaxialMotor.id, 'kv');
  assert.equal(coaxialKv.sourceType, 'UNKNOWN');
  assert.equal(coaxialKv.verificationStatus, 'unavailable');

  const asterMotorIds = ['motor-m2216', 'motor-m2814', 'motor-m3110'];
  const asterPropellerIds = [
    'propeller-p9045', 'propeller-p9045-guarded',
    'propeller-p8038-3', 'propeller-p8038-3-guarded',
    'propeller-p9045-3', 'propeller-p9045-3-guarded',
  ];
  const vegaMotorIds = ['motor-m3508', 'motor-m4012', 'motor-m5010'];
  const vegaPropellerIds = [
    'propeller-vega-v240', 'propeller-vega-v280', 'propeller-vega-v300',
  ];
  const expectedKeys = [
    ...asterMotorIds.flatMap((motorId) => asterPropellerIds.map((propellerId) =>
      `${motorId}:${propellerId}:standard`)),
    ...vegaMotorIds.flatMap((motorId) => vegaPropellerIds.map((propellerId) =>
      `${motorId}:${propellerId}:standard`)),
    ...vegaPropellerIds.map((propellerId) =>
      `${coaxialMotor.id}:${propellerId}:coaxial`),
  ];
  assert.deepEqual(api.motorPropellerProfiles.map((profile) => profile.id), expectedKeys);
  assert.equal(new Set(expectedKeys).size, 30);
  assert.equal(api.motorPropellerProfiles.filter((profile) =>
    profile.frameIds.includes('frame-aster-450')).length, 18);
  assert.equal(api.motorPropellerProfiles.filter((profile) =>
    profile.architecture === 'standard' && profile.frameIds.includes('frame-aster-680')).length, 9);
  assert.equal(api.motorPropellerProfiles.filter((profile) =>
    profile.architecture === 'coaxial').length, 3);

  for (const profile of api.motorPropellerProfiles) {
    assert.equal(Object.isFrozen(profile), true);
    assert.equal(Object.isFrozen(profile.notes), true);
    assert.equal(profile.catalogueSelectable, true);
    assert.equal(profile.catalogueAvailable, true);
    assert.equal(profile.compatibleWithDigitalFrame, true);
    assert.equal(profile.digitalFrameCompatibility, 'compatible');
    assert.equal(profile.digitallyFitted, true);
    assert.equal(profile.digitalFitStatus, 'verified-digital-fit');
    assert.equal(profile.digitalGeometryVerificationStatus, 'verified-digital-fit');
    assert.equal(profile.performanceDataAvailable, false);
    assert.equal(profile.manufacturerVerified, false);
    assert.equal(profile.physicalCompatibilityVerified, false);
    assert.equal(profile.unknown, false);
    assert.equal(profile.provenance.sourceType, 'DERIVED_VALUE');
    assert.equal(profile.specificationProvenance.sourceType, 'DERIVED_VALUE');
    assert.notEqual(profile.provenance.sourceType, 'MANUFACTURER_DOCUMENTED');
    assert.match(profile.digitalFitNote, /visual|simulator|virtual/i);
    assert.match(profile.digitalFitNote, /not validated physical compatibility|not validated physical/i);
    assert.ok(profile.notes.length >= 2);
    if (profile.architecture === 'coaxial') {
      assert.equal(profile.performanceDataClassification, 'missing');
      assert.equal(profile.catalogueRatingAvailable, false);
      assert.equal(profile.simulationEstimateAvailable, false);
      assert.equal(profile.legacySimulationFallback, false);
      assert.equal(profile.performanceProvenance.sourceType, 'UNKNOWN');
      assert.equal(profile.performanceProvenance.verificationStatus, 'unavailable');
      assert.match(profile.performanceNote, /no validated|unavailable/i);
    } else {
      assert.equal(profile.performanceDataClassification, 'component-catalogue-rating');
      assert.equal(profile.catalogueRatingAvailable, true);
      assert.equal(profile.simulationEstimateAvailable, true);
      assert.equal(profile.legacySimulationFallback, true);
      assert.equal(profile.performanceProvenance.sourceType, 'CATALOGUE_DEFAULT');
      assert.equal(profile.performanceProvenance.verificationStatus, 'unverified');
      assert.equal(profile.performanceProvenance.unit, 'kgf');
      assert.match(profile.performanceNote, /legacy simulation fallback/i);
    }
  }
  assert.equal(api.motorPropellerProfiles.filter((profile) => profile.guardSupported).length, 9);
  assert.equal(api.motorPropellerProfiles.filter((profile) => profile.guardId).length, 9);
});

test('resolver resolves known combinations and reports missing or unknown selections without fabrication', () => {
  const standardConfig = configuration(vegaFrame, 4, 'motor-m4012', 'propeller-vega-v280');
  const resolved = api.resolveMotorPropellerProfile(standardConfig);
  assert.equal(resolved.resolutionStatus, 'resolved');
  assert.equal(resolved.motorId, 'motor-m4012');
  assert.equal(resolved.propellerId, 'propeller-vega-v280');
  assert.equal(resolved.architecture, 'standard');
  assert.equal(resolved.catalogueSelectable, true);
  assert.equal(resolved.compatibleWithDigitalFrame, true);
  assert.equal(resolved.digitalFrameCompatibility, 'compatible');
  assert.equal(resolved.digitallyFitted, true);
  assert.equal(resolved.digitalFitStatus, 'verified-digital-fit');
  assert.equal(resolved.performanceDataAvailable, false);
  assert.equal(resolved.performanceDataClassification, 'component-catalogue-rating');
  assert.equal(resolved.catalogueRatingAvailable, true);
  assert.equal(resolved.simulationEstimateAvailable, true);
  assert.equal(resolved.legacySimulationFallback, true);
  assert.equal(resolved.manufacturerVerified, false);
  assert.equal(resolved.physicalCompatibilityVerified, false);
  assert.equal(resolved.unknown, false);
  assert.ok(resolved.profile);
  assert.equal(resolved.profile.id, 'motor-m4012:propeller-vega-v280:standard');
  assert.equal(Object.isFrozen(resolved), true);

  const overload = api.resolveMotorPropellerProfile('motor-m4012', 'propeller-vega-v280', {
    motorPropellerProfiles: api.motorPropellerProfiles,
  });
  assert.equal(overload.id, resolved.id);
  assert.equal(overload.resolutionStatus, 'resolved');
  assert.equal(api.resolveMotorPropellerCompatibility(standardConfig).id, resolved.id);

  const missingMotor = api.resolveMotorPropellerProfile({
    frame: vegaFrame,
    rotorCount: 4,
    propeller: propellerById('propeller-vega-v280'),
  });
  assert.equal(missingMotor.resolutionStatus, 'missing-motor');
  assert.equal(missingMotor.missingMotor, true);
  assert.equal(missingMotor.missingPropeller, false);
  assert.equal(missingMotor.catalogueSelectable, false);
  assert.equal(missingMotor.profile, undefined);
  assert.equal(missingMotor.digitalFitStatus, 'not-applicable');
  assert.equal(missingMotor.performanceDataClassification, 'missing');
  assert.equal(missingMotor.unknown, true);
  assert.equal(missingMotor.fallbackUsed, false);
  assert.equal(api.resolveMotorPropellerProfile(undefined, 'propeller-vega-v280').resolutionStatus,
    'missing-motor');

  const missingPropeller = api.resolveMotorPropellerProfile({
    frame: vegaFrame,
    rotorCount: 4,
    motor: motorById('motor-m4012'),
  });
  assert.equal(missingPropeller.resolutionStatus, 'missing-propeller');
  assert.equal(missingPropeller.missingMotor, false);
  assert.equal(missingPropeller.missingPropeller, true);
  assert.equal(missingPropeller.catalogueSelectable, false);
  assert.equal(missingPropeller.profile, undefined);
  assert.equal(missingPropeller.digitalFitStatus, 'not-applicable');
  assert.equal(missingPropeller.performanceDataClassification, 'component-catalogue-rating');
  assert.equal(missingPropeller.performanceDataAvailable, false);
  assert.equal(missingPropeller.unknown, true);
  const missingPropellerSummary = api.getMotorPropellerPerformanceSummary({
    frame: vegaFrame,
    rotorCount: 4,
    motor: motorById('motor-m4012'),
  });
  assert.equal(missingPropellerSummary.estimated, false);
  assert.equal(missingPropellerSummary.unavailable, true);
  assert.equal(missingPropellerSummary.resultIndicatorLabel, 'Unavailable');

  const missingBoth = api.resolveMotorPropellerProfile({});
  assert.equal(missingBoth.resolutionStatus, 'missing-selection');
  assert.equal(missingBoth.missingMotor, true);
  assert.equal(missingBoth.missingPropeller, true);
  assert.equal(missingBoth.unknown, true);

  const unknownMotor = api.resolveMotorPropellerProfile('motor-unknown', 'propeller-vega-v280');
  assert.equal(unknownMotor.resolutionStatus, 'unknown-motor');
  assert.equal(unknownMotor.unknownMotor, true);
  assert.equal(unknownMotor.missingMotor, false);
  assert.equal(unknownMotor.catalogueSelectable, false);
  assert.equal(unknownMotor.performanceDataClassification, 'missing');
  assert.equal(unknownMotor.performanceDataAvailable, false);
  assert.equal(unknownMotor.manufacturerVerified, false);

  const unknownPropeller = api.resolveMotorPropellerProfile('motor-m4012', 'propeller-unknown');
  assert.equal(unknownPropeller.resolutionStatus, 'unknown-propeller');
  assert.equal(unknownPropeller.unknownPropeller, true);
  assert.equal(unknownPropeller.missingPropeller, false);
  assert.equal(unknownPropeller.catalogueSelectable, false);
  assert.equal(unknownPropeller.performanceDataAvailable, false);
  assert.equal(unknownPropeller.profile, undefined);
});

test('resolver resolves every known catalogue combination with its intended frame and architecture', () => {
  for (const profile of api.motorPropellerProfiles) {
    const frame = byId(api.frames, profile.frameIds[0]);
    assert.ok(frame, `${profile.id}: frame exists`);
    const resolution = api.resolveMotorPropellerProfile({
      frame,
      rotorCount: 4,
      motor: motorById(profile.motorId),
      propeller: propellerById(profile.propellerId),
    });
    assert.equal(resolution.resolutionStatus, 'resolved', profile.id);
    assert.equal(resolution.architecture, profile.architecture, profile.id);
    assert.equal(resolution.catalogueSelectable, true, profile.id);
    assert.equal(resolution.compatibleWithDigitalFrame, true, profile.id);
    assert.equal(resolution.digitallyFitted, true, profile.id);
    assert.equal(resolution.digitalFitStatus, 'verified-digital-fit', profile.id);
    assert.equal(resolution.performanceDataAvailable, false, profile.id);
    assert.equal(resolution.manufacturerVerified, false, profile.id);
    assert.equal(resolution.physicalCompatibilityVerified, false, profile.id);
    assert.equal(resolution.performanceDataClassification, profile.performanceDataClassification);
    assert.equal(resolution.provenance.sourceType, 'DERIVED_VALUE', profile.id);
  }
});

test('frame switching changes catalogue and digital-frame compatibility without altering performance status', () => {
  const vegaSelection = configuration(vegaFrame, 4, 'motor-m4012', 'propeller-vega-v280');
  const onVega = api.resolveMotorPropellerProfile(vegaSelection);
  assert.equal(onVega.catalogueSelectable, true);
  assert.equal(onVega.compatibleWithDigitalFrame, true);
  assert.equal(onVega.digitalFrameCompatibility, 'compatible');
  assert.equal(onVega.digitallyFitted, true);

  const onAster = api.resolveMotorPropellerProfile({
    ...vegaSelection,
    frame: aster450,
  });
  assert.equal(onAster.resolutionStatus, 'resolved');
  assert.equal(onAster.catalogueSelectable, false);
  assert.equal(onAster.catalogueAvailable, false);
  assert.equal(onAster.compatibleWithDigitalFrame, false);
  assert.equal(onAster.digitalFrameCompatibility, 'incompatible');
  assert.equal(onAster.digitallyFitted, false);
  assert.equal(onAster.digitalFitStatus, 'not-verified');
  assert.equal(onAster.performanceDataClassification, 'component-catalogue-rating');
  assert.equal(onAster.performanceDataAvailable, false);
  assert.equal(onAster.manufacturerVerified, false);
  assert.equal(onAster.physicalCompatibilityVerified, false);
  assert.ok(onAster.notes.some((note) => /not in this profile's supported frame list/i.test(note)));

  const backOnVega = api.resolveMotorPropellerProfile(vegaSelection);
  assert.equal(backOnVega.catalogueSelectable, true);
  assert.equal(backOnVega.compatibleWithDigitalFrame, true);
  assert.equal(backOnVega.digitallyFitted, true);
  assert.equal(backOnVega.digitalFrameCompatibility, 'compatible');

  const asterSelection = configuration(aster450, 4, 'motor-m2216', 'propeller-p9045');
  assert.equal(api.resolveMotorPropellerProfile(asterSelection).catalogueSelectable, true);
  const asterComboOnVega = api.resolveMotorPropellerProfile({
    ...asterSelection,
    frame: vegaFrame,
  });
  assert.equal(asterComboOnVega.catalogueSelectable, false);
  assert.equal(asterComboOnVega.digitalFrameCompatibility, 'incompatible');
  assert.equal(asterComboOnVega.digitallyFitted, false);
});

test('standard and coaxial architecture switching preserves conceptual unavailable performance', () => {
  const standard = configuration(vegaFrame, 4, 'motor-m4012', 'propeller-vega-v280');
  const standardResolution = api.resolveMotorPropellerProfile(standard);
  assert.equal(standardResolution.architecture, 'standard');
  assert.equal(standardResolution.resolutionStatus, 'resolved');
  assert.equal(standardResolution.performanceDataClassification, 'component-catalogue-rating');
  assert.equal(standardResolution.simulationEstimateAvailable, true);
  assert.equal(standardResolution.legacySimulationFallback, true);

  const coaxial = { ...standard, motor: coaxialMotor };
  const coaxialResolution = api.resolveMotorPropellerProfile(coaxial);
  assert.equal(coaxialResolution.architecture, 'coaxial');
  assert.equal(coaxialResolution.resolutionStatus, 'resolved');
  assert.equal(coaxialResolution.id, `motor-vega-coaxial-reinforced:propeller-vega-v280:coaxial`);
  assert.equal(coaxialResolution.catalogueSelectable, true);
  assert.equal(coaxialResolution.digitallyFitted, true);
  assert.equal(coaxialResolution.performanceDataClassification, 'missing');
  assert.equal(coaxialResolution.performanceDataAvailable, false);
  assert.equal(coaxialResolution.catalogueRatingAvailable, false);
  assert.equal(coaxialResolution.simulationEstimateAvailable, false);
  assert.equal(coaxialResolution.legacySimulationFallback, false);
  assert.equal(coaxialResolution.manufacturerVerified, false);
  assert.equal(coaxialResolution.physicalCompatibilityVerified, false);
  assert.equal(coaxialResolution.performanceProvenance.sourceType, 'UNKNOWN');
  assert.match(coaxialResolution.performanceNote, /no validated|unavailable/i);
  assert.match(coaxialResolution.notes[0], /no two-standard-motor equivalence/i);
  assert.equal(api.isMotorSupportedByFrame(vegaFrame.id, coaxialMotor.id), true);

  const backToStandard = api.resolveMotorPropellerProfile({
    ...coaxial,
    motor: motorById('motor-m5010'),
  });
  assert.equal(backToStandard.architecture, 'standard');
  assert.equal(backToStandard.id, 'motor-m5010:propeller-vega-v280:standard');
  assert.equal(backToStandard.performanceDataClassification, 'component-catalogue-rating');
  assert.equal(backToStandard.simulationEstimateAvailable, true);
});

test('guarded propeller profiles retain guard metadata and digital fit is distinct from physical verification', () => {
  const guardedIds = [
    'propeller-p9045-guarded',
    'propeller-p8038-3-guarded',
    'propeller-p9045-3-guarded',
  ];
  for (const propellerId of guardedIds) {
    const propeller = propellerById(propellerId);
    const resolution = api.resolveMotorPropellerProfile(
      configuration(aster450, 4, 'motor-m2216', propellerId),
    );
    assert.equal(resolution.resolutionStatus, 'resolved');
    assert.equal(resolution.catalogueSelectable, true);
    assert.equal(resolution.digitallyFitted, true);
    assert.equal(resolution.digitalFitStatus, 'verified-digital-fit');
    assert.equal(resolution.guardId, propeller.guardId);
    assert.equal(resolution.guardSupported, true);
    assert.ok(resolution.guardName.length > 0);
    assert.equal(resolution.performanceDataAvailable, false);
    assert.equal(resolution.manufacturerVerified, false);
    assert.equal(resolution.physicalCompatibilityVerified, false);
    assert.equal(resolution.performanceDataClassification, 'component-catalogue-rating');
    assert.ok(resolution.notes.some((note) => /guard/i.test(note)));
  }
  for (const plainId of ['propeller-p9045', 'propeller-p8038-3', 'propeller-p9045-3']) {
    const resolution = api.resolveMotorPropellerProfile(
      configuration(aster450, 4, 'motor-m2216', plainId),
    );
    assert.equal(resolution.guardSupported, false);
    assert.equal(resolution.guardId, undefined);
  }
  for (const vegaId of ['propeller-vega-v240', 'propeller-vega-v280', 'propeller-vega-v300']) {
    const resolution = api.resolveMotorPropellerProfile(
      configuration(vegaFrame, 4, 'motor-m4012', vegaId),
    );
    assert.equal(resolution.guardSupported, false);
  }
});

test('existing catalogue fallback handles unprofiled known combinations without unsupported compatibility claims', () => {
  const fallback = api.resolveMotorPropellerProfile({
    motor: motorById('motor-m2216'),
    propeller: propellerById('propeller-p1045'),
  });
  assert.equal(fallback.resolutionStatus, 'catalogue-fallback');
  assert.equal(fallback.fallbackUsed, true);
  assert.equal(fallback.unknown, true);
  assert.equal(fallback.profile, undefined);
  assert.equal(fallback.catalogueSelectable, true);
  assert.equal(fallback.digitalFrameCompatibility, 'unknown');
  assert.equal(fallback.compatibleWithDigitalFrame, false);
  assert.equal(fallback.digitallyFitted, false);
  assert.equal(fallback.digitalFitStatus, 'not-verified');
  assert.equal(fallback.performanceDataClassification, 'component-catalogue-rating');
  assert.equal(fallback.catalogueRatingAvailable, true);
  assert.equal(fallback.simulationEstimateAvailable, true);
  assert.equal(fallback.legacySimulationFallback, true);
  assert.equal(fallback.performanceDataAvailable, false);
  assert.equal(fallback.manufacturerVerified, false);
  assert.equal(fallback.physicalCompatibilityVerified, false);
  assert.equal(fallback.provenance.sourceType, 'CATALOGUE_DEFAULT');
  assert.equal(fallback.provenance.verificationStatus, 'unverified');
  assert.ok(fallback.notes.some((note) => /not explicitly verified/i.test(note)));

  const fallbackOnAster = api.resolveMotorPropellerProfile({
    frame: aster450,
    rotorCount: 4,
    motor: motorById('motor-m2216'),
    propeller: propellerById('propeller-p1045'),
  });
  assert.equal(fallbackOnAster.resolutionStatus, 'catalogue-fallback');
  assert.equal(fallbackOnAster.catalogueSelectable, false);
  assert.equal(fallbackOnAster.digitalFrameCompatibility, 'incompatible');
  assert.equal(fallbackOnAster.performanceDataClassification, 'component-catalogue-rating');

  const legacyLarge = api.resolveMotorPropellerProfile({
    frame: aster960,
    rotorCount: 4,
    motor: motorById('motor-m5010'),
    propeller: propellerById('propeller-p9045'),
  });
  assert.equal(legacyLarge.resolutionStatus, 'catalogue-fallback');
  assert.equal(legacyLarge.catalogueSelectable, true);
  assert.equal(legacyLarge.digitalFrameCompatibility, 'unknown');
  assert.equal(legacyLarge.digitallyFitted, false);
  assert.equal(legacyLarge.performanceDataAvailable, false);
  assert.equal(legacyLarge.manufacturerVerified, false);
});

test('performance data transparency distinguishes catalogue ratings, estimates and missing data', () => {
  const standard = configuration(vegaFrame, 4, 'motor-m4012', 'propeller-vega-v280');
  const standardSummary = api.getMotorPropellerPerformanceSummary(standard);
  assert.equal(standardSummary.classification, 'component-catalogue-rating');
  assert.equal(standardSummary.dataLabel, 'Catalogue rating');
  assert.equal(standardSummary.resultIndicatorLabel, 'Estimated');
  assert.equal(standardSummary.estimated, true);
  assert.equal(standardSummary.unavailable, false);
  assert.equal(standardSummary.performanceDataAvailable, false);
  assert.equal(standardSummary.manufacturerVerified, false);
  assert.equal(standardSummary.legacySimulationFallback, true);
  assert.deepEqual([...standardSummary.affectedResults], [
    'Total thrust', 'Thrust-to-weight', 'Average current', 'Maximum current',
    'Average power', 'Estimated flight time',
  ]);
  assert.ok(standardSummary.affectedResultKeys.includes('totalThrustKg'));
  assert.ok(standardSummary.affectedResultKeys.includes('estimatedFlightTimeMinutes'));
  assert.match(standardSummary.note, /legacy fallback|legacy simulation fallback/i);
  assert.match(standardSummary.note, /not verified combination performance/i);
  assert.deepEqual(api.resolveMotorPropellerPerformance(standard).classification,
    'component-catalogue-rating');

  const coaxial = { ...standard, motor: coaxialMotor };
  const coaxialSummary = api.getMotorPropellerPerformanceSummary(coaxial);
  assert.equal(coaxialSummary.classification, 'missing');
  assert.equal(coaxialSummary.dataLabel, 'Performance data unavailable');
  assert.equal(coaxialSummary.resultIndicatorLabel, 'Unavailable');
  assert.equal(coaxialSummary.estimated, false);
  assert.equal(coaxialSummary.unavailable, true);
  assert.equal(coaxialSummary.performanceDataAvailable, false);
  assert.equal(coaxialSummary.catalogueRatingAvailable, false);
  assert.equal(coaxialSummary.manufacturerVerified, false);
  assert.match(coaxialSummary.note, /unavailable rather than estimated/i);

  const report = api.inspectMotorPropellerProfiles();
  assert.equal(report.totalProfiles, 30);
  assert.deepEqual(report.byArchitecture, { standard: 27, coaxial: 3 });
  assert.deepEqual(report.byPerformanceClassification, {
    'combination-specific-documented': 0,
    'component-catalogue-rating': 27,
    'simulation-estimate': 0,
    missing: 3,
  });
  assert.equal(report.performanceDataAvailableCount, 0);
  assert.equal(report.missingPerformanceDataCount, 30);
  assert.equal(report.digitallyFittedCount, 30);
  assert.equal(report.verifiedDigitalFitCount, 30);
  assert.equal(report.manufacturerVerifiedCount, 0);
  assert.equal(report.issues.length, 0);
  assert.equal(report.unresolvedPerformanceProfileIds.length, 30);

  const display = api.getDisplayResults(standard);
  assert.equal(display.performanceProvenance.estimated, true);
  assert.equal(display.performanceProvenance.resolution.resolutionStatus, 'resolved');
  assert.equal(api.getDisplayResults(coaxial).performanceProvenance.unavailable, true);
  assert.equal(api.validateMotorPropellerProfiles().length, 0);
});

test('unsupported manufacturer and physical compatibility claims are detected', () => {
  const base = api.motorPropellerProfiles.find((profile) =>
    profile.id === 'motor-m4012:propeller-vega-v280:standard');
  assert.ok(base);

  const claimed = {
    ...base,
    performanceDataAvailable: true,
    performanceDataClassification: 'combination-specific-documented',
    manufacturerVerified: true,
    physicalCompatibilityVerified: true,
    performanceProvenance: {
      ...base.performanceProvenance,
      sourceType: 'MANUFACTURER_DOCUMENTED',
      sourceReference: 'unknown',
    },
  };
  const issues = api.validateMotorPropellerProfile(claimed);
  assert.ok(issues.some((issue) => issue.code === 'unsupported-manufacturer-claim'));
  assert.ok(issues.some((issue) => issue.code === 'unsupported-physical-compatibility-claim'));

  const documented = {
    ...claimed,
    performanceProvenance: {
      ...base.performanceProvenance,
      sourceType: 'MANUFACTURER_DOCUMENTED',
      sourceReference: 'manufacturer datasheet appendix A (synthetic test fixture)',
    },
  };
  assert.equal(api.validateMotorPropellerProfile(documented)
    .some((issue) => issue.code === 'unsupported-manufacturer-claim'), false);
  assert.equal(api.validateMotorPropellerProfile(documented)
    .some((issue) => issue.code === 'unsupported-physical-compatibility-claim'), false);

  const inconsistent = {
    ...base,
    performanceDataAvailable: true,
    performanceDataClassification: 'component-catalogue-rating',
  };
  assert.ok(api.validateMotorPropellerProfile(inconsistent)
    .some((issue) => issue.code === 'inconsistent-performance-classification'));

  const duplicated = {
    ...base,
    catalogueAvailable: false,
  };
  assert.ok(api.validateMotorPropellerProfile(duplicated)
    .some((issue) => issue.code === 'inconsistent-catalogue-availability'));
});

test('specification provenance keeps catalogue ratings, derived compatibility and missing performance separate', () => {
  const standardProfile = api.getMotorPropellerProfile(
    'motor-m4012',
    'propeller-vega-v280',
    'standard',
  );
  const coaxialProfile = api.getMotorPropellerProfile(
    'motor-vega-coaxial-reinforced',
    'propeller-vega-v280',
    'coaxial',
  );
  assert.ok(standardProfile && coaxialProfile);
  assert.equal(standardProfile.provenance.sourceType, 'DERIVED_VALUE');
  assert.equal(standardProfile.provenance.verificationStatus, 'derived');
  assert.match(standardProfile.provenance.sourceReference, /Phase 2\.2 geometry audit/);
  assert.match(standardProfile.provenance.note, /not validated physical compatibility|not manufacturer/i);
  assert.equal(standardProfile.specificationProvenance, standardProfile.provenance);
  assert.equal(standardProfile.performanceProvenance.sourceType, 'CATALOGUE_DEFAULT');
  assert.equal(standardProfile.performanceProvenance.verificationStatus, 'unverified');
  assert.equal(standardProfile.performanceProvenance.unit, 'kgf');
  assert.match(standardProfile.performanceProvenance.note, /component-level|not combination-specific/i);
  assert.equal(standardProfile.manufacturerVerified, false);
  assert.equal(standardProfile.physicalCompatibilityVerified, false);

  assert.equal(coaxialProfile.performanceProvenance.sourceType, 'UNKNOWN');
  assert.equal(coaxialProfile.performanceProvenance.verificationStatus, 'unavailable');
  assert.equal(coaxialProfile.performanceProvenance.unit, 'kgf');
  assert.match(coaxialProfile.performanceProvenance.note, /no validated coaxial|performance data unavailable/i);
  assert.equal(api.getSpecificationMetadataEntries().some((entry) =>
    entry.metadata.sourceType === 'MANUFACTURER_DOCUMENTED'), false);
  assert.equal(api.motorPropellerProfiles.some((profile) =>
    profile.manufacturerVerified || profile.physicalCompatibilityVerified), false);
});

test('profile resolution is non-mutating, deterministic and supports request-local overrides', () => {
  const productionSnapshot = JSON.stringify({
    profiles: api.motorPropellerProfiles,
    motors: api.motors,
    propellers: api.propellers,
    provenance: api.getSpecificationMetadataEntries(),
  });
  const standard = configuration(vegaFrame, 4, 'motor-m4012', 'propeller-vega-v280');
  const before = structuredClone(standard);
  const first = api.resolveMotorPropellerProfile(standard);
  const second = api.resolveMotorPropellerProfile(standard);
  assert.deepEqual(first, second);
  assert.deepEqual(standard, before);
  assert.equal(Object.isFrozen(first), true);
  assert.equal(Object.isFrozen(first.notes), true);
  assert.equal(Object.isFrozen(first.provenance), true);

  // Resolving against a non-matching frame must not mutate production profile data.
  api.resolveMotorPropellerProfile({ ...standard, frame: aster450 });
  const productionVega = api.getMotorPropellerProfile(
    'motor-m4012',
    'propeller-vega-v280',
    'standard',
  );
  assert.equal(productionVega.catalogueSelectable, true);
  assert.equal(productionVega.compatibleWithDigitalFrame, true);
  assert.equal(productionVega.digitallyFitted, true);

  const override = {
    ...productionVega,
    performanceDataAvailable: true,
    performanceDataClassification: 'combination-specific-documented',
    catalogueRatingAvailable: true,
    simulationEstimateAvailable: false,
    legacySimulationFallback: false,
    performanceNote: 'Synthetic documented combination fixture for resolver testing.',
    performanceProvenance: {
      ...productionVega.performanceProvenance,
      sourceType: 'MANUFACTURER_DOCUMENTED',
      sourceReference: 'synthetic fixture specification sheet',
      verificationStatus: 'source-documented',
    },
  };
  const options = { motorPropellerProfiles: [override] };
  const overridden = api.resolveMotorPropellerProfile(standard, options);
  assert.equal(overridden.performanceDataAvailable, true);
  assert.equal(overridden.performanceDataClassification, 'combination-specific-documented');
  assert.equal(overridden.manufacturerVerified, false);
  assert.equal(api.resolveMotorPropellerProfile(standard).performanceDataAvailable, false);
  assert.equal(JSON.stringify({
    profiles: api.motorPropellerProfiles,
    motors: api.motors,
    propellers: api.propellers,
    provenance: api.getSpecificationMetadataEntries(),
  }), productionSnapshot);
});

test('catalogue cards expose motor KV/ratings and propeller guard/motor compatibility labels', () => {
  const vegaConfig = configuration(vegaFrame, 4, 'motor-m4012', 'propeller-vega-v280');
  const categories = api.buildWorkshopCatalogue(vegaConfig, true);
  const motorCategory = categories.find((category) => category.id === 'motor');
  const standardMotorOption = motorCategory.options.find((option) => option.id === 'motor-m4012');
  const motorSpecs = Object.fromEntries(standardMotorOption.specs.map((row) => [row.label, row.value]));
  assert.equal(motorSpecs.KV, '400 KV');
  assert.equal(motorSpecs.Mass, '0.260 kg');
  assert.equal(motorSpecs['Voltage range'], '18.5-33.6 V');
  assert.match(motorSpecs['Average current'], /17 A \(catalogue rating\)/);
  assert.match(motorSpecs['Maximum current'], /48 A \(catalogue rating\)/);
  assert.match(motorSpecs['Catalogue thrust rating'], /3\.20 kgf \(catalogue rating\)/);
  assert.match(motorSpecs['Performance data status'], /Catalogue rating only/i);
  assert.equal(standardMotorOption.specs.some((row) => row.value.includes('manufacturer verified')), false);

  const coaxialOption = motorCategory.options.find((option) =>
    option.id === 'motor-vega-coaxial-reinforced');
  assert.deepEqual(coaxialOption.specs.map((row) => row.label), [
    'Type', 'Visual mounting', 'Propeller arrangement', 'Performance data', 'Calculations',
  ]);
  assert.match(coaxialOption.specs.find((row) => row.label === 'Performance data').value,
    /Performance data unavailable/i);
  assert.equal(/\d+(?:\.\d+)?\s*(?:kg|kgf|A|V|W)\b/.test(
    coaxialOption.specs.map((row) => row.value).join(' '),
  ), false);

  const propellerCategory = categories.find((category) => category.id === 'propeller');
  const vegaPropSpecs = Object.fromEntries(propellerCategory.options
    .find((option) => option.id === 'propeller-vega-v280').specs
    .map((row) => [row.label, row.value]));
  assert.equal(vegaPropSpecs.Diameter, '28" (711.2 mm)');
  assert.equal(vegaPropSpecs.Pitch, '10" (nominal)');
  assert.equal(vegaPropSpecs.Blades, '2');
  assert.equal(vegaPropSpecs.Mass, '0.200 kg (estimate)');
  assert.equal(vegaPropSpecs['Guard availability'], 'Not available');
  assert.match(vegaPropSpecs['Selected motor compatibility'], /M4012 400KV/);
  assert.match(vegaPropSpecs['Selected motor compatibility'], /digital fit verified/i);
  assert.match(vegaPropSpecs['Performance data status'], /Catalogue rating only/i);
  assert.match(vegaPropSpecs.Compatibility, /virtual geometric fit/i);
  assert.match(vegaPropSpecs['Data status'], /estimate|unverified/i);

  const asterConfig = configuration(aster450, 4, 'motor-m2216', 'propeller-p9045');
  const asterCatalogue = api.buildWorkshopCatalogue(asterConfig, true);
  const asterPropellerCategory = asterCatalogue.find((category) => category.id === 'propeller');
  const plainSpecs = Object.fromEntries(asterPropellerCategory.options
    .find((option) => option.id === 'propeller-p9045').specs
    .map((row) => [row.label, row.value]));
  assert.equal(plainSpecs['Guard availability'], 'Available as guarded catalogue variant');
  assert.match(plainSpecs['Selected motor compatibility'], /M2216 880KV/);
  assert.match(plainSpecs['Selected motor compatibility'], /digital fit verified/i);
  const guardedSpecs = Object.fromEntries(asterPropellerCategory.options
    .find((option) => option.id === 'propeller-p9045-guarded').specs
    .map((row) => [row.label, row.value]));
  assert.match(guardedSpecs['Guard availability'], /Included \(9" Compact Circular Guard\)/);

  const noMotorCatalogue = api.buildWorkshopCatalogue({
    mission: 'custom',
    frame: aster450,
    rotorCount: 4,
    electronics: [...required],
    payloadKg: 0,
  }, true);
  const noMotorPropSpecs = Object.fromEntries(noMotorCatalogue
    .find((category) => category.id === 'propeller').options
    .find((option) => option.id === 'propeller-p9045').specs
    .map((row) => [row.label, row.value]));
  assert.match(noMotorPropSpecs['Selected motor compatibility'], /Select a motor/i);
  assert.match(noMotorPropSpecs['Performance data status'], /Motor selection required/i);
});
