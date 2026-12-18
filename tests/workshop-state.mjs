import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: [
      "export { createConfigurationController } from './src/configurator/configurationController';",
      "export { calculateTotalMass } from './src/configurator/calculator';",
      "export { configuration } from './src/configurator/configuration';",
      "export { frames } from './src/data/frames';",
      "export { electronics } from './src/data/electronics';",
      "export { createWorkspaceSession } from './src/ui/workshopSession';",
      "export { buildWorkshopCatalogue, getCatalogueCategory, getGhostPlan, renderContextualCatalogue } from './src/ui/contextualCatalogue';",
    ].join('\n'),
    resolveDir: fileURLToPath(new URL('../', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const api = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`
);

const required = api.electronics.filter((item) => item.required);
const makeConfig = (mission = 'custom') => ({
  mission,
  electronics: [...required],
  payloadKg: 0,
});

function makeFakeScene() {
  const calls = [];
  return {
    calls,
    setDroneFrame(rotorCount, frameId) {
      calls.push(['setDroneFrame', rotorCount, frameId]);
      return Promise.resolve(undefined);
    },
    setSelectedMotor(id) { calls.push(['motor', id]); return Promise.resolve(); },
    setSelectedPropeller(id) { calls.push(['propeller', id]); return Promise.resolve(); },
    setSelectedEsc(id) { calls.push(['esc', id]); return Promise.resolve(); },
    setSelectedBattery(id) { calls.push(['battery', id]); return Promise.resolve(); },
    setFrontPayload(cameraId, gimbalId) { calls.push(['frontPayload', cameraId, gimbalId]); return Promise.resolve(); },
    setSelectedLiDAR(id) { calls.push(['lidar', id]); return Promise.resolve(); },
    setSelectedThermalCamera(id) { calls.push(['thermal', id]); return Promise.resolve(); },
  };
}

test('Workshop and Advanced modes share one authoritative configuration and scene adapter', () => {
  const config = makeConfig();
  const scene = makeFakeScene();
  const controller = api.createConfigurationController({
    configuration: config,
    scene,
    missionSelected: false,
    confirm: () => true,
  });
  const session = api.createWorkspaceSession();
  assert.equal(session.getScreen(), 'mission');
  assert.equal(session.getMode(), 'workshop');

  const missionResult = controller.selectMission('agriculture');
  assert.equal(missionResult.ok, true);
  assert.equal(config.mission, 'agriculture');
  session.enterWorkshop('workshop');
  assert.equal(session.getScreen(), 'workshop');
  assert.equal(session.getMode(), 'workshop');

  const configurationReference = controller.configuration;
  assert.equal(configurationReference, config);
  assert.equal(controller.setFrame('frame-aster-680').ok, true);
  assert.deepEqual(scene.calls.at(-1), ['setDroneFrame', undefined, 'frame-aster-680'],
    'VEGA starts with neutral zero-arm configuration');
  assert.equal(config.rotorCount, undefined);

  assert.equal(controller.setRotorCount(4).ok, true);
  assert.deepEqual(scene.calls.at(-1), ['setDroneFrame', 4, 'frame-aster-680']);
  assert.equal(controller.setMotor('motor-m3508').ok, true);
  assert.deepEqual(scene.calls.at(-1), ['motor', 'motor-m3508']);

  // Switching modes preserves configuration identity and all selections.
  const snapshot = JSON.stringify(config);
  session.setMode('advanced');
  assert.equal(session.getMode(), 'advanced');
  assert.equal(controller.configuration, configurationReference);
  assert.equal(JSON.stringify(config), snapshot);
  session.setMode('workshop');
  assert.equal(JSON.stringify(config), snapshot);
  session.showMission();
  session.enterWorkshop('workshop');
  assert.equal(JSON.stringify(config), snapshot);
  assert.equal(config.frame.id, 'frame-aster-680');
  assert.equal(config.motor.id, 'motor-m3508');
});

test('Aster 450 regression: frame auto-selects 4 rotors and existing component selections sync to the scene', () => {
  const config = makeConfig();
  const scene = makeFakeScene();
  const controller = api.createConfigurationController({
    configuration: config,
    scene,
    missionSelected: true,
    confirm: () => true,
  });
  assert.equal(controller.setFrame('frame-aster-450').ok, true);
  assert.equal(config.rotorCount, 4);
  assert.equal(scene.calls.at(-1)[0], 'setDroneFrame');
  assert.equal(scene.calls.at(-1)[1], 4);
  assert.equal(scene.calls.at(-1)[2], 'frame-aster-450');
  assert.equal(controller.setMotor('motor-m2216').ok, true);
  assert.equal(controller.setPropeller('propeller-p9045').ok, true);
  assert.equal(controller.setEsc('esc-v25').ok, true);
  assert.equal(controller.setBattery('battery-b4-4000').ok, true);
  assert.equal(controller.setElectronicsSelected('electronics-camera', true).ok, true);
  assert.equal(controller.setElectronicsSelected('electronics-gimbal', true).ok, true);
  assert.deepEqual(scene.calls.at(-1), ['frontPayload', 'electronics-camera', 'electronics-gimbal']);
  assert.equal(config.frame.id, 'frame-aster-450');
  assert.equal(config.motor.id, 'motor-m2216');
  assert.equal(config.battery.id, 'battery-b4-4000');
  const session = api.createWorkspaceSession({ screen: 'workshop', mode: 'workshop' });
  session.setMode('advanced');
  assert.equal(session.getMode(), 'advanced');
  assert.equal(config.frame.id, 'frame-aster-450');
});

test('VEGA neutral zero-arm state is preserved before rotor count selection', () => {
  const config = makeConfig('agriculture');
  const scene = makeFakeScene();
  const controller = api.createConfigurationController({
    configuration: config,
    scene,
    missionSelected: true,
    confirm: () => true,
  });
  assert.equal(controller.setFrame('frame-aster-680').ok, true);
  assert.equal(config.rotorCount, undefined);
  assert.deepEqual(scene.calls.at(-1), ['setDroneFrame', undefined, 'frame-aster-680']);
  const ghost = api.getGhostPlan(config, true);
  assert.equal(ghost.some((item) => item.componentId === 'frame'), false);
  const rotor = ghost.find((item) => item.componentId === 'rotorCount');
  assert.ok(rotor && rotor.state === 'available');
  const motor = ghost.find((item) => item.componentId === 'motor');
  assert.ok(motor && motor.state === 'locked' && motor.selectable === false);
  assert.equal(controller.setMotor('motor-m3508').ok, false);
  assert.equal(config.motor, undefined);
  assert.equal(controller.setRotorCount(6).ok, true);
  assert.equal(config.rotorCount, 6);
  assert.deepEqual(scene.calls.at(-1), ['setDroneFrame', 6, 'frame-aster-680']);
  assert.equal(api.getGhostPlan(config, true).some((item) => item.componentId === 'rotorCount'), false);
});

test('ghost components are visual-only and clearly separate available, installed and locked states', () => {
  const config = makeConfig('agriculture');
  const before = JSON.stringify(config);
  const massBefore = api.calculateTotalMass(config);
  const ghostBefore = api.getGhostPlan(config, true);
  const frameGhost = ghostBefore.find((item) => item.componentId === 'frame');
  assert.ok(frameGhost);
  assert.equal(frameGhost.state, 'available');
  assert.equal(frameGhost.selectable, true);
  assert.equal(JSON.stringify(config), before, 'ghost plan does not mutate configuration');
  assert.equal(api.calculateTotalMass(config), massBefore, 'ghost frame is not in mass calculations');

  // Install actual frame: ghost frame disappears, installed frame is marked installed.
  const controller = api.createConfigurationController({
    configuration: config,
    scene: makeFakeScene(),
    missionSelected: true,
    confirm: () => true,
  });
  assert.equal(controller.setFrame('frame-aster-680').ok, true);
  const frameCategory = api.getCatalogueCategory(config, 'frame', true);
  assert.equal(frameCategory.status, 'installed');
  assert.equal(frameCategory.options.find((option) => option.id === 'frame-aster-680').state, 'installed');
  assert.equal(api.getGhostPlan(config, true).some((item) => item.componentId === 'frame'), false);

  // Dependencies distinguish locked, available and installed categories.
  assert.equal(api.getCatalogueCategory(config, 'rotorCount', true).status, 'available');
  assert.equal(api.getCatalogueCategory(config, 'motor', true).status, 'locked');
  assert.equal(controller.setPropeller('propeller-vega-v280').ok, false);
  assert.equal(config.propeller, undefined);
  assert.equal(controller.setRotorCount(4).ok, true);
  assert.equal(api.getCatalogueCategory(config, 'rotorCount', true).status, 'installed');
  const motorCategory = api.getCatalogueCategory(config, 'motor', true);
  assert.equal(motorCategory.status, 'available');
  assert.ok(motorCategory.options.some((option) => option.state === 'available' && option.selectable));
  const ghostAfter = api.getGhostPlan(config, true);
  const motorGhost = ghostAfter.find((item) => item.componentId === 'motor');
  assert.ok(motorGhost && motorGhost.state === 'available' && motorGhost.selectable);
  const escGhost = ghostAfter.find((item) => item.componentId === 'esc');
  assert.ok(escGhost && escGhost.state === 'locked' && !escGhost.selectable);
  assert.equal(controller.setMotor('motor-m3508').ok, true);
  assert.equal(api.getCatalogueCategory(config, 'motor', true).status, 'installed');
  assert.equal(api.getGhostPlan(config, true).some((item) => item.componentId === 'motor'), false);
});

test('contextual catalogue filters by mission and exposes only existing specifications and quantities', () => {
  const config = makeConfig('custom');
  const controller = api.createConfigurationController({
    configuration: config,
    scene: makeFakeScene(),
    missionSelected: true,
    confirm: () => true,
  });
  assert.equal(controller.setFrame('frame-aster-680').ok, true);
  assert.equal(controller.setRotorCount(4).ok, true);
  assert.equal(controller.setMotor('motor-m3508').ok, true);
  assert.equal(controller.setPropeller('propeller-vega-v280').ok, true);

  const customCategories = api.buildWorkshopCatalogue(config, true);
  const frameCategory = customCategories.find((category) => category.id === 'frame');
  assert.deepEqual(frameCategory.options.map((option) => option.id),
    ['frame-aster-450', 'frame-aster-680']);
  const frameSpec = frameCategory.options.find((option) => option.id === 'frame-aster-680').specs;
  assert.ok(frameSpec.some((row) => row.label === 'Mass' && row.value === '1.50 / 1.95 kg (provisional)'));
  assert.ok(frameSpec.some((row) => row.label === 'Max payload' && row.value === '5 / 15 kg (provisional)'));
  assert.ok(frameSpec.some((row) => row.label === 'Max takeoff weight' && row.value === '12 / 24 kg (provisional)'));
  assert.ok(frameSpec.some((row) => row.label === 'Rotor layouts' && row.value === '4 / 6'));

  const escCategory = customCategories.find((category) => category.id === 'esc');
  assert.deepEqual(escCategory.options.map((option) => option.id),
    ['esc-v40', 'esc-v55', 'esc-v70'], 'VEGA exposes only its V40/V55/V70 individual ESC pool');
  const individualEsc = escCategory.options.find((option) => option.id === 'esc-v40');
  assert.equal(individualEsc.quantity, '4 individual units');
  assert.ok(individualEsc.specs.some((row) => row.label === 'Topology' && row.value === 'Individual'));
  const v55 = escCategory.options.find((option) => option.id === 'esc-v55');
  assert.equal(v55.quantity, '4 individual units');
  const v70 = escCategory.options.find((option) => option.id === 'esc-v70');
  assert.equal(v70.quantity, '4 individual units');
  for (const asterOnly of ['esc-v25', 'esc-v35', 'esc-v45']) {
    assert.equal(escCategory.options.find((option) => option.id === asterOnly), undefined,
      `${asterOnly} hidden on VEGA`);
  }

  const gimbalCategory = customCategories.find((category) => category.id === 'electronics-gimbal');
  assert.equal(gimbalCategory.status, 'unavailable',
    'gimbal is unavailable on the VEGA integrated camera platform');
  assert.equal(gimbalCategory.options[0].selectable, false);
  assert.match(gimbalCategory.options[0].reason, /unavailable/i);
  assert.equal(customCategories.some((category) => category.id === 'electronics-camera'), false,
    'the VEGA RGB camera is required and is not offered as a separate optional selection step');
  const thermalCategory = customCategories.find((category) => category.id === 'electronics-thermal-camera');
  assert.equal(thermalCategory.status, 'unavailable');
  const lidarCategory = customCategories.find((category) => category.id === 'electronics-lidar');
  assert.equal(lidarCategory.status, 'unavailable');
  assert.match(lidarCategory.options[0].reason, /reserved/i);

  const requiredCategory = customCategories.find((category) => category.id === 'required-electronics');
  assert.equal(requiredCategory.readOnly, true);
  assert.equal(requiredCategory.status, 'installed');
  assert.equal(requiredCategory.options.length, 4);
  assert.deepEqual(requiredCategory.options.map((option) => option.id), [
    'electronics-flight-controller', 'electronics-gnss', 'electronics-rc-receiver',
    'electronics-camera',
  ]);
  const requiredCamera = requiredCategory.options.find((option) => option.id === 'electronics-camera');
  assert.equal(requiredCamera.installed, true);
  assert.equal(requiredCamera.state, 'installed');
  assert.ok(requiredCamera.specs.some((row) => row.label === 'Mass' && row.value === '0.120 kg'),
    'existing camera record mass is shown without inventing new specs');
  assert.ok(requiredCamera.specs.some((row) => row.label === 'Average power' && row.value === '6 W'));
  assert.ok(requiredCamera.specs.some((row) => row.label === 'Installation' && row.value === 'Required, single-instance'));

  const futureCategory = customCategories.find((category) => category.id === 'future-modules');
  assert.equal(futureCategory.status, 'unavailable');
  assert.ok(futureCategory.options.every((option) => !option.selectable && option.state === 'unavailable'));
  assert.equal(futureCategory.options.some((option) => option.id === 'future-multispectral-camera'), false,
    'multispectral camera is now an implemented optional electronics category');
  const multispectralCategory = customCategories.find((category) => category.id === 'electronics-multispectral-camera');
  assert.ok(multispectralCategory, 'VEGA exposes the optional Multispectral Camera in optional electronics');
  assert.equal(multispectralCategory.kind, 'electronics');
  assert.equal(multispectralCategory.status, 'available');
  assert.equal(multispectralCategory.options[0].state, 'available');
  assert.equal(multispectralCategory.options[0].selectable, true);

  // Mission filtering changes frame/electronics categories without touching shared config.
  const snapshot = JSON.stringify(config);
  const inspection = api.buildWorkshopCatalogue({ ...config, mission: 'professional' }, true);
  assert.deepEqual(
    inspection.find((category) => category.id === 'frame').options.map((option) => option.id),
    ['frame-aster-450'],
  );
  assert.ok(inspection.some((category) => category.id === 'electronics-thermal-camera'));
  const agriculture = api.buildWorkshopCatalogue({ ...config, mission: 'agriculture' }, true);
  assert.equal(agriculture.some((category) => category.id === 'electronics-thermal-camera'), false);
  const delivery = api.buildWorkshopCatalogue({ ...config, mission: 'delivery' }, true);
  assert.deepEqual(
    delivery.filter((category) => category.kind === 'electronics').map((category) => category.id),
    [],
    'VEGA required camera and agricultural multispectral extension are not offered in Delivery',
  );
  assert.equal(JSON.stringify(config), snapshot);
});
