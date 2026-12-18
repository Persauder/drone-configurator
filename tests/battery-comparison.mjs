import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const bundle = await build({
  stdin: {
    contents: [
      'configurator/batteryCompatibility',
      'configurator/escCompatibility',
      'configurator/calculator',
      'configurator/validator',
      'configurator/configurationStatus',
      'configurator/configurationStore',
      'configurator/massBreakdown',
      'data/frames',
      'data/motors',
      'data/propellers',
      'data/escs',
      'data/batteries',
      'data/electronics',
      'data/agriculturalModules',
      'ui/contextualCatalogue',
      'ui/massBreakdownView',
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
const frame = (id) => byId(api.frames, id);
const motor = (id) => byId(api.motors, id);
const propeller = (id) => byId(api.propellers, id);
const esc = (id) => byId(api.escs, id);
const battery = (id) => byId(api.batteries, id);
const required = api.electronics.filter((item) => item.required);
const camera = byId(api.electronics, 'electronics-camera');
const syntheticMissingMassAndPower = {
  ...camera, id: 'electronics-synthetic-unspecified', name: 'Synthetic Unspecified Sensor',
  weightKg: undefined, averagePowerW: undefined,
};
const syntheticMissingMass = {
  ...camera, id: 'electronics-synthetic-unknown-mass', name: 'Synthetic Unknown-Mass Sensor',
  weightKg: undefined,
};
const compactTank = byId(api.agriculturalModules, 'tank-vega-5l');

function config({
  frameId = 'frame-aster-450',
  rotorCount = 4,
  motorId,
  propellerId,
  escId,
  batteryId,
  payloadKg = 0,
  agriculturalModule,
  electronics = [...required],
} = {}) {
  return {
    mission: 'custom',
    frame: frameId ? frame(frameId) : undefined,
    rotorCount,
    motor: motorId ? motor(motorId) : undefined,
    propeller: propellerId ? propeller(propellerId) : undefined,
    esc: escId ? esc(escId) : undefined,
    battery: batteryId ? battery(batteryId) : undefined,
    electronics: [...electronics],
    ...(agriculturalModule ? { agriculturalModule } : {}),
    payloadKg,
  };
}

function assertClose(actual, expected, tolerance = 1e-9) {
  assert.equal(typeof actual, 'number');
  assert.ok(Math.abs(actual - expected) < tolerance,
    `expected ${expected}, received ${actual}`);
}

const safeAster = () => config({
  motorId: 'motor-m2814',
  propellerId: 'propeller-p9045',
  escId: 'esc-v35',
  batteryId: 'battery-b4-4000',
});

const safeVega = (rotorCount = 4) => config({
  frameId: 'frame-aster-680',
  rotorCount,
  motorId: 'motor-m4012',
  propellerId: 'propeller-vega-v280',
  escId: 'esc-v55',
  batteryId: 'battery-b6-10000',
});

test('catalogue energy values, usable energy, capacities and specific energy validate', () => {
  const expected = {
    'battery-b4-4000': { wh: 59.2, mah: 4000, weight: 0.4, config: safeAster() },
    'battery-b4-6000': { wh: 88.8, mah: 6000, weight: 0.58, config: safeAster() },
    'battery-b6-5000': { wh: 111, mah: 5000, weight: 0.72, config: safeAster() },
    'battery-b6-10000': { wh: 222, mah: 10000, weight: 1.35, config: safeVega() },
    'battery-b8-12000': { wh: 355.2, mah: 12000, weight: 2.05, config: safeVega() },
    'battery-b12-16000': { wh: 710.4, mah: 16000, weight: 3.9, config: safeVega() },
  };
  for (const [id, spec] of Object.entries(expected)) {
    const item = battery(id);
    const evaluation = api.evaluateBatteryCompatibility(spec.config, item);
    assertClose(evaluation.batteryEnergyWh, spec.wh);
    assertClose(evaluation.usableBatteryEnergyWh, spec.wh * 0.8);
    assertClose(api.calculateBatteryEnergyWh({ ...spec.config, battery: item }), spec.wh);
    assertClose(evaluation.capacityMah, spec.mah);
    assert.equal(evaluation.capacityAh, item.capacityAh);
    assert.equal(evaluation.nominalVoltage, item.voltage);
    assert.equal(evaluation.voltage, item.voltage);
    assert.equal(evaluation.maxContinuousCurrent, item.maxContinuousCurrent);
    assertClose(evaluation.individualMassKg, spec.weight);
    assertClose(evaluation.batteryMassKg, spec.weight);
    assertClose(evaluation.batteryMassContributionKg, spec.weight);
    assertClose(evaluation.specificEnergyWhPerKg, spec.wh / spec.weight);
    assert.equal(evaluation.quantity, 1);
    assert.equal(api.BATTERY_SUPPORTED_QUANTITY, 1);
    assert.equal(api.calculateUsableBatteryEnergyWh({ ...spec.config, battery: item }),
      evaluation.usableBatteryEnergyWh);
  }
});

test('every Aster 450 battery preserves catalogue info and compatibility state rules', () => {
  const base = safeAster();
  for (const id of ['battery-b4-4000', 'battery-b4-6000', 'battery-b6-5000']) {
    const evaluation = api.evaluateBatteryCompatibility(base, id);
    assert.equal(evaluation.kind, 'battery');
    assert.equal(evaluation.batteryId, id);
    assert.equal(evaluation.state, 'compatible', id);
    assert.equal(evaluation.compatible, true);
    assert.equal(evaluation.label, 'Compatible');
    assert.equal(evaluation.icon, api.ESC_COMPATIBILITY_STATE_ICONS.compatible);
    assert.deepEqual(evaluation.validationCodes, []);
    assert.deepEqual(evaluation.missingConfiguration, []);
    assert.deepEqual(evaluation.missingSpecifications, []);
    assert.equal(evaluation.supportedByFrame, true);
    assert.equal(evaluation.educationalModelOnly, true);
    assert.equal(evaluation.manufacturerCertified, false);
    assert.equal(evaluation.mtowExceeded, false);
    assert.ok(evaluation.batteryMassSharePercent > 0 && evaluation.batteryMassSharePercent < 100);
    assert.equal(evaluation.provenance.sourceType, 'DERIVED_VALUE');
    assert.equal(evaluation.provenance.batteryFields.voltage.sourceType, 'CATALOGUE_DEFAULT');
    assert.match(evaluation.explanation, /Compatible in the educational catalogue model/i);
  }
  const tooHigh = api.evaluateBatteryCompatibility(
    config({ motorId: 'motor-m2216', escId: 'esc-v35', batteryId: 'battery-b6-5000' }),
    'battery-b6-5000',
  );
  assert.equal(tooHigh.state, 'incompatible');
  assert.deepEqual(tooHigh.validationCodes, ['battery-voltage-too-high']);
  assert.match(tooHigh.explanation, /Battery voltage is too high/i);

  const tooLowCurrent = api.evaluateBatteryCompatibility(
    config({ motorId: 'motor-m3110', escId: 'esc-v35', batteryId: 'battery-b4-4000' }),
    'battery-b4-4000',
  );
  assert.equal(tooLowCurrent.state, 'incompatible');
  assert.deepEqual(tooLowCurrent.validationCodes, ['battery-continuous-current-too-low']);
});

test('every VEGA battery preserves energy specs while compatibility remains rule-driven', () => {
  const base = safeVega(4);
  for (const id of ['battery-b6-10000', 'battery-b8-12000', 'battery-b12-16000']) {
    const item = battery(id);
    const evaluation = api.evaluateBatteryCompatibility(base, item);
    assert.equal(evaluation.kind, 'battery');
    assertClose(evaluation.batteryEnergyWh, item.voltage * item.capacityAh);
    assertClose(evaluation.usableBatteryEnergyWh, item.voltage * item.capacityAh * 0.8);
    assertClose(evaluation.batteryMassContributionKg, item.weightKg);
    assertClose(evaluation.specificEnergyWhPerKg, item.voltage * item.capacityAh / item.weightKg);
    assert.equal(evaluation.supportedByFrame, true);
    assert.equal(evaluation.provenance.batteryFields.weightKg.unit, 'kg');
  }
  assert.equal(api.evaluateBatteryCompatibility(base, 'battery-b6-10000').state, 'compatible');
  assert.equal(api.evaluateBatteryCompatibility(base, 'battery-b8-12000').state, 'compatible');
  const b12 = api.evaluateBatteryCompatibility(base, 'battery-b12-16000');
  assert.equal(b12.state, 'incompatible');
  assert.deepEqual(b12.validationCodes, ['battery-voltage-too-high']);
  assertClose(b12.batteryEnergyWh, 710.4);
  assert.equal(api.batteries.some((item) => item.id === 'battery-b12-16000'), true);
});

test('missing motor, ESC, arm layout, battery and invalid specifications produce explicit statuses', () => {
  const missingMotor = api.evaluateBatteryCompatibility({
    ...safeAster(),
    motor: undefined,
  }, 'battery-b4-4000');
  assert.equal(missingMotor.state, 'incomplete');
  assert.ok(missingMotor.missingConfiguration.includes('motor'));
  assert.deepEqual(missingMotor.validationCodes, []);

  const missingEsc = api.evaluateBatteryCompatibility({
    ...safeAster(),
    esc: undefined,
  }, 'battery-b4-4000');
  assert.equal(missingEsc.state, 'incomplete');
  assert.ok(missingEsc.missingConfiguration.includes('esc'));

  const missingArmLayout = api.evaluateBatteryCompatibility({
    ...safeVega(),
    rotorCount: undefined,
  }, 'battery-b6-10000');
  assert.equal(missingArmLayout.state, 'incomplete');
  assert.ok(missingArmLayout.missingConfiguration.includes('armLayout'));
  assert.equal(missingArmLayout.totalMassKg, undefined);
  assert.equal(missingArmLayout.batteryMassSharePercent, undefined);
  assert.equal(missingArmLayout.massAccountingComplete, false);

  const missingBattery = api.evaluateBatteryCompatibility(safeAster(), undefined);
  assert.equal(missingBattery.state, 'incomplete');
  assert.deepEqual(missingBattery.missingConfiguration, ['battery']);
  assert.equal(missingBattery.batteryEnergyWh, undefined);
  assert.equal(missingBattery.individualMassKg, undefined);
  assert.equal(missingBattery.batteryMassSharePercent, undefined);

  const unknownBattery = api.evaluateBatteryCompatibility(safeAster(), 'battery-unknown');
  assert.equal(unknownBattery.state, 'incomplete');
  assert.ok(unknownBattery.missingConfiguration.includes('battery'));

  // A first battery can be previewed before any battery is installed.
  const firstSelection = api.evaluateBatteryCompatibility({
    ...safeAster(),
    battery: undefined,
  }, 'battery-b4-4000');
  assert.equal(firstSelection.state, 'compatible');
  assert.equal(firstSelection.comparison, undefined);

  const invalid = api.evaluateBatteryCompatibility(safeAster(), {
    ...battery('battery-b4-4000'),
    voltage: Number.NaN,
    capacityAh: -1,
    weightKg: 0,
    maxContinuousCurrent: Number.POSITIVE_INFINITY,
  });
  assert.equal(invalid.state, 'unverified');
  assert.ok(invalid.missingSpecifications.includes('battery.voltage'));
  assert.ok(invalid.missingSpecifications.includes('battery.capacityAh'));
  assert.ok(invalid.missingSpecifications.includes('battery.weightKg'));
  assert.ok(invalid.missingSpecifications.includes('battery.maxContinuousCurrent'));
  assert.equal(invalid.batteryEnergyWh, undefined);
  assert.equal(invalid.usableBatteryEnergyWh, undefined);
  assert.equal(invalid.individualMassKg, undefined);
  assert.equal(invalid.specificEnergyWhPerKg, undefined);
  assert.equal(invalid.batteryMassSharePercent, undefined);
  assert.deepEqual(invalid.validationCodes, []);

  const missingCurrentRating = api.evaluateBatteryCompatibility(safeAster(), {
    ...battery('battery-b4-4000'),
    maxContinuousCurrent: undefined,
  });
  assert.equal(missingCurrentRating.state, 'unverified');
  assert.ok(missingCurrentRating.missingSpecifications.includes('battery.maxContinuousCurrent'));
  assertClose(missingCurrentRating.batteryEnergyWh, 59.2);
});

test('unknown electronics mass and power preserve battery energy but suppress dependent estimates', () => {
  const installed = config({
    frameId: 'frame-aster-680',
    motorId: 'motor-m4012',
    propellerId: 'propeller-vega-v280',
    escId: 'esc-v55',
    batteryId: 'battery-b6-10000',
    electronics: [...required, syntheticMissingMassAndPower, camera],
  });
  const evaluation = api.evaluateBatteryCompatibility(installed, 'battery-b6-10000');
  assert.equal(evaluation.state, 'unverified');
  assertClose(evaluation.batteryEnergyWh, 222);
  assertClose(evaluation.usableBatteryEnergyWh, 177.6);
  assertClose(evaluation.individualMassKg, 1.35);
  assertClose(evaluation.batteryMassContributionKg, 1.35);
  assertClose(evaluation.specificEnergyWhPerKg, 222 / 1.35);
  assert.equal(evaluation.batteryMassSharePercent, undefined);
  assert.equal(evaluation.massAccountingComplete, false);
  assert.ok(evaluation.missingSpecifications.some((field) =>
    field.includes('electronics-synthetic-unspecified') && field.endsWith('.weightKg')));
  assert.ok(evaluation.missingSpecifications.some((field) =>
    field.includes('electronics-synthetic-unspecified') && field.endsWith('.averagePowerW')));
  assert.equal(api.calculateEstimatedFlightTimeMinutes(installed), undefined);

  const candidate = api.evaluateBatteryCompatibility(installed, 'battery-b8-12000');
  assert.equal(candidate.state, 'unverified');
  assert.ok(candidate.comparison);
  assertClose(candidate.comparison.batteryMassChangeKg, 0.7);
  assertClose(candidate.comparison.totalEnergyChangeWh, 133.2);
  assertClose(candidate.comparison.usableEnergyChangeWh, 106.56);
  assert.equal(candidate.comparison.totalDroneMassChangeKg, undefined);
  assert.equal(candidate.comparison.remainingMtowMarginChangeKg, undefined);
  assert.equal(candidate.comparison.estimatedHoverTimeChangeMinutes, undefined);
  assert.equal(candidate.comparison.estimatedHoverTimeAvailable, false);

  // Power-only unknown keeps mass share available but suppresses current/flight-time estimates.
  const powerUnknown = config({
    frameId: 'frame-aster-450',
    motorId: 'motor-m2216',
    propellerId: 'propeller-p9045',
    escId: 'esc-v25',
    batteryId: 'battery-b4-4000',
    electronics: [
      ...required,
      { ...camera, id: 'electric-camera-no-power', name: 'Powerless Camera', weightKg: 0.05, averagePowerW: undefined },
    ],
  });
  const powerEvaluation = api.evaluateBatteryCompatibility(powerUnknown, 'battery-b4-4000');
  assert.equal(powerEvaluation.state, 'unverified');
  assertClose(powerEvaluation.batteryEnergyWh, 59.2);
  assert.ok(powerEvaluation.batteryMassSharePercent > 0);
  assert.ok(powerEvaluation.missingSpecifications.some((field) => field.endsWith('.averagePowerW')));
  assert.equal(api.calculateEstimatedFlightTimeMinutes(powerUnknown), undefined);
});

test('conceptual coaxial configurations keep energy/mass but mark compatibility unverified', () => {
  for (const rotorCount of [4, 6]) {
    const installed = config({
      frameId: 'frame-aster-680',
      rotorCount,
      motorId: 'motor-vega-coaxial-reinforced',
      propellerId: 'propeller-vega-v280',
      escId: 'esc-v40',
      batteryId: 'battery-b6-10000',
    });
    const evaluation = api.evaluateBatteryCompatibility(installed, 'battery-b6-10000');
    assert.equal(evaluation.state, 'unverified');
    assert.equal(evaluation.conceptual, true);
    assertClose(evaluation.batteryEnergyWh, 222);
    assertClose(evaluation.usableBatteryEnergyWh, 177.6);
    assertClose(evaluation.individualMassKg, 1.35);
    assertClose(evaluation.batteryMassContributionKg, 1.35);
    assertClose(evaluation.specificEnergyWhPerKg, 222 / 1.35);
    assert.equal(evaluation.batteryMassSharePercent, undefined);
    assert.equal(evaluation.massAccountingComplete, false);
    assert.deepEqual(evaluation.validationCodes, []);
    assert.ok(evaluation.missingSpecifications.includes('motor.maxCurrent'));
    assert.match(evaluation.explanation, /Conceptual coaxial configuration/i);

    const candidate = api.evaluateBatteryCompatibility(installed, 'battery-b8-12000');
    assert.equal(candidate.state, 'unverified');
    assert.ok(candidate.comparison);
    assertClose(candidate.comparison.batteryMassChangeKg, 0.7);
    assertClose(candidate.comparison.totalEnergyChangeWh, 133.2);
    assertClose(candidate.comparison.usableEnergyChangeWh, 106.56);
    assert.equal(candidate.comparison.totalDroneMassChangeKg, undefined);
    assert.equal(candidate.comparison.remainingMtowMarginChangeKg, undefined);
    assert.equal(candidate.comparison.estimatedHoverTimeChangeMinutes, undefined);
    assert.equal(candidate.comparison.estimatedHoverTimeAvailable, false);
  }
});

test('battery comparison shows signed deltas, meaningful tones and respects installed/unavailable rules', () => {
  const installed = safeAster();
  const up = api.evaluateBatteryCompatibility(installed, 'battery-b6-5000');
  assert.ok(up.comparison);
  assert.equal(up.comparison.installedBatteryId, 'battery-b4-4000');
  assert.equal(up.comparison.candidateBatteryId, 'battery-b6-5000');
  assertClose(up.comparison.batteryMassChangeKg, 0.32);
  assertClose(up.comparison.totalEnergyChangeWh, 51.8);
  assertClose(up.comparison.usableEnergyChangeWh, 41.44);
  assertClose(up.comparison.totalDroneMassChangeKg, 0.32);
  assertClose(up.comparison.remainingMtowMarginChangeKg, -0.32);
  assert.equal(up.comparison.estimatedHoverTimeAvailable, true);
  assertClose(up.comparison.estimatedFlightTimeChangeMinutes,
    up.comparison.estimatedHoverTimeChangeMinutes);
  const byKey = Object.fromEntries(up.comparison.deltas.map((delta) => [delta.key, delta]));
  assert.equal(byKey.batteryMassChangeKg.tone, 'negative');
  assert.equal(byKey.batteryMassChangeKg.formatted, '+0.320 kg');
  assert.equal(byKey.totalEnergyChangeWh.tone, 'positive');
  assert.equal(byKey.totalEnergyChangeWh.formatted, '+51.8 Wh');
  assert.equal(byKey.usableEnergyChangeWh.tone, 'positive');
  assert.equal(byKey.totalDroneMassChangeKg.tone, 'negative');
  assert.equal(byKey.remainingMtowMarginChangeKg.tone, 'negative');
  assert.equal(byKey.remainingMtowMarginChangeKg.formatted, '-0.320 kg');
  assert.equal(byKey.batteryMassChangeKg.direction, 'increase');
  assert.equal(byKey.remainingMtowMarginChangeKg.direction, 'decrease');

  const installedB6 = { ...installed, battery: battery('battery-b6-5000') };
  const down = api.evaluateBatteryCompatibility(installedB6, 'battery-b4-6000');
  assert.ok(down.comparison);
  assertClose(down.comparison.batteryMassChangeKg, -0.14);
  assertClose(down.comparison.totalEnergyChangeWh, -22.2);
  assertClose(down.comparison.usableEnergyChangeWh, -17.76);
  const downByKey = Object.fromEntries(down.comparison.deltas.map((delta) => [delta.key, delta]));
  assert.equal(downByKey.batteryMassChangeKg.tone, 'positive');
  assert.equal(downByKey.batteryMassChangeKg.formatted, '-0.140 kg');
  assert.equal(downByKey.totalEnergyChangeWh.tone, 'negative');
  assert.equal(downByKey.totalDroneMassChangeKg.tone, 'positive');
  assert.equal(downByKey.remainingMtowMarginChangeKg.tone, 'positive');

  // No comparison for the installed battery itself or before any battery exists.
  const same = api.evaluateBatteryCompatibility(installed, 'battery-b4-4000');
  assert.equal(same.comparison, undefined);
  assert.equal(api.compareBatteryCandidate(installed, 'battery-b4-4000'), undefined);
  assert.equal(api.compareBatteryCandidate({ ...installed, battery: undefined }, 'battery-b4-4000'), undefined);

  // Invalid configuration hides flight-time comparison while keeping available energy/mass deltas.
  const invalidInstalled = config({
    frameId: 'frame-aster-680',
    motorId: 'motor-m3508',
    propellerId: 'propeller-vega-v280',
    escId: 'esc-v40',
    batteryId: 'battery-b6-10000',
    payloadKg: 9,
    agriculturalModule: compactTank,
  });
  const invalidComparison = api.evaluateBatteryCompatibility(invalidInstalled, 'battery-b8-12000');
  assert.ok(invalidComparison.comparison);
  assertClose(invalidComparison.comparison.totalEnergyChangeWh, 133.2);
  assertClose(invalidComparison.comparison.batteryMassChangeKg, 0.7);
  assert.equal(invalidComparison.comparison.estimatedHoverTimeChangeMinutes, undefined);
  assert.equal(invalidComparison.comparison.estimatedHoverTimeAvailable, false);
  assert.equal(api.getConfigurationStatus(invalidInstalled).state, 'invalid');
});

test('electrical compatibility is distinct from MTOW and unrelated payload/tank errors', () => {
  const mtowConfig = config({
    frameId: 'frame-aster-680',
    rotorCount: 6,
    motorId: 'motor-m5010',
    propellerId: 'propeller-vega-v300',
    escId: 'esc-v70',
    batteryId: 'battery-b12-16000',
    electronics: [...required, camera],
    payloadKg: 14,
  });
  const evaluation = api.evaluateBatteryCompatibility(mtowConfig, 'battery-b12-16000');
  assert.equal(evaluation.state, 'compatible');
  assert.deepEqual(evaluation.validationCodes, []);
  assert.equal(evaluation.mtowExceeded, true);
  assert.ok(evaluation.frameMassLimitations.some((message) => message.code === 'frame-mtow-exceeded'));
  assert.match(evaluation.explanation, /Separate frame mass finding/i);
  const status = api.getConfigurationStatus(mtowConfig);
  assert.equal(status.state, 'invalid');
  assert.ok(status.messages.some((message) => message.code === 'frame-mtow-exceeded'));

  const unrelatedErrors = config({
    frameId: 'frame-aster-680',
    motorId: 'motor-m3508',
    propellerId: 'propeller-vega-v280',
    escId: 'esc-v40',
    batteryId: 'battery-b6-10000',
    payloadKg: 9,
    agriculturalModule: compactTank,
  });
  const unrelated = api.evaluateBatteryCompatibility(unrelatedErrors, 'battery-b6-10000');
  assert.equal(unrelated.state, 'compatible');
  assert.deepEqual(unrelated.validationCodes, []);
  assert.equal(unrelated.mtowExceeded, true);
  const unrelatedStatus = api.getConfigurationStatus(unrelatedErrors);
  assert.ok(unrelatedStatus.messages.some((message) => message.code === 'frame-payload-exceeded'));
  assert.ok(unrelatedStatus.messages.some((message) => message.code === 'tank-capacity-exceeded'));

  // An existing ESC-only error is not attributed to the candidate battery.
  const escErrorConfig = config({
    frameId: 'frame-aster-450',
    motorId: 'motor-m3110',
    propellerId: 'propeller-p9045',
    escId: 'esc-v25',
    batteryId: 'battery-b4-6000',
  });
  const batteryPreview = api.evaluateBatteryCompatibility(escErrorConfig, 'battery-b4-6000');
  assert.equal(batteryPreview.state, 'compatible');
  assert.deepEqual(batteryPreview.validationCodes, []);
  const escPreview = api.evaluateEscCompatibility(escErrorConfig, 'esc-v25');
  assert.equal(escPreview.kind, 'esc');
  assert.equal(escPreview.state, 'incompatible');
  assert.deepEqual(escPreview.validationCodes, ['esc-continuous-current-too-low']);
  assert.equal(api.getConfigurationStatus(escErrorConfig).messages
    .some((message) => message.code === 'esc-continuous-current-too-low'), true);
});

test('battery evaluation and catalogue refresh are non-mutating and never install candidates', () => {
  const configuration = config({
    frameId: 'frame-aster-680',
    motorId: 'motor-m4012',
    propellerId: 'propeller-vega-v280',
    escId: 'esc-v55',
    batteryId: 'battery-b6-10000',
    agriculturalModule: compactTank,
  });
  configuration.payloadKg = 1.5;
  configuration.savedPayloadKg = 1.5;
  configuration.mission = 'agriculture';
  const before = structuredClone(configuration);
  const store = api.createConfigurationStore(configuration, {
    missionSelected: true,
    confirm: () => true,
  });
  let mutations = 0;
  store.subscribe(() => { mutations += 1; });
  const beforeStore = structuredClone(store.configuration);

  const evaluation = api.evaluateBatteryCompatibility(configuration, 'battery-b8-12000');
  assert.equal(evaluation.state, 'compatible');
  assert.equal(Object.isFrozen(evaluation), true);
  assert.equal(Object.isFrozen(evaluation.validationMessages), true);
  assert.equal(Object.isFrozen(evaluation.missingConfiguration), true);
  assert.equal(Object.isFrozen(evaluation.missingSpecifications), true);
  assert.ok(evaluation.comparison);
  const comparison = api.compareBatteryCandidate(configuration, 'battery-b8-12000');
  assert.ok(comparison);
  const categories = api.buildWorkshopCatalogue(configuration, true);
  const batteryCategory = categories.find((category) => category.id === 'battery');
  assert.ok(batteryCategory);
  assert.deepEqual(configuration, before);
  assert.deepEqual(store.configuration, beforeStore);
  assert.equal(mutations, 0, 'battery preview evaluation has no store or animation side effects');
  assert.equal(store.configuration.battery.id, 'battery-b6-10000');
  assert.equal(store.configuration.esc.id, 'esc-v55');
  assert.equal(store.configuration.agriculturalModule.id, 'tank-vega-5l');
  assert.equal(store.configuration.payloadKg, 1.5);
  assert.equal(store.configuration.mission, 'agriculture');
});

test('battery catalogue cards expose energy/specs/comparison and mass breakdown shows installed battery info', () => {
  const configuration = safeAster();
  const category = api.buildWorkshopCatalogue(configuration, true)
    .find((candidate) => candidate.id === 'battery');
  assert.deepEqual(category.options.map((option) => option.id), [
    'battery-b4-4000', 'battery-b4-6000', 'battery-b6-5000',
  ]);
  const installedOption = category.options.find((option) => option.id === 'battery-b4-4000');
  assert.equal(installedOption.quantity, '1 pack');
  assert.equal(installedOption.compatibilityPreview.kind, 'battery');
  assert.equal(installedOption.compatibilityPreview.state, 'compatible');
  assert.equal(installedOption.batteryComparison, undefined);
  const installedSpecs = Object.fromEntries(installedOption.specs.map((row) => [row.label, row.value]));
  assert.equal(installedSpecs['Nominal voltage'], '14.8 V');
  assert.equal(installedSpecs.Capacity, '4 Ah');
  assert.equal(installedSpecs['Capacity (mAh)'], '4000 mAh');
  assert.equal(installedSpecs['Total energy'], '59.2 Wh');
  assert.equal(installedSpecs['Usable energy'], '47.4 Wh');
  assert.equal(installedSpecs['Individual mass'], '0.400 kg');
  assert.equal(installedSpecs['Specific energy'], '148.0 Wh/kg');
  assert.equal(installedSpecs['Catalogue continuous current rating'], '110 A');
  assert.equal(installedSpecs['Battery mass contribution'], '0.400 kg');
  assert.match(installedSpecs['Battery mass share'], /^\d+\.\d%$/);
  assert.equal(installedSpecs.Compatibility, 'Compatible');
  assert.match(installedSpecs['Compatibility note'], /educational catalogue model/i);

  const alternative = category.options.find((option) => option.id === 'battery-b6-5000');
  assert.ok(alternative.batteryComparison);
  assert.equal(alternative.batteryComparison, alternative.compatibilityPreview.comparison);
  assert.ok(alternative.batteryComparison.deltas.some((delta) =>
    delta.key === 'totalEnergyChangeWh' && delta.tone === 'positive'));
  assert.ok(alternative.batteryComparison.deltas.some((delta) =>
    delta.key === 'batteryMassChangeKg' && delta.tone === 'negative'));

  const beforeSelection = api.buildWorkshopCatalogue({
    ...safeAster(),
    battery: undefined,
  }, true).find((candidate) => candidate.id === 'battery');
  assert.equal(beforeSelection.options.every((option) => option.batteryComparison === undefined), true);

  const view = api.buildMassBreakdownViewModel(configuration);
  assert.ok(view.batteryInfo);
  assert.equal(view.batteryInfo.batteryId, 'battery-b4-4000');
  assertClose(view.batteryInfo.batteryEnergyWh, 59.2);
  assertClose(view.batteryInfo.usableBatteryEnergyWh, 47.36);
  assertClose(view.batteryInfo.batteryMassContributionKg, 0.4);
  assert.ok(view.batteryInfo.batteryMassSharePercent > 0);
  const infoRows = Object.fromEntries(view.batteryInfo.rows.map((row) => [row.label, row]));
  assert.equal(infoRows['Battery energy'].valueText, '59.2 Wh');
  assert.equal(infoRows['Usable battery energy'].valueText, '47.4 Wh');
  assert.equal(infoRows['Battery mass contribution'].valueText, '0.400 kg');
  assert.match(infoRows['Battery mass share'].valueText, /^\d+\.\d%$/);

  const unknownMassConfig = {
    ...configuration,
    electronics: [...required, syntheticMissingMass],
  };
  const unknownView = api.buildMassBreakdownViewModel(unknownMassConfig);
  assert.equal(unknownView.batteryInfo.rows.find((row) => row.label === 'Battery mass share').valueText,
    'Unavailable');
  assertClose(unknownView.batteryInfo.batteryEnergyWh, 59.2);
  assert.equal(api.getDisplayResults(configuration).performanceProvenance.estimated, true);
});
