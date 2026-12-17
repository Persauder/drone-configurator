import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: [
      "export * from './src/configurator/calculator';",
      "export * from './src/data/batteries';",
      "export * from './src/data/frames';",
      "export * from './src/data/motors';",
      "export * from './src/data/propellers';",
      "export * from './src/data/escs';",
      "export * from './src/three/batteryModels';",
    ].join('\n'),
    resolveDir: fileURLToPath(new URL('../', import.meta.url)),
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
});
const api = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

const battery = api.batteries.find((item) => item.id === 'battery-b4-4000');
const frame = api.frames.find((item) => item.id === 'frame-aster-450');
const motor = api.motors.find((item) => item.id === 'motor-m2216');
const propeller = api.propellers.find((item) => item.id === 'propeller-p9045');
const esc = api.escs.find((item) => item.id === 'esc-v25');

test('the Light pack is the approved 4S 4000 mAh catalog entry', () => {
  assert.ok(battery);
  assert.equal(battery.name, 'Light B4 4000');
  assert.equal(battery.voltage, 14.8);
  assert.equal(battery.capacityAh, 4);
  assert.equal(battery.weightKg, 0.4);
  assert.equal(api.resolveBatteryModel('battery-b4-4000'),
    '/models/batteries/small/battery_light_b4-4000.glb');
  assert.equal(api.resolveBatteryModel('battery-b4-6000'),
    '/models/batteries/small/battery_balanced_b4-6000.glb');
  assert.equal(api.resolveBatteryModel('battery-b6-5000'),
    '/models/batteries/small/battery_endurance_b6-5000.glb');
  assert.equal(api.resolveBatteryModel('battery-b6-10000'),
    '/models/batteries/vega/vega_battery_b6_10000.glb');
  assert.equal(api.resolveBatteryModel('battery-b8-12000'),
    '/models/batteries/vega/vega_battery_b8_12000.glb');
  assert.equal(api.resolveBatteryModel('battery-b12-16000'),
    '/models/batteries/vega/vega_battery_b12_16000.glb');
  assert.equal(api.resolveVegaBatteryAsset('battery-b6-10000').root, 'VegaBattery_B6_10000');
  assert.equal(api.resolveVegaBatteryAsset('battery-b8-12000').root, 'VegaBattery_B8_12000');
  assert.equal(api.resolveVegaBatteryAsset('battery-b12-16000').root, 'VegaBattery_B12_16000');
  assert.equal(api.resolveVegaBatteryAsset('battery-b4-4000'), undefined);
  assert.equal(api.resolveBatteryModel(undefined), undefined);
  assert.equal(api.BATTERY_MOTION_PATH,
    '/models/animations/aster-450/aster450_battery_assembly.glb');
});

test('approved tray stops and catalog energy match the three top packs', () => {
  assert.equal(api.resolveBatteryStopMm('battery-b4-4000'), 39.5);
  assert.equal(api.resolveBatteryStopMm('battery-b4-6000'), 52.5);
  assert.equal(api.resolveBatteryStopMm('battery-b6-5000'), 62.5);
  assert.equal(api.resolveBatteryStopMm('battery-b6-10000'), undefined);
  assert.equal(api.resolveBatteryStopMm('battery-b8-12000'), undefined);
  assert.equal(api.resolveBatteryStopMm('battery-b12-16000'), undefined);
  assert.equal(api.BATTERY_TRAY_BASE_STOP_MM, 52.5);
  const energy = (id) => {
    const item = api.batteries.find((entry) => entry.id === id);
    return api.calculateBatteryEnergyWh({
      mission: 'custom', frame, rotorCount: 4, motor, propeller, esc,
      battery: item, electronics: [], payloadKg: 0,
    });
  };
  assert.ok(Math.abs(energy('battery-b4-4000') - 59.2) < 1e-9);
  assert.ok(Math.abs(energy('battery-b4-6000') - 88.8) < 1e-9);
  assert.ok(Math.abs(energy('battery-b6-5000') - 111) < 1e-9);
});

test('battery mass is counted once regardless of rotor count', () => {
  const base = {
    mission: 'custom', frame, rotorCount: 4, motor, propeller, esc,
    electronics: [], payloadKg: 0,
  };
  const withoutBattery = api.calculateTotalMass({ ...base, battery: undefined });
  const withBattery = api.calculateTotalMass({ ...base, battery });
  assert.ok(Math.abs(withBattery - withoutBattery - battery.weightKg) < 1e-12);

  for (const rotorCount of [4, 6, 8]) {
    const config = { ...base, rotorCount, battery };
    const expected = api.calculateTotalMass({ ...config, battery: undefined }) + battery.weightKg;
    assert.ok(Math.abs(api.calculateTotalMass(config) - expected) < 1e-12);
  }

  assert.equal(api.calculateTotalMass({
    mission: 'custom', electronics: [], payloadKg: 0, battery,
  }), battery.weightKg);
});
