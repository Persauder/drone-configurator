import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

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

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const nested of Object.values(value)) deepFreeze(nested);
  return value;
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

const SYNTHETIC_FRAME_ID = 'frame-synthetic-zones-451';
function syntheticFixture(overrides = {}, profileOptions = {}) {
  const profile = {
    frameId: SYNTHETIC_FRAME_ID,
    armCount: 4,
    frameMassKg: 2.5,
    maxPayloadKg: 3,
    maxTakeoffWeightKg: 7.5,
    maxPropellerDiameterInch: 12,
    specificationSource: 'synthetic zone fixture',
    estimated: false,
    ...profileOptions,
  };
  const options = { profiles: [profile] };
  const config = makeConfig({
    frame: {
      id: SYNTHETIC_FRAME_ID,
      name: 'Synthetic Zone Frame',
      weightKg: profile.frameMassKg,
      allowedRotorCounts: [4],
      maxPayloadKg: profile.maxPayloadKg,
      maxTakeoffWeightKg: profile.maxTakeoffWeightKg,
      maxPropellerDiameterInch: profile.maxPropellerDiameterInch,
    },
    rotorCount: 4,
    motor: byId(api.motors, 'motor-m4012'),
    propeller: byId(api.propellers, 'propeller-p9045'),
    esc: byId(api.escs, 'esc-v55'),
    battery: byId(api.batteries, 'battery-b6-10000'),
    electronics: [...required],
    agriculturalModule: tank5,
    payloadKg: 0,
    ...overrides,
  });
  return { config, options };
}

function profileOverrideOptions(frameId, armCount, overrides) {
  const base = api.frameLayoutProfiles.find((profile) =>
    profile.frameId === frameId && profile.armCount === armCount);
  assert.ok(base);
  return { profiles: [{ ...base, ...overrides }] };
}

function directZoneState(configuration, options) {
  const messages = api.validateConfiguration(configuration, options);
  const errors = messages.filter((message) => message.level === 'error');
  const warnings = messages.filter((message) => message.level === 'warning');
  const missingSelections = api.getMissingRequiredSelections(configuration, options);
  const massStatus = api.getMassAccountingStatus(configuration, options);
  const conceptual = api.isCoaxialConcept(configuration);
  if (errors.length > 0) return 'invalid';
  if (missingSelections.length > 0 || !massStatus.complete || conceptual) return 'unknown';
  if (warnings.length > 0) return 'warning';
  return 'valid';
}

function sampleValues(zones) {
  const values = [];
  const step = zones.sliderStep;
  const span = zones.sliderMax - zones.sliderMin;
  if (!(span > 0) || !(step > 0)) return [zones.sliderMin];
  const count = Math.floor(span / step + 1e-9);
  for (let index = 0; index <= count; index++) {
    values.push(Number((zones.sliderMin + index * step).toFixed(9)));
  }
  if (Math.abs(values[values.length - 1] - zones.sliderMax) > 1e-9) {
    values.push(zones.sliderMax);
  } else {
    values[values.length - 1] = zones.sliderMax;
  }
  return values;
}

function segmentForValue(zones, value) {
  for (let index = 0; index < zones.segments.length; index++) {
    const segment = zones.segments[index];
    const last = index === zones.segments.length - 1;
    if (value >= segment.start - 1e-9
      && (value < segment.end - 1e-9 || (last && value <= segment.end + 1e-9))) {
      return segment;
    }
  }
  // Special final half-step boundary segment.
  return zones.segments[zones.segments.length - 1];
}

function assertZoneContinuity(zones) {
  assert.ok(Array.isArray(zones.segments));
  assert.ok(zones.segments.length > 0);
  const first = zones.segments[0];
  const last = zones.segments[zones.segments.length - 1];
  assertClose(first.start, zones.sliderMin, TOLERANCE, 'first segment starts at slider min');
  assertClose(last.end, zones.sliderMax, TOLERANCE, 'last segment ends at slider max');
  assertClose(first.startPercent, 0, 1e-7);
  assertClose(last.endPercent, 100, 1e-7);
  for (let index = 0; index < zones.segments.length; index++) {
    const segment = zones.segments[index];
    assert.ok(['valid', 'warning', 'invalid', 'unknown'].includes(segment.state));
    assert.ok(segment.end >= segment.start - TOLERANCE);
    if (zones.sliderMax > zones.sliderMin) {
      assert.ok(segment.end > segment.start, `segment ${index} must have positive width`);
    }
    assert.equal(segment.color, api.PAYLOAD_ZONE_COLORS[segment.state]);
    assert.equal(segment.label, api.PAYLOAD_ZONE_LABELS[segment.state]);
    assert.ok(Array.isArray(segment.validationCodes));
    assert.ok(segment.explanation.length > 0);
    if (index > 0) {
      const previous = zones.segments[index - 1];
      assertClose(segment.start, previous.end, TOLERANCE, 'segments must be contiguous without gaps');
      assertClose(segment.startPercent, previous.endPercent, 1e-7);
      assert.notEqual(segment.state, previous.state, 'adjacent identical states must be merged');
    }
  }
}

function assertSamplesMatchDirectValidation(zones, configuration, options) {
  if (zones.sliderMax <= zones.sliderMin) return;
  for (const value of sampleValues(zones)) {
    const candidate = { ...configuration, payloadKg: value };
    const expected = directZoneState(candidate, options);
    const segment = segmentForValue(zones, value);
    assert.equal(segment.state, expected,
      `sample ${value} expected ${expected} zone state, got ${segment.state}`);
  }
}

test('fully valid range, exact frame limit boundary and zone continuity', () => {
  const config = safeAster();
  const zones = api.calculatePayloadZones(config);
  assert.equal(zones.mode, 'standard');
  assert.equal(zones.unit, 'kg');
  assert.equal(zones.displayUnit, 'kg');
  assertClose(zones.sliderMin, 0);
  assertClose(zones.sliderMax, 1);
  assertClose(zones.min, 0);
  assertClose(zones.max, 1);
  assertClose(zones.step, 0.1);
  assert.equal(zones.sliderStep, 0.1);
  assert.equal(zones.segments.length, 1);
  assert.equal(zones.segments[0].state, 'valid');
  assertClose(zones.segments[0].start, 0);
  assertClose(zones.segments[0].end, 1);
  assert.deepEqual(zones.segments[0].validationCodes, []);
  assert.equal(zones.fullyValid, true);
  assert.equal(zones.fullyInvalid, false);
  assert.equal(zones.allUnknown, false);
  assert.equal(zones.missingData, false);
  assert.equal(zones.estimated, false);
  assert.equal(zones.estimatedDataStatus, 'not-estimated');
  assert.equal(zones.currentState, 'valid');
  assert.equal(zones.currentSelection, 0);
  assertClose(zones.availableMassBasedPayloadLimit, 1);
  assertClose(zones.availablePayloadLimit, 1);
  assertClose(zones.availablePayloadKg, 1);
  assert.ok(zones.massLimitMarker);
  assertClose(zones.massLimitMarker.value, 1);
  assertClose(zones.massLimitMarker.positionPercent, 100);
  assert.equal(zones.massLimitMarker.unit, 'kg');
  assert.match(zones.massLimitMarker.label, /Mass limit: 1 kg/);
  assert.match(zones.massLimitMarker.tooltip, /Not a guaranteed safe flight limit/i);
  assert.equal(zones.massLimitMarker.notGuaranteedSafeLimit, true);
  assert.equal(zones.massLimitMarker.limitingFactor, 'frame-payload-limit');
  assert.deepEqual(zones.quickFillPercentages, []);
  assert.deepEqual(zones.quickFillValues, []);
  assertZoneContinuity(zones);
  assertSamplesMatchDirectValidation(zones, config);

  // Exact frame limit remains valid; confirmed excess beyond tolerance is invalid.
  const exact = api.calculatePayloadZones({ ...config, payloadKg: 1 });
  assert.equal(exact.currentState, 'valid');
  assert.equal(exact.currentSliderValue, 1);
  const within = api.calculatePayloadZones({ ...config, payloadKg: 1 + 5e-10 });
  assert.equal(within.currentState, 'valid');
  const over = api.calculatePayloadZones({ ...config, payloadKg: 1 + 2e-9 });
  assert.equal(over.currentState, 'invalid');
});

test('MTOW-limited range, exact MTOW tolerance and marker between selectable steps', () => {
  const vega = safeVega({
    motor: byId(api.motors, 'motor-m5010'),
    propeller: byId(api.propellers, 'propeller-vega-v300'),
    esc: byId(api.escs, 'esc-v70'),
    battery: byId(api.batteries, 'battery-b12-16000'),
  });
  const zones = api.calculatePayloadZones(vega);
  assert.equal(zones.mode, 'standard');
  assertClose(zones.sliderMin, 0);
  assertClose(zones.sliderMax, 5);
  assert.equal(zones.segments.length, 3);
  assert.equal(zones.segments[0].state, 'valid');
  assert.equal(zones.segments[1].state, 'warning');
  assert.equal(zones.segments[2].state, 'invalid');
  assert.ok(zones.segments[2].validationCodes.includes('frame-mtow-exceeded'));
  assertClose(zones.segments[0].start, 0);
  assertClose(zones.segments[0].end, 3);
  assertClose(zones.segments[1].start, 3);
  assertClose(zones.segments[1].end, 3.8);
  assertClose(zones.segments[2].start, 3.8);
  assertClose(zones.segments[2].end, 5);
  assertZoneContinuity(zones);
  assertSamplesMatchDirectValidation(zones, vega);

  assert.ok(zones.massLimitMarker);
  assertClose(zones.massLimitMarker.value, 3.717);
  assertClose(zones.massLimitMarker.positionPercent, (3.717 / 5) * 100);
  assert.notEqual(zones.massLimitMarker.value, 3.7, 'marker must not be snapped to slider steps');
  assert.match(zones.massLimitMarker.label, /Mass limit: 3\.72 kg/);
  assert.match(zones.massLimitMarker.tooltip, /maximum takeoff mass/i);
  assert.equal(zones.massLimitMarker.limitingFactor, 'maximum-takeoff-mass');
  assert.equal(zones.currentState, 'valid');
  assert.equal(api.calculatePayloadZones({ ...vega, payloadKg: 2.9 }).currentState, 'valid');
  assert.equal(api.calculatePayloadZones({ ...vega, payloadKg: 3 }).currentState, 'warning');
  assert.equal(api.calculatePayloadZones({ ...vega, payloadKg: 3.7 }).currentState, 'warning');
  assert.equal(api.calculatePayloadZones({ ...vega, payloadKg: 3.8 }).currentState, 'invalid');

  // Exact MTOW boundary with a synthetic request-local override and tolerance check.
  const exactMtowOptions = profileOverrideOptions('frame-aster-450', 4, {
    maxPayloadKg: 1,
    maxTakeoffWeightKg: 1.463 + 0.5,
  });
  const exactConfig = safeAster({ payloadKg: 0.5 });
  const exactZones = api.calculatePayloadZones(exactConfig, exactMtowOptions);
  assert.ok(exactZones.massLimitMarker);
  assertClose(exactZones.massLimitMarker.value, 0.5);
  assertClose(exactZones.massLimitMarker.positionPercent, 50);
  assert.equal(exactZones.currentState, 'valid');
  const exactWithin = api.calculatePayloadZones({ ...exactConfig, payloadKg: 0.5 + 5e-10 }, exactMtowOptions);
  assert.equal(exactWithin.currentState, 'valid');
  const exactOver = api.calculatePayloadZones({ ...exactConfig, payloadKg: 0.5 + 2e-9 }, exactMtowOptions);
  assert.equal(exactOver.currentState, 'invalid');
  assert.ok(exactZones.segments.every((segment) => segment.end > segment.start));
  assertZoneContinuity(exactZones);
  assertSamplesMatchDirectValidation(exactZones, exactConfig, exactMtowOptions);

  // Synthetic 5 L fixture: marker 1.947 L lies between 1.90 and 1.95 steps.
  const fixture = syntheticFixture();
  const fixtureZones = api.calculatePayloadZones(fixture.config, fixture.options);
  assert.equal(fixtureZones.mode, 'liquid');
  assert.equal(fixtureZones.unit, 'L');
  assertClose(fixtureZones.sliderMax, 5);
  assert.equal(fixtureZones.sliderStep, api.LIQUID_PAYLOAD_SLIDER_STEP);
  assert.equal(fixtureZones.sliderStep, 0.05);
  assert.ok(fixtureZones.massLimitMarker);
  assertClose(fixtureZones.massLimitMarker.value, 1.947);
  assertClose(fixtureZones.massLimitMarker.positionPercent, (1.947 / 5) * 100);
  const validSegment = fixtureZones.segments.find((segment) => segment.state === 'valid');
  const invalidSegment = fixtureZones.segments.find((segment) => segment.state === 'invalid');
  assert.ok(validSegment && invalidSegment);
  assertClose(validSegment.end, 1.95);
  assert.ok(fixtureZones.massLimitMarker.value < validSegment.end);
  assert.equal(api.calculatePayloadZones({ ...fixture.config, payloadKg: 1.947 }, fixture.options).currentState, 'valid');
  assert.equal(api.calculatePayloadZones({ ...fixture.config, payloadKg: 1.95 }, fixture.options).currentState, 'invalid');
  assertZoneContinuity(fixtureZones);
  assertSamplesMatchDirectValidation(fixtureZones, fixture.config, fixture.options);
});

test('mixed green/yellow/red range, tank nominal ranges and exact quick-fill values', () => {
  const mixedConfig = makeConfig({
    frame: vegaFrame,
    rotorCount: 4,
    motor: byId(api.motors, 'motor-m3508'),
    propeller: byId(api.propellers, 'propeller-vega-v240'),
    esc: byId(api.escs, 'esc-v40'),
    battery: byId(api.batteries, 'battery-b6-10000'),
    electronics: [...required, camera],
    agriculturalModule: tank5,
  });
  const zones = api.calculatePayloadZones(mixedConfig);
  assert.equal(zones.mode, 'liquid');
  assertClose(zones.sliderMin, 0);
  assertClose(zones.sliderMax, 5);
  assert.equal(zones.sliderStep, 0.05);
  const states = zones.segments.map((segment) => segment.state);
  assert.equal(states.includes('valid'), true);
  assert.equal(states.includes('warning'), true);
  assert.equal(states.includes('invalid'), true);
  assert.deepEqual(states.slice(0, 3), ['valid', 'warning', 'invalid']);
  assert.equal(new Set(states).size > 1, true);
  assert.equal(zones.fullyValid, false);
  assert.equal(zones.fullyInvalid, false);
  assert.equal(zones.allUnknown, false);
  assertZoneContinuity(zones);
  assertSamplesMatchDirectValidation(zones, mixedConfig);
  assert.deepEqual(zones.quickFillPercentages, [0, 25, 50, 75, 100]);
  assert.deepEqual(zones.quickFillValues, [0, 1.25, 2.5, 3.75, 5]);
  assert.equal(zones.quickFillValues[1], 1.25, 'quick fill must keep exact 1.25 L, not 1.2/1.3');
  for (const [payloadKg, percent] of [[0, 0], [1.25, 25], [2.5, 50], [3.75, 75], [5, 100]]) {
    const atFill = api.calculatePayloadZones({ ...mixedConfig, payloadKg });
    assertClose(atFill.currentSelection, payloadKg);
    assert.equal(api.findActiveQuickFillPercent(atFill.currentSelection, atFill.sliderMax), percent);
    assert.equal(api.findActiveQuickFillPercent(payloadKg + 5e-10, 5), percent);
    assert.equal(api.findActiveQuickFillPercent(payloadKg + 2e-9, 5), undefined);
  }

  for (const [tank, capacity, expectedValues] of [
    [tank5, 5, [0, 1.25, 2.5, 3.75, 5]],
    [tank10, 10, [0, 2.5, 5, 7.5, 10]],
    [tank15, 15, [0, 3.75, 7.5, 11.25, 15]],
  ]) {
    assert.deepEqual(api.getPayloadQuickFillValues(capacity), expectedValues);
    const tankZones = api.calculatePayloadZones({
      ...mixedConfig,
      rotorCount: capacity === 5 ? 4 : 6,
      agriculturalModule: tank,
    });
    assertClose(tankZones.sliderMax, capacity);
    assert.deepEqual(tankZones.quickFillValues, expectedValues);
    assert.equal(tankZones.max >= capacity, true, 'nominal tank range must not be reduced to mass budget');
    assertZoneContinuity(tankZones);
  }
  assert.deepEqual(api.getPayloadQuickFillValues(undefined), []);
  assert.deepEqual(api.getPayloadQuickFillValues(0), []);
});

test('fully invalid range preserves persistent electrical errors and explanation', () => {
  const config = safeAster({
    motor: byId(api.motors, 'motor-m2216'),
    propeller: byId(api.propellers, 'propeller-p9045'),
    esc: byId(api.escs, 'esc-v25'),
    battery: byId(api.batteries, 'battery-b6-5000'),
  });
  const zones = api.calculatePayloadZones(config);
  assert.equal(zones.fullyInvalid, true);
  assert.equal(zones.fullyValid, false);
  assert.equal(zones.segments.length, 1);
  assert.equal(zones.segments[0].state, 'invalid');
  assert.ok(zones.segments[0].errorCodes.includes('battery-voltage-too-high'));
  assert.ok(zones.persistentErrorCodes.includes('battery-voltage-too-high'));
  assert.ok(zones.persistentValidationCodes.includes('battery-voltage-too-high'));
  assert.match(zones.rangeExplanation, /entire payload range/i);
  assert.match(zones.rangeExplanation, /cannot resolve|Reducing payload cannot resolve/i);
  assert.match(zones.segments[0].explanation, /cannot be resolved by reducing payload/i);
  assert.equal(zones.currentState, 'invalid');
  assert.ok(zones.currentValidationCodes.includes('battery-voltage-too-high'));
  assertZoneContinuity(zones);
  assertSamplesMatchDirectValidation(zones, config);
});

test('fully unknown ranges for incomplete configuration, missing mass and no frame', () => {
  const incomplete = safeAster({ motor: undefined });
  const incompleteZones = api.calculatePayloadZones(incomplete);
  assert.equal(incompleteZones.allUnknown, true);
  assert.equal(incompleteZones.fullyValid, false);
  assert.equal(incompleteZones.fullyInvalid, false);
  assert.equal(incompleteZones.segments.every((segment) => segment.state === 'unknown'), true);
  assert.equal(incompleteZones.missingData, true);
  assert.equal(incompleteZones.massLimitMarker, undefined);
  assert.equal(incompleteZones.availableMassBasedPayloadLimit, undefined);
  assert.ok(incompleteZones.missingDataMessages.some((message) => /Motor|missing/i.test(message)));
  assert.equal(incompleteZones.currentState, 'unknown');
  assert.match(incompleteZones.currentExplanation, /required selections|unavailable/i);
  assertZoneContinuity(incompleteZones);
  assertSamplesMatchDirectValidation(incompleteZones, incomplete);

  const missingComponent = {
    ...camera, id: 'synthetic-zones-missing-mass', name: 'Synthetic Missing Sensor',
    weightKg: undefined, averagePowerW: 2, operatingVoltage: 5,
  };
  const missingMassConfig = safeAster({
    electronics: [...required, missingComponent],
    payloadKg: 0.5,
  });
  const missingZones = api.calculatePayloadZones(missingMassConfig);
  assert.equal(missingZones.allUnknown, true);
  assert.equal(missingZones.missingData, true);
  assert.equal(missingZones.massLimitMarker, undefined);
  assert.ok(missingZones.missingDataMessages.includes('Synthetic Missing Sensor'));
  assert.equal(missingZones.currentState, 'unknown');
  assert.equal(missingZones.segments.every((segment) => segment.state === 'unknown'), true);
  assertSamplesMatchDirectValidation(missingZones, missingMassConfig);
  assertZoneContinuity(missingZones);

  const noFrame = makeConfig({ frame: undefined });
  const noFrameZones = api.calculatePayloadZones(noFrame);
  assert.equal(noFrameZones.sliderMax, 0);
  assert.equal(noFrameZones.missingData, true);
  assert.equal(noFrameZones.currentState, 'unknown');
  assert.equal(noFrameZones.massLimitMarker, undefined);
  assert.equal(noFrameZones.segments.length, 1);
  assert.equal(noFrameZones.segments[0].state, 'unknown');
  assertZoneContinuity(noFrameZones);
});

test('conceptual coaxial zones are grey except confirmed frame-limit violations', () => {
  const coaxial = safeVega({
    motor: byId(api.motors, 'motor-vega-coaxial-reinforced'),
    propeller: byId(api.propellers, 'propeller-vega-v300'),
    agriculturalModule: tank5,
    payloadKg: 1.25,
  });
  const zones = api.calculatePayloadZones(coaxial);
  assert.equal(zones.mode, 'liquid');
  assertClose(zones.sliderMax, 5);
  assert.equal(zones.massLimitMarker, undefined);
  assert.equal(zones.availableMassBasedPayloadLimit, undefined);
  assert.equal(zones.missingData, true);
  assert.equal(zones.limitingFactors.includes('conceptual-propulsion'), true);
  assert.equal(zones.segments.some((segment) => segment.state === 'valid'), false);
  assert.equal(zones.segments.some((segment) => segment.state === 'warning'), false);
  assert.equal(zones.segments.every((segment) => segment.state === 'unknown'), true,
    'within the recalibrated 5 L Quad range no frame limit is confirmed violated');
  // A request-local frame limit below the tank capacity confirms red still overrides grey.
  const restrictedOptions = profileOverrideOptions('frame-aster-680', 4, { maxPayloadKg: 3 });
  const restrictedZones = api.calculatePayloadZones(coaxial, restrictedOptions);
  assert.ok(restrictedZones.segments.some((segment) =>
    segment.state === 'invalid' && segment.validationCodes.includes('frame-payload-exceeded')));
  assert.ok(restrictedZones.segments.some((segment) => segment.state === 'unknown'));
  assertZoneContinuity(restrictedZones);
  assertSamplesMatchDirectValidation(restrictedZones, coaxial, restrictedOptions);
  assert.equal(zones.currentState, 'unknown');
  assertClose(zones.currentSelection, 1.25);
  assert.deepEqual(zones.quickFillValues, [0, 1.25, 2.5, 3.75, 5]);
  assert.equal(api.calculatePayloadZones({ ...coaxial, payloadKg: 3 }).currentState, 'unknown');
  assert.equal(api.calculatePayloadZones({ ...coaxial, payloadKg: 5 }).currentState, 'unknown');
  assert.equal(api.calculatePayloadZones({ ...coaxial, payloadKg: 5.05 }).currentState, 'invalid');
  assertZoneContinuity(zones);
  assertSamplesMatchDirectValidation(zones, coaxial);
});

test('multiple limiting factors, marker accessibility and zero available payload', () => {
  const synthetic = syntheticFixture({}, {
    maxPayloadKg: 10,
    maxTakeoffWeightKg: 20,
  });
  const zones = api.calculatePayloadZones(synthetic.config, synthetic.options);
  assert.equal(zones.limitingFactors.includes('frame-payload-limit'), true);
  assert.equal(zones.limitingFactors.includes('tank-capacity'), true);
  assert.ok(zones.massLimitMarker);
  assertClose(zones.massLimitMarker.value, 5);
  assertClose(zones.massLimitMarker.positionPercent, 100);
  assert.match(zones.massLimitMarker.accessibleLabel, /Mass limit: 5 L/);
  assert.match(zones.massLimitMarker.accessibleLabel, /Limited by frame payload rating/i);
  assert.match(zones.massLimitMarker.accessibleLabel, /tank capacity/i);
  assert.match(zones.massLimitMarker.accessibleLabel, /Not a guaranteed safe flight limit/i);

  const dryOver = syntheticFixture({}, { maxTakeoffWeightKg: 5 });
  const dryOverZones = api.calculatePayloadZones(dryOver.config, dryOver.options);
  assert.equal(dryOverZones.fullyInvalid, true);
  assert.ok(dryOverZones.persistentErrorCodes.includes('frame-mtow-exceeded'));
  assert.ok(dryOverZones.massLimitMarker);
  assertClose(dryOverZones.massLimitMarker.value, 0);
  assertClose(dryOverZones.massLimitMarker.positionPercent, 0);
  assert.equal(dryOverZones.currentState, 'invalid');
  assert.match(dryOverZones.rangeExplanation, /entire payload range/i);
  assertZoneContinuity(dryOverZones);
  assertSamplesMatchDirectValidation(dryOverZones, dryOver.config, dryOver.options);

  const zeroBudget = syntheticFixture({}, { maxTakeoffWeightKg: 5.553 });
  const zeroBudgetZones = api.calculatePayloadZones(
    { ...zeroBudget.config, payloadKg: 1 },
    zeroBudget.options,
  );
  assertClose(zeroBudgetZones.massLimitMarker.value, 0);
  assert.equal(zeroBudgetZones.currentState, 'invalid');
  assert.equal(zones.estimated, true);
  assert.equal(zones.estimatedDataStatus, 'estimated');
});

test('cache reuses zone maps across payload-only updates and invalidates on component changes', () => {
  api.clearPayloadZoneCache();
  const base = safeVega({ payloadKg: 0 });
  const frozenBase = deepFreeze(structuredClone(base));
  const snapshot = JSON.stringify(frozenBase);
  const first = api.calculatePayloadZones(frozenBase);
  assert.equal(JSON.stringify(frozenBase), snapshot, 'zone calculation must not mutate configuration');
  const afterFirst = api.getPayloadZoneCacheStats();
  assert.equal(afterFirst.misses, 1);
  assert.equal(afterFirst.hits, 0);

  const dragged = api.calculatePayloadZones({ ...frozenBase, payloadKg: 1.25 });
  assert.equal(dragged.segments, first.segments, 'payload-only change must reuse cached segments');
  assert.equal(dragged.massLimitMarker, first.massLimitMarker, 'marker map reused on payload change');
  assertClose(dragged.currentSelection, 1.25);
  assert.notEqual(dragged.currentSliderValue, first.currentSliderValue);
  const afterDrag = api.getPayloadZoneCacheStats();
  assert.equal(afterDrag.hits, 1);
  assert.equal(afterDrag.misses, 1);

  const batteryChanged = api.calculatePayloadZones({
    ...frozenBase,
    battery: byId(api.batteries, 'battery-b8-12000'),
  });
  assert.notEqual(batteryChanged.segments, first.segments);
  assertClose(first.massLimitMarker.value, 5, 1e-9,
    'Quad available payload is frame-limited at 5 kg for the light B6 build');
  const afterBattery = api.getPayloadZoneCacheStats();
  assert.equal(afterBattery.misses, 2);

  const electronicsChanged = api.calculatePayloadZones({
    ...frozenBase,
    electronics: [...required, camera, byId(api.electronics, 'electronics-multispectral-camera')],
  });
  assert.notEqual(electronicsChanged.segments, first.segments,
    'added multispectral mass shifts thrust-reserve segment boundaries');
  assert.equal(api.getPayloadZoneCacheStats().misses, 3);
  const frameChanged = api.calculatePayloadZones({
    ...frozenBase,
    frame: frame450,
    rotorCount: 4,
    motor: byId(api.motors, 'motor-m2814'),
    propeller: byId(api.propellers, 'propeller-p9045'),
    esc: byId(api.escs, 'esc-v35'),
    battery: byId(api.batteries, 'battery-b4-4000'),
    electronics: [...required],
  });
  assert.equal(frameChanged.sliderMax, 1);
  assert.ok(frameChanged.massLimitMarker);
  assertClose(frameChanged.massLimitMarker.value, 1);
  assert.notEqual(frameChanged.segments, first.segments);

  // Tank replacement invalidates range and quick-fill values.
  const tanked = api.calculatePayloadZones({
    ...frozenBase,
    agriculturalModule: tank10,
    rotorCount: 6,
  });
  assert.equal(tanked.sliderMax, 10);
  assert.deepEqual(tanked.quickFillValues, [0, 2.5, 5, 7.5, 10]);
  const tankReplaced = api.calculatePayloadZones({
    ...frozenBase,
    agriculturalModule: tank15,
    rotorCount: 6,
  });
  assert.equal(tankReplaced.sliderMax, 15);
  assert.deepEqual(tankReplaced.quickFillValues, [0, 3.75, 7.5, 11.25, 15]);

  // Guard/propeller change also invalidates cache key.
  const clearStats = api.getPayloadZoneCacheStats();
  const guarded = api.calculatePayloadZones({
    ...frozenBase,
    frame: frame450,
    rotorCount: 4,
    motor: byId(api.motors, 'motor-m2814'),
    propeller: byId(api.propellers, 'propeller-p9045-guarded'),
    esc: byId(api.escs, 'esc-v35'),
    battery: byId(api.batteries, 'battery-b4-4000'),
    electronics: [...required],
  });
  assert.equal(api.getPayloadZoneCacheStats().misses, clearStats.misses + 1);
  assert.ok(guarded.segments.length > 0);

  // Rapid component changes never leave stale zone maps.
  api.clearPayloadZoneCache();
  const sequence = [
    { ...safeVega(), battery: byId(api.batteries, 'battery-b8-12000') },
    { ...safeVega(), electronics: [...required, camera, byId(api.electronics, 'electronics-multispectral-camera')] },
    { ...safeVega({ rotorCount: 6, motor: byId(api.motors, 'motor-m5010'), propeller: byId(api.propellers, 'propeller-vega-v300'), esc: byId(api.escs, 'esc-v70'), battery: byId(api.batteries, 'battery-b12-16000') }) },
    { ...safeAster(), payloadKg: 0.2 },
    { ...safeVega(), agriculturalModule: tank5 },
  ];
  let previousSegments;
  for (const config of sequence) {
    const zones = api.calculatePayloadZones(config);
    const accounting = api.calculatePayloadAccounting({ ...config, payloadKg: 0 });
    const expectedLimit = zones.mode === 'liquid'
      ? accounting.maximumFillByMassL
      : accounting.availablePayloadKg;
    assert.equal(zones.availableMassBasedPayloadLimit, expectedLimit);
    if (zones.mode === 'standard' && expectedLimit === undefined) {
      assert.equal(zones.massLimitMarker, undefined);
    }
    assertZoneContinuity(zones);
    assertSamplesMatchDirectValidation(zones, config);
    if (previousSegments !== undefined && previousSegments !== zones.segments) {
      assert.notEqual(zones.segments, previousSegments);
    }
    previousSegments = zones.segments;
  }
  assert.ok(api.getPayloadZoneCacheStats().size > 0);
  const snapshotAfter = JSON.stringify(frozenBase);
  assert.equal(snapshotAfter, snapshot, 'cache operations must not mutate the original configuration');
});
