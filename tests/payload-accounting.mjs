import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const modules = [
  'configurator/payloadAccounting',
  'configurator/payloadMode',
  'configurator/calculator',
  'configurator/validator',
  'configurator/configurationStatus',
  'configurator/configurationStore',
  'configurator/configuration',
  'configurator/massBreakdown',
  'configurator/frameLayoutProfiles',
  'configurator/frameMass',
  'configurator/agriculturalModules',
  'configurator/componentDependencies',
  'configurator/propulsionArchitecture',
  'data/frames',
  'data/frameLayoutProfiles',
  'data/frameMassProfiles',
  'data/motors',
  'data/propellers',
  'data/propellerGuards',
  'data/escs',
  'data/batteries',
  'data/electronics',
  'data/agriculturalModules',
  'data/specificationProvenance',
  'ui/payloadAccountingView',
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
const camera = byId(api.electronics, 'electronics-camera');
const multispectral = byId(api.electronics, 'electronics-multispectral-camera');
const frame450 = byId(api.frames, 'frame-aster-450');
const vegaFrame = byId(api.frames, 'frame-aster-680');
const tank5 = byId(api.agriculturalModules, 'tank-vega-5l');
const tank10 = byId(api.agriculturalModules, 'tank-vega-10l');
const tank15 = byId(api.agriculturalModules, 'tank-vega-15l');
const TOLERANCE = 1e-9;

function assertClose(actual, expected, tolerance = 1e-9, message) {
  if (typeof tolerance === 'string') {
    message = tolerance;
    tolerance = 1e-9;
  }
  assert.equal(typeof actual, 'number', message);
  assert.ok(Math.abs(actual - expected) < tolerance,
    `${message ?? 'value'}: expected ${expected}, received ${actual}`);
}

function assertNoInvalidNumbers(value, path = 'result', seen = new Set()) {
  if (typeof value === 'number') {
    assert.equal(Number.isFinite(value), true, `${path} must not be NaN/Infinity`);
    return;
  }
  if (!value || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  for (const [key, nested] of Object.entries(value)) {
    assertNoInvalidNumbers(nested, `${path}.${key}`, seen);
  }
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const nested of Object.values(value)) deepFreeze(nested);
  return value;
}

function snapshot(value) {
  return JSON.stringify(value);
}

function makeConfig(overrides = {}) {
  return {
    mission: 'custom',
    frame: frame450,
    rotorCount: 4,
    motor: byId(api.motors, 'motor-m2814'),
    propeller: byId(api.propellers, 'propeller-p9045'),
    esc: byId(api.escs, 'esc-v35'),
    battery: byId(api.batteries, 'battery-b4-4000'),
    electronics: [...required],
    payloadKg: 0,
    ...overrides,
  };
}

const safeAster = (overrides = {}) => makeConfig(overrides);
const safeVega = (overrides = {}) => makeConfig({
  frame: vegaFrame,
  rotorCount: 4,
  motor: byId(api.motors, 'motor-m4012'),
  propeller: byId(api.propellers, 'propeller-vega-v280'),
  esc: byId(api.escs, 'esc-v55'),
  battery: byId(api.batteries, 'battery-b6-10000'),
  electronics: [...required, camera],
  ...overrides,
});

const SYNTHETIC_FRAME_ID = 'frame-synthetic-payload-451';
const SYNTHETIC_FRAME_MASS_KG = 3.94;
const SYNTHETIC_MTOW_KG = 7.5;
const SYNTHETIC_FRAME_LIMIT_KG = 3;

function syntheticFrameRecord() {
  return {
    id: SYNTHETIC_FRAME_ID,
    name: 'Synthetic Payload Frame',
    weightKg: SYNTHETIC_FRAME_MASS_KG,
    allowedRotorCounts: [4],
    maxPayloadKg: SYNTHETIC_FRAME_LIMIT_KG,
    maxTakeoffWeightKg: SYNTHETIC_MTOW_KG,
    maxPropellerDiameterInch: 12,
  };
}

function syntheticProfile({
  frameMassKg = SYNTHETIC_FRAME_MASS_KG,
  maxPayloadKg = SYNTHETIC_FRAME_LIMIT_KG,
  maxTakeoffWeightKg = SYNTHETIC_MTOW_KG,
} = {}) {
  return {
    frameId: SYNTHETIC_FRAME_ID,
    armCount: 4,
    frameMassKg,
    maxPayloadKg,
    maxTakeoffWeightKg,
    maxPropellerDiameterInch: 12,
    specificationSource: 'synthetic payload accounting fixture',
    estimated: false,
  };
}

function syntheticFixture(overrides = {}, profileOptions = {}) {
  const profile = syntheticProfile(profileOptions);
  const options = { profiles: [profile] };
  const frame = {
    ...syntheticFrameRecord(),
    weightKg: profile.frameMassKg,
    maxPayloadKg: profile.maxPayloadKg,
    maxTakeoffWeightKg: profile.maxTakeoffWeightKg,
    maxPropellerDiameterInch: profile.maxPropellerDiameterInch,
  };
  const config = makeConfig({
    frame,
    rotorCount: 4,
    motor: byId(api.motors, 'motor-m2814'),
    propeller: byId(api.propellers, 'propeller-p9045'),
    esc: byId(api.escs, 'esc-v35'),
    battery: byId(api.batteries, 'battery-b6-5000'),
    electronics: [...required],
    agriculturalModule: tank5,
    payloadKg: 0,
    ...overrides,
  });
  return { config, options };
}

function profileOverrideOptions(baseOptions, frameId, armCount, overrides) {
  const baseProfile = api.frameLayoutProfiles.find((profile) =>
    profile.frameId === frameId && profile.armCount === armCount);
  assert.ok(baseProfile);
  return {
    ...baseOptions,
    profiles: [{
      ...baseProfile,
      ...overrides,
    }],
  };
}

test('synthetic fixture: 5.553 kg dry mass, 1.947 kg available payload and 38.94% max tank fill', () => {
  const { config, options } = syntheticFixture();
  const accounting = api.calculatePayloadAccounting(config, options);
  assertClose(accounting.dryMassKg, 5.553, 1e-12);
  assertClose(accounting.knownDryMassSubtotalKg, 5.553, 1e-12);
  assert.equal(accounting.massComplete, true);
  assert.equal(accounting.selectionComplete, true);
  assert.equal(accounting.conceptual, false);
  assertClose(accounting.framePayloadLimitKg, 3);
  assertClose(accounting.maximumTakeoffMassKg, 7.5);
  assertClose(accounting.mtowPayloadBudgetKg, 1.947);
  assertClose(accounting.availablePayloadKg, 1.947);
  assertClose(accounting.maximumFillByMassL, 1.947);
  assertClose(accounting.maximumFillByMassKg, 1.947);
  assertClose(accounting.maximumFillByMassPercent, 38.94, 1e-9);
  assert.equal(accounting.tank.tankId, 'tank-vega-5l');
  assertClose(accounting.tank.tankCapacityL, 5);
  assertClose(accounting.tank.waterKgPerLitre, 1);
  assert.deepEqual(accounting.limitingFactors, ['maximum-takeoff-mass']);
  assert.equal(accounting.overloaded, false);
  assert.equal(accounting.status, 'ok');

  const atOneKg = api.calculatePayloadAccounting({ ...config, payloadKg: 1 }, options);
  assertClose(atOneKg.dryMassKg, 5.553, 1e-12);
  assertClose(atOneKg.availablePayloadKg, 1.947);
  assertClose(atOneKg.remainingPayloadKg, 0.947);
  assertClose(atOneKg.payloadExcessKg, 0);
  assertClose(atOneKg.currentTotalMassKg, 6.553);
  assertClose(atOneKg.mtowMarginKg, 0.947);
  assertClose(atOneKg.currentLiquidVolumeL, 1);
  assertClose(atOneKg.liquidMassKg, 1);
  assertClose(atOneKg.currentFillPercent, 20);
  assertClose(atOneKg.availablePayloadUsagePercent, (1 / 1.947) * 100);
  assertClose(atOneKg.framePayloadUsagePercent, (1 / 3) * 100);
  assertClose(atOneKg.mtowUsagePercent, (6.553 / 7.5) * 100);

  const atTwoKg = api.calculatePayloadAccounting({ ...config, payloadKg: 2 }, options);
  assertClose(atTwoKg.dryMassKg, 5.553, 1e-12);
  assertClose(atTwoKg.availablePayloadKg, 1.947);
  assertClose(atTwoKg.remainingPayloadKg, 0);
  assertClose(atTwoKg.payloadExcessKg, 0.053);
  assertClose(atTwoKg.currentTotalMassKg, 7.553);
  assertClose(atTwoKg.mtowMarginKg, -0.053);
  assertClose(atTwoKg.currentFillPercent, 40);
  assert.equal(atTwoKg.overloaded, true);
  assert.equal(atTwoKg.status, 'overloaded');

  const atBoundary = api.calculatePayloadAccounting({ ...config, payloadKg: 1.947 }, options);
  assertClose(atBoundary.remainingPayloadKg, 0);
  assertClose(atBoundary.payloadExcessKg, 0);
  assertClose(atBoundary.mtowMarginKg, 0);
  assert.equal(atBoundary.overloaded, false);
  assertNoInvalidNumbers(accounting);
  assertNoInvalidNumbers(atOneKg);
  assertNoInvalidNumbers(atTwoKg);
});

test('limiting factors cover frame limit, MTOW, equal limits, tank capacity and multiple factors', () => {
  const aster = api.calculatePayloadAccounting(safeAster());
  assertClose(aster.dryMassKg, 1.463);
  assertClose(aster.framePayloadLimitKg, 1);
  assertClose(aster.mtowPayloadBudgetKg, 1.737);
  assertClose(aster.availablePayloadKg, 1);
  assert.deepEqual(aster.limitingFactors, ['frame-payload-limit']);
  assert.equal(aster.limitingFactorExplanation, 'Limited by frame payload rating.');

  const vega = api.calculatePayloadAccounting(safeVega());
  assertClose(vega.dryMassKg, 5.133);
  assertClose(vega.mtowPayloadBudgetKg, 6.867);
  assertClose(vega.availablePayloadKg, 5);
  assert.deepEqual(vega.limitingFactors, ['frame-payload-limit']);
  assert.equal(vega.limitingFactorExplanation, 'Limited by frame payload rating.');

  const mtowLimitedVega = api.calculatePayloadAccounting(safeVega({
    battery: byId(api.batteries, 'battery-b12-16000'),
  }));
  assertClose(mtowLimitedVega.dryMassKg, 7.683);
  assertClose(mtowLimitedVega.mtowPayloadBudgetKg, 4.317);
  assertClose(mtowLimitedVega.availablePayloadKg, 4.317);
  assert.deepEqual(mtowLimitedVega.limitingFactors, ['maximum-takeoff-mass']);
  assert.equal(mtowLimitedVega.limitingFactorExplanation, 'Limited by maximum takeoff mass.');

  const equalOptions = profileOverrideOptions({}, 'frame-aster-450', 4, {
    maxPayloadKg: 1,
    maxTakeoffWeightKg: 1.463 + 1,
  });
  const equal = api.calculatePayloadAccounting(safeAster(), equalOptions);
  assertClose(equal.dryMassKg, 1.463);
  assertClose(equal.mtowPayloadBudgetKg, 1);
  assertClose(equal.availablePayloadKg, 1);
  assert.deepEqual(equal.limitingFactors, ['frame-payload-limit', 'maximum-takeoff-mass']);
  assert.equal(equal.overloaded, false);

  // Tank capacity binds maximum fill when available payload exceeds the tank mass capacity.
  const tankBound = syntheticFixture({}, {
    maxPayloadKg: 10,
    maxTakeoffWeightKg: 20,
  });
  const tankBoundAccounting = api.calculatePayloadAccounting(tankBound.config, tankBound.options);
  assertClose(tankBoundAccounting.dryMassKg, 5.553);
  assertClose(tankBoundAccounting.availablePayloadKg, 10);
  assertClose(tankBoundAccounting.maximumFillByMassL, 5);
  assertClose(tankBoundAccounting.maximumFillByMassPercent, 100);
  assert.deepEqual(tankBoundAccounting.limitingFactors, ['frame-payload-limit', 'tank-capacity']);

  const tankAndMtow = syntheticFixture({}, {
    maxPayloadKg: 10,
    maxTakeoffWeightKg: 11,
  });
  const tankAndMtowAccounting = api.calculatePayloadAccounting(tankAndMtow.config, tankAndMtow.options);
  assertClose(tankAndMtowAccounting.mtowPayloadBudgetKg, 5.447);
  assertClose(tankAndMtowAccounting.availablePayloadKg, 5.447);
  assertClose(tankAndMtowAccounting.maximumFillByMassL, 5);
  assert.deepEqual(tankAndMtowAccounting.limitingFactors, ['maximum-takeoff-mass', 'tank-capacity']);
  assert.match(tankAndMtowAccounting.explanation, /Limited by maximum takeoff mass\./);
  assert.match(tankAndMtowAccounting.explanation, /Limited by installed tank capacity\./);
});

test('empty, exact-maximum and excess payload preserve signed MTOW margins', () => {
  const base = safeAster();
  const empty = api.calculatePayloadAccounting({ ...base, payloadKg: 0 });
  assertClose(empty.currentPayloadKg, 0);
  assertClose(empty.availablePayloadKg, 1);
  assertClose(empty.remainingPayloadKg, 1);
  assertClose(empty.payloadExcessKg, 0);
  assertClose(empty.currentTotalMassKg, 1.463);
  assertClose(empty.mtowMarginKg, 1.737);
  assert.equal(empty.overloaded, false);

  const exact = api.calculatePayloadAccounting({ ...base, payloadKg: 1 });
  assertClose(exact.remainingPayloadKg, 0);
  assertClose(exact.payloadExcessKg, 0);
  assertClose(exact.mtowMarginKg, 3.2 - 2.463);
  assert.equal(exact.overloaded, false);

  const excess = api.calculatePayloadAccounting({ ...base, payloadKg: 1.5 });
  assertClose(excess.remainingPayloadKg, 0);
  assertClose(excess.payloadExcessKg, 0.5);
  assertClose(excess.mtowMarginKg, 3.2 - (1.463 + 1.5));
  assertClose(excess.framePayloadUsagePercent, 150);
  assertClose(excess.availablePayloadUsagePercent, 150);
  assert.equal(excess.overloaded, true);

  const negativeMargin = api.calculatePayloadAccounting({ ...base, payloadKg: 2 });
  assertClose(negativeMargin.mtowMarginKg, -0.263);
  assertClose(negativeMargin.payloadExcessKg, 1);
  assertClose(negativeMargin.currentTotalMassKg, 3.463);
  assertClose(negativeMargin.mtowUsagePercent, (3.463 / 3.2) * 100);
  assert.ok(negativeMargin.mtowMarginKg < 0);
  assert.equal(negativeMargin.overloaded, true);
  assertNoInvalidNumbers(negativeMargin);
});

test('dry mass already exceeding MTOW and zero available payload produce an overload state', () => {
  const dryOver = syntheticFixture({}, { maxTakeoffWeightKg: 5 });
  const accounting = api.calculatePayloadAccounting(dryOver.config, dryOver.options);
  assertClose(accounting.dryMassKg, 5.553);
  assertClose(accounting.mtowPayloadBudgetKg, -0.553);
  assertClose(accounting.availablePayloadKg, 0);
  assertClose(accounting.remainingPayloadKg, 0);
  assertClose(accounting.payloadExcessKg, 0);
  assertClose(accounting.mtowMarginKg, -0.553);
  assert.equal(accounting.overloaded, true);
  assert.equal(accounting.status, 'overloaded');
  assert.ok(accounting.limitingFactors.includes('dry-mass-exceeds-mtow'));
  assert.ok(accounting.limitingFactors.includes('maximum-takeoff-mass'));
  assert.match(accounting.explanation, /Installed components already exceed MTOW\./);
  assertClose(accounting.availablePayloadUsagePercent, 0);

  const positivePayload = api.calculatePayloadAccounting({ ...dryOver.config, payloadKg: 1 }, dryOver.options);
  assertClose(positivePayload.availablePayloadKg, 0);
  assertClose(positivePayload.remainingPayloadKg, 0);
  assertClose(positivePayload.payloadExcessKg, 1);
  assertClose(positivePayload.mtowMarginKg, -1.553);
  assert.equal(positivePayload.overloaded, true);
  assert.equal(positivePayload.availablePayloadUsagePercent, undefined,
    'zero available payload with positive payload must not produce a non-finite percentage');

  const zeroBudget = syntheticFixture({}, { maxTakeoffWeightKg: 5.553 });
  const zeroAvailable = api.calculatePayloadAccounting({ ...zeroBudget.config, payloadKg: 1 }, zeroBudget.options);
  assertClose(zeroAvailable.availablePayloadKg, 0);
  assertClose(zeroAvailable.payloadExcessKg, 1);
  assertClose(zeroAvailable.mtowMarginKg, -1);
  assert.equal(zeroAvailable.overloaded, true);
  assert.equal(zeroAvailable.availablePayloadUsagePercent, undefined);
  assertNoInvalidNumbers(zeroAvailable);
});

test('agricultural tank replacement preserves capacity, water conversion and mass-limited fill', () => {
  const base = safeVega({
    rotorCount: 6,
    motor: byId(api.motors, 'motor-m3508'),
    propeller: byId(api.propellers, 'propeller-vega-v240'),
    esc: byId(api.escs, 'esc-v40'),
    battery: byId(api.batteries, 'battery-b6-10000'),
    payloadKg: 1,
  });
  const withoutTank = api.calculatePayloadAccounting(base);
  assertClose(withoutTank.dryMassKg, 1.95 + 0.17 * 6 + 0.155 * 6 + 0.04 * 6 + 1.35 + 0.223);
  assertClose(withoutTank.availablePayloadKg, 15);
  assert.deepEqual(withoutTank.limitingFactors, ['frame-payload-limit']);

  const results = {};
  for (const [name, tank] of [['5L', tank5], ['10L', tank10], ['15L', tank15]]) {
    const accounting = api.calculatePayloadAccounting({ ...base, agriculturalModule: tank });
    results[name] = accounting;
    assertClose(accounting.dryMassKg - withoutTank.dryMassKg, tank.emptyMassKg, 1e-9,
      `${name}: empty tank mass counted exactly once`);
    assertClose(accounting.tankCapacityL, tank.capacityL);
    assertClose(accounting.currentLiquidVolumeL, 1);
    assertClose(accounting.liquidMassKg, 1);
    assertClose(accounting.currentFillPercent, (1 / tank.capacityL) * 100);
    assertClose(accounting.maximumFillByMassL,
      Math.min(tank.capacityL, accounting.availablePayloadKg));
    assertClose(accounting.maximumFillByMassL, tank.capacityL,
      `${name}: available payload 15 kg covers the full tank capacity`);
    assertClose(accounting.maximumFillByMassPercent, 100);
    assertClose(accounting.remainingPayloadKg, accounting.availablePayloadKg - 1);
    assert.equal(accounting.tank.waterKgPerLitre, api.WATER_KG_PER_LITRE);
    assert.deepEqual(accounting.limitingFactors, ['frame-payload-limit', 'tank-capacity']);
  }
  assert.equal(results['5L'].availablePayloadKg, 15);
  assert.equal(results['10L'].availablePayloadKg, 15);
  assert.equal(results['15L'].availablePayloadKg, 15);
  assert.equal(results['5L'].maximumFillByMassL, 5);
  assert.equal(results['10L'].maximumFillByMassL, 10);
  assert.equal(results['15L'].maximumFillByMassL, 15);
  assert.ok(results['5L'].currentFillPercent > results['10L'].currentFillPercent);
  assert.ok(results['10L'].currentFillPercent > results['15L'].currentFillPercent);

  // Manual overload beyond tank capacity remains observable and is not hidden by the calculation.
  const overloadedTank = api.calculatePayloadAccounting({
    ...base, agriculturalModule: tank5, payloadKg: 6,
  });
  assertClose(overloadedTank.currentLiquidVolumeL, 6);
  assertClose(overloadedTank.currentFillPercent, 120);
  assert.equal(overloadedTank.overloaded, false,
    '6 kg remains inside the recalibrated 15 kg Hexa mass budget even though it exceeds the 5 L tank');
  assert.ok(overloadedTank.limitingFactors.includes('tank-capacity'));
  const massOverloadedTank = api.calculatePayloadAccounting({
    ...base, agriculturalModule: tank5, payloadKg: 16,
  });
  assertClose(massOverloadedTank.payloadExcessKg, 1);
  assert.equal(massOverloadedTank.overloaded, true);
  assert.ok(massOverloadedTank.limitingFactors.includes('frame-payload-limit'));
  assert.ok(massOverloadedTank.limitingFactors.includes('tank-capacity'));

  // Existing tank availability rules remain unchanged.
  assert.deepEqual(api.getCompatibleAgriculturalModules({
    mission: 'agriculture', frame: vegaFrame, rotorCount: 4,
  }).map((item) => item.id), ['tank-vega-5l']);
  assert.deepEqual(api.getCompatibleAgriculturalModules({
    mission: 'agriculture', frame: vegaFrame, rotorCount: 6,
  }).map((item) => item.id), ['tank-vega-5l', 'tank-vega-10l', 'tank-vega-15l']);
  assert.deepEqual(api.getCompatibleAgriculturalModules({
    mission: 'custom', frame: frame450, rotorCount: 4,
  }), []);
});

test('missing mass data, incomplete configuration, estimated data and coaxial concepts', () => {
  const missingComponent = {
    ...camera,
    id: 'synthetic-missing-mass',
    name: 'Synthetic Missing Sensor',
    weightKg: undefined,
    averagePowerW: 2,
    operatingVoltage: 5,
  };
  const missingConfig = safeAster({ electronics: [...required, missingComponent], payloadKg: 0.5 });
  const missing = api.calculatePayloadAccounting(missingConfig);
  assert.equal(missing.massComplete, false);
  assert.equal(missing.dryMassKg, undefined);
  assertClose(missing.knownDryMassSubtotalKg, 1.463);
  assertClose(missing.knownCurrentMassSubtotalKg, 1.963);
  assert.equal(missing.availablePayloadKg, undefined);
  assert.equal(missing.mtowPayloadBudgetKg, undefined);
  assert.equal(missing.remainingPayloadKg, undefined);
  assert.equal(missing.payloadExcessKg, undefined);
  assert.equal(missing.mtowMarginKg, undefined);
  assert.equal(missing.availablePayloadUsagePercent, undefined);
  assert.equal(missing.mtowUsagePercent, undefined);
  assertClose(missing.framePayloadUsagePercent, 50);
  assert.ok(missing.missingData.includes('Synthetic Missing Sensor'));
  assert.ok(missing.missingMassData.includes('Synthetic Missing Sensor'));
  assert.ok(missing.limitingFactors.includes('missing-mass-data'));
  assert.match(missing.explanation, /component mass data is incomplete\./);
  assert.equal(missing.status, 'unavailable');
  assertNoInvalidNumbers(missing);
  // Unknown mass is not substituted with zero in the dry mass.
  assert.notEqual(missing.dryMassKg, 0);

  const incompleteConfig = safeAster({ motor: undefined, payloadKg: 0.25 });
  const incomplete = api.calculatePayloadAccounting(incompleteConfig);
  assert.equal(incomplete.massComplete, true);
  assert.equal(incomplete.selectionComplete, false);
  assertClose(incomplete.dryMassKg, 0.45 + 0.06 + 0.03 + 0.4 + 0.103);
  assert.equal(incomplete.availablePayloadKg, undefined);
  assert.equal(incomplete.mtowPayloadBudgetKg, undefined);
  assert.equal(incomplete.remainingPayloadKg, undefined);
  assert.equal(incomplete.payloadExcessKg, undefined);
  assert.equal(incomplete.mtowMarginKg, undefined);
  assert.equal(incomplete.mtowUsagePercent, undefined);
  assert.ok(incomplete.missingSelections.includes('motor'));
  assert.ok(incomplete.missingData.includes('Motor'));
  assert.ok(incomplete.limitingFactors.includes('incomplete-configuration'));
  assert.match(incomplete.explanation, /required selections are complete\./);
  assert.equal(incomplete.status, 'unavailable');

  const noFrame = api.calculatePayloadAccounting(makeConfig({ frame: undefined }));
  assert.equal(noFrame.framePayloadLimitKg, undefined);
  assert.equal(noFrame.maximumTakeoffMassKg, undefined);
  assert.equal(noFrame.availablePayloadKg, undefined);
  assert.ok(noFrame.limitingFactors.includes('incomplete-configuration'));
  assertNoInvalidNumbers(noFrame);

  const estimated = api.calculatePayloadAccounting(safeVega({
    electronics: [...required, camera, multispectral],
    agriculturalModule: tank5,
  }));
  assert.equal(estimated.estimated, true);
  assert.ok(estimated.dryMassKg > 0);
  const nonEstimated = api.calculatePayloadAccounting(safeAster());
  assert.equal(nonEstimated.estimated, false);
  assert.equal(api.calculatePayloadAccounting(syntheticFixture().config, syntheticFixture().options).estimated, true);

  const coaxialConfig = safeVega({
    motor: byId(api.motors, 'motor-vega-coaxial-reinforced'),
    propeller: byId(api.propellers, 'propeller-vega-v300'),
    agriculturalModule: tank5,
    payloadKg: 1.5,
  });
  const coaxial = api.calculatePayloadAccounting(coaxialConfig);
  assert.equal(coaxial.conceptual, true);
  assert.equal(coaxial.massComplete, false);
  assertClose(coaxial.framePayloadLimitKg, 5);
  assertClose(coaxial.maximumTakeoffMassKg, 12);
  assertClose(coaxial.tankCapacityL, 5);
  assertClose(coaxial.currentLiquidVolumeL, 1.5);
  assertClose(coaxial.liquidMassKg, 1.5);
  assertClose(coaxial.currentFillPercent, 30);
  assertClose(coaxial.framePayloadUsagePercent, 30);
  assert.equal(coaxial.maximumFillByMassL, undefined);
  assert.equal(coaxial.maximumFillByMassPercent, undefined);
  assert.equal(coaxial.dryMassKg, undefined);
  assert.equal(coaxial.currentTotalMassKg, undefined);
  assert.equal(coaxial.mtowPayloadBudgetKg, undefined);
  assert.equal(coaxial.availablePayloadKg, undefined);
  assert.equal(coaxial.remainingPayloadKg, undefined);
  assert.equal(coaxial.payloadExcessKg, undefined);
  assert.equal(coaxial.mtowMarginKg, undefined);
  assert.equal(coaxial.availablePayloadUsagePercent, undefined);
  assert.equal(coaxial.mtowUsagePercent, undefined);
  assert.ok(coaxial.limitingFactors.includes('conceptual-propulsion'));
  assert.ok(coaxial.limitingFactors.includes('missing-mass-data'));
  assert.match(coaxial.explanation, /Coaxial propulsion is conceptual/);
  assert.equal(coaxial.status, 'unavailable');
  assertNoInvalidNumbers(coaxial);
});

test('component, battery, electronics and arm-count changes update dry mass and available payload', () => {
  const base = safeVega({ payloadKg: 1 });
  const baseline = api.calculatePayloadAccounting(base);
  assertClose(baseline.dryMassKg, 5.133);
  assertClose(baseline.availablePayloadKg, 5);
  assertClose(baseline.remainingPayloadKg, 4);

  const payloadOnly = api.calculatePayloadAccounting({ ...base, payloadKg: 2 });
  assertClose(payloadOnly.dryMassKg, baseline.dryMassKg);
  assertClose(payloadOnly.availablePayloadKg, baseline.availablePayloadKg,
    1e-12, 'available payload is independent of current payload');

  const heavierBattery = api.calculatePayloadAccounting({
    ...base, battery: byId(api.batteries, 'battery-b8-12000'),
  });
  assertClose(heavierBattery.dryMassKg, baseline.dryMassKg + 0.7);
  assertClose(heavierBattery.availablePayloadKg, baseline.availablePayloadKg,
    1e-12, 'available payload remains frame-limited at 5 kg');
  const lighterMotor = api.calculatePayloadAccounting({
    ...base, motor: byId(api.motors, 'motor-m3508'),
  });
  assertClose(lighterMotor.dryMassKg, baseline.dryMassKg - (0.26 - 0.17) * 4);
  assertClose(lighterMotor.availablePayloadKg, 5);
  assert.ok(lighterMotor.limitingFactors.includes('frame-payload-limit'));
  const lighterProp = api.calculatePayloadAccounting({
    ...base, propeller: byId(api.propellers, 'propeller-vega-v240'),
  });
  assertClose(lighterProp.dryMassKg, baseline.dryMassKg - (0.2 - 0.155) * 4);
  assertClose(lighterProp.availablePayloadKg, baseline.availablePayloadKg);
  const lighterEsc = api.calculatePayloadAccounting({
    ...base, esc: byId(api.escs, 'esc-v40'),
  });
  assertClose(lighterEsc.dryMassKg, baseline.dryMassKg - (0.055 - 0.04) * 4);
  assertClose(lighterEsc.availablePayloadKg, baseline.availablePayloadKg);
  const withSensor = api.calculatePayloadAccounting({
    ...base, electronics: [...required, camera, multispectral],
  });
  assertClose(withSensor.dryMassKg, baseline.dryMassKg + 0.05);
  assertClose(withSensor.availablePayloadKg, baseline.availablePayloadKg,
    1e-12, 'frame-limited available payload remains 5 kg');
  assertClose(withSensor.currentPayloadKg, 1, 'component changes preserve current payload');

  const hexa = api.calculatePayloadAccounting({ ...base, rotorCount: 6 });
  assert.ok(hexa.dryMassKg > baseline.dryMassKg);
  assert.equal(hexa.availablePayloadKg, 15);
  assert.deepEqual(hexa.limitingFactors, ['frame-payload-limit']);

  const guardedAster = api.calculatePayloadAccounting(safeAster({
    propeller: byId(api.propellers, 'propeller-p9045-guarded'),
  }));
  const guard = api.resolvePropellerGuard('propguard-compact-9in');
  assertClose(guardedAster.dryMassKg, 1.463 + guard.weightKg * 4);

  const tankAccounting = api.calculatePayloadAccounting({ ...base, agriculturalModule: tank5 });
  assertClose(tankAccounting.dryMassKg, baseline.dryMassKg + tank5.emptyMassKg);
  assertClose(tankAccounting.availablePayloadKg, baseline.availablePayloadKg);
  assert.ok(tankAccounting.limitingFactors.includes('tank-capacity'));
});

test('floating-point boundaries, zero denominators and invalid numeric inputs are safe', () => {
  const { config, options } = syntheticFixture();
  const atAvailable = 1.947;
  const withinTolerance = api.calculatePayloadAccounting({
    ...config, payloadKg: atAvailable + 5e-10,
  }, options);
  assert.equal(withinTolerance.payloadExcessKg, 0);
  assert.equal(withinTolerance.overloaded, false);
  assertClose(withinTolerance.mtowMarginKg, -5e-10, 1e-12);

  const outsideTolerance = api.calculatePayloadAccounting({
    ...config, payloadKg: atAvailable + 2e-9,
  }, options);
  assertClose(outsideTolerance.payloadExcessKg, 2e-9, 1e-12);
  assert.equal(outsideTolerance.overloaded, true);
  assert.ok(outsideTolerance.mtowMarginKg < 0);

  const frameBoundary = api.calculatePayloadAccounting(safeAster({ payloadKg: 1 + 5e-10 }));
  assert.equal(frameBoundary.payloadExcessKg, 0);
  assert.equal(frameBoundary.overloaded, false);
  const frameOver = api.calculatePayloadAccounting(safeAster({ payloadKg: 1 + 2e-9 }));
  assertClose(frameOver.payloadExcessKg, 2e-9, 1e-12);
  assert.equal(frameOver.overloaded, true);

  for (const invalidPayload of [Number.NaN, Number.POSITIVE_INFINITY, -3]) {
    const accounting = api.calculatePayloadAccounting({ ...config, payloadKg: invalidPayload }, options);
    assert.equal(accounting.currentPayloadKg, 0);
    assertClose(accounting.dryMassKg, 5.553, 1e-12);
    assertClose(accounting.availablePayloadKg, 1.947);
    assertNoInvalidNumbers(accounting);
  }

  const zeroFrameLimit = syntheticFixture({}, { maxPayloadKg: 0 });
  const zeroLimitAccounting = api.calculatePayloadAccounting(zeroFrameLimit.config, zeroFrameLimit.options);
  assertClose(zeroLimitAccounting.availablePayloadKg, 0);
  assert.equal(zeroLimitAccounting.framePayloadUsagePercent, undefined);
  assert.equal(zeroLimitAccounting.availablePayloadUsagePercent, 0);
  assert.ok(zeroLimitAccounting.limitingFactors.includes('frame-payload-limit'));
  assertNoInvalidNumbers(zeroLimitAccounting);

  const zeroMtow = syntheticFixture({}, { maxTakeoffWeightKg: 0 });
  const zeroMtowAccounting = api.calculatePayloadAccounting(zeroMtow.config, zeroMtow.options);
  assertClose(zeroMtowAccounting.availablePayloadKg, 0);
  assert.equal(zeroMtowAccounting.mtowUsagePercent, undefined);
  assert.ok(zeroMtowAccounting.limitingFactors.includes('dry-mass-exceeds-mtow'));
  assertNoInvalidNumbers(zeroMtowAccounting);

  const invalidComponent = api.calculatePayloadAccounting(safeAster({
    electronics: [...required, {
      ...camera, id: 'synthetic-invalid-mass', name: 'Synthetic Invalid Mass', weightKg: Number.NaN,
    }],
  }));
  assert.equal(invalidComponent.massComplete, false);
  assert.equal(invalidComponent.dryMassKg, undefined);
  assert.ok(invalidComponent.missingData.includes('Synthetic Invalid Mass'));
  assert.equal(invalidComponent.availablePayloadKg, undefined);
  assertNoInvalidNumbers(invalidComponent);
});

test('payload accounting is pure/non-mutating and formats display values without NaN', () => {
  const { config, options } = syntheticFixture({ payloadKg: 2 });
  const frozenConfig = deepFreeze(structuredClone(config));
  const frozenOptions = deepFreeze(structuredClone(options));
  const before = snapshot(frozenConfig);
  const first = api.calculatePayloadAccounting(frozenConfig, frozenOptions);
  const second = api.calculatePayloadAccounting(frozenConfig, frozenOptions);
  assert.equal(snapshot(frozenConfig), before);
  assert.deepEqual(first, second);
  assertNoInvalidNumbers(first);

  const display = api.buildPayloadAccountingDisplay(first);
  assert.equal(display.mode, 'liquid');
  assert.equal(display.current, '2 L');
  assert.equal(display.availablePayload, '1.947 kg');
  assert.equal(display.remainingPayload, '0 kg (over 0.053 kg)');
  assert.equal(display.payloadExcess, '0.053 kg');
  assert.equal(display.maximumFillByMass, '1.947 L (38.94%)');
  assert.match(display.limitingFactor, /Limited by maximum takeoff mass\./);
  for (const value of Object.values(display)) {
    if (typeof value === 'string') {
      assert.equal(/NaN|Infinity/.test(value), false, `display contains invalid number: ${value}`);
    }
  }

  const missingDisplay = api.buildPayloadAccountingDisplay(api.calculatePayloadAccounting({
    ...safeVega(), electronics: [...required, camera, multispectral],
  }));
  assert.equal(missingDisplay.mode, 'standard');
  assert.equal(/NaN|Infinity/.test(Object.values(missingDisplay).join(' ')), false);
});

test('extended 3240 VEGA matrix preserves validation totals and exposes payload accounting fields', () => {
  const layouts = [
    { frameId: 'frame-aster-680', layout: 'Quad', armCount: 4, tankIds: ['tank-vega-5l'] },
    {
      frameId: 'frame-aster-680', layout: 'Hexa', armCount: 6,
      tankIds: ['tank-vega-5l', 'tank-vega-10l', 'tank-vega-15l'],
    },
  ];
  const fractions = [0, 0.25, 0.5, 0.75, 1];
  const states = { valid: 0, warning: 0, invalid: 0, incomplete: 0 };
  let rows = 0;
  for (const includeMultispectral of [false, true]) {
    const electronics = includeMultispectral
      ? [...required, camera, multispectral]
      : [...required, camera];
    for (const layout of layouts) {
      for (const motorId of ['motor-m3508', 'motor-m4012', 'motor-m5010']) {
        for (const propellerId of ['propeller-vega-v240', 'propeller-vega-v280', 'propeller-vega-v300']) {
          for (const escId of ['esc-v40', 'esc-v55', 'esc-v70']) {
            for (const batteryId of ['battery-b6-10000', 'battery-b8-12000', 'battery-b12-16000']) {
              for (const tankId of layout.tankIds) {
                const tank = byId(api.agriculturalModules, tankId);
                for (const fraction of fractions) {
                  const payloadKg = tank.capacityL * fraction;
                  const config = makeConfig({
                    frame: byId(api.frames, layout.frameId),
                    rotorCount: layout.armCount,
                    motor: byId(api.motors, motorId),
                    propeller: byId(api.propellers, propellerId),
                    esc: byId(api.escs, escId),
                    battery: byId(api.batteries, batteryId),
                    electronics: [...electronics],
                    agriculturalModule: tank,
                    payloadKg,
                  });
                  const status = api.getConfigurationStatus(config).state;
                  states[status]++;
                  const accounting = api.calculatePayloadAccounting(config);
                  assert.equal(accounting.massComplete, true);
                  assert.equal(accounting.selectionComplete, true);
                  assert.equal(accounting.conceptual, false);
                  assert.equal(accounting.estimated, true);
                  assert.ok(typeof accounting.dryMassKg === 'number');
                  assert.ok(typeof accounting.availablePayloadKg === 'number');
                  assert.ok(accounting.limitingFactors.length > 0);
                  assertClose(accounting.currentPayloadKg, payloadKg);
                  assertClose(accounting.liquidMassKg, payloadKg);
                  assertClose(accounting.dryMassKg + payloadKg, api.calculateTotalMass(config), 1e-7);
                  assertClose(accounting.mtowMarginKg, accounting.maximumTakeoffMassKg - api.calculateTotalMass(config), 1e-7);
                  assertClose(accounting.maximumFillByMassL,
                    Math.min(tank.capacityL, accounting.availablePayloadKg / api.WATER_KG_PER_LITRE),
                    1e-9);
                  assertNoInvalidNumbers(accounting);
                  rows++;
                }
              }
            }
          }
        }
      }
    }
  }
  assert.equal(rows, 3240);
  assert.deepEqual(states, { valid: 548, warning: 395, invalid: 2297, incomplete: 0 });
});
