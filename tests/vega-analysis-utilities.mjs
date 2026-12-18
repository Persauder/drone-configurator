import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import * as analysis from '../scripts/analysis/vega-analysis.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const modules = [
  'configurator/payloadZones',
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
  'configurator/electronicsAccounting',
  'configurator/motorPropellerProfiles',
  'configurator/specificationProvenance',
  'configurator/massAccountingProvenance',
  'configurator/catalogueQuality',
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
  'data/motorPropellerProfiles',
  'ui/payloadSliderView',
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

function makeConfig(overrides = {}) {
  return {
    mission: 'custom',
    frame: byId(api.frames, 'frame-aster-680'),
    rotorCount: 4,
    motor: byId(api.motors, 'motor-m4012'),
    propeller: byId(api.propellers, 'propeller-vega-v280'),
    esc: byId(api.escs, 'esc-v55'),
    battery: byId(api.batteries, 'battery-b6-10000'),
    electronics: [...required, camera],
    agriculturalModule: byId(api.agriculturalModules, 'tank-vega-5l'),
    savedPayloadKg: 0,
    payloadKg: 0,
    ...overrides,
  };
}

const syntheticScenario = {
  id: 'synthetic-test-scenario',
  frameProfiles: {
    4: { frameMassKg: 1.45, maxPayloadKg: 5, maxTakeoffWeightKg: 12, maxPropellerDiameterInch: 30 },
    6: { frameMassKg: 1.9, maxPayloadKg: 15, maxTakeoffWeightKg: 24, maxPropellerDiameterInch: 30 },
  },
  componentOverrides: {
    motor: { 'motor-m5010': { maxThrustKg: 5.1 } },
  },
  motorAdditions: [
    {
      id: 'motor-synthetic-test',
      name: 'Synthetic test motor',
      weightKg: 0.6,
      kv: 100,
      minVoltage: 22.2,
      maxVoltage: 50.4,
      averageCurrent: 26,
      maxCurrent: 52,
      maxThrustKg: 8,
    },
  ],
};

test('scenario preparation applies request-local overrides without mutating production or source configuration', () => {
  const source = analysis.deepFreeze(makeConfig());
  const snapshot = JSON.stringify(source);
  const scenario = analysis.deepFreeze(syntheticScenario);
  const options = analysis.buildScenarioFrameProfileOptions(api, scenario);
  const prepared = analysis.applyScenarioToConfiguration(source, scenario);
  assert.equal(JSON.stringify(source), snapshot, 'source configuration must remain unchanged');
  assert.equal(JSON.stringify(scenario), JSON.stringify(syntheticScenario), 'scenario definition untouched');
  assert.notEqual(prepared, source);
  assert.equal(prepared.propeller, source.propeller);
  assert.equal(prepared.esc, source.esc);
  assert.equal(options.profiles.length, 2);
  const quadSpec = api.resolveFrameSpecificationForConfiguration(source, options);
  assert.equal(quadSpec.frameMassKg, 1.45);
  assert.equal(quadSpec.maxPayloadKg, 5);
  assert.equal(quadSpec.maxTakeoffWeightKg, 12);
  assert.equal(quadSpec.estimated, true);
  const hexaSpec = api.resolveFrameSpecificationForConfiguration({ ...source, rotorCount: 6 }, options);
  assert.equal(hexaSpec.frameMassKg, 1.9);
  assert.equal(hexaSpec.maxPayloadKg, 15);
  // Production profile data are unchanged.
  const productionQuad = api.frameLayoutProfiles.find((profile) => profile.frameId === 'frame-aster-680' && profile.armCount === 4);
  assert.equal(productionQuad.frameMassKg, 1.5);
  assert.equal(productionQuad.maxPayloadKg, 5);
  assert.equal(productionQuad.maxTakeoffWeightKg, 12);

  // Component overrides clone only the targeted component.
  const hexaSource = makeConfig({ rotorCount: 6, motor: byId(api.motors, 'motor-m5010'), propeller: byId(api.propellers, 'propeller-vega-v300'), esc: byId(api.escs, 'esc-v70'), battery: byId(api.batteries, 'battery-b12-16000'), agriculturalModule: byId(api.agriculturalModules, 'tank-vega-15l'), electronics: [...required, camera, multispectral] });
  const frozenHexa = analysis.deepFreeze(hexaSource);
  const hexaSnapshot = JSON.stringify(frozenHexa);
  const preparedHexa = analysis.applyScenarioToConfiguration(frozenHexa, scenario);
  assert.equal(preparedHexa.motor.maxThrustKg, 5.1);
  assert.equal(frozenHexa.motor.maxThrustKg, 4.5);
  assert.equal(JSON.stringify(frozenHexa), hexaSnapshot);
  assert.equal(byId(api.motors, 'motor-m5010').maxThrustKg, 4.5);

  const newMotorConfig = makeConfig({ motor: syntheticScenario.motorAdditions[0] });
  const preparedNew = analysis.applyScenarioToConfiguration(newMotorConfig, scenario);
  assert.equal(preparedNew.motor.id, 'motor-synthetic-test');
  assert.equal(preparedNew.motor.maxThrustKg, 8);
  assert.equal(newMotorConfig.motor.maxThrustKg, 8);
  assert.equal(api.motors.some((motor) => motor.id === 'motor-synthetic-test'), false);
});

test('evaluateVegaConfiguration matches direct production calculations and preserves electrical separation', () => {
  const config = makeConfig({ payloadKg: 0.5 });
  const evaluation = analysis.evaluateVegaConfiguration(api, config, undefined);
  const accounting = api.calculatePayloadAccounting(config, undefined);
  const status = api.getConfigurationStatus(config, undefined);
  const summary = api.calculateBasicSummary(config, undefined);
  assert.equal(evaluation.layout, 'Quad');
  assert.equal(evaluation.armCount, 4);
  assert.equal(evaluation.validationState, status.state);
  assert.equal(evaluation.dryMassKg, accounting.dryMassKg);
  assert.equal(evaluation.currentTotalMassKg, accounting.currentTotalMassKg);
  assert.equal(evaluation.availablePayloadKg, accounting.availablePayloadKg);
  assert.equal(evaluation.totalThrustKg, summary.totalThrustKg);
  assert.equal(evaluation.thrustToWeight, summary.thrustToWeight);
  assert.equal(evaluation.displayedEstimatedFlightTimeMinutes, api.getDisplayResults(config, undefined).summary.estimatedFlightTimeMinutes);
  assert.deepEqual(evaluation.limitingFactors, [...accounting.limitingFactors]);
  assert.equal(evaluation.electricalCompatible, true);
  assert.equal(evaluation.voltageCompatible, true);
  assert.equal(evaluation.currentCompatible, true);

  // Unrelated electrical incompatibility must remain separate from frame/MTOW state.
  const incompatible = makeConfig({
    motor: byId(api.motors, 'motor-m3508'),
    esc: byId(api.escs, 'esc-v40'),
    battery: byId(api.batteries, 'battery-b12-16000'),
  });
  const incompatibleEval = analysis.evaluateVegaConfiguration(api, incompatible, undefined);
  assert.equal(incompatibleEval.electricalCompatible, false);
  assert.equal(incompatibleEval.voltageCompatible, false);
  assert.ok(incompatibleEval.voltageErrorCodes.includes('battery-voltage-too-high'));
  assert.ok(incompatibleEval.validationCodes.includes('battery-voltage-too-high'));

  // Battery-current error on a Hexa M5010/B6 pairing stays a separate current finding.
  const currentLimited = makeConfig({
    rotorCount: 6,
    motor: byId(api.motors, 'motor-m5010'),
    propeller: byId(api.propellers, 'propeller-vega-v300'),
    esc: byId(api.escs, 'esc-v70'),
    battery: byId(api.batteries, 'battery-b6-10000'),
    agriculturalModule: byId(api.agriculturalModules, 'tank-vega-10l'),
    payloadKg: 7.3,
  });
  const currentEval = analysis.evaluateVegaConfiguration(api, currentLimited, undefined);
  assert.equal(currentEval.voltageCompatible, true);
  assert.equal(currentEval.currentCompatible, false);
  assert.ok(currentEval.currentErrorCodes.includes('battery-continuous-current-too-low'));
  assert.equal(currentEval.layout, 'Hexa');
  assert.ok(Math.abs(currentEval.payloadKg - 7.3) < 1e-12);

  // Coaxial concepts keep calculations unavailable.
  const coaxial = makeConfig({ motor: byId(api.motors, 'motor-vega-coaxial-reinforced') });
  const coaxialEval = analysis.evaluateVegaConfiguration(api, coaxial, undefined);
  assert.equal(coaxialEval.coaxial, true);
  assert.equal(coaxialEval.dryMassKg, undefined);
  assert.equal(coaxialEval.totalThrustKg, undefined);
  assert.equal(coaxialEval.thrustToWeight, undefined);
  assert.equal(coaxialEval.displayedEstimatedFlightTimeMinutes, undefined);
  assert.ok(coaxialEval.validationCodes.includes('coaxial-concept-unavailable'));

  // Aster 450 legacy baseline remains unchanged.
  const aster = {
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
  const asterEval = analysis.evaluateVegaConfiguration(api, aster, undefined);
  assert.ok(Math.abs(asterEval.currentTotalMassKg - 1.338) < 1e-9);
  assert.ok(Math.abs(asterEval.totalThrustKg - 3.4) < 1e-9);
  assert.equal(asterEval.validationState, 'valid');
});

test('baseline matrix builder reproduces all 3,240 scenarios and production state totals', () => {
  const cases = analysis.buildVegaMatrixCases(api);
  assert.equal(cases.length, 3240);
  assert.equal(new Set(cases.map((item) => item.key)).size, 3240);
  assert.equal(cases[0].key, 'Quad|motor-m3508|propeller-vega-v240|esc-v40|battery-b6-10000|tank-vega-5l|STANDARD_RGB|0%');
  assert.equal(cases[3239].key, 'Hexa|motor-m5010|propeller-vega-v300|esc-v70|battery-b12-16000|tank-vega-15l|RGB+MULTISPECTRAL|100%');
  const matrix = analysis.evaluateVegaMatrix(api, { id: 'baseline-test' });
  assert.deepEqual(matrix.summary.states, { valid: 548, warning: 395, invalid: 2297, unknown: 0 });
  assert.equal(matrix.rows.length, 3240);
  assert.equal(matrix.summary.byLayout.Quad.rows, 810);
  assert.equal(matrix.summary.byLayout.Hexa.rows, 2430);
  assert.equal(matrix.summary.byElectronics.STANDARD_RGB.rows, 1620);
  assert.equal(matrix.summary.byElectronics['RGB+MULTISPECTRAL'].rows, 1620);
  assert.equal(matrix.summary.byTank['tank-vega-5l'].rows, 1620);
  assert.equal(matrix.summary.byTank['tank-vega-10l'].rows, 810);
  assert.equal(matrix.summary.byTank['tank-vega-15l'].rows, 810);
  assert.equal(matrix.summary.byTank['tank-vega-10l'].fullTankStates.invalid, 126);
  assert.equal(matrix.summary.byFill['0%'].states.valid, 222);
  assert.equal(matrix.summary.byFill['100%'].states.invalid, 516);
  assert.equal(matrix.summary.errorCodeCounts['frame-payload-exceeded'], undefined,
    'Phase 2.4.4 payload ratings cover every supplied tank capacity');
  assert.equal(matrix.summary.errorCodeCounts['frame-mtow-exceeded'], 120);
  assert.equal(matrix.summary.byBattery['battery-b12-16000'].states.valid, 78);
});

test('scenario matrix evaluation is isolated and leaves production catalogue and baseline untouched', () => {
  const productionSnapshot = JSON.stringify({
    frames: api.frames,
    motors: api.motors,
    propellers: api.propellers,
    escs: api.escs,
    batteries: api.batteries,
    electronics: api.electronics,
    agriculturalModules: api.agriculturalModules,
    frameLayoutProfiles: api.frameLayoutProfiles,
    frameMassProfiles: api.frameMassProfiles,
  });
  const scenario = analysis.deepFreeze(syntheticScenario);
  const result = analysis.evaluateVegaMatrix(api, scenario);
  assert.equal(result.rows.length, 3240);
  assert.equal(result.summary.states.valid + result.summary.states.warning + result.summary.states.invalid + result.summary.states.unknown, 3240);
  assert.equal(result.summary.rows, 3240);
  assert.equal(result.rows.every((row) => row.frameMassKg === 1.45 || row.frameMassKg === 1.9), true);
  assert.equal(result.rows.every((row) => row.maximumTakeoffMassKg === 12 || row.maximumTakeoffMassKg === 24), true);
  assert.equal(JSON.stringify({
    frames: api.frames,
    motors: api.motors,
    propellers: api.propellers,
    escs: api.escs,
    batteries: api.batteries,
    electronics: api.electronics,
    agriculturalModules: api.agriculturalModules,
    frameLayoutProfiles: api.frameLayoutProfiles,
    frameMassProfiles: api.frameMassProfiles,
  }), productionSnapshot);
  const baselineAfter = analysis.evaluateVegaMatrix(api, { id: 'baseline-after' });
  assert.deepEqual(baselineAfter.summary.states, { valid: 548, warning: 395, invalid: 2297, unknown: 0 });
});

test('payload range evaluation scans every selectable value without assuming monotonicity', () => {
  const config = makeConfig({ payloadKg: 0 });
  const frozen = analysis.deepFreeze(config);
  const snapshot = JSON.stringify(frozen);
  const range = analysis.evaluatePayloadRange(api, frozen, undefined);
  assert.equal(JSON.stringify(frozen), snapshot);
  assert.equal(range.mode, 'liquid');
  assert.equal(range.sliderMin, 0);
  assert.equal(range.sliderMax, 5);
  assert.equal(range.sliderStep, 0.05);
  assert.equal(range.evaluatedPointCount, 101);
  assert.equal(range.nonMonotonic, false);
  assert.equal(range.maximumFillPassingNoErrors, 5);
  assert.equal(range.maximumFillPassingNoWarnings, 2.55);
  assert.equal(range.firstInvalidValue, null);
  const atMax = { ...config, payloadKg: range.maximumFillPassingNoErrors };
  const above = { ...config, payloadKg: range.maximumFillPassingNoErrors + 0.05 };
  assert.equal(api.getConfigurationStatus(atMax, undefined).state, 'warning',
    'full 5 L tank has no errors but retains a thrust-reserve warning');
  assert.equal(api.getConfigurationStatus(above, undefined).state, 'invalid',
    'payload beyond tank capacity is invalid');
  const atNoWarning = { ...config, payloadKg: range.maximumFillPassingNoWarnings };
  const firstWarning = { ...config, payloadKg: range.maximumFillPassingNoWarnings + 0.05 };
  assert.equal(api.getConfigurationStatus(atNoWarning, undefined).state, 'valid');
  assert.equal(api.getConfigurationStatus(firstWarning, undefined).state, 'warning');
  assert.ok(range.segments.length >= 1);
  assert.equal(range.segments[0].start, 0);
  assert.equal(range.segments.at(-1).end, 5);

  // Coaxial/unavailable range stays unknown with no fabricated marker/limit.
  const coaxial = makeConfig({ motor: byId(api.motors, 'motor-vega-coaxial-reinforced') });
  const coaxialRange = analysis.evaluatePayloadRange(api, coaxial, undefined);
  assert.equal(coaxialRange.maximumMassLimitedFill, undefined);
  assert.equal(coaxialRange.maximumFillPassingNoErrors, null);
  assert.equal(coaxialRange.stateCounts.unknown > 0, true);
  assert.equal(coaxialRange.currentAccounting.conceptual, true);
});

test('hypothetical parallel battery helper doubles mass/energy/current non-mutating and does not assume double endurance', () => {
  const config = analysis.deepFreeze(makeConfig());
  const snapshot = JSON.stringify(config);
  const dual = analysis.applyHypotheticalParallelBattery(config, 2);
  assert.equal(JSON.stringify(config), snapshot);
  assert.notEqual(dual.battery, config.battery);
  assert.equal(dual.battery.id, 'battery-b6-10000-hypothetical-parallel-x2');
  assert.equal(dual.battery.weightKg, config.battery.weightKg * 2);
  assert.equal(dual.battery.capacityAh, config.battery.capacityAh * 2);
  assert.equal(dual.battery.maxContinuousCurrent, config.battery.maxContinuousCurrent * 2);
  assert.equal(dual.battery.voltage, config.battery.voltage);
  assert.equal(api.calculateBatteryEnergyWh(dual), api.calculateBatteryEnergyWh(config) * 2);
  const singleEval = analysis.evaluateVegaConfiguration(api, config, undefined);
  const dualEval = analysis.evaluateVegaConfiguration(api, dual, undefined);
  assert.ok(dualEval.dryMassKg > singleEval.dryMassKg);
  assert.ok(dualEval.displayedEstimatedFlightTimeMinutes > singleEval.displayedEstimatedFlightTimeMinutes);
  assert.ok(dualEval.displayedEstimatedFlightTimeMinutes < singleEval.displayedEstimatedFlightTimeMinutes * 2);
  assert.throws(() => analysis.applyHypotheticalParallelBattery(config, 1), /greater than 1/);
  const noBattery = { ...config, battery: undefined };
  assert.equal(analysis.applyHypotheticalParallelBattery(noBattery, 2), noBattery);
});
