import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const modules = [
  'configurator/calculator',
  'configurator/payloadAccounting',
  'configurator/payloadZones',
  'configurator/payloadMode',
  'configurator/validator',
  'configurator/configurationStatus',
  'configurator/configurationStore',
  'configurator/frameLayoutProfiles',
  'configurator/frameMass',
  'configurator/agriculturalModules',
  'configurator/massBreakdown',
  'configurator/specificationProvenance',
  'configurator/massAccountingProvenance',
  'configurator/catalogueQuality',
  'configurator/propulsionArchitecture',
  'configurator/batteryCompatibility',
  'configurator/recommendations',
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
  'data/massAccountingProvenance',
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
const requiredElectronics = api.electronics.filter((item) => item.required);
const camera = byId(api.electronics, 'electronics-camera');
const multispectral = byId(api.electronics, 'electronics-multispectral-camera');
const vegaFrame = byId(api.frames, 'frame-aster-680');
const tank5 = byId(api.agriculturalModules, 'tank-vega-5l');
const tank10 = byId(api.agriculturalModules, 'tank-vega-10l');
const tank15 = byId(api.agriculturalModules, 'tank-vega-15l');
const coaxialMotor = byId(api.motors, 'motor-vega-coaxial-reinforced');

function close(actual, expected, tolerance = 1e-9) {
  assert.equal(typeof actual, 'number');
  assert.ok(Math.abs(actual - expected) < tolerance,
    `expected ${expected}, received ${actual}`);
}

function baseQuad(overrides = {}) {
  return {
    mission: 'custom',
    frame: vegaFrame,
    rotorCount: 4,
    motor: byId(api.motors, 'motor-m4012'),
    propeller: byId(api.propellers, 'propeller-vega-v280'),
    esc: byId(api.escs, 'esc-v55'),
    battery: byId(api.batteries, 'battery-b6-10000'),
    electronics: [...requiredElectronics, camera],
    payloadKg: 0,
    ...overrides,
  };
}

function hexaConfig(overrides = {}) {
  return {
    mission: 'agriculture',
    frame: vegaFrame,
    rotorCount: 6,
    motor: byId(api.motors, 'motor-m5010'),
    propeller: byId(api.propellers, 'propeller-vega-v300'),
    esc: byId(api.escs, 'esc-v70'),
    battery: byId(api.batteries, 'battery-b12-16000'),
    electronics: [...requiredElectronics, camera, multispectral],
    agriculturalModule: tank10,
    savedPayloadKg: 0,
    payloadKg: 7.3,
    ...overrides,
  };
}

test('VEGA recalibrated Quad/Hexa profiles, metadata and modular structural breakdown are consistent', () => {
  assert.equal(vegaFrame.weightKg, 1.5);
  assert.equal(vegaFrame.maxPayloadKg, 5);
  assert.equal(vegaFrame.maxTakeoffWeightKg, 12);

  const profiles = api.getFrameLayoutProfilesForFrame('frame-aster-680');
  assert.deepEqual(profiles.map((profile) => ({
    armCount: profile.armCount,
    frameMassKg: profile.frameMassKg,
    maxPayloadKg: profile.maxPayloadKg,
    maxTakeoffWeightKg: profile.maxTakeoffWeightKg,
    maxPropellerDiameterInch: profile.maxPropellerDiameterInch,
    estimated: profile.estimated,
  })), [
    { armCount: 4, frameMassKg: 1.5, maxPayloadKg: 5, maxTakeoffWeightKg: 12, maxPropellerDiameterInch: 30, estimated: true },
    { armCount: 6, frameMassKg: 1.95, maxPayloadKg: 15, maxTakeoffWeightKg: 24, maxPropellerDiameterInch: 30, estimated: true },
  ]);
  for (const profile of profiles) {
    assert.match(profile.specificationSource, /2\.4\.4/);
    assert.match(profile.specificationSource, /PROJECT_ESTIMATE/);
    assert.equal(Object.hasOwn(profile, 'wheelbaseMm'), false);
  }

  for (const field of ['weightKg', 'maxPayloadKg', 'maxTakeoffWeightKg']) {
    const metadata = api.resolveSpecificationMetadata('frame', 'frame-aster-680', field);
    assert.equal(metadata.sourceType, 'PROJECT_ESTIMATE', field);
    assert.equal(metadata.estimated, true, field);
    assert.equal(metadata.verificationStatus, 'estimated', field);
  }
  const propellerLimit = api.resolveSpecificationMetadata(
    'frame', 'frame-aster-680', 'maxPropellerDiameterInch',
  );
  assert.equal(propellerLimit.sourceType, 'CATALOGUE_DEFAULT');
  assert.equal(propellerLimit.estimated, false);

  const expectedBreakdown = {
    4: {
      sharedSubtotalKg: 0.58,
      layoutSpecificSubtotalKg: 0.92,
      totalMassKg: 1.5,
      shellKg: 0.30,
      armsQuantity: 4,
      armsTotalKg: 0.48,
      mountsQuantity: 4,
      mountsTotalKg: 0.14,
    },
    6: {
      sharedSubtotalKg: 0.58,
      layoutSpecificSubtotalKg: 1.37,
      totalMassKg: 1.95,
      shellKg: 0.44,
      armsQuantity: 6,
      armsTotalKg: 0.72,
      mountsQuantity: 6,
      mountsTotalKg: 0.21,
    },
  };
  for (const armCount of [4, 6]) {
    const breakdown = api.resolveFrameStructuralMassBreakdown(hexaConfig({ rotorCount: armCount }));
    const expected = expectedBreakdown[armCount];
    assert.equal(breakdown.complete, true);
    close(breakdown.sharedSubtotalKg, expected.sharedSubtotalKg);
    close(breakdown.layoutSpecificSubtotalKg, expected.layoutSpecificSubtotalKg);
    close(breakdown.totalMassKg, expected.totalMassKg);
    const sharedEntries = breakdown.includedEntries.filter((entry) => entry.scope === 'shared');
    const layoutEntries = breakdown.includedEntries.filter((entry) => entry.scope !== 'shared');
    assert.deepEqual(sharedEntries.map((entry) => [entry.name, entry.unitMassKg]), [
      ['Central chassis', 0.30],
      ['Internal electronics tray', 0.05],
      ['Landing supports', 0.14],
      ['Payload cradle', 0.09],
    ]);
    const layout = Object.fromEntries(layoutEntries.map((entry) => [entry.name, entry]));
    close(layout['Upper shell'].totalMassKg, expected.shellKg);
    assert.equal(layout.Arms.quantity, expected.armsQuantity);
    assert.equal(layout.Arms.unitMassKg, 0.12);
    close(layout.Arms.totalMassKg, expected.armsTotalKg);
    assert.equal(layout['Motor mounting structures'].quantity, expected.mountsQuantity);
    assert.equal(layout['Motor mounting structures'].unitMassKg, 0.035);
    close(layout['Motor mounting structures'].totalMassKg, expected.mountsTotalKg);
    for (const entry of breakdown.includedEntries) {
      assert.equal(entry.sourceType, 'PROJECT_ESTIMATE');
      assert.equal(entry.estimated, true);
      assert.equal(entry.verificationStatus, 'estimated');
      close(entry.totalMassKg, entry.unitMassKg * entry.quantity);
    }
  }
  close(expectedBreakdown[6].totalMassKg - expectedBreakdown[4].totalMassKg, 0.45);

  // Frame limits propagate through validation for both layouts.
  const quad = baseQuad();
  assert.deepEqual(api.validateFrameLimits(quad), []);
  assert.equal(api.validateFrameLimits({ ...quad, payloadKg: 5.01 })
    .some((message) => message.code === 'frame-payload-exceeded'), true);
  const hexa = hexaConfig({ payloadKg: 15 });
  assert.equal(api.validateFrameLimits(hexa).some((message) => message.code === 'frame-payload-exceeded'), false);
  assert.equal(api.validateFrameLimits({ ...hexa, payloadKg: 15.01 })
    .some((message) => message.code === 'frame-payload-exceeded'), true);
});

test('unchanged component, electronics and tank specifications remain intact and no equipment is added', () => {
  const m5010 = byId(api.motors, 'motor-m5010');
  assert.equal(m5010.maxThrustKg, 4.5);
  assert.equal(m5010.weightKg, 0.35);
  assert.equal(m5010.kv, 320);
  assert.equal(m5010.minVoltage, 22.2);
  assert.equal(m5010.maxVoltage, 50.4);
  assert.equal(m5010.averageCurrent, 20);
  assert.equal(m5010.maxCurrent, 60);

  const propellerSpecs = ['propeller-vega-v240', 'propeller-vega-v280', 'propeller-vega-v300']
    .map((id) => {
      const propeller = byId(api.propellers, id);
      return [propeller.id, propeller.weightKg, propeller.diameterInch];
    });
  assert.deepEqual(propellerSpecs, [
    ['propeller-vega-v240', 0.155, 24],
    ['propeller-vega-v280', 0.2, 28],
    ['propeller-vega-v300', 0.235, 30],
  ]);

  const v70 = byId(api.escs, 'esc-v70');
  assert.equal(v70.weightKg, 0.08);
  assert.equal(v70.continuousCurrent, 70);
  assert.equal(v70.minVoltage, 14.8);
  assert.equal(v70.maxVoltage, 50.4);

  assert.deepEqual(['battery-b6-10000', 'battery-b8-12000', 'battery-b12-16000'].map((id) => {
    const battery = byId(api.batteries, id);
    return [battery.id, battery.weightKg, battery.voltage, battery.capacityAh, battery.maxContinuousCurrent];
  }), [
    ['battery-b6-10000', 1.35, 22.2, 10, 320],
    ['battery-b8-12000', 2.05, 29.6, 12, 400],
    ['battery-b12-16000', 3.9, 44.4, 16, 640],
  ]);

  assert.equal(multispectral.weightKg, 0.05);
  assert.equal(multispectral.averagePowerW, 1.716);

  assert.equal(api.agriculturalModules.length, 3);
  assert.equal(api.agriculturalModules.every((module) => module.family === 'liquid-tank'), true);
  assert.equal(api.agriculturalModules.every((module) => module.averagePowerW === undefined), true);
  assert.deepEqual(api.agriculturalModules.map((module) => [
    module.id, module.capacityL, module.emptyMassKg,
  ]), [
    ['tank-vega-5l', 5, 0.28],
    ['tank-vega-10l', 10, 0.45],
    ['tank-vega-15l', 15, 0.65],
  ]);
});

test('Phase 2.4.4 screenshot Hexa configuration yields the exact expected mass, thrust and warning state', () => {
  const config = hexaConfig();
  const accounting = api.calculatePayloadAccounting(config);
  close(accounting.dryMassKg, 10.563);
  close(accounting.currentTotalMassKg, 17.863);
  close(accounting.mtowMarginKg, 6.137);
  close(accounting.availablePayloadKg, 13.437);
  close(accounting.framePayloadUsagePercent, (7.3 / 15) * 100);
  close(accounting.currentFillPercent, 73);
  assert.deepEqual(accounting.limitingFactors, ['maximum-takeoff-mass', 'tank-capacity']);
  close(api.calculateTotalThrustKg(config), 27);
  close(api.calculateThrustToWeight(config), 27 / 17.863, 1e-9);
  close(api.calculateTotalMass(config), 17.863);
  close(api.calculateMassBreakdown(config).frameStructure.totalMassKg, 1.95);

  const validation = api.validateConfiguration(config);
  assert.deepEqual(validation.map((message) => [message.code, message.level]), [
    ['thrust-reserve-moderate', 'warning'],
  ]);
  const status = api.getConfigurationStatus(config);
  assert.equal(status.state, 'warning');
  assert.deepEqual(status.messages.map((message) => message.code), ['thrust-reserve-moderate']);
  const display = api.getDisplayResults(config);
  close(display.summary.totalMassKg, 17.863);
  close(display.summary.totalThrustKg, 27);
  assert.equal(typeof display.summary.estimatedFlightTimeMinutes, 'number');

  // Payload slider and zone propagation use the recalibrated Hexa profile and 10 L tank.
  const control = api.buildPayloadControlModel(config);
  assert.equal(control.mode, 'liquid');
  assert.equal(control.unit, 'L');
  assert.equal(control.max, 10);
  assert.equal(control.value, 7.3);
  assert.equal(control.fillPercent, 73);
  close(control.frameLoadPercent, (7.3 / 15) * 100);
  assert.equal(control.loadBand, 'green');
  assert.equal(control.overloaded, false);
  assert.equal(control.error, undefined);
  const zones = api.calculatePayloadZones(config);
  assert.equal(zones.mode, 'liquid');
  assert.equal(zones.sliderMax, 10);
  assert.equal(zones.currentState, 'warning');
  assert.deepEqual(zones.segments.map((segment) => [segment.start, segment.end, segment.state]), [
    [0, 6.35, 'valid'],
    [6.35, 10, 'warning'],
  ]);
  assert.equal(zones.segments.some((segment) => segment.state === 'invalid'), false,
    'full 10 L tank stays inside the recalibrated Hexa payload and MTOW limits');
});

test('Hexa M5010 with B6 still fails the 320 A continuous-current rule; B8 and B12 remain compatible', () => {
  const b6Config = hexaConfig({
    battery: byId(api.batteries, 'battery-b6-10000'),
    electronics: [...requiredElectronics, camera],
    payloadKg: 10,
  });
  close(api.calculateTotalMass(b6Config), 17.963);
  const power = api.calculateCurrentAndPower(b6Config);
  close(power.motorMaxCurrent, 360);
  close(power.totalMaxCurrent, 360 + power.electronicsCurrent, 1e-12);
  assert.ok(power.totalMaxCurrent > 360 && power.totalMaxCurrent < 361);
  assert.ok(power.totalMaxCurrent > byId(api.batteries, 'battery-b6-10000').maxContinuousCurrent);
  const currentMessages = api.validateCurrentRequirements(b6Config);
  assert.deepEqual(currentMessages.map((message) => [message.code, message.level]), [
    ['battery-continuous-current-too-low', 'error'],
  ]);
  assert.match(currentMessages[0].message, /360\.\d+ A required, 320\.0 A available/);
  assert.ok(api.validateConfiguration(b6Config).some((message) =>
    message.code === 'battery-continuous-current-too-low' && message.level === 'error'));
  assert.equal(api.getConfigurationStatus(b6Config).state, 'invalid');
  const batteryPreview = api.evaluateBatteryCompatibility(b6Config, 'battery-b6-10000');
  assert.equal(batteryPreview.state, 'incompatible');
  assert.deepEqual(batteryPreview.validationCodes, ['battery-continuous-current-too-low']);
  assert.equal(batteryPreview.mtowExceeded, false);

  for (const batteryId of ['battery-b8-12000', 'battery-b12-16000']) {
    const config = hexaConfig({
      battery: byId(api.batteries, batteryId),
      electronics: [...requiredElectronics, camera],
      payloadKg: 10,
    });
    assert.deepEqual(api.validateCurrentRequirements(config), [],
      `${batteryId} current rating covers the 6 x M5010 demand`);
    const errors = api.validateConfiguration(config).filter((message) => message.level === 'error');
    assert.deepEqual(errors, [], `${batteryId} has no electrical errors`);
    assert.equal(api.getConfigurationStatus(config).state, 'warning');
    assert.ok(api.calculateCurrentAndPower(config).totalMaxCurrent > 360,
      'compatibility comes from the battery rating, not a lowered motor current demand');
  }

  // The rule was not relaxed: M5010 stays at 60 A max and B6 at 320 A.
  assert.equal(byId(api.motors, 'motor-m5010').maxCurrent, 60);
  assert.equal(byId(api.batteries, 'battery-b6-10000').maxContinuousCurrent, 320);
});

test('Quad/X8 and Hexa/X12 tank selection rules and unavailable coaxial performance are preserved', () => {
  assert.deepEqual(api.getCompatibleAgriculturalModules({
    mission: 'agriculture', frame: vegaFrame, rotorCount: 4,
  }).map((module) => module.id), ['tank-vega-5l']);
  assert.deepEqual(api.getCompatibleAgriculturalModules({
    mission: 'agriculture', frame: vegaFrame, rotorCount: 6,
  }).map((module) => module.id), ['tank-vega-5l', 'tank-vega-10l', 'tank-vega-15l']);

  for (const armCount of [4, 6]) {
    const represented = armCount === 4 ? 8 : 12;
    const permittedTanks = armCount === 4 ? ['tank-vega-5l'] : ['tank-vega-5l', 'tank-vega-10l', 'tank-vega-15l'];
    const config = {
      ...hexaConfig({ rotorCount: armCount, battery: byId(api.batteries, 'battery-b12-16000') }),
      motor: coaxialMotor,
      propeller: byId(api.propellers, 'propeller-vega-v300'),
      esc: byId(api.escs, 'esc-v70'),
      electronics: [...requiredElectronics, camera],
      agriculturalModule: undefined,
      payloadKg: 0,
    };
    const profile = api.resolvePropulsionProfile(config);
    assert.equal(profile.architecture, 'coaxial');
    assert.equal(profile.armCount, armCount);
    assert.equal(profile.representedRotorCount, represented);
    assert.equal(profile.validatedPerformanceDataAvailable, false);

    for (const tank of [tank5, tank10, tank15]) {
      assert.equal(api.canInstallAgriculturalModule(tank, { ...config, agriculturalModule: tank }),
        permittedTanks.includes(tank.id), `${armCount}-arm coaxial ${tank.id}`);
    }

    const fullTank = armCount === 4 ? tank5 : tank15;
    const capacity = armCount === 4 ? 5 : 15;
    const fullConfig = { ...config, agriculturalModule: fullTank, payloadKg: capacity };
    const validation = api.validateConfiguration(fullConfig);
    assert.deepEqual(validation.map((message) => message.code), ['coaxial-concept-unavailable']);
    assert.equal(api.getConfigurationStatus(fullConfig).state, 'warning');
    assert.equal(api.calculateTotalMass(fullConfig), undefined);
    assert.equal(api.calculateTotalThrustKg(fullConfig), undefined);
    assert.equal(api.calculateThrustToWeight(fullConfig), undefined);
    assert.equal(api.calculateEstimatedFlightTimeMinutes(fullConfig), undefined);
    const current = api.calculateCurrentAndPower(fullConfig);
    assert.equal(current.totalMaxCurrent, undefined);
    assert.equal(current.averagePowerW, undefined);
  }
});

test('reusable agricultural equipment mass and power accounting handles missing, estimated and powered entries', () => {
  const base = baseQuad();
  const baseCurrent = api.calculateCurrentAndPower(base);
  assert.deepEqual(baseCurrent.auxiliaryPowerW, baseCurrent.electronicsPowerW);

  const equipment = {
    id: 'synthetic-equipment',
    name: 'Synthetic Sprayer Module',
    family: 'equipment',
    emptyMassKg: 0.8,
    massEstimated: true,
    compatibleFrameIds: ['frame-aster-680'],
    compatibleRotorCounts: [4, 6],
    missionIds: ['agriculture', 'custom'],
    slot: 'underbody-payload',
  };

  // Passive liquid tanks retain 0 W additional auxiliary power.
  const tankConfig = { ...base, agriculturalModule: tank5 };
  assert.equal(api.calculateAgriculturalModuleMassKg(tankConfig), 0.28);
  assert.equal(api.calculateAgriculturalModulePowerW(tankConfig), 0);
  close(api.calculateAuxiliaryPowerW(tankConfig), baseCurrent.electronicsPowerW);
  close(api.calculateAuxiliaryPowerW(tankConfig), api.calculateCurrentAndPower(tankConfig).electronicsPowerW);
  assert.equal(api.missingPowerComponents(tankConfig).length, 0);
  close(api.calculateCurrentAndPower(tankConfig).totalMaxCurrent, baseCurrent.totalMaxCurrent);

  // Equipment with mass but no power specification never silently consumes zero.
  const missingPower = { ...base, agriculturalModule: equipment };
  assert.equal(api.calculateAgriculturalModuleMassKg(missingPower), 0.8);
  close(api.calculateTotalMass(missingPower), api.calculateTotalMass(base) + 0.8);
  assert.equal(api.calculateAgriculturalModulePowerW(missingPower), undefined);
  assert.equal(api.calculateAuxiliaryPowerW(missingPower), undefined);
  assert.deepEqual(api.missingPowerComponents(missingPower), ['Synthetic Sprayer Module']);
  const missingPowerCalculation = api.calculateCurrentAndPower(missingPower);
  close(missingPowerCalculation.electronicsPowerW, baseCurrent.electronicsPowerW);
  assert.equal(missingPowerCalculation.agriculturalModulePowerW, undefined);
  assert.equal(missingPowerCalculation.auxiliaryPowerW, undefined);
  assert.equal(missingPowerCalculation.auxiliaryCurrent, undefined);
  assert.equal(missingPowerCalculation.totalAverageCurrent, undefined);
  assert.equal(missingPowerCalculation.totalMaxCurrent, undefined);
  assert.equal(missingPowerCalculation.averagePowerW, undefined);
  assert.equal(api.calculateEstimatedHoverPowerW(missingPower), undefined);
  assert.ok(api.validateConfiguration(missingPower).some((message) =>
    message.code === 'calculation-data-missing' && message.level === 'warning'));
  assert.equal(api.getConfigurationStatus(missingPower).state, 'warning');
  const missingPowerMassStatus = api.getMassAccountingStatus(missingPower);
  assert.equal(missingPowerMassStatus.complete, true);
  assert.deepEqual(missingPowerMassStatus.missing, []);
  assert.ok(missingPowerMassStatus.estimated.includes('Synthetic Sprayer Module mass'));

  // Missing mass is surfaced, not invented.
  const missingMass = {
    ...base,
    agriculturalModule: { ...equipment, id: 'synthetic-missing-mass', name: 'Synthetic Missing-Mass Module', emptyMassKg: undefined },
  };
  assert.equal(api.calculateAgriculturalModuleMassKg(missingMass), undefined);
  const missingMassStatus = api.getMassAccountingStatus(missingMass);
  assert.equal(missingMassStatus.complete, false);
  assert.ok(missingMassStatus.missing.includes('Synthetic Missing-Mass Module mass'));
  assert.ok(api.validateConfiguration(missingMass).some((message) => message.code === 'calculation-data-missing'));
  assert.equal(api.calculateEstimatedHoverPowerW(missingMass), undefined);

  // Invalid power values are rejected with the same explicit missing-data semantics.
  const invalidPower = {
    ...base,
    agriculturalModule: { ...equipment, id: 'synthetic-invalid-power', name: 'Synthetic Invalid-Power Module', averagePowerW: -5 },
  };
  assert.equal(api.calculateAgriculturalModulePowerW(invalidPower), undefined);
  assert.deepEqual(api.missingPowerComponents(invalidPower), ['Synthetic Invalid-Power Module']);
  assert.equal(api.calculateCurrentAndPower(invalidPower).totalMaxCurrent, undefined);
  assert.equal(api.calculateEstimatedHoverPowerW(invalidPower), undefined);
  assert.ok(api.validateConfiguration(invalidPower).some((message) =>
    message.code === 'calculation-data-missing' && message.level === 'warning'));

  // Powered equipment contributes estimated mass, power, current and hover load.
  const powered = {
    ...equipment,
    id: 'synthetic-powered-equipment',
    name: 'Synthetic Powered Sprayer',
    averagePowerW: 120,
    powerEstimated: true,
  };
  const poweredConfig = { ...base, agriculturalModule: powered };
  assert.equal(api.calculateAgriculturalModuleMassKg(poweredConfig), 0.8);
  assert.equal(api.calculateAgriculturalModulePowerW(poweredConfig), 120);
  close(api.calculateTotalMass(poweredConfig), api.calculateTotalMass(base) + 0.8);
  close(api.calculateAuxiliaryPowerW(poweredConfig), baseCurrent.electronicsPowerW + 120);
  const poweredCurrent = api.calculateCurrentAndPower(poweredConfig);
  const batteryVoltage = byId(api.batteries, 'battery-b6-10000').voltage;
  close(poweredCurrent.electronicsPowerW, 11.3);
  close(poweredCurrent.agriculturalModulePowerW, 120);
  close(poweredCurrent.auxiliaryPowerW, 131.3);
  close(poweredCurrent.auxiliaryCurrent, 131.3 / batteryVoltage);
  close(poweredCurrent.totalMaxCurrent, poweredCurrent.motorMaxCurrent + 131.3 / batteryVoltage);
  close(poweredCurrent.totalAverageCurrent, poweredCurrent.motorAverageCurrent + 131.3 / batteryVoltage);
  close(poweredCurrent.averagePowerW, batteryVoltage * poweredCurrent.totalAverageCurrent);

  const zeroPowerConfig = {
    ...poweredConfig,
    agriculturalModule: { ...powered, id: 'synthetic-zero-power-equipment', averagePowerW: 0 },
  };
  close(api.calculateEstimatedHoverPowerW(poweredConfig)
    - api.calculateEstimatedHoverPowerW(zeroPowerConfig), 120);
  close(api.calculateCurrentAndPower(poweredConfig).totalMaxCurrent
    - api.calculateCurrentAndPower(zeroPowerConfig).totalMaxCurrent, 120 / batteryVoltage);
  close(api.calculateCurrentAndPower(poweredConfig).averagePowerW
    - api.calculateCurrentAndPower(zeroPowerConfig).averagePowerW, 120);
  assert.deepEqual(api.validateConfiguration(poweredConfig), []);
  assert.equal(api.getConfigurationStatus(poweredConfig).state, 'valid');

  const poweredMassStatus = api.getMassAccountingStatus(poweredConfig);
  assert.equal(poweredMassStatus.complete, true);
  assert.deepEqual(poweredMassStatus.missing, []);
  assert.ok(poweredMassStatus.estimated.includes('Synthetic Powered Sprayer mass'));
  assert.ok(poweredMassStatus.estimated.includes('Synthetic Powered Sprayer power'));

  const breakdown = api.calculateMassBreakdown(poweredConfig);
  const moduleCategory = breakdown.categories.find((category) => category.id === 'agriculturalModule');
  const moduleItem = moduleCategory.items.find((item) => item.id === 'agriculturalModule:synthetic-powered-equipment');
  assert.ok(moduleItem);
  assert.equal(moduleItem.name, 'Synthetic Powered Sprayer (mass)');
  close(moduleItem.totalMassKg, 0.8);
  assert.equal(moduleItem.status, 'estimated');
  assert.equal(moduleItem.includedInTotal, true);
  assert.match(moduleItem.note, /Agricultural equipment mass counted once/);

  // No synthetic equipment is present in the production catalogue.
  assert.equal(api.agriculturalModules.some((module) => module.family === 'equipment'), false);
});
