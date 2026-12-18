import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const bundle = await build({
  stdin: {
    contents: [
      'configurator/massBreakdown',
      'configurator/frameMass',
      'configurator/frameLayoutProfiles',
      'configurator/calculator',
      'configurator/validator',
      'configurator/configurationStatus',
      'configurator/configurationStore',
      'configurator/propulsionArchitecture',
      'configurator/specificationProvenance',
      'data/frames',
      'data/frameMassProfiles',
      'data/frameLayoutProfiles',
      'data/motors',
      'data/propellers',
      'data/propellerGuards',
      'data/escs',
      'data/batteries',
      'data/electronics',
      'data/agriculturalModules',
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
const vegaFrame = byId(api.frames, 'frame-aster-680');
const aster450 = byId(api.frames, 'frame-aster-450');
const required = api.electronics.filter((item) => item.required);
const camera = byId(api.electronics, 'electronics-camera');
const multispectral = byId(api.electronics, 'electronics-multispectral-camera');
const syntheticUnknownMass = {
  ...camera, id: 'electronics-synthetic-unknown-mass', name: 'Synthetic Unknown-Mass Sensor',
  weightKg: undefined,
};
const compactTank = byId(api.agriculturalModules, 'tank-vega-5l');
const standardTank = byId(api.agriculturalModules, 'tank-vega-10l');


function assertClose(actual, expected, message) {
  assert.equal(typeof actual, 'number', message);
  assert.ok(Math.abs(actual - expected) < 1e-9,
    `${message ?? 'value'}: expected ${expected}, received ${actual}`);
}

function completeVega(arms, overrides = {}) {
  return {
    mission: 'custom',
    frame: vegaFrame,
    rotorCount: arms,
    motor: byId(api.motors, arms === 4 ? 'motor-m4012' : 'motor-m5010'),
    propeller: byId(api.propellers, arms === 4 ? 'propeller-vega-v300' : 'propeller-vega-v280'),
    esc: byId(api.escs, arms === 4 ? 'esc-v55' : 'esc-v70'),
    battery: byId(api.batteries, 'battery-b8-12000'),
    electronics: [...required, camera],
    payloadKg: 0,
    ...overrides,
  };
}

function completeAster450(overrides = {}) {
  return {
    mission: 'custom',
    frame: aster450,
    rotorCount: 4,
    motor: byId(api.motors, 'motor-m2216'),
    propeller: byId(api.propellers, 'propeller-p9045'),
    esc: byId(api.escs, 'esc-v25'),
    battery: byId(api.batteries, 'battery-b4-4000'),
    electronics: [...required],
    payloadKg: 0,
    ...overrides,
  };
}

function makeStore() {
  const configuration = {
    mission: 'custom',
    electronics: [...required],
    payloadKg: 0,
  };
  const store = api.createConfigurationStore(configuration, {
    missionSelected: true,
    confirm: () => true,
  });
  return { store, configuration };
}

test('mass breakdown exposes every category and the frame structure component rows', () => {
  const breakdown = api.calculateMassBreakdown(completeVega(6));
  assert.deepEqual(breakdown.categories.map((category) => category.id), [
    'frameStructure',
    'motors',
    'propellers',
    'guards',
    'esc',
    'battery',
    'electronics',
    'agriculturalModule',
    'liquidPayload',
  ]);
  assert.deepEqual(breakdown.categories.map((category) => category.label), [
    'Frame structure',
    'Motors',
    'Propellers',
    'Guards',
    'ESC',
    'Battery',
    'Electronics',
    'Agricultural module',
    'Liquid / Payload',
  ]);

  const frame = api.getMassBreakdownCategory(breakdown, 'frameStructure');
  assert.equal(frame.selected, true);
  assert.equal(frame.complete, true);
  assert.equal(frame.estimated, true);
  assert.equal(frame.status, 'estimated');
  assert.equal(frame.totalMassKg, 1.95);
  assert.equal(frame.knownSubtotalKg, 1.95);
  assert.deepEqual(frame.items.map((item) => item.name), [
    'Central chassis',
    'Internal electronics tray',
    'Landing supports',
    'Payload cradle',
    'Upper shell',
    'Arms',
    'Motor mounting structures',
  ]);
  assert.deepEqual(frame.items.map((item) => item.quantity), [1, 1, 1, 1, 1, 6, 6]);
  assert.equal(frame.items.every((item) =>
    item.includedInTotal === true
    && item.status === 'estimated'
    && item.estimated === true
    && item.provenance?.sourceType === 'PROJECT_ESTIMATE'
    && item.inclusionReason.length > 0), true);
  assert.deepEqual(api.getMassBreakdownCategory(breakdown, 'guards').status, 'not-selected');
  assert.deepEqual(api.getMassBreakdownCategory(breakdown, 'agriculturalModule').status, 'not-selected');
});

test('breakdown sum equals calculator total for complete configurations and guarded/tank options', () => {
  const configs = [
    completeVega(4),
    completeVega(6),
    completeVega(4, { agriculturalModule: compactTank, payloadKg: 2.5 }),
    completeVega(6, { agriculturalModule: standardTank, payloadKg: 4 }),
    completeAster450(),
    completeAster450({
      propeller: byId(api.propellers, 'propeller-p9045-guarded'),
    }),
  ];
  for (const config of configs) {
    const breakdown = api.calculateMassBreakdown(config);
    const calculatorTotal = api.calculateTotalMass(config);
    assert.equal(typeof calculatorTotal, 'number');
    assert.equal(Number.isFinite(calculatorTotal), true);
    assert.equal(breakdown.total.complete, true);
    assertClose(breakdown.total.totalMassKg, calculatorTotal);
    assertClose(breakdown.total.knownSubtotalKg, calculatorTotal);
    const selectedSum = breakdown.categories
      .filter((category) => category.selected)
      .reduce((sum, category) => sum + (category.totalMassKg ?? 0), 0);
    assert.ok(Math.abs(selectedSum - calculatorTotal) < 1e-9,
      'sum of selected category totals equals calculator total exactly once');
    assert.equal(breakdown.categories
      .filter((category) => category.selected)
      .every((category) => category.complete), true);
  }

  const guarded = api.calculateMassBreakdown(completeAster450({
    propeller: byId(api.propellers, 'propeller-p9045-guarded'),
  }));
  const guards = api.getMassBreakdownCategory(guarded, 'guards');
  assert.equal(guards.selected, true);
  assert.ok(guards.totalMassKg > 0);
  assert.equal(guards.items[0].quantity, 4);
});

test('no motor, electronics, tank or payload mass is counted twice across categories', () => {
  const base = completeVega(4);
  const baseBreakdown = api.calculateMassBreakdown(base);
  const baseTotal = api.calculateTotalMass(base);
  const baseFrame = baseBreakdown.frameStructure.totalMassKg;

  const motor = base.motor;
  const heavierMotor = { ...base, motor: { ...motor, weightKg: motor.weightKg + 0.5 } };
  const motorBreakdown = api.calculateMassBreakdown(heavierMotor);
  const motorDelta = api.calculateTotalMass(heavierMotor) - baseTotal;
  assert.ok(Math.abs(motorDelta - 0.5 * 4) < 1e-9,
    'motor weight change affects total exactly once per physical arm');
  assert.ok(Math.abs((motorBreakdown.total.totalMassKg - baseBreakdown.total.totalMassKg) - motorDelta) < 1e-9);
  assert.equal(motorBreakdown.frameStructure.totalMassKg, baseFrame);
  assert.ok(Math.abs((api.getMassBreakdownCategory(motorBreakdown, 'motors').totalMassKg
    - api.getMassBreakdownCategory(baseBreakdown, 'motors').totalMassKg) - 0.5 * 4) < 1e-9);

  const heavierCamera = {
    ...base,
    electronics: base.electronics.map((item) => item.id === camera.id
      ? { ...item, weightKg: item.weightKg + 0.3 }
      : item),
  };
  const electronicsBreakdown = api.calculateMassBreakdown(heavierCamera);
  const electronicsDelta = api.calculateTotalMass(heavierCamera) - baseTotal;
  assert.ok(Math.abs(electronicsDelta - 0.3) < 1e-9,
    'electronics weight change affects total exactly once');
  assert.equal(electronicsBreakdown.frameStructure.totalMassKg, baseFrame);
  assert.ok(Math.abs((api.getMassBreakdownCategory(electronicsBreakdown, 'electronics').totalMassKg
    - api.getMassBreakdownCategory(baseBreakdown, 'electronics').totalMassKg) - 0.3) < 1e-9);
  assertClose(api.calculateMassBreakdown(heavierCamera).total.totalMassKg,
    api.calculateTotalMass(heavierCamera));

  const withTank = { ...base, agriculturalModule: compactTank, payloadKg: 0 };
  const tankBreakdown = api.calculateMassBreakdown(withTank);
  const tankDelta = api.calculateTotalMass(withTank) - baseTotal;
  assert.ok(Math.abs(tankDelta - compactTank.emptyMassKg) < 1e-9,
    'empty tank mass is counted once, not copied into frame or payload');
  assert.equal(tankBreakdown.frameStructure.totalMassKg, baseFrame);
  assert.equal(api.getMassBreakdownCategory(tankBreakdown, 'agriculturalModule').totalMassKg,
    compactTank.emptyMassKg);
  assert.equal(api.getMassBreakdownCategory(tankBreakdown, 'liquidPayload').totalMassKg, 0);

  const withLiquid = { ...withTank, payloadKg: 2.5 };
  const liquidBreakdown = api.calculateMassBreakdown(withLiquid);
  const liquidDelta = api.calculateTotalMass(withLiquid) - api.calculateTotalMass(withTank);
  assert.ok(Math.abs(liquidDelta - 2.5) < 1e-9,
    'selected liquid/payload mass is counted once through payloadKg');
  assert.equal(liquidBreakdown.frameStructure.totalMassKg, baseFrame);
  assert.equal(api.getMassBreakdownCategory(liquidBreakdown, 'liquidPayload').totalMassKg, 2.5);
  assert.equal(api.getMassBreakdownCategory(liquidBreakdown, 'agriculturalModule').totalMassKg,
    compactTank.emptyMassKg);
  assertClose(liquidBreakdown.total.totalMassKg, api.calculateTotalMass(withLiquid));
});

test('estimated frame and component inputs propagate provenance into dependent breakdown results', () => {
  const vega = completeVega(4);
  const breakdown = api.calculateMassBreakdown(vega);
  assert.equal(breakdown.total.estimated, true);
  assert.equal(breakdown.total.status, 'estimated');
  assert.equal(breakdown.frameStructure.estimated, true);
  assert.equal(breakdown.frameStructure.provenance.sourceType, 'PROJECT_ESTIMATE');
  const frameCategory = api.getMassBreakdownCategory(breakdown, 'frameStructure');
  assert.equal(frameCategory.estimated, true);
  assert.equal(frameCategory.status, 'estimated');
  for (const item of frameCategory.items) {
    assert.equal(item.estimated, true);
    assert.equal(item.provenance.sourceType, 'PROJECT_ESTIMATE');
  }
  const propellers = api.getMassBreakdownCategory(breakdown, 'propellers');
  assert.equal(propellers.estimated, true);
  assert.equal(propellers.items[0].provenance.sourceType, 'PROJECT_ESTIMATE');
  const massStatus = api.getMassAccountingStatus(vega);
  assert.ok(massStatus.estimated.includes('Frame structure'));
  assert.ok(massStatus.estimated.includes('Propeller'));
  assert.ok(api.calculateEstimatedFlightTimeMinutes(vega) > 0,
    'complete estimated accounting remains usable and clearly estimated');
  assert.equal(api.buildMassBreakdownViewModel(vega).total.estimated, true);

  const aster = completeAster450();
  const asterBreakdown = api.calculateMassBreakdown(aster);
  assert.equal(asterBreakdown.total.complete, true);
  assert.equal(asterBreakdown.total.estimated, false);
  assert.equal(asterBreakdown.total.status, 'complete');
  assert.equal(asterBreakdown.frameStructure.estimated, false);
  assert.equal(asterBreakdown.frameStructure.provenance.sourceType, 'CATALOGUE_DEFAULT');
});

test('unknown mass propagates as incomplete/unavailable and never yields a complete flight-time estimate', () => {
  const withUnknown = completeVega(4, {
    electronics: [...required, camera, syntheticUnknownMass],
  });
  const breakdown = api.calculateMassBreakdown(withUnknown);
  const electronics = api.getMassBreakdownCategory(breakdown, 'electronics');
  assert.equal(electronics.selected, true);
  assert.equal(electronics.complete, false);
  assert.equal(electronics.status, 'incomplete');
  assert.equal(electronics.totalMassKg, undefined);
  assert.equal(typeof electronics.knownSubtotalKg, 'number');
  assert.ok(electronics.missing.includes('Synthetic Unknown-Mass Sensor'));
  const unknownItem = electronics.items.find((item) => item.id === `electronics:${syntheticUnknownMass.id}`);
  assert.equal(unknownItem.totalMassKg, undefined);
  assert.equal(unknownItem.status, 'unknown');
  assert.equal(unknownItem.includedInTotal, false);

  assert.equal(breakdown.total.complete, false);
  assert.equal(breakdown.total.totalMassKg, undefined);
  assert.equal(breakdown.total.status, 'incomplete');
  assert.ok(breakdown.total.missing.includes('Synthetic Unknown-Mass Sensor'));
  const calculatorTotal = api.calculateTotalMass(withUnknown);
  assertClose(breakdown.total.knownSubtotalKg, calculatorTotal,
    'known subtotal of selected categories matches calculator known mass');
  assert.equal(api.getMassAccountingStatus(withUnknown).complete, false);
  assert.equal(api.calculateEstimatedFlightTimeMinutes(withUnknown), undefined);
  assert.equal(api.getDisplayResults(withUnknown).summary.estimatedFlightTimeMinutes, undefined);

  const view = api.buildMassBreakdownViewModel(withUnknown);
  const unknownRow = view.rows.find((row) => row.id === `electronics:${syntheticUnknownMass.id}`);
  assert.equal(unknownRow.valueText, 'Unavailable');
  assert.equal(unknownRow.status, 'unavailable');
  assert.equal(unknownRow.valueText.includes('0 kg'), false,
    'unknown component mass is never rendered as a fabricated zero');
  assert.match(view.total.valueText, /known subtotal/i);
  assert.equal(view.total.estimated, true);
});

test('known subtotal consistency is preserved for incomplete Core structural mass', () => {
  const core = {
    mission: 'custom',
    frame: vegaFrame,
    electronics: [...required, camera],
    battery: byId(api.batteries, 'battery-b8-12000'),
    payloadKg: 0,
  };
  const breakdown = api.calculateMassBreakdown(core);
  const frame = api.getMassBreakdownCategory(breakdown, 'frameStructure');
  assert.equal(frame.selected, true);
  assert.equal(frame.complete, false);
  assert.equal(frame.status, 'incomplete');
  assert.equal(frame.knownSubtotalKg, 0.58);
  assert.equal(frame.totalMassKg, undefined);
  assert.ok(frame.missing.some((reason) => /No VEGA arm layout selected/i.test(reason)));
  assert.equal(breakdown.total.complete, false);
  assert.equal(breakdown.total.totalMassKg, undefined);
  assert.equal(breakdown.total.status, 'incomplete');
  assertClose(breakdown.total.knownSubtotalKg, api.calculateTotalMass(core));
  assert.equal(api.getMassAccountingStatus(core).complete, false);
  assert.equal(api.calculateEstimatedFlightTimeMinutes(core), undefined);
  const view = api.buildMassBreakdownViewModel(core);
  assert.match(view.rows.find((row) => row.id === 'category:frameStructure').valueText, /known subtotal/i);
  assert.match(view.total.valueText, /known subtotal/i);
});

test('coaxial concepts retain inherited frame breakdown while total mass remains unavailable', () => {
  const coaxial = completeVega(4, {
    motor: byId(api.motors, 'motor-vega-coaxial-reinforced'),
  });
  const breakdown = api.calculateMassBreakdown(coaxial);
  assert.equal(breakdown.frameStructure.layoutName, 'Quad');
  assert.equal(breakdown.frameStructure.totalMassKg, 1.5);
  const frame = api.getMassBreakdownCategory(breakdown, 'frameStructure');
  assert.equal(frame.complete, true);
  assert.equal(frame.items.find((item) => item.name === 'Arms').quantity, 4);
  const motors = api.getMassBreakdownCategory(breakdown, 'motors');
  assert.equal(motors.complete, false);
  assert.equal(motors.totalMassKg, undefined);
  assert.equal(motors.items[0].includedInTotal, false);
  assert.equal(breakdown.total.status, 'unavailable');
  assert.equal(breakdown.total.complete, false);
  assert.equal(breakdown.total.totalMassKg, undefined);
  assert.equal(breakdown.total.knownSubtotalKg, undefined);
  const view = api.buildMassBreakdownViewModel(coaxial);
  assert.equal(view.total.valueText, 'Unavailable');
  assert.equal(api.calculateTotalMass(coaxial), undefined);
});

test('mass breakdown view model updates immediately for Quad/Hexa switching and marks estimates', () => {
  const { store, configuration } = makeStore();
  for (const result of [
    store.setFrame('frame-aster-680'),
    store.setRotorCount(4),
    store.setMotor('motor-m4012'),
    store.setPropeller('propeller-vega-v300'),
    store.setEsc('esc-v55'),
    store.setBattery('battery-b8-12000'),
  ]) {
    assert.equal(result.ok, true, result.reason);
  }

  const quadView = api.buildMassBreakdownViewModel(configuration);
  assert.equal(quadView.title, 'Mass breakdown');
  assert.equal(quadView.total.label, 'Total mass');
  const quadLabels = quadView.rows.map((row) => row.label);
  for (const expected of [
    'Frame structure', 'Central chassis', 'Upper shell', 'Arms \u00d7 4',
    'Landing supports', 'Payload cradle', 'Motors \u00d7 4', 'Propellers \u00d7 4',
    'ESC \u00d7 4', 'Battery', 'Electronics', 'Liquid / Payload',
  ]) {
    assert.ok(quadLabels.includes(expected), `Quad breakdown includes ${expected}`);
  }
  const quadFrameRow = quadView.rows.find((row) => row.id === 'category:frameStructure');
  assert.equal(quadFrameRow.valueText, '~1.5 kg');
  assert.equal(quadFrameRow.estimated, true);
  assert.equal(quadView.rows.find((row) => row.id === 'vega-structural-arm-assemblies').valueText, '~0.48 kg');
  assert.equal(quadView.rows.filter((row) => row.estimated).every((row) => row.valueText.startsWith('~')), true,
    'estimated values carry an approximate indicator');

  assert.equal(store.setRotorCount(6).ok, true);
  const hexaView = api.buildMassBreakdownViewModel(configuration);
  const hexaLabels = hexaView.rows.map((row) => row.label);
  assert.equal(hexaLabels.includes('Arms \u00d7 6'), true);
  assert.equal(hexaLabels.includes('Motor mounting structures \u00d7 6'), true);
  assert.equal(hexaLabels.includes('Arms \u00d7 4'), false);
  assert.equal(hexaView.rows.find((row) => row.id === 'category:frameStructure').valueText, '~1.95 kg');
  assert.equal(hexaView.rows.find((row) => row.id === 'vega-structural-arm-assemblies').valueText, '~0.72 kg');
  assert.equal(hexaView.total.valueText, api.formatMassBreakdownKg(api.calculateTotalMass(configuration), true));

  assert.equal(store.setRotorCount(4).ok, true);
  const restoredView = api.buildMassBreakdownViewModel(configuration);
  assert.equal(restoredView.rows.find((row) => row.id === 'category:frameStructure').valueText, '~1.5 kg');
  assert.equal(restoredView.rows.some((row) => row.label === 'Arms \u00d7 4'), true);
});

test('positive and invalid component numeric inputs are handled without fabricated values or mutation', () => {
  const base = completeVega(4);
  const positive = { ...base, payloadKg: 2.5 };
  const positiveBreakdown = api.calculateMassBreakdown(positive);
  assert.equal(positiveBreakdown.total.complete, true);
  assertClose(positiveBreakdown.total.totalMassKg, api.calculateTotalMass(positive));
  assert.equal(api.getMassBreakdownCategory(positiveBreakdown, 'liquidPayload').totalMassKg, 2.5);

  for (const invalidValue of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
    const invalidConfig = {
      ...base,
      payloadKg: invalidValue,
      battery: { ...base.battery, weightKg: invalidValue },
    };
    const before = structuredClone(invalidConfig);
    const breakdown = api.calculateMassBreakdown(invalidConfig);
    const battery = api.getMassBreakdownCategory(breakdown, 'battery');
    const payload = api.getMassBreakdownCategory(breakdown, 'liquidPayload');
    assert.equal(battery.complete, false);
    assert.equal(battery.totalMassKg, undefined);
    assert.equal(battery.status, 'unavailable');
    assert.equal(payload.complete, false);
    assert.equal(payload.totalMassKg, undefined);
    assert.equal(payload.status, 'unavailable');
    assert.equal(breakdown.total.complete, false);
    assert.equal(breakdown.total.totalMassKg, undefined);
    const view = api.buildMassBreakdownViewModel(invalidConfig);
    assert.equal(view.rows.find((row) => row.id === 'category:battery').valueText, 'Unavailable');
    assert.equal(view.rows.find((row) => row.id === 'category:liquidPayload').valueText, 'Unavailable');
    assert.equal(view.rows.some((row) => row.valueText === '0 kg'), false);
    const total = api.calculateTotalMass(invalidConfig);
    assert.equal(Number.isFinite(total), true);
    assert.equal(api.getMassAccountingStatus(invalidConfig).complete, false);
    assert.deepEqual(invalidConfig, before);
  }
});
