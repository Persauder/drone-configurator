import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: [
      'configurator/calculator', 'configurator/validator', 'configurator/escCompatibility',
      'data/frames', 'data/motors', 'data/propellers', 'data/escs', 'data/batteries', 'data/electronics',
    ].map((path) => `export * from './src/${path}';`).join('\n'),
    resolveDir: fileURLToPath(new URL('../', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const api = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

const frame = api.frames.find((item) => item.id === 'frame-aster-450');
const propeller = api.propellers.find((item) => item.id === 'propeller-p9045-3');
const electronics = api.electronics.filter((item) => item.required);
const byId = (list, id) => list.find((item) => item.id === id);
const motor = (id) => byId(api.motors, id);
const battery = (id) => byId(api.batteries, id);
const esc = (id) => byId(api.escs, id);
const config = (motorId, batteryId, escId) => ({
  mission: 'custom', frame, rotorCount: 4, motor: motor(motorId),
  propeller, esc: esc(escId), battery: battery(batteryId), electronics, payloadKg: 0,
});
const errors = (configuration) => api.validateConfiguration(configuration)
  .filter((item) => item.level === 'error').map((item) => item.code);

test('Aster 450 exposes the central V25/V35/V45 family and VEGA exposes only V40/V55/V70', () => {
  assert.deepEqual(api.ASTER_ESC_FAMILY_IDS, ['esc-v25', 'esc-v35', 'esc-v45']);
  assert.deepEqual(api.VEGA_ESC_FAMILY_IDS, ['esc-v40', 'esc-v55', 'esc-v70']);
  assert.deepEqual(
    api.filterEscsForFrame('frame-aster-450', api.escs).map((item) => item.id),
    ['esc-v25', 'esc-v35', 'esc-v45']);
  assert.deepEqual(
    api.filterEscsForFrame('frame-aster-680', api.escs).map((item) => item.id),
    ['esc-v40', 'esc-v55', 'esc-v70']);
  assert.deepEqual(
    api.orderEscsForCatalog(api.escs).slice(0, 6).map((item) => item.id),
    ['esc-v25', 'esc-v35', 'esc-v45', 'esc-v40', 'esc-v55', 'esc-v70']);
  for (const id of ['esc-v40', 'esc-v55', 'esc-v70', 'esc-v90', 'esc-v110']) {
    assert.ok(!api.isEscSupportedByFrame('frame-aster-450', id), `${id} hidden on Aster 450`);
  }
  for (const id of ['esc-v25', 'esc-v35', 'esc-v45', 'esc-v90', 'esc-v110']) {
    assert.ok(!api.isEscSupportedByFrame('frame-aster-680', id), `${id} excluded from VEGA`);
  }
  for (const id of ['esc-v40', 'esc-v55', 'esc-v70']) {
    assert.ok(api.isEscSupportedByFrame('frame-aster-680', id), `${id} available on VEGA`);
    assert.ok(!api.isEscSupportedByFrame('frame-aster-450', id), `${id} not exposed on Aster 450`);
  }
  assert.ok(api.isEscSupportedByFrame(undefined, 'esc-v40'));
  assert.ok(api.isEscSupportedByFrame(undefined, 'esc-v90'));
});

test('VEGA V40/V55/V70 catalog specifications stay exact and individual-topology quantities stay rotor-count based', () => {
  const expected = [
    ['esc-v40', 'V40', 0.04, 11.1, 25.2, 40, 55],
    ['esc-v55', 'V55', 0.055, 11.1, 33.6, 55, 70],
    ['esc-v70', 'V70', 0.08, 14.8, 50.4, 70, 90],
  ];
  for (const [id, name, weightKg, minVoltage, maxVoltage, continuousCurrent, peakCurrent] of expected) {
    const item = esc(id);
    assert.ok(item, `${id} exists in catalog`);
    assert.equal(item.name, name);
    assert.equal(item.topology, 'individual');
    assert.equal(item.weightKg, weightKg);
    assert.equal(item.minVoltage, minVoltage);
    assert.equal(item.maxVoltage, maxVoltage);
    assert.equal(item.continuousCurrent, continuousCurrent);
    assert.equal(item.peakCurrent, peakCurrent);
    assert.equal(api.calculateEscQuantity(item, 4), 4);
    assert.equal(api.calculateEscQuantity(item, 6), 6);
    const base = {
      mission: 'custom', frame: undefined, motor: undefined, propeller: undefined,
      esc: item, battery: undefined, electronics: [], payloadKg: 0,
    };
    assert.ok(Math.abs(api.calculateTotalMass({ ...base, rotorCount: 4 }) - weightKg * 4) < 1e-12);
    assert.ok(Math.abs(api.calculateTotalMass({ ...base, rotorCount: 6 }) - weightKg * 6) < 1e-12);
  }
});

test('family specifications, topology and one-module mass are exact', () => {
  const expected = [
    ['esc-v25', 'V25', 0.025, 9, 16.8, 25, 35],
    ['esc-v35', 'V35', 0.03, 11.1, 25.2, 35, 45],
    ['esc-v45', 'V45', 0.038, 11.1, 25.2, 45, 60],
  ];
  for (const [id, name, weightKg, minVoltage, maxVoltage, continuousCurrent, peakCurrent] of expected) {
    const item = esc(id);
    assert.equal(item.name, name);
    assert.equal(item.topology, '4in1');
    assert.equal(item.weightKg, weightKg);
    assert.equal(item.minVoltage, minVoltage);
    assert.equal(item.maxVoltage, maxVoltage);
    assert.equal(item.continuousCurrent, continuousCurrent);
    assert.equal(item.peakCurrent, peakCurrent);
    assert.equal(api.calculateEscQuantity(item, 4), 1);
    assert.equal(api.calculateTotalMass({
      mission: 'custom', frame: undefined, rotorCount: 4, motor: undefined,
      propeller: undefined, esc: item, battery: undefined, electronics: [], payloadKg: 0,
    }), weightKg);
  }
});

test('smallest-suitable recommendation follows the tier progression', () => {
  const recommendation = (motorId, batteryId) => api.recommendEscForConfiguration(
    { ...config(motorId, batteryId, 'esc-v45'), esc: undefined })?.id;
  assert.equal(recommendation('motor-m2216', 'battery-b4-4000'), 'esc-v25');
  assert.equal(recommendation('motor-m2216', 'battery-b4-6000'), 'esc-v25');
  assert.equal(recommendation('motor-m2814', 'battery-b4-4000'), 'esc-v25');
  assert.equal(recommendation('motor-m2814', 'battery-b4-6000'), 'esc-v25');
  assert.equal(recommendation('motor-m2814', 'battery-b6-5000'), 'esc-v35');
  assert.equal(recommendation('motor-m3110', 'battery-b4-6000'), 'esc-v35');
  assert.equal(recommendation('motor-m3110', 'battery-b6-5000'), 'esc-v35');
  // No battery/motor means no recommendation, never an automatic V45.
  assert.equal(api.recommendEscForConfiguration({ ...config('motor-m3110', 'battery-b6-5000', 'esc-v45'),
    battery: undefined }), undefined);
  assert.deepEqual(api.getEscRecommendation(config('motor-m3110', 'battery-b6-5000', 'esc-v35')),
    [{ level: 'info', message: 'V35 is the smallest ESC that covers this motor and battery.' }]);
  assert.deepEqual(api.getEscRecommendation(config('motor-m3110', 'battery-b6-5000', 'esc-v45')),
    [{ level: 'recommended', message: 'Consider V35 as the smallest ESC that covers this motor and battery.' }]);
  const motorWarning = api.getEscRecommendation(config('motor-m2216', 'battery-b6-5000', 'esc-v35'));
  assert.equal(motorWarning.length, 1);
  assert.equal(motorWarning[0].level, 'warning');
  assert.ok(motorWarning[0].message.includes('M2216 880KV'));
  assert.ok(motorWarning[0].message.includes('M2814 700KV'));
  assert.ok(motorWarning[0].message.includes('M3110 650KV'));
});

test('actual validator confirms the Aster 450 ESC/battery/motor matrix', () => {
  const matrix = [
    ['motor-m2216', 'battery-b4-4000', 'esc-v25', []],
    ['motor-m2216', 'battery-b4-6000', 'esc-v25', []],
    ['motor-m2216', 'battery-b6-5000', 'esc-v35', ['battery-voltage-too-high']],
    ['motor-m2216', 'battery-b6-5000', 'esc-v45', ['battery-voltage-too-high']],
    ['motor-m2814', 'battery-b4-4000', 'esc-v25', []],
    ['motor-m2814', 'battery-b4-6000', 'esc-v25', []],
    ['motor-m2814', 'battery-b6-5000', 'esc-v25', ['battery-voltage-too-high']],
    ['motor-m2814', 'battery-b6-5000', 'esc-v35', []],
    ['motor-m2814', 'battery-b6-5000', 'esc-v45', []],
    ['motor-m3110', 'battery-b4-4000', 'esc-v35', ['battery-continuous-current-too-low']],
    ['motor-m3110', 'battery-b4-6000', 'esc-v25', ['esc-continuous-current-too-low']],
    ['motor-m3110', 'battery-b4-6000', 'esc-v35', []],
    ['motor-m3110', 'battery-b4-6000', 'esc-v45', []],
    ['motor-m3110', 'battery-b6-5000', 'esc-v25',
      ['battery-voltage-too-high', 'esc-continuous-current-too-low']],
    ['motor-m3110', 'battery-b6-5000', 'esc-v35', []],
    ['motor-m3110', 'battery-b6-5000', 'esc-v45', []],
  ];
  for (const [motorId, batteryId, escId, expected] of matrix) {
    assert.deepEqual(errors(config(motorId, batteryId, escId)).sort(), [...expected].sort(),
      `${motorId} + ${batteryId} + ${escId}`);
  }
});

test('V35/V45 current headroom is checked with real motor demand, not voltage alone', () => {
  const m2814 = config('motor-m2814', 'battery-b6-5000', 'esc-v35');
  const m3110 = config('motor-m3110', 'battery-b6-5000', 'esc-v35');
  const demand2814 = api.calculateCurrentAndPower(m2814).totalMaxCurrent;
  const demand3110 = api.calculateCurrentAndPower(m3110).totalMaxCurrent;
  assert.ok(demand2814 > 4 * 25 && demand2814 < 4 * 35);
  assert.ok(demand3110 > 4 * 32 && demand3110 < 4 * 35);
  assert.ok(battery('battery-b6-5000').maxContinuousCurrent > demand3110);
  assert.ok(35 * 4 > demand3110);
  assert.ok(45 * 4 > demand3110);
  assert.ok(25 * 4 < demand3110, 'V25 is not sufficient for M3110');
});