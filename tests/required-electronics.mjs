import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: [
      "export * from './src/data/electronics';",
      "export * from './src/configurator/calculator';",
      "export * from './src/configurator/configuration';",
      "export * from './src/three/electronicsModels';",
    ].join('\n'),
    resolveDir: fileURLToPath(new URL('../', import.meta.url)),
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
});
const api = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

function parseGlb(bytes) {
  assert.equal(bytes.readUInt32LE(0), 0x46546c67);
  const length = bytes.readUInt32LE(12);
  return JSON.parse(bytes.subarray(20, 20 + length).toString('utf8'));
}

test('required electronics come from the data model, not hardcoded UI names', () => {
  const required = api.electronics.filter((component) => component.required);
  assert.deepEqual(required.map((component) => component.id), [
    'electronics-flight-controller',
    'electronics-gnss',
    'electronics-rc-receiver',
  ]);
  assert.deepEqual(api.configuration.electronics.map((component) => component.id),
    required.map((component) => component.id));

  const order = api.requiredElectronicsInstallOrder;
  assert.deepEqual(order.map((entry) => entry.id), [
    'electronics-flight-controller',
    'electronics-gnss',
    'electronics-rc-receiver',
    'electronics-rc-antenna',
  ]);
  assert.equal(order.at(-1).name, 'RC Antenna');
  assert.equal(order.at(-1).mount, 'SmallQuad_AntennaMount');
  assert.ok(!api.electronics.some((component) => component.id === 'electronics-rc-antenna'));
  assert.deepEqual(order.filter((entry) => entry.component).map((entry) => entry.component.id),
    required.map((component) => component.id));
  assert.ok(!order.some((entry) => ['electronics-camera', 'electronics-thermal-camera',
    'electronics-gimbal', 'electronics-lidar'].includes(entry.id)));
});

test('required electronics mass is counted exactly once', () => {
  const required = api.electronics.filter((component) => component.required);
  const expected = required.reduce((sum, component) => sum + component.weightKg, 0);
  const base = {
    mission: 'custom', electronics: required, payloadKg: 0,
  };
  assert.ok(Math.abs(api.calculateTotalMass(base) - expected) < 1e-12);
  const withModels = { ...base, electronics: required.map((component) => ({ ...component })) };
  assert.equal(api.calculateTotalMass(withModels), api.calculateTotalMass(base));
  assert.equal(required.length, 3);
});

test('required component GLBs expose the expected roots and no animations', async () => {
  const expected = {
    'electronics-flight-controller': 'SmallFlightController_Assembly',
    'electronics-gnss': 'SmallGNSS_Assembly',
    'electronics-rc-receiver': 'SmallRCReceiver_Assembly',
    'electronics-rc-antenna': 'SmallRCAntenna_Assembly',
  };
  for (const entry of api.requiredElectronicsInstallOrder) {
    const glb = parseGlb(await readFile(new URL(`../public${entry.path}`, import.meta.url)));
    const names = new Set(glb.nodes.map((node) => node.name));
    assert.ok(names.has(expected[entry.id]), `${entry.id}: root`);
    assert.ok(!glb.animations, `${entry.id}: static component`);
    assert.ok(entry.durationSeconds >= 0.25 && entry.durationSeconds <= 0.6);
  }
});

test('Aster static frame exposes internal electronics mounts and the top battery tray', async () => {
  const glb = parseGlb(await readFile(new URL(
    '../public/models/frames/aster-450/aster_450_quad.glb', import.meta.url)));
  const nodes = new Map(glb.nodes.map((node) => [node.name, node]));
  for (const anchor of ['SmallQuad_FlightControllerMount', 'SmallQuad_GNSSMount',
    'SmallQuad_RCReceiverMount', 'SmallQuad_AntennaMount', 'SmallQuad_CameraMount',
    'SmallQuad_BatteryTrayMount', 'SmallQuad_BatteryTray', 'SmallQuad_BatteryMount',
    'SmallQuad_ESCMount']) {
    assert.ok(nodes.has(anchor), anchor);
  }
  const translation = (name) => nodes.get(name).translation
    .map((value) => Math.round(value * 1e6) / 1e6);
  assert.deepEqual(translation('SmallQuad_FlightControllerMount'), [0, 0.012, -0.036]);
  assert.deepEqual(translation('SmallQuad_GNSSMount'), [0, 0.012, 0.068]);
  assert.deepEqual(translation('SmallQuad_RCReceiverMount'), [0, 0.012, -0.072]);
  assert.deepEqual(translation('SmallQuad_ESCMount'), [0, 0.012, 0.026]);
  assert.deepEqual(translation('SmallQuad_BatteryTrayMount'), [0, 0.032, 0]);
  assert.deepEqual(translation('SmallQuad_BatteryMount'), [0, 0.00225, 0]);
  const antenna = nodes.get('SmallQuad_AntennaMount');
  assert.deepEqual(antenna.translation.map((value) => Math.round(value * 1e6) / 1e6),
    [0.012, 0.0397, -0.005]);
  const parent = new Map();
  glb.nodes.forEach((node, index) => (node.children ?? []).forEach((child) => parent.set(child, index)));
  const antennaIndex = glb.nodes.findIndex((node) => node.name === 'SmallQuad_AntennaMount');
  assert.equal(glb.nodes[parent.get(antennaIndex)]?.name, 'SmallQuad_AntennaBase');
  const batteryIndex = glb.nodes.findIndex((node) => node.name === 'SmallQuad_BatteryMount');
  assert.equal(glb.nodes[parent.get(batteryIndex)]?.name, 'SmallQuad_BatteryTray');
  assert.equal(glb.nodes.filter((node) => node.name === 'SmallQuad_AntennaMount').length, 1);
});

test('each battery family GLB keeps its XT60 connector on the rear hierarchy', async () => {
  for (const [filename, tier] of [
    ['battery_light_b4-4000.glb', 'Light'],
    ['battery_balanced_b4-6000.glb', 'Balanced'],
    ['battery_endurance_b6-5000.glb', 'Endurance'],
  ]) {
    const glb = parseGlb(await readFile(new URL(
      `../public/models/batteries/small/${filename}`, import.meta.url)));
    const names = new Set(glb.nodes.map((node) => node.name));
    for (const name of [`SmallBattery_${tier}_Body`, `SmallBattery_${tier}_Connector`,
      `SmallBattery_${tier}_ConnectorPin_Positive`, `SmallBattery_${tier}_ConnectorPin_Negative`,
      `SmallBattery_${tier}_Cable_Positive`, `SmallBattery_${tier}_Cable_Negative`,
      `SmallBattery_${tier}_CableExit`]) assert.ok(names.has(name), `${filename}: ${name}`);
    const parent = new Map();
    glb.nodes.forEach((node, index) => (node.children ?? []).forEach((child) => parent.set(child, index)));
    const connectorIndex = glb.nodes.findIndex((node) => node.name === `SmallBattery_${tier}_Connector`);
    assert.equal(glb.nodes[parent.get(connectorIndex)]?.name, `SmallBattery_${tier}`);
    assert.ok(glb.nodes[connectorIndex].mesh !== undefined, `${filename}: connector mesh`);
    assert.ok(!names.has('SmallQuad_Battery'));
    assert.equal(glb.animations?.length ?? 0, 0);
  }
});

test('RC antenna GLB is the compact rear lollipop, not the old tall mast', async () => {
  const glb = parseGlb(await readFile(new URL(
    '../public/models/electronics/rc-antenna/small_rc_antenna.glb', import.meta.url)));
  const names = new Set(glb.nodes.map((node) => node.name));
  for (const name of ['SmallRCAntenna_Assembly', 'SmallRCAntenna_Base',
    'SmallRCAntenna_Mast', 'SmallRCAntenna_Tip']) assert.ok(names.has(name), name);
  assert.equal(glb.animations?.length ?? 0, 0);
});
