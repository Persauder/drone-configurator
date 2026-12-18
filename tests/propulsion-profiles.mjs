import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: [
      "export * from './src/configurator/propulsionArchitecture';",
      "export * from './src/configurator/frameLayoutProfiles';",
      "export * from './src/configurator/calculator';",
      "export * from './src/configurator/validator';",
      "export * from './src/configurator/recommendations';",
      "export * from './src/configurator/configurationStatus';",
      "export * from './src/configurator/configurationStore';",
      "export * from './src/configurator/agriculturalModules';",
      "export * from './src/configurator/componentDependencies';",
      "export * from './src/configurator/configuration';",
      "export { frames } from './src/data/frames';",
      "export { motors } from './src/data/motors';",
      "export { propellers } from './src/data/propellers';",
      "export { escs } from './src/data/escs';",
      "export { batteries } from './src/data/batteries';",
      "export { electronics } from './src/data/electronics';",
      "export { agriculturalModules } from './src/data/agriculturalModules';",
      "export * from './src/ui/contextualCatalogue';",
    ].join('\n'),
    resolveDir: fileURLToPath(new URL('../', import.meta.url)),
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
const vegaFrame = byId(api.frames, 'frame-aster-680');
const aster450 = byId(api.frames, 'frame-aster-450');
const aster960 = byId(api.frames, 'frame-aster-960');
const coaxialMotor = byId(api.motors, 'motor-vega-coaxial-reinforced');

function baseConfig(frame, rotorCount, motorId, extra = {}) {
  return {
    mission: 'custom',
    frame,
    rotorCount,
    motor: motorId ? byId(api.motors, motorId) : undefined,
    propeller: undefined,
    esc: undefined,
    battery: undefined,
    electronics: [...required],
    payloadKg: 0,
    ...extra,
  };
}

function completeVega(arms, motorId = arms === 4 ? 'motor-m4012' : 'motor-m5010') {
  return baseConfig(vegaFrame, arms, motorId, {
    propeller: byId(api.propellers, arms === 4 ? 'propeller-vega-v300' : 'propeller-vega-v280'),
    esc: byId(api.escs, arms === 4 ? 'esc-v55' : 'esc-v70'),
    battery: byId(api.batteries, 'battery-b8-12000'),
  });
}

function makeStore(mission = 'custom') {
  const configuration = {
    mission,
    electronics: [...required],
    payloadKg: 0,
  };
  const store = api.createConfigurationStore(configuration, {
    missionSelected: true,
    confirm: () => true,
  });
  return { configuration, store };
}

test('standard propulsion profiles preserve Quad and Hexa physical quantities and existing APIs', () => {
  const expected = [
    { frame: vegaFrame, arms: 4, label: 'Standard Quad — 4 arms / 4 rotors' },
    { frame: vegaFrame, arms: 6, label: 'Standard Hexa — 6 arms / 6 rotors' },
    { frame: aster450, arms: 4, label: 'Standard Quad — 4 arms / 4 rotors' },
    { frame: aster960, arms: 4, label: 'Standard Quad — 4 arms / 4 rotors' },
    { frame: aster960, arms: 6, label: 'Standard Hexa — 6 arms / 6 rotors' },
    { frame: aster960, arms: 8, label: 'Standard single-motor — select arm configuration' },
  ];
  for (const { frame, arms, label } of expected) {
    const config = baseConfig(frame, arms, 'motor-m4012');
    const profile = api.resolvePropulsionProfile(config);
    assert.equal(profile.frameLayout.frameId, frame.id);
    assert.equal(profile.frameLayout.armCount, arms);
    assert.equal(profile.architecture, 'standard');
    assert.equal(profile.armCount, arms);
    assert.equal(profile.motorBlockCount, arms);
    assert.equal(profile.motorCount, arms);
    assert.equal(profile.representedRotorCount, arms);
    assert.equal(profile.propellerCount, arms);
    assert.equal(profile.validatedPerformanceDataAvailable, true);
    assert.deepEqual(api.getPropulsionQuantities(config), {
      armCount: arms,
      motorBlockCount: arms,
      motorCount: arms,
      representedRotorCount: arms,
      propellerCount: arms,
    });
    assert.equal(api.getArmCount(config), arms);
    assert.equal(api.getRepresentedRotorCount(config), arms);
    assert.equal(api.getPropulsionConfigurationLabel(config), label);
    assert.equal(api.getPropulsionArchitecture(config), 'standard');
    assert.equal(api.isCoaxialConcept(config), false);
  }

  const quad = completeVega(4);
  const hexa = completeVega(6);
  const quadSummary = api.calculateBasicSummary(quad);
  const hexaSummary = api.calculateBasicSummary(hexa);
  assert.ok(quadSummary.totalMassKg > 0 && hexaSummary.totalMassKg > quadSummary.totalMassKg);
  assert.ok(quadSummary.totalThrustKg > 0 && hexaSummary.totalThrustKg > quadSummary.totalThrustKg);
  assert.ok(quadSummary.estimatedFlightTimeMinutes > 0);
  assert.equal(api.validateConfiguration(quad).length, 0);
  assert.equal(api.validateConfiguration(hexa).length, 0);
});

test('coaxial motor automatically resolves X8/X12 while validated performance stays unavailable', () => {
  const cases = [
    {
      arms: 4,
      represented: 8,
      label: 'Coaxial X8 concept — 4 arms / 4 motor blocks / 8 propellers',
      concept: 'Coaxial X8',
    },
    {
      arms: 6,
      represented: 12,
      label: 'Coaxial X12 concept — 6 arms / 6 motor blocks / 12 propellers',
      concept: 'Coaxial X12',
    },
  ];
  for (const testCase of cases) {
    const config = completeVega(testCase.arms, coaxialMotor.id);
    const profile = api.resolvePropulsionProfile(config);
    assert.equal(profile.frameLayout.frameId, 'frame-aster-680');
    assert.equal(profile.frameLayout.armCount, testCase.arms);
    assert.equal(profile.architecture, 'coaxial');
    assert.equal(profile.armCount, testCase.arms);
    assert.equal(profile.motorBlockCount, testCase.arms);
    assert.equal(profile.motorCount, testCase.arms);
    assert.equal(profile.representedRotorCount, testCase.represented);
    assert.equal(profile.propellerCount, testCase.represented);
    assert.equal(profile.validatedPerformanceDataAvailable, false);
    assert.deepEqual(api.getPropulsionQuantities(config), {
      armCount: testCase.arms,
      motorBlockCount: testCase.arms,
      motorCount: testCase.arms,
      representedRotorCount: testCase.represented,
      propellerCount: testCase.represented,
    });
    assert.equal(api.getArmCount(config), testCase.arms);
    assert.equal(api.getRepresentedRotorCount(config), testCase.represented);
    assert.equal(api.getPropulsionConfigurationLabel(config), testCase.label);
    assert.equal(api.getCoaxialConceptLabel(testCase.arms), testCase.concept);
    assert.equal(api.getPropulsionArchitecture(config), 'coaxial');
    assert.equal(api.isCoaxialConcept(config), true);

    // No coaxial mass, thrust, current, voltage or flight-time calculations.
    // Battery energy remains an independent battery-only calculation.
    const summary = api.calculateBasicSummary(config);
    for (const field of [
      'totalMassKg', 'requiredVoltageMin', 'requiredVoltageMax',
      'averageCurrentA', 'maximumCurrentA', 'averagePowerW',
      'estimatedFlightTimeMinutes', 'totalThrustKg', 'thrustToWeight',
    ]) {
      assert.equal(summary[field], undefined, `coaxial ${field} must remain unavailable`);
    }
    assert.ok(summary.batteryEnergyWh > 0);
    assert.ok(summary.usableBatteryEnergyWh > 0);
    assert.equal(api.calculateTotalMass(config), undefined);
    assert.equal(api.calculateTotalThrustKg(config), undefined);
    assert.equal(api.calculateThrustToWeight(config), undefined);
    assert.equal(api.calculateRequiredVoltageRange(config), undefined);
    assert.equal(api.calculateEstimatedHoverPowerW(config), undefined);
    assert.equal(api.calculateEstimatedFlightTimeMinutes(config), undefined);
    const current = api.calculateCurrentAndPower(config);
    for (const value of Object.values(current)) assert.equal(value, undefined);
    assert.deepEqual(
      api.validateConfiguration(config).map(({ code, level }) => ({ code, level })),
      [{ code: 'coaxial-concept-unavailable', level: 'warning' }],
    );
    assert.deepEqual(api.getMissionRecommendations({ ...config, mission: 'agriculture' }), []);
  }

  // The conceptual coaxial motor itself carries no invented mass or power data.
  for (const field of ['weightKg', 'averageCurrent', 'maxCurrent', 'maxThrustKg']) {
    assert.equal(coaxialMotor[field], undefined);
  }
  const config = completeVega(4, coaxialMotor.id);
  const keys = Object.keys(api.resolvePropulsionProfile(config));
  for (const forbidden of ['massKg', 'thrustKg', 'currentA', 'efficiency']) {
    assert.equal(keys.includes(forbidden), false);
  }
});

test('motor replacement and frame switching keep arm layout independent from architecture', () => {
  const { store, configuration } = makeStore();
  assert.equal(store.setFrame('frame-aster-680').ok, true);
  assert.equal(store.setRotorCount(4).ok, true);
  assert.equal(store.setMotor('motor-m4012').ok, true);
  assert.equal(store.setPropeller('propeller-vega-v300').ok, true);
  assert.equal(store.setEsc('esc-v55').ok, true);
  assert.equal(store.setBattery('battery-b8-12000').ok, true);

  assert.equal(api.getPropulsionArchitecture(configuration), 'standard');
  assert.equal(api.getArmCount(configuration), 4);

  // Standard motor replacement keeps Quad quantities and selected propeller.
  assert.equal(store.setMotor('motor-m3508').ok, true);
  assert.equal(configuration.propeller.id, 'propeller-vega-v300');
  assert.equal(api.getArmCount(configuration), 4);
  assert.equal(api.getRepresentedRotorCount(configuration), 4);
  assert.equal(api.getPropulsionArchitecture(configuration), 'standard');

  // Standard -> coaxial switches only architecture; arm layout stays 4 arms.
  assert.equal(store.setMotor(coaxialMotor.id).ok, true);
  assert.equal(configuration.rotorCount, 4);
  assert.equal(api.getPropulsionArchitecture(configuration), 'coaxial');
  assert.deepEqual(api.getPropulsionQuantities(configuration), {
    armCount: 4,
    motorBlockCount: 4,
    motorCount: 4,
    representedRotorCount: 8,
    propellerCount: 8,
  });

  // Coaxial -> standard restores standard quantities with no architecture field.
  assert.equal(store.setMotor('motor-m4012').ok, true);
  assert.equal(api.getPropulsionArchitecture(configuration), 'standard');
  assert.equal(api.getRepresentedRotorCount(configuration), 4);
  assert.equal('propulsionArchitecture' in configuration, false);

  // 4 -> 6 arms is a physical layout change, independent from the motor type.
  assert.equal(store.setMotor(coaxialMotor.id).ok, true);
  assert.equal(store.setRotorCount(6).ok, true);
  assert.equal(configuration.motor.id, coaxialMotor.id);
  assert.equal(api.getPropulsionQuantities(configuration).armCount, 6);
  assert.equal(api.getPropulsionQuantities(configuration).motorBlockCount, 6);
  assert.equal(api.getRepresentedRotorCount(configuration), 12);
  assert.equal(store.setMotor('motor-m5010').ok, true);
  assert.equal(api.getPropulsionQuantities(configuration).representedRotorCount, 6);

  // Coaxial motor cannot be used on Aster 450.
  assert.equal(store.setMotor(coaxialMotor.id).ok, true);
  const switched = store.setFrame('frame-aster-450');
  assert.equal(switched.ok, true);
  assert.equal(configuration.frame.id, 'frame-aster-450');
  assert.equal(configuration.motor, undefined);
  assert.equal(configuration.rotorCount, 4);
  assert.equal(api.getArmCount(configuration), 4);
  assert.equal(api.getPropulsionArchitecture(configuration), 'standard');
  assert.equal(store.setMotor(coaxialMotor.id).ok, false);
  assert.equal(configuration.frame.id, 'frame-aster-450');

  // Aster 450 auto-selects four arms on a fresh configuration.
  const { store: asterStore, configuration: asterConfig } = makeStore('professional');
  assert.equal(asterStore.setFrame('frame-aster-450').ok, true);
  assert.equal(asterConfig.rotorCount, 4);
  const asterProfile = api.resolvePropulsionProfile(asterConfig);
  assert.equal(asterProfile.frameLayout.armCount, 4);
  assert.equal(asterProfile.frameLayout.frameId, 'frame-aster-450');
  assert.equal(asterProfile.validatedPerformanceDataAvailable, true);
});

test('Core and missing-frame configurations do not fabricate layout-dependent quantities', () => {
  const core = baseConfig(vegaFrame, undefined, undefined, { mission: 'agriculture' });
  const coreProfile = api.resolvePropulsionProfile(core);
  assert.equal(coreProfile.frameLayout, undefined);
  assert.equal(coreProfile.architecture, 'standard');
  for (const field of ['armCount', 'motorBlockCount', 'motorCount', 'representedRotorCount', 'propellerCount']) {
    assert.equal(coreProfile[field], undefined, `Core ${field} must remain undefined`);
  }
  assert.equal(api.getArmCount(core), undefined);
  assert.equal(api.getRepresentedRotorCount(core), undefined);
  assert.equal(api.calculateTotalThrustKg(core), undefined);
  assert.equal(api.calculateEstimatedFlightTimeMinutes(core), undefined);
  assert.equal(api.getPropulsionConfigurationLabel(core),
    'Standard single-motor — select arm configuration');
  assert.equal(api.getConfigurationStatus(core).state, 'incomplete');
  assert.ok(api.getConfigurationStatus(core).missing.some((item) => item.key === 'rotorCount'));

  const noFrameNoArms = {
    mission: 'custom',
    electronics: [...required],
    payloadKg: 0,
  };
  const noFrameProfile = api.resolvePropulsionProfile(noFrameNoArms);
  assert.equal(noFrameProfile.frameLayout, undefined);
  assert.equal(noFrameProfile.armCount, undefined);
  assert.equal(noFrameProfile.representedRotorCount, undefined);

  // Legacy dimension-only configurations without a frame still calculate when
  // an explicit positive rotorCount is supplied (existing validator behavior).
  const noFrameQuad = {
    ...noFrameNoArms,
    rotorCount: 4,
    motor: { weightKg: 0.1, averageCurrent: 5, maxCurrent: 10, maxThrustKg: 1 },
    propeller: { id: 'synthetic-prop', name: 'Synthetic', weightKg: 0.01, diameterInch: 10, pitchInch: 4, bladeCount: 2 },
  };
  const legacyProfile = api.resolvePropulsionProfile(noFrameQuad);
  assert.equal(legacyProfile.frameLayout, undefined);
  assert.equal(legacyProfile.armCount, 4);
  assert.equal(legacyProfile.propellerCount, 4);
  assert.ok(api.calculateTotalMass(noFrameQuad) > 0);
  assert.equal(api.calculateTotalThrustKg(noFrameQuad), 4);
});

test('invalid arm counts and unknown frames produce no fabricated quantities and remain incomplete', () => {
  for (const invalid of [undefined, 0, -4, 2, 3, 5, 7, 8, 4.5, NaN, Infinity]) {
    const config = completeVega(4);
    config.rotorCount = invalid;
    assert.equal(api.resolveFrameLayoutProfileForConfiguration(config), undefined);
    const profile = api.resolvePropulsionProfile(config);
    assert.equal(profile.frameLayout, undefined);
    for (const field of ['armCount', 'motorBlockCount', 'motorCount', 'representedRotorCount', 'propellerCount']) {
      assert.equal(profile[field], undefined, `invalid arm count ${String(invalid)}: ${field}`);
    }
    assert.deepEqual(api.getPropulsionQuantities(config), {
      armCount: undefined,
      motorBlockCount: undefined,
      motorCount: undefined,
      representedRotorCount: undefined,
      propellerCount: undefined,
    });
    assert.equal(api.calculateTotalThrustKg(config), undefined);
    const status = api.getConfigurationStatus(config);
    assert.equal(status.state, 'incomplete');
    assert.ok(status.missing.some((item) => item.key === 'rotorCount'));
  }

  const invalidEight = { ...completeVega(4), rotorCount: 8 };
  const noArms = { ...completeVega(4), rotorCount: undefined };
  assert.equal(api.calculateTotalMass(invalidEight), api.calculateTotalMass(noArms),
    'invalid 8-arm VEGA does not fabricate eight motor or propeller quantities');

  const unknownFrame = {
    ...completeVega(4),
    frame: { ...vegaFrame, id: 'frame-unknown' },
  };
  assert.equal(api.resolveFrameLayoutProfileForConfiguration(unknownFrame), undefined);
  assert.equal(api.resolvePropulsionProfile(unknownFrame).armCount, undefined);
});

test('tank compatibility remains based on physical arm count for Quad/Hexa and X8/X12', () => {
  assert.deepEqual(api.agriculturalModules.map((module) => module.capacityL), [5, 10, 15]);
  assert.deepEqual(api.agriculturalModules.map((module) => module.emptyMassKg), [0.28, 0.45, 0.65]);

  const compatibility = [
    { arms: 4, coaxial: false, represented: 4, allowed: ['tank-vega-5l'] },
    { arms: 4, coaxial: true, represented: 8, allowed: ['tank-vega-5l'] },
    { arms: 6, coaxial: false, represented: 6, allowed: ['tank-vega-5l', 'tank-vega-10l', 'tank-vega-15l'] },
    { arms: 6, coaxial: true, represented: 12, allowed: ['tank-vega-5l', 'tank-vega-10l', 'tank-vega-15l'] },
  ];
  for (const testCase of compatibility) {
    const config = completeVega(
      testCase.arms,
      testCase.coaxial ? coaxialMotor.id : undefined,
    );
    if (!testCase.coaxial) {
      config.motor = byId(api.motors, testCase.arms === 4 ? 'motor-m4012' : 'motor-m5010');
    }
    const profile = api.resolvePropulsionProfile(config);
    assert.equal(profile.armCount, testCase.arms);
    assert.equal(profile.representedRotorCount, testCase.represented);

    const context = {
      mission: 'agriculture',
      frame: vegaFrame,
      rotorCount: testCase.arms,
      agriculturalModule: undefined,
    };
    assert.deepEqual(
      api.getCompatibleAgriculturalModules(context).map((module) => module.id),
      testCase.allowed,
      `${testCase.arms} arms coaxial=${testCase.coaxial}`,
    );
    assert.equal(api.canInstallAgriculturalModule(byId(api.agriculturalModules, 'tank-vega-5l'), config), true);
    assert.equal(
      api.canInstallAgriculturalModule(byId(api.agriculturalModules, 'tank-vega-10l'), config),
      testCase.arms === 6,
    );
    assert.equal(
      api.canInstallAgriculturalModule(byId(api.agriculturalModules, 'tank-vega-15l'), config),
      testCase.arms === 6,
    );
  }
});

test('missing mathematical data, malformed configurations and Core status preserve existing handling', () => {
  const quad = completeVega(4);
  const multispectral = byId(api.electronics, 'electronics-multispectral-camera');
  const syntheticUnknownMass = {
    ...multispectral, id: 'electronics-synthetic-unknown-mass', name: 'Synthetic Unknown-Mass Sensor',
    weightKg: undefined,
  };
  const withMissingMass = {
    ...quad,
    electronics: [...quad.electronics, syntheticUnknownMass],
  };
  const massStatus = api.getMassAccountingStatus(withMissingMass);
  assert.equal(massStatus.complete, false);
  assert.ok(massStatus.missing.includes('Synthetic Unknown-Mass Sensor'));
  assert.ok(api.validateConfiguration(withMissingMass)
    .some((message) => message.code === 'calculation-data-missing'));
  assert.equal(api.calculateThrustToWeight(withMissingMass), undefined);
  assert.equal(api.getDisplayResults(withMissingMass).summary.estimatedFlightTimeMinutes, undefined);

  const coreWithMotor = {
    ...baseConfig(vegaFrame, undefined, 'motor-m5010'),
    propeller: byId(api.propellers, 'propeller-vega-v280'),
  };
  assert.ok(api.getMassAccountingStatus(coreWithMotor).missing.includes('Motor count'));
  assert.equal(api.calculateTotalMass(coreWithMotor) > 0, true,
    'known frame/component subtotal remains while motor count is missing');
  assert.equal(api.getConfigurationStatus(coreWithMotor).state, 'incomplete');

  const coaxialIncomplete = baseConfig(vegaFrame, 4, coaxialMotor.id);
  const coaxialMessages = api.validateConfiguration(coaxialIncomplete);
  assert.ok(coaxialMessages.some((message) => message.code === 'coaxial-concept-unavailable'));
  assert.equal(api.calculateTotalMass(coaxialIncomplete), undefined);
  assert.equal(api.calculateEstimatedFlightTimeMinutes(coaxialIncomplete), undefined);
  assert.equal(api.calculateEscQuantity(byId(api.escs, 'esc-v55'), 4), 4,
    'existing ESC quantity semantics remain unchanged');

  // Catalogue quantities use the resolved propulsion profile and stay absent in Core.
  const coreCatalogue = api.buildWorkshopCatalogue(coreWithMotor, true);
  const coreMotorCategory = coreCatalogue.find((category) => category.id === 'motor');
  assert.ok(coreMotorCategory.options.every((option) => option.quantity === 'Rotor configuration required'));
  const coreEscCategory = coreCatalogue.find((category) => category.id === 'esc');
  assert.ok(coreEscCategory.options.every((option) => option.quantity === 'Rotor configuration required'));

  const quadCatalogue = api.buildWorkshopCatalogue(quad, true);
  const motorCategory = quadCatalogue.find((category) => category.id === 'motor');
  assert.equal(motorCategory.options.find((option) => option.id === 'motor-m4012').quantity, '4');
  assert.equal(quadCatalogue.find((category) => category.id === 'propeller')
    .options.find((option) => option.id === 'propeller-vega-v300').quantity, '4');
  const coaxialCatalogue = api.buildWorkshopCatalogue(
    completeVega(4, coaxialMotor.id),
    true,
  );
  assert.equal(coaxialCatalogue.find((category) => category.id === 'propeller')
    .options.find((option) => option.id === 'propeller-vega-v300').quantity,
  '8 (2 per arm — coaxial concept)');
});
