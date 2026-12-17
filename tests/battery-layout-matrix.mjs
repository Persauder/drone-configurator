import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: [
      'configurator/batteryCompatibility', 'configurator/calculator', 'configurator/validator',
      'data/frames', 'data/motors', 'data/propellers', 'data/escs', 'data/batteries',
      'data/electronics', 'three/batteryModels',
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
const motors = ['motor-m2216', 'motor-m2814', 'motor-m3110'];
const escIds = ['esc-v25', 'esc-v35', 'esc-v45'];
const batteryIds = ['battery-b4-4000', 'battery-b4-6000', 'battery-b6-5000'];

const configuration = (motorId, escId, batteryId) => ({
  mission: 'custom', frame, rotorCount: 4, motor: byId(api.motors, motorId),
  propeller, esc: byId(api.escs, escId), battery: byId(api.batteries, batteryId),
  electronics, payloadKg: 0,
});

test('Aster 450 shows Light/Balanced/Endurance and VEGA shows only the three larger packs', () => {
  const vegaBatteryIds = ['battery-b6-10000', 'battery-b8-12000', 'battery-b12-16000'];
  assert.deepEqual(api.ASTER_BATTERY_FAMILY_IDS, batteryIds);
  assert.deepEqual(api.VEGA_BATTERY_FAMILY_IDS, vegaBatteryIds);
  assert.deepEqual(api.filterBatteriesForFrame('frame-aster-450', api.batteries).map((item) => item.id),
    batteryIds);
  assert.deepEqual(api.filterBatteriesForFrame('frame-aster-680', api.batteries).map((item) => item.id),
    vegaBatteryIds);
  assert.deepEqual(api.orderBatteriesForCatalog(api.batteries).slice(0, 6).map((item) => item.id),
    [...batteryIds, ...vegaBatteryIds]);
  for (const id of vegaBatteryIds) {
    assert.ok(!api.isBatterySupportedByFrame('frame-aster-450', id), `${id} hidden on Aster 450`);
    assert.ok(api.isBatterySupportedByFrame('frame-aster-680', id), `${id} available on VEGA`);
  }
  for (const id of batteryIds) {
    assert.ok(api.isBatterySupportedByFrame('frame-aster-450', id), `${id} available on Aster 450`);
    assert.ok(!api.isBatterySupportedByFrame('frame-aster-680', id), `${id} excluded from VEGA`);
  }
  assert.ok(api.isBatterySupportedByFrame(undefined, 'battery-b6-10000'));
  assert.ok(api.isBatterySupportedByFrame(undefined, 'battery-b4-4000'));
});

test('VEGA three-pack battery catalog values remain exact', () => {
  const expected = [
    ['battery-b6-10000', 'B6 10000', 1.35, 22.2, 10, 320, 'VegaBattery_B6_10000',
      '/models/batteries/vega/vega_battery_b6_10000.glb'],
    ['battery-b8-12000', 'B8 12000', 2.05, 29.6, 12, 400, 'VegaBattery_B8_12000',
      '/models/batteries/vega/vega_battery_b8_12000.glb'],
    ['battery-b12-16000', 'B12 16000', 3.9, 44.4, 16, 640, 'VegaBattery_B12_16000',
      '/models/batteries/vega/vega_battery_b12_16000.glb'],
  ];
  for (const [id, name, weightKg, voltage, capacityAh, current, root, path] of expected) {
    const item = byId(api.batteries, id);
    assert.ok(item);
    assert.equal(item.name, name);
    assert.equal(item.weightKg, weightKg);
    assert.equal(item.voltage, voltage);
    assert.equal(item.capacityAh, capacityAh);
    assert.equal(item.maxContinuousCurrent, current);
    assert.equal(api.resolveBatteryModel(id), path);
    assert.equal(api.resolveVegaBatteryAsset(id).root, root);
    assert.equal(api.resolveBatteryStopMm(id), undefined,
      'VEGA hard-case batteries have no Aster tray stop mapping');
    const base = {
      mission: 'custom', frame: undefined, rotorCount: 4, motor: undefined,
      propeller: undefined, esc: undefined, battery: item, electronics: [], payloadKg: 0,
    };
    assert.ok(Math.abs(api.calculateTotalMass(base) - weightKg) < 1e-12);
  }
});

test('battery mapping, stop positions and catalog mass are exact', () => {
  const expected = [
    ['battery-b4-4000', 'Light B4 4000', 0.4, 14.8, 4, 110, 39.5,
      '/models/batteries/small/battery_light_b4-4000.glb'],
    ['battery-b4-6000', 'Balanced B4 6000', 0.58, 14.8, 6, 160, 52.5,
      '/models/batteries/small/battery_balanced_b4-6000.glb'],
    ['battery-b6-5000', 'Endurance B6 5000', 0.72, 22.2, 5, 200, 62.5,
      '/models/batteries/small/battery_endurance_b6-5000.glb'],
  ];
  for (const [id, name, weightKg, voltage, capacityAh, current, stop, path] of expected) {
    const item = byId(api.batteries, id);
    assert.equal(item.name, name);
    assert.equal(item.weightKg, weightKg);
    assert.equal(item.voltage, voltage);
    assert.equal(item.capacityAh, capacityAh);
    assert.equal(item.maxContinuousCurrent, current);
    assert.equal(api.resolveBatteryStopMm(id), stop);
    assert.equal(api.resolveBatteryModel(id), path);
  }
});

function expectedErrors(motor, esc, battery) {
  const codes = new Set();
  const voltageMin = Math.max(motor.minVoltage, esc.minVoltage);
  const voltageMax = Math.min(motor.maxVoltage, esc.maxVoltage);
  if (voltageMin > voltageMax) {
    codes.add('motor-esc-voltage-incompatible');
  } else {
    if (battery.voltage < voltageMin) codes.add('battery-voltage-too-low');
    if (battery.voltage > voltageMax) codes.add('battery-voltage-too-high');
  }
  if (esc.continuousCurrent < motor.maxCurrent) codes.add('esc-continuous-current-too-low');
  const totalMaxCurrent = api.calculateCurrentAndPower(configuration(
    motor.id, esc.id, battery.id)).totalMaxCurrent;
  if (battery.maxContinuousCurrent < totalMaxCurrent) {
    codes.add('battery-continuous-current-too-low');
  }
  return [...codes].sort();
}

test('all 27 motor × ESC × battery combinations follow specification-driven validation', () => {
  for (const motorId of motors) {
    for (const escId of escIds) {
      for (const batteryId of batteryIds) {
        const config = configuration(motorId, escId, batteryId);
        const actual = api.validateConfiguration(config)
          .filter((item) => item.level === 'error').map((item) => item.code).sort();
        const expected = expectedErrors(config.motor, config.esc, config.battery);
        assert.deepEqual(actual, expected, `${motorId} + ${escId} + ${batteryId}`);
        assert.equal(actual.length === 0,
          api.validateConfiguration(config).every((item) => item.level !== 'error'));
      }
    }
  }
});

test('the documented Endurance and small-battery boundary cases are covered', () => {
  const errors = (motorId, escId, batteryId) => api.validateConfiguration(
    configuration(motorId, escId, batteryId))
    .filter((item) => item.level === 'error').map((item) => item.code).sort();
  assert.deepEqual(errors('motor-m2216', 'esc-v25', 'battery-b4-4000'), []);
  assert.deepEqual(errors('motor-m2814', 'esc-v25', 'battery-b4-6000'), []);
  assert.deepEqual(errors('motor-m2814', 'esc-v35', 'battery-b6-5000'), []);
  assert.deepEqual(errors('motor-m3110', 'esc-v45', 'battery-b6-5000'), []);
  assert.deepEqual(errors('motor-m2814', 'esc-v25', 'battery-b6-5000'),
    ['battery-voltage-too-high']);
  assert.deepEqual(errors('motor-m2216', 'esc-v35', 'battery-b6-5000'),
    ['battery-voltage-too-high']);
  assert.deepEqual(errors('motor-m3110', 'esc-v35', 'battery-b4-4000'),
    ['battery-continuous-current-too-low']);
  assert.deepEqual(errors('motor-m3110', 'esc-v25', 'battery-b4-6000'),
    ['esc-continuous-current-too-low']);
});
