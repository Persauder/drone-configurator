import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: [
      "export * from './src/configurator/missionProfiles';",
      "export { createConfigurationStore } from './src/configurator/configurationStore';",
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

function emptyConfig(mission = 'custom') {
  return { mission, electronics: [...required], payloadKg: 0 };
}

test('mission screen exposes the four workshop mission cards', () => {
  assert.deepEqual(api.MISSION_PROFILES.map((profile) => profile.id),
    ['agriculture', 'professional', 'delivery', 'custom']);
  assert.deepEqual(api.MISSION_PROFILES.map((profile) => profile.name),
    ['Agriculture', 'Inspection & Monitoring', 'Delivery', 'Custom Build']);
  assert.equal(api.getMissionProfile('professional').name, 'Inspection & Monitoring');
});

test('mission selection filters available frame families and excludes unimplemented large platform', () => {
  assert.deepEqual(
    api.filterFramesForMission('agriculture', api.frames).map((frame) => frame.id),
    ['frame-aster-680'],
  );
  assert.deepEqual(
    api.filterFramesForMission('professional', api.frames).map((frame) => frame.id),
    ['frame-aster-450'],
  );
  assert.deepEqual(
    api.filterFramesForMission('delivery', api.frames).map((frame) => frame.id),
    ['frame-aster-680'],
  );
  assert.deepEqual(
    api.filterFramesForMission('custom', api.frames).map((frame) => frame.id),
    ['frame-aster-450', 'frame-aster-680'],
  );
  for (const mission of ['agriculture', 'professional', 'delivery', 'custom']) {
    assert.equal(api.isFrameAvailableForMission(mission, 'frame-aster-960'), false, mission);
  }
  assert.equal(api.isImplementedFrame('frame-aster-960'), false);
  assert.match(api.unavailableFrameReason('frame-aster-960'), /not yet implemented/i);
});

test('mission selection filters optional electronics while keeping required electronics', () => {
  const filtered = (mission) => api.filterElectronicsForMission(mission, api.electronics)
    .map((item) => item.id);
  assert.deepEqual(filtered('agriculture'), [
    'electronics-flight-controller', 'electronics-gnss', 'electronics-rc-receiver',
    'electronics-camera', 'electronics-gimbal', 'electronics-lidar',
    'electronics-multispectral-camera',
  ]);
  assert.deepEqual(filtered('professional'), [
    'electronics-flight-controller', 'electronics-gnss', 'electronics-rc-receiver',
    'electronics-camera', 'electronics-thermal-camera', 'electronics-gimbal', 'electronics-lidar',
  ]);
  assert.deepEqual(filtered('delivery'), [
    'electronics-flight-controller', 'electronics-gnss', 'electronics-rc-receiver',
    'electronics-camera',
  ]);
  assert.equal(filtered('custom').length, 8);
  assert.ok(filtered('custom').includes('electronics-multispectral-camera'));
});

test('frame selection requires a mission and is locked outside mission frame families', () => {
  const config = emptyConfig();
  const store = api.createConfigurationStore(config, {
    missionSelected: false,
    confirm: () => true,
  });
  const noMission = store.setFrame('frame-aster-680');
  assert.equal(noMission.ok, false);
  assert.equal(noMission.missing[0].id, 'mission');
  assert.equal(config.frame, undefined);

  assert.equal(store.selectMission('agriculture').ok, true);
  assert.equal(store.setFrame('frame-aster-450').ok, false, 'Aster 450 not available in Agriculture');
  assert.equal(config.frame, undefined);
  const medium = store.setFrame('frame-aster-680');
  assert.equal(medium.ok, true);
  assert.equal(config.frame.id, 'frame-aster-680');
  assert.equal(config.rotorCount, undefined, 'VEGA starts in neutral zero-arm core');

  const lockedLarge = store.setFrame('frame-aster-960');
  assert.equal(lockedLarge.ok, false);
  assert.match(lockedLarge.reason, /not yet implemented/i);
});

test('mission change warns before removing incompatible frame and dependents and preserves compatible ones', () => {
  const vega = byId(api.frames, 'frame-aster-680');
  const motor = byId(api.motors, 'motor-m3508');
  const propeller = byId(api.propellers, 'propeller-vega-v280');
  const esc = byId(api.escs, 'esc-v40');
  const battery = byId(api.batteries, 'battery-b6-10000');
  const camera = byId(api.electronics, 'electronics-camera');
  const config = {
    mission: 'custom',
    frame: vega,
    rotorCount: 4,
    motor,
    propeller,
    esc,
    battery,
    electronics: [...required, camera],
    payloadKg: 0,
  };
  const warnings = [];
  let allow = false;
  const store = api.createConfigurationStore(config, {
    missionSelected: true,
    confirm: (message, removed) => {
      warnings.push({ message, removed });
      return allow;
    },
  });

  // Custom -> Agriculture keeps VEGA + camera; compatible selections are preserved.
  const compatible = store.selectMission('agriculture');
  assert.equal(compatible.ok, true);
  assert.equal(compatible.removed.length, 0);
  assert.equal(config.frame.id, 'frame-aster-680');
  assert.equal(config.motor.id, 'motor-m3508');
  assert.equal(config.electronics.some((item) => item.id === 'electronics-camera'), true);

  // Agriculture -> Inspection & Monitoring needs to remove VEGA and all dependents.
  const cancelled = store.selectMission('professional');
  assert.equal(cancelled.ok, false);
  assert.equal(cancelled.cancelled, true);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0].message, /remove incompatible dependent components/i);
  assert.ok(warnings[0].removed.some((item) => item.field === 'frame'));
  assert.ok(warnings[0].removed.some((item) => item.field === 'motor'));
  assert.equal(config.mission, 'agriculture', 'declined mission change leaves state intact');
  assert.equal(config.frame.id, 'frame-aster-680');

  allow = true;
  const accepted = store.selectMission('professional');
  assert.equal(accepted.ok, true);
  assert.equal(config.mission, 'professional');
  assert.equal(config.frame, undefined);
  assert.equal(config.rotorCount, undefined);
  assert.equal(config.motor, undefined);
  assert.equal(config.propeller, undefined);
  assert.equal(config.esc, undefined);
  assert.equal(config.battery, undefined);
  assert.equal(config.electronics.some((item) => item.id === 'electronics-camera'), true,
    'compatible camera remains installed');
});
