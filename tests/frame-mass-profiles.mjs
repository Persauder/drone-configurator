import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const bundle = await build({
  stdin: {
    contents: [
      'configurator/frameMass',
      'configurator/frameLayoutProfiles',
      'configurator/calculator',
      'configurator/validator',
      'configurator/payloadMode',
      'configurator/recommendations',
      'configurator/configurationStatus',
      'configurator/configurationStore',
      'configurator/configuration',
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
const camera = byId(api.electronics, 'electronics-camera');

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

function coreConfig() {
  return {
    mission: 'custom',
    frame: vegaFrame,
    electronics: [...required, camera],
    payloadKg: 0,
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

function assertEntryContract(entry) {
  assert.equal(typeof entry.id, 'string');
  assert.ok(entry.id.length > 0);
  assert.equal(typeof entry.name, 'string');
  assert.ok(entry.name.length > 0);
  assert.equal(entry.unit, 'kg');
  assert.equal(typeof entry.quantity, 'number');
  assert.ok(entry.quantity > 0);
  assert.equal(typeof entry.estimated, 'boolean');
  assert.equal(typeof entry.included, 'boolean');
  assert.equal(typeof entry.sourceReference, 'string');
  assert.ok(entry.sourceReference.length > 0);
  assert.equal(typeof entry.note, 'string');
  assert.ok(entry.note.length > 0);
  assert.ok(api.FRAME_MASS_ACCOUNTING_CLASSES.includes(entry.accountingClass));
  if (entry.included) {
    assert.equal(typeof entry.inclusionReason, 'string');
    assert.ok(entry.inclusionReason.length > 0);
  } else {
    assert.equal(entry.totalMassKg, undefined);
    assert.equal(typeof entry.exclusionReason, 'string');
    assert.ok(entry.exclusionReason.length > 0);
  }
}

test('VEGA Quad and Hexa profiles expose independent modular structural quantities', () => {
  assert.equal(api.frameMassProfiles.length, 2);
  const quad = api.resolveVegaFrameStructuralMassProfile(4);
  const hexa = api.resolveVegaFrameStructuralMassProfile(6);
  assert.ok(quad && hexa);

  assert.equal(quad.layoutName, 'Quad');
  assert.equal(quad.armCount, 4);
  assert.equal(hexa.layoutName, 'Hexa');
  assert.equal(hexa.armCount, 6);

  // Shared structural quantities are identical in both layouts.
  assert.deepEqual(quad.sharedSubtotalKg, 0.58);
  assert.deepEqual(hexa.sharedSubtotalKg, 0.58);
  assert.deepEqual(quad.sharedEntries.map((entry) => entry.name), [
    'Central chassis', 'Internal electronics tray', 'Landing supports', 'Payload cradle',
  ]);
  assert.deepEqual(quad.sharedEntries.map((entry) => entry.unitMassKg), [0.30, 0.05, 0.14, 0.09]);
  assert.equal(quad.sharedEntries.every((entry) =>
    entry.quantity === 1
    && entry.totalMassKg === entry.unitMassKg
    && entry.scope === 'shared'
    && entry.accountingClass === 'shared-structural'
    && entry.estimated === true
    && entry.sourceType === 'PROJECT_ESTIMATE'
    && entry.verificationStatus === 'estimated'), true);
  assert.deepEqual(quad.sharedEntries, hexa.sharedEntries);

  const layoutSummary = (profile) => Object.fromEntries(profile.layoutSpecificEntries.map((entry) => [
    entry.name,
    {
      unit: entry.unitMassKg,
      quantity: entry.quantity,
      total: entry.totalMassKg,
      class: entry.accountingClass,
    },
  ]));
  assert.deepEqual(layoutSummary(quad), {
    'Upper shell': { unit: 0.30, quantity: 1, total: 0.30, class: 'layout-dependent' },
    Arms: { unit: 0.12, quantity: 4, total: 0.48, class: 'layout-dependent' },
    'Motor mounting structures': { unit: 0.035, quantity: 4, total: 0.14, class: 'layout-dependent' },
  });
  assert.deepEqual(layoutSummary(hexa), {
    'Upper shell': { unit: 0.44, quantity: 1, total: 0.44, class: 'layout-dependent' },
    Arms: { unit: 0.12, quantity: 6, total: 0.72, class: 'layout-dependent' },
    'Motor mounting structures': { unit: 0.035, quantity: 6, total: 0.21, class: 'layout-dependent' },
  });

  assert.equal(quad.layoutSpecificSubtotalKg, 0.92);
  assert.equal(quad.totalMassKg, 1.5);
  assert.equal(hexa.layoutSpecificSubtotalKg, 1.37);
  assert.equal(hexa.totalMassKg, 1.95);
  assert.equal(Number((hexa.totalMassKg - quad.totalMassKg).toFixed(9)), 0.45,
    'Hexa differential = two arms + two motor mounts + heavier shell');
  assert.equal(Number((2 * 0.12 + 2 * 0.035 + (0.44 - 0.30)).toFixed(9)), 0.45);

  for (const profile of [quad, hexa]) {
    assert.equal(profile.complete, true);
    assert.equal(profile.estimated, true);
    assert.equal(profile.provenance.sourceType, 'PROJECT_ESTIMATE');
    assert.equal(profile.provenance.estimated, true);
    assert.match(profile.provenance.note, /not a measured physical mass|manufacturer-verified/i);
    for (const entry of profile.entries) assertEntryContract(entry);
    assert.ok(profile.excludedEntries.some((entry) =>
      entry.id === 'vega-structural-hardware-allowance'
      && entry.accountingClass === 'unknown-mass'
      && entry.included === false));
    assert.ok(profile.excludedEntries.some((entry) => entry.accountingClass === 'separately-selected'));
    assert.ok(profile.excludedEntries.some((entry) => entry.accountingClass === 'included-in-another-assembly'));
    assert.equal(Object.isFrozen(profile), true);
    assert.equal(Object.isFrozen(profile.entries), true);
  }
});

test('provisional scenario registry keeps active defaults separate from review-only scenarios', () => {
  const scenarios = api.getFrameMassScenarios();
  assert.equal(scenarios.length, 3);
  const active = scenarios.find((scenario) => scenario.id === api.ACTIVE_FRAME_MASS_SCENARIO);
  assert.ok(active);
  assert.equal(active.status, 'active-provisional-default');
  assert.equal(active.quadTotalMassKg, 1.5);
  assert.equal(active.hexaTotalMassKg, 1.95);
  assert.deepEqual(api.frameMassProfiles, active.profiles);

  const conservative = scenarios.find((scenario) => scenario.id === 'conservative-provisional');
  const heavierHexa = scenarios.find((scenario) => scenario.id === 'heavier-hexa-review');
  assert.equal(conservative.status, 'review-only-provisional');
  assert.equal(conservative.quadTotalMassKg, 1.112);
  assert.equal(conservative.hexaTotalMassKg, 1.408);
  assert.equal(heavierHexa.status, 'review-only-provisional');
  assert.equal(heavierHexa.quadTotalMassKg, 1.308);
  assert.equal(heavierHexa.hexaTotalMassKg, 1.72);
  for (const scenario of scenarios) {
    assert.ok(scenario.assumptions.length > 0);
    for (const profile of scenario.profiles) {
      assert.equal(profile.provenance.sourceType, 'PROJECT_ESTIMATE');
      assert.equal(profile.provenance.estimated, true);
      assert.doesNotMatch(profile.provenance.note, /manufacturer verified/i);
    }
  }
});

test('VEGA Core has no assumed arm layout and reports only the shared provisional subtotal', () => {
  const config = coreConfig();
  assert.equal(api.resolveFrameLayoutProfileForConfiguration(config), undefined);

  const specification = api.resolveFrameSpecificationForConfiguration(config);
  assert.ok(specification);
  assert.equal(specification.armCount, undefined);
  assert.equal(specification.frameMassKg, 0.58);
  assert.equal(specification.estimated, true);
  assert.equal(api.getArmCount(config), undefined);
  assert.equal(api.getRepresentedRotorCount(config), undefined);

  const breakdown = api.resolveFrameStructuralMassBreakdown(config);
  assert.ok(breakdown);
  assert.equal(breakdown.layoutName, 'Core');
  assert.equal(breakdown.armCount, undefined);
  assert.equal(breakdown.resolvedFrom, 'shared-subtotal-core');
  assert.equal(breakdown.sharedSubtotalKg, 0.58);
  assert.equal(breakdown.layoutSpecificSubtotalKg, undefined);
  assert.equal(breakdown.knownSubtotalKg, 0.58);
  assert.equal(breakdown.totalMassKg, undefined);
  assert.equal(breakdown.complete, false);
  assert.equal(breakdown.estimated, true);
  assert.deepEqual(breakdown.includedEntries.map((entry) => entry.name), [
    'Central chassis', 'Internal electronics tray', 'Landing supports', 'Payload cradle',
  ]);
  assert.equal(breakdown.includedEntries.some((entry) => /Shell|Arms|Motor mounting/.test(entry.name)), false);
  assert.ok(breakdown.missingReasons.some((reason) => /No VEGA arm layout selected/i.test(reason)));

  const massStatus = api.getMassAccountingStatus(config);
  assert.equal(massStatus.complete, false);
  assert.ok(massStatus.missing.includes('Frame structure layout'));
  assert.ok(massStatus.estimated.includes('Frame structure (shared subtotal)'));
  assert.equal(api.calculateTotalMass(config) > 0.58, true,
    'known shared subtotal plus installed electronics remains available');
  assert.equal(api.calculateEstimatedFlightTimeMinutes(config), undefined,
    'incomplete Core structural mass must not produce a falsely complete flight time');
});

test('Quad to Hexa and Hexa to Quad switching resolves independent profiles deterministically', () => {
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

  const quadBreakdown = api.resolveFrameStructuralMassBreakdown(configuration);
  const quadMass = api.calculateTotalMass(configuration);
  assert.equal(quadBreakdown.layoutName, 'Quad');
  assert.equal(quadBreakdown.totalMassKg, 1.5);
  assert.equal(api.resolveFrameSpecificationForConfiguration(configuration).frameMassKg, 1.5);

  assert.equal(store.setRotorCount(6).ok, true);
  const hexaBreakdown = api.resolveFrameStructuralMassBreakdown(configuration);
  const hexaMass = api.calculateTotalMass(configuration);
  assert.equal(hexaBreakdown.layoutName, 'Hexa');
  assert.equal(hexaBreakdown.totalMassKg, 1.95);
  assert.equal(api.resolveFrameSpecificationForConfiguration(configuration).frameMassKg, 1.95);
  assert.equal(Number((hexaBreakdown.totalMassKg - quadBreakdown.totalMassKg).toFixed(9)), 0.45);
  assert.equal(hexaBreakdown.includedEntries.find((entry) => entry.name === 'Arms').quantity, 6);
  assert.ok(Math.abs(hexaMass - quadMass) > 0.45,
    'total mass also follows selected motor/propeller/ESC quantities for the new layout');

  assert.equal(store.setRotorCount(4).ok, true);
  const restored = api.resolveFrameStructuralMassBreakdown(configuration);
  assert.equal(restored.layoutName, 'Quad');
  assert.equal(restored.totalMassKg, 1.5);
  assert.equal(api.calculateTotalMass(configuration), quadMass);
  assert.equal(restored.includedEntries.find((entry) => entry.name === 'Arms').quantity, 4);
});

test('X8 inherits Quad and X12 inherits Hexa physical arm profiles without multiplying arms by propellers', () => {
  const coaxialMotor = byId(api.motors, 'motor-vega-coaxial-reinforced');
  for (const testCase of [
    { arms: 4, layout: 'Quad', mass: 1.5, represented: 8 },
    { arms: 6, layout: 'Hexa', mass: 1.95, represented: 12 },
  ]) {
    const config = completeVega(testCase.arms, { motor: coaxialMotor });
    const propulsion = api.resolvePropulsionProfile(config);
    assert.equal(propulsion.architecture, 'coaxial');
    assert.equal(propulsion.armCount, testCase.arms);
    assert.equal(propulsion.representedRotorCount, testCase.represented);
    assert.equal(propulsion.validatedPerformanceDataAvailable, false);

    const breakdown = api.resolveFrameStructuralMassBreakdown(config);
    assert.equal(breakdown.layoutName, testCase.layout);
    assert.equal(breakdown.armCount, testCase.arms);
    assert.equal(breakdown.totalMassKg, testCase.mass);
    assert.equal(breakdown.complete, true);
    assert.equal(breakdown.includedEntries.find((entry) => entry.name === 'Arms').quantity, testCase.arms);
    assert.equal(breakdown.includedEntries.find((entry) =>
      entry.name === 'Motor mounting structures').quantity, testCase.arms);
    assert.equal(breakdown.includedEntries.some((entry) =>
      entry.quantity === testCase.represented), false,
    'represented coaxial rotors never multiply structural arm quantities');
  }
});

test('legacy frames preserve catalogue fallback values and do not add the Aster tray mass twice', () => {
  const asterConfig = {
    mission: 'custom',
    frame: aster450,
    rotorCount: 4,
    motor: byId(api.motors, 'motor-m2216'),
    propeller: byId(api.propellers, 'propeller-p9045'),
    esc: byId(api.escs, 'esc-v25'),
    battery: byId(api.batteries, 'battery-b4-4000'),
    electronics: [...required],
    payloadKg: 0,
  };
  const breakdown = api.resolveFrameStructuralMassBreakdown(asterConfig);
  assert.equal(breakdown.layoutName, 'Quad');
  assert.equal(breakdown.resolvedFrom, 'legacy-fallback');
  assert.equal(breakdown.legacyFallback, true);
  assert.equal(breakdown.totalMassKg, 0.45);
  assert.equal(breakdown.knownSubtotalKg, 0.45);
  assert.equal(breakdown.complete, true);
  assert.equal(breakdown.estimated, false);
  assert.equal(breakdown.entries.length, 1);
  assert.equal(breakdown.entries[0].accountingClass, 'legacy-fallback');
  assert.match(breakdown.entries[0].note, /7\.44 g/);
  assert.match(breakdown.entries[0].note, /not added again/i);
  assert.ok(Math.abs(api.calculateTotalMass(asterConfig) - 1.338) < 1e-9,
    'Aster 450 mass baseline remains 1.338 kg with no extra tray/strap mass');
  assert.equal(api.getConfigurationStatus(asterConfig).state, 'valid');

  const aster960Config = {
    mission: 'custom',
    frame: aster960,
    rotorCount: 4,
    electronics: [],
    payloadKg: 0,
  };
  const aster960Breakdown = api.resolveFrameStructuralMassBreakdown(aster960Config);
  assert.equal(aster960Breakdown.resolvedFrom, 'legacy-fallback');
  assert.equal(aster960Breakdown.legacyFallback, true);
  assert.equal(aster960Breakdown.totalMassKg, 2.8);
  assert.equal(aster960Breakdown.complete, true);
  assert.match(aster960Breakdown.entries[0].note, /no production geometry/i);
  assert.equal(api.calculateTotalMass(aster960Config), 2.8);
});

test('independent layout limits are configurable per layout through profiles/overrides', () => {
  assert.deepEqual(Object.keys(api.FRAME_LAYOUT_OVERRIDES).sort(),
    ['frame-aster-680:4', 'frame-aster-680:6']);
  const productionQuad = api.frameLayoutProfiles.find((profile) =>
    profile.frameId === 'frame-aster-680' && profile.armCount === 4);
  const productionHexa = api.frameLayoutProfiles.find((profile) =>
    profile.frameId === 'frame-aster-680' && profile.armCount === 6);
  assert.ok(productionQuad && productionHexa);
  for (const profile of [productionQuad, productionHexa]) {
    assert.equal(profile.estimated, true);
    assert.match(profile.specificationSource, /provisional/i);
    assert.match(profile.specificationSource, /2\.4\.4/i);
    assert.equal(profile.maxPropellerDiameterInch, 30);
    assert.equal(Object.hasOwn(profile, 'wheelbaseMm'), false);
  }
  assert.equal(productionQuad.frameMassKg, 1.5);
  assert.equal(productionQuad.maxPayloadKg, 5);
  assert.equal(productionQuad.maxTakeoffWeightKg, 12);
  assert.equal(productionHexa.frameMassKg, 1.95);
  assert.equal(productionHexa.maxPayloadKg, 15);
  assert.equal(productionHexa.maxTakeoffWeightKg, 24);

  const syntheticOptions = {
    profiles: [
      {
        ...productionQuad,
        frameMassKg: 1.0,
        maxPayloadKg: 2,
        maxTakeoffWeightKg: 100,
        maxPropellerDiameterInch: 26,
        specificationSource: 'synthetic-quad-profile',
      },
      {
        ...productionHexa,
        frameMassKg: 1.8,
        maxPayloadKg: 4,
        maxTakeoffWeightKg: 100,
        maxPropellerDiameterInch: 30,
        specificationSource: 'synthetic-hexa-profile',
      },
    ],
  };
  const quadConfig = completeVega(4);
  const hexaConfig = completeVega(6);

  const resolvedQuad = api.resolveFrameSpecificationForConfiguration(quadConfig, syntheticOptions);
  const resolvedHexa = api.resolveFrameSpecificationForConfiguration(hexaConfig, syntheticOptions);
  assert.equal(resolvedQuad.frameMassKg, 1.0);
  assert.equal(resolvedHexa.frameMassKg, 1.8);
  assert.equal(resolvedQuad.maxPayloadKg, 2);
  assert.equal(resolvedHexa.maxPayloadKg, 4);
  assert.equal(resolvedQuad.maxPropellerDiameterInch, 26);
  assert.equal(resolvedHexa.maxPropellerDiameterInch, 30);

  const quadMass = api.calculateTotalMass(quadConfig, syntheticOptions);
  const hexaMass = api.calculateTotalMass(hexaConfig, syntheticOptions);
  const productionQuadMass = api.calculateTotalMass(quadConfig);
  const productionHexaMass = api.calculateTotalMass(hexaConfig);
  assert.ok(Math.abs((productionQuadMass - quadMass) - (1.5 - 1.0)) < 1e-9,
    'synthetic Quad structural mass change propagates into total mass');
  assert.ok(Math.abs((productionHexaMass - hexaMass) - (1.95 - 1.8)) < 1e-9,
    'synthetic Hexa structural mass change propagates into total mass');

  const quadPayloadConfig = { ...quadConfig, payloadKg: 2.5 };
  const hexaPayloadConfig = { ...hexaConfig, payloadKg: 2.5 };
  assert.ok(api.validateFrameLimits(quadPayloadConfig, syntheticOptions)
    .some((message) => message.code === 'frame-payload-exceeded'));
  assert.equal(api.validateFrameLimits(hexaPayloadConfig, syntheticOptions)
    .some((message) => message.code === 'frame-payload-exceeded'), false);
  assert.equal(api.buildPayloadControlModel(quadPayloadConfig, syntheticOptions).max, 2);
  assert.equal(api.buildPayloadControlModel(hexaPayloadConfig, syntheticOptions).max, 4);
  assert.equal(api.buildPayloadControlModel(quadPayloadConfig, syntheticOptions).overloaded, true);
  assert.equal(api.buildPayloadControlModel(hexaPayloadConfig, syntheticOptions).overloaded, false);

  const quadPropConfig = {
    ...quadConfig,
    propeller: byId(api.propellers, 'propeller-vega-v280'),
  };
  const hexaPropConfig = {
    ...hexaConfig,
    propeller: byId(api.propellers, 'propeller-vega-v280'),
  };
  assert.ok(api.validateFrameLimits(quadPropConfig, syntheticOptions)
    .some((message) => message.code === 'frame-propeller-diameter-exceeded'));
  assert.equal(api.validateFrameLimits(hexaPropConfig, syntheticOptions)
    .some((message) => message.code === 'frame-propeller-diameter-exceeded'), false);

  const quadBaseMass = api.calculateTotalMass(quadConfig, syntheticOptions);
  const mtowOptions = {
    profiles: [
      { ...syntheticOptions.profiles[0], maxTakeoffWeightKg: quadBaseMass - 0.1 },
      { ...syntheticOptions.profiles[1], maxTakeoffWeightKg: quadBaseMass + 10 },
    ],
  };
  assert.ok(api.validateFrameLimits(quadConfig, mtowOptions)
    .some((message) => message.code === 'frame-mtow-exceeded'));
  assert.equal(api.validateFrameLimits(hexaConfig, mtowOptions)
    .some((message) => message.code === 'frame-mtow-exceeded'), false);

  // Production profiles are still untouched afterwards.
  assert.equal(api.resolveFrameSpecificationForConfiguration(quadConfig).frameMassKg, 1.5);
  assert.equal(api.resolveFrameSpecificationForConfiguration(hexaConfig).frameMassKg, 1.95);
  assert.equal(api.resolveFrameSpecificationForConfiguration(quadConfig).maxPayloadKg, 5);
  assert.equal(api.resolveFrameSpecificationForConfiguration(hexaConfig).maxPayloadKg, 15);
});

test('synthetic structural mass profiles alter dependent totals while production data stays immutable', () => {
  const productionSnapshot = JSON.stringify({
    frames: api.frames,
    profiles: api.frameLayoutProfiles,
    massProfiles: api.frameMassProfiles,
    scenarios: api.getFrameMassScenarios(),
  });
  const quad = api.resolveVegaFrameStructuralMassProfile(4);
  const delta = 0.8;
  const syntheticQuad = {
    ...quad,
    entries: quad.entries.map((entry) => entry.id === 'vega-shared-central-chassis'
      ? { ...entry, unitMassKg: entry.unitMassKg + delta, totalMassKg: entry.totalMassKg + delta }
      : entry),
    sharedSubtotalKg: quad.sharedSubtotalKg + delta,
    totalMassKg: quad.totalMassKg + delta,
    provenance: {
      ...quad.provenance,
      sourceReference: 'synthetic fixture',
    },
  };
  const options = { structuralMassProfiles: [syntheticQuad] };
  const quadConfig = completeVega(4);
  const baseMass = api.calculateTotalMass(quadConfig);
  const changedMass = api.calculateTotalMass(quadConfig, options);
  assert.ok(Math.abs(changedMass - (baseMass + delta)) < 1e-9);
  const changedBreakdown = api.resolveFrameStructuralMassBreakdown(quadConfig, options);
  assert.equal(changedBreakdown.totalMassKg, 2.3);
  assert.equal(changedBreakdown.sharedSubtotalKg, 1.38);
  assert.equal(changedBreakdown.complete, true);
  assert.match(changedBreakdown.provenance.sourceReference, /synthetic fixture/);

  // Positive synthetic values also flow through validation and recommendations.
  const overMtow = api.validateFrameLimits(quadConfig, options);
  assert.equal(Array.isArray(overMtow), true);
  assert.ok(api.getMassAccountingStatus(quadConfig, options).estimated.includes('Frame structure'));

  // Only the matching layout is replaced; production data stays untouched.
  assert.equal(api.resolveFrameStructuralMassBreakdown(completeVega(6), options).totalMassKg, 1.95);
  assert.equal(JSON.stringify({
    frames: api.frames,
    profiles: api.frameLayoutProfiles,
    massProfiles: api.frameMassProfiles,
    scenarios: api.getFrameMassScenarios(),
  }), productionSnapshot);
});

test('invalid frame mass inputs stay non-throwing, incomplete and never become fabricated numeric mass', () => {
  const quadConfig = completeVega(4);
  const negativeFrame = { ...quadConfig, frame: { ...vegaFrame, weightKg: -1 } };
  const negativeBreakdown = api.resolveFrameStructuralMassBreakdown(negativeFrame);
  assert.equal(negativeBreakdown.complete, false);
  assert.equal(negativeBreakdown.totalMassKg, undefined);
  assert.equal(negativeBreakdown.knownSubtotalKg, undefined);
  assert.ok(negativeBreakdown.missingReasons.some((reason) => /invalid/i.test(reason)));
  assert.equal(Number.isFinite(api.calculateTotalMass(negativeFrame)), true);
  const negativeStatus = api.getMassAccountingStatus(negativeFrame);
  assert.equal(negativeStatus.complete, false);
  assert.ok(negativeStatus.missing.includes('Frame structure'));
  assert.equal(api.calculateEstimatedFlightTimeMinutes(negativeFrame), undefined);
  assert.equal(Array.isArray(api.validateConfiguration(negativeFrame)), true);

  const quadProfile = api.resolveVegaFrameStructuralMassProfile(4);
  for (const invalidTotal of [Number.NaN, Number.POSITIVE_INFINITY, -0.5]) {
    const invalidProfile = { ...quadProfile, totalMassKg: invalidTotal };
    const options = { structuralMassProfiles: [invalidProfile] };
    const config = quadConfig;
    const specification = api.resolveFrameSpecificationForConfiguration(config, options);
    assert.ok(specification);
    const breakdown = api.resolveFrameStructuralMassBreakdown(config, options);
    assert.equal(breakdown.complete, false);
    assert.equal(breakdown.totalMassKg, undefined);
    assert.equal(breakdown.knownSubtotalKg, undefined);
    const total = api.calculateTotalMass(config, options);
    assert.equal(typeof total, 'number');
    assert.equal(Number.isFinite(total), true);
    const status = api.getMassAccountingStatus(config, options);
    assert.equal(status.complete, false);
    assert.ok(status.missing.includes('Frame structure'));
  }

  const invalidElectronics = {
    ...quadConfig,
    electronics: [...quadConfig.electronics, { ...camera, id: 'invalid-camera', name: 'Invalid Camera', weightKg: Number.NaN }],
  };
  const invalidMassStatus = api.getMassAccountingStatus(invalidElectronics);
  assert.equal(invalidMassStatus.complete, false);
  assert.ok(invalidMassStatus.missing.includes('Invalid Camera'));
  assert.equal(api.calculateEstimatedFlightTimeMinutes(invalidElectronics), undefined);
});

test('structural mass resolution is pure and deterministic without mutating inputs', () => {
  const quad = completeVega(4);
  const hexa = completeVega(6);
  const quadBefore = structuredClone(quad);
  const hexaBefore = structuredClone(hexa);
  const quadResultA = api.resolveFrameStructuralMassBreakdown(quad);
  const quadResultB = api.resolveFrameStructuralMassBreakdown(quad);
  const hexaResult = api.resolveFrameStructuralMassBreakdown(hexa);
  assert.deepEqual(quadResultA, quadResultB);
  assert.notDeepEqual(quadResultA, hexaResult);
  assert.deepEqual(quad, quadBefore);
  assert.deepEqual(hexa, hexaBefore);
  assert.equal(JSON.stringify(api.resolveFrameStructuralMassBreakdown(quad)),
    JSON.stringify(quadResultA));
});
