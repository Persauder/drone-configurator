import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: [
      "export * from './src/configurator/componentDependencies';",
      "export { createConfigurationStore } from './src/configurator/configurationStore';",
      "export { contextFromConfiguration } from './src/configurator/componentDependencies';",
      "export { frames } from './src/data/frames';",
      "export { electronics } from './src/data/electronics';",
      "export { motors } from './src/data/motors';",
      "export { propellers } from './src/data/propellers';",
      "export { escs } from './src/data/escs';",
      "export { batteries } from './src/data/batteries';",
    ].join('\n'),
    resolveDir: fileURLToPath(new URL('../', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const api = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`
);

const byId = (list, id) => list.find((item) => item.id === id);
const required = api.electronics.filter((item) => item.required);
const emptyConfig = (mission = 'custom') => ({
  mission, electronics: [...required], payloadKg: 0,
});

function createStore(config = emptyConfig(), confirm = () => true, missionSelected = true) {
  return api.createConfigurationStore(config, {
    missionSelected,
    confirm: (message, removed) => confirm(message, removed),
  });
}

function installVegaQuad(store) {
  assert.equal(store.selectMission('agriculture').ok, true);
  assert.equal(store.setFrame('frame-aster-680').ok, true);
  assert.equal(store.setRotorCount(4).ok, true);
  assert.equal(store.setMotor('motor-m3508').ok, true);
  assert.equal(store.setPropeller('propeller-vega-v280').ok, true);
  assert.equal(store.setEsc('esc-v40').ok, true);
  assert.equal(store.setBattery('battery-b6-10000').ok, true);
}

test('assembly dependency chains report clear missing prerequisites and reject locked selections', () => {
  const config = emptyConfig();
  const store = createStore(config, () => true, false);

  const noMission = store.setFrame('frame-aster-680');
  assert.equal(noMission.ok, false);
  assert.ok(noMission.missing.some((item) => item.id === 'mission'));
  assert.match(noMission.reason, /Select a mission first|Requires/i);
  assert.equal(config.frame, undefined);

  assert.equal(store.ensureMissionSelected().ok, true);
  assert.equal(store.setFrame('frame-aster-680').ok, true);
  assert.equal(config.rotorCount, undefined);

  const motorWithoutRotor = store.setMotor('motor-m3508');
  assert.equal(motorWithoutRotor.ok, false);
  assert.ok(motorWithoutRotor.missing.some((item) => item.id === 'rotorCount'));
  assert.equal(config.motor, undefined);

  const escWithoutMotor = store.setEsc('esc-v40');
  assert.equal(escWithoutMotor.ok, false);
  assert.ok(escWithoutMotor.missing.some((item) => item.id === 'motor'));
  const propWithoutMotor = store.setPropeller('propeller-vega-v280');
  assert.equal(propWithoutMotor.ok, false);
  assert.ok(propWithoutMotor.missing.some((item) => item.id === 'motor'));
  const batteryWithoutEsc = store.setBattery('battery-b6-10000');
  assert.equal(batteryWithoutEsc.ok, false);
  assert.ok(batteryWithoutEsc.missing.some((item) => item.id === 'motor'));
  assert.equal(config.esc, undefined);
  assert.equal(config.battery, undefined);

  assert.equal(store.setRotorCount(4).ok, true);
  assert.equal(store.setMotor('motor-m3508').ok, true);
  assert.equal(store.setEsc('esc-v40').ok, true);
  assert.equal(config.esc.id, 'esc-v40');
});

test('ESC and battery prerequisites are enforced after rotor selection', () => {
  const config = emptyConfig();
  const store = createStore(config);
  assert.equal(store.setFrame('frame-aster-680').ok, true);
  assert.equal(store.setRotorCount(4).ok, true);
  assert.equal(store.setMotor('motor-m3508').ok, true);
  assert.equal(store.setPropeller('propeller-vega-v280').ok, true);
  assert.equal(store.setEsc('esc-v40').ok, true);
  assert.equal(store.setBattery('battery-b6-10000').ok, true);
  assert.equal(config.esc.id, 'esc-v40');
  assert.equal(config.battery.id, 'battery-b6-10000');
  assert.equal(store.setPropeller('propeller-vega-v280').ok, true);
});

test('gimbal requires camera and future agricultural modules remain locked', () => {
  const config = emptyConfig();
  const store = createStore(config);
  const gimbal = store.setElectronicsSelected('electronics-gimbal', true);
  assert.equal(gimbal.ok, false);
  assert.ok(gimbal.missing.some((item) => item.id === 'electronics-camera'));
  assert.match(gimbal.reason, /Requires Camera/i);
  assert.equal(config.electronics.some((item) => item.id === 'electronics-gimbal'), false);
  assert.equal(store.setElectronicsSelected('electronics-camera', true).ok, true);
  assert.equal(store.setElectronicsSelected('electronics-gimbal', true).ok, true);
  assert.equal(config.electronics.some((item) => item.id === 'electronics-gimbal'), true);

  const context = api.contextFromConfiguration(config, { missionSelected: true });
  const sprayer = api.getFutureModuleAvailability('future-sprayer', context);
  assert.equal(sprayer.state, 'unavailable');
  assert.equal(sprayer.implemented, false);
  assert.equal(sprayer.selectable, false);
  assert.match(sprayer.reason, /not implemented/i);
  const tank = api.getFutureModuleAvailability('future-liquid-tank', context);
  assert.equal(tank.selectable, false);

  // Liquid tanks are now an implemented agricultural module family sharing the
  // exclusive underbody slot with reserved future agricultural equipment.
  const conflict = api.findSlotConflict(['tank-vega-5l', 'future-sprayer']);
  assert.ok(conflict);
  assert.equal(conflict.slot, 'underbody-payload');
  assert.equal(api.findSlotConflict(['tank-vega-5l']), undefined);
});

test('removing or changing installed components plans dependent removal with warnings and preserves compatible ones', () => {
  const config = emptyConfig();
  const confirmations = [];
  let allow = true;
  const store = api.createConfigurationStore(config, {
    missionSelected: true,
    confirm: (message, removed) => {
      confirmations.push({ message, removed });
      return allow;
    },
  });
  installVegaQuad(store);
  assert.equal(config.electronics.some((item) => item.id === 'electronics-camera'), true,
    'VEGA auto-installs the required RGB camera with required electronics');
  assert.equal(store.setElectronicsSelected('electronics-camera', true).ok, true,
    'selecting the already required camera is a safe no-op');
  const vegaGimbal = store.setElectronicsSelected('electronics-gimbal', true);
  assert.equal(vegaGimbal.ok, false);
  assert.match(vegaGimbal.reason, /unavailable/i);
  assert.equal(config.electronics.some((item) => item.id === 'electronics-gimbal'), false);

  // Compatible motor replacement preserves propellers, ESC, battery and electronics.
  const replacedMotor = store.setMotor('motor-m4012');
  assert.equal(replacedMotor.ok, true);
  assert.equal(replacedMotor.removed.length, 0);
  assert.equal(config.motor.id, 'motor-m4012');
  assert.equal(config.propeller.id, 'propeller-vega-v280');
  assert.equal(config.esc.id, 'esc-v40');
  assert.equal(config.battery.id, 'battery-b6-10000');
  assert.equal(config.electronics.some((item) => item.id === 'electronics-camera'), true);

  // 4 -> 6 rotor change preserves compatible selections, including the camera.
  const six = store.setRotorCount(6);
  assert.equal(six.ok, true);
  assert.equal(six.removed.length, 0);
  assert.equal(config.rotorCount, 6);
  assert.equal(config.motor.id, 'motor-m4012');
  assert.equal(config.esc.id, 'esc-v40');
  assert.equal(config.electronics.some((item) => item.id === 'electronics-camera'), true);

  // The VEGA required camera cannot be removed and never duplicates.
  allow = false;
  const declined = store.setElectronicsSelected('electronics-camera', false);
  assert.equal(declined.ok, false);
  assert.match(declined.reason, /required/i);
  assert.equal(config.electronics.filter((item) => item.id === 'electronics-camera').length, 1);
  assert.equal(confirmations.length, 0, 'no removal confirmation is raised for required camera');

  // Clearing rotor configuration warns and removes dependent propulsion/power components.
  allow = false;
  const declinedCore = store.setRotorCount(undefined);
  assert.equal(declinedCore.ok, false);
  assert.equal(config.rotorCount, 6);
  assert.equal(config.motor.id, 'motor-m4012');

  allow = true;
  const toCore = store.setRotorCount(undefined);
  assert.equal(toCore.ok, true);
  assert.equal(config.rotorCount, undefined);
  assert.equal(config.motor, undefined);
  assert.equal(config.propeller, undefined);
  assert.equal(config.esc, undefined);
  assert.equal(config.battery, undefined);
  assert.equal(config.frame.id, 'frame-aster-680');
  assert.ok(toCore.removed.length >= 4);
});

test('Aster camera stays optional and camera removal warns before removing dependent gimbal', () => {
  const config = emptyConfig('custom');
  const confirmations = [];
  let allow = true;
  const store = api.createConfigurationStore(config, {
    missionSelected: true,
    confirm: (message, removed) => {
      confirmations.push({ message, removed });
      return allow;
    },
  });
  assert.equal(store.setFrame('frame-aster-450').ok, true);
  assert.equal(config.electronics.some((item) => item.id === 'electronics-camera'), false,
    'Aster does not auto-install the optional camera');
  assert.equal(store.setElectronicsSelected('electronics-camera', true).ok, true);
  assert.equal(store.setElectronicsSelected('electronics-gimbal', true).ok, true);

  // Camera removal warns before removing dependent gimbal; decline preserves both.
  allow = false;
  const declined = store.setElectronicsSelected('electronics-camera', false);
  assert.equal(declined.ok, false);
  assert.equal(declined.cancelled, true);
  assert.match(confirmations.at(-1).message, /Gimbal/);
  assert.equal(config.electronics.some((item) => item.id === 'electronics-camera'), true);
  assert.equal(config.electronics.some((item) => item.id === 'electronics-gimbal'), true);

  allow = true;
  const accepted = store.setElectronicsSelected('electronics-camera', false);
  assert.equal(accepted.ok, true);
  assert.ok(accepted.removed.some((item) => item.id === 'electronics-gimbal'));
  assert.equal(config.electronics.some((item) => item.id === 'electronics-camera'), false);
  assert.equal(config.electronics.some((item) => item.id === 'electronics-gimbal'), false);
});

test('frame replacement preserves compatible rotor count and removes only incompatible dependents', () => {
  const config = {
    mission: 'custom',
    frame: byId(api.frames, 'frame-aster-450'),
    rotorCount: 4,
    motor: byId(api.motors, 'motor-m2216'),
    propeller: byId(api.propellers, 'propeller-p9045'),
    esc: byId(api.escs, 'esc-v25'),
    battery: byId(api.batteries, 'battery-b4-4000'),
    electronics: [...required, byId(api.electronics, 'electronics-camera')],
    payloadKg: 0,
  };
  const confirmations = [];
  const store = api.createConfigurationStore(config, {
    missionSelected: true,
    confirm: (message, removed) => {
      confirmations.push(removed);
      return true;
    },
  });
  const result = store.setFrame('frame-aster-680');
  assert.equal(result.ok, true);
  assert.equal(config.frame.id, 'frame-aster-680');
  assert.equal(config.rotorCount, 4, 'compatible rotor count is preserved');
  assert.equal(config.motor, undefined);
  assert.equal(config.propeller, undefined);
  assert.equal(config.esc, undefined);
  assert.equal(config.battery, undefined);
  assert.equal(config.electronics.some((item) => item.id === 'electronics-camera'), true);
  assert.ok(confirmations.length === 1);
  assert.ok(result.removed.some((item) => item.field === 'motor'));
});

test('reconcileConfiguration is pure and records removed dependents', () => {
  const config = {
    mission: 'custom',
    frame: byId(api.frames, 'frame-aster-680'),
    rotorCount: 4,
    motor: byId(api.motors, 'motor-m3508'),
    propeller: byId(api.propellers, 'propeller-vega-v280'),
    esc: byId(api.escs, 'esc-v40'),
    battery: byId(api.batteries, 'battery-b6-10000'),
    electronics: [...required, byId(api.electronics, 'electronics-gimbal')],
    payloadKg: 0,
  };
  const snapshot = JSON.stringify(config);
  const result = api.reconcileConfiguration(config, { missionSelected: true });
  assert.equal(JSON.stringify(config), snapshot, 'input is not mutated');
  assert.ok(result.removed.some((item) => item.id === 'electronics-gimbal'));
  assert.equal(result.configuration.electronics.some((item) => item.id === 'electronics-gimbal'), false);
  assert.equal(result.configuration.frame.id, 'frame-aster-680');
  assert.equal(result.configuration.motor.id, 'motor-m3508');
});
