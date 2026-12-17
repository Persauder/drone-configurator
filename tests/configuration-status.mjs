import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: [
      'configurator/configurationStatus', 'data/frames', 'data/motors', 'data/propellers',
      'data/escs', 'data/batteries', 'data/electronics',
    ].map((path) => `export * from './src/${path}';`).join('\n'),
    resolveDir: fileURLToPath(new URL('../', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const api = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

const byId = (list, id) => list.find((item) => item.id === id);
const frame = byId(api.frames, 'frame-aster-450');
const required = api.electronics.filter((item) => item.required);
const base = { mission: 'custom', frame, rotorCount: 4, electronics: required, payloadKg: 0 };
const motor = (id) => byId(api.motors, id);
const propeller = (id) => byId(api.propellers, id);
const esc = (id) => byId(api.escs, id);
const battery = (id) => byId(api.batteries, id);

test('empty configuration is incomplete and lists all core selections', () => {
  const status = api.getConfigurationStatus({ mission: 'custom', electronics: required, payloadKg: 0 });
  assert.equal(status.state, 'incomplete');
  assert.deepEqual(status.missing.map((item) => item.key), ['frame', 'motor', 'propeller', 'esc', 'battery']);
  const message = status.messages.find((item) => item.code === 'configuration-incomplete');
  assert.match(message.message, /a frame/);
  assert.match(message.message, /a battery/);
});

test('frame-only configuration is incomplete without a rotor-count false positive', () => {
  const status = api.getConfigurationStatus(base);
  assert.equal(status.state, 'incomplete');
  assert.deepEqual(status.missing.map((item) => item.key), ['motor', 'propeller', 'esc', 'battery']);
});

test('partial configuration with a known incompatibility stays invalid and keeps the missing list', () => {
  const status = api.getConfigurationStatus({
    ...base,
    motor: motor('motor-m2216'),
    esc: esc('esc-v25'),
    battery: battery('battery-b6-5000'),
  });
  assert.equal(status.state, 'invalid');
  assert.ok(status.messages.some((item) => item.code === 'battery-voltage-too-high'));
  assert.ok(status.messages.some((item) => item.code === 'configuration-incomplete'));
  assert.deepEqual(status.missing.map((item) => item.key), ['propeller']);
});

test('complete valid configuration is valid', () => {
  const status = api.getConfigurationStatus({
    ...base,
    motor: motor('motor-m2814'),
    propeller: propeller('propeller-p9045'),
    esc: esc('esc-v35'),
    battery: battery('battery-b4-6000'),
  });
  assert.equal(status.state, 'valid');
  assert.equal(status.missing.length, 0);
  assert.equal(status.messages.length, 0);
});

test('complete invalid configuration remains invalid with specific errors', () => {
  const status = api.getConfigurationStatus({
    ...base,
    motor: motor('motor-m2216'),
    propeller: propeller('propeller-p9045'),
    esc: esc('esc-v25'),
    battery: battery('battery-b6-5000'),
  });
  assert.equal(status.state, 'invalid');
  assert.ok(status.messages.some((item) => item.code === 'battery-voltage-too-high'));
  assert.ok(!status.messages.some((item) => item.code === 'configuration-incomplete'));
});

test('complete warning configuration is warning, and optional electronics are not required', () => {
  const status = api.getConfigurationStatus({
    ...base,
    motor: motor('motor-m2814'),
    propeller: propeller('propeller-p8038-3'),
    esc: esc('esc-v35'),
    battery: battery('battery-b4-6000'),
    electronics: [...required, byId(api.electronics, 'electronics-camera')],
  });
  assert.equal(status.state, 'warning');
  assert.equal(status.missing.length, 0);
  assert.ok(status.messages.some((item) => item.code === 'propeller-three-blade-load'));
});

test('validation does not mutate the configuration', () => {
  const configuration = {
    ...base,
    motor: motor('motor-m2216'),
    esc: esc('esc-v25'),
    battery: battery('battery-b6-5000'),
  };
  const snapshot = JSON.stringify(configuration);
  api.getConfigurationStatus(configuration);
  assert.equal(JSON.stringify(configuration), snapshot);
});
