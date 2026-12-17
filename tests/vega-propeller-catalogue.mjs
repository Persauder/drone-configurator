import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: [
      "export { createConfigurationStore } from './src/configurator/configurationStore';",
      "export { createConfigurationController } from './src/configurator/configurationController';",
      "export { contextFromConfiguration } from './src/configurator/componentDependencies';",
      "export { buildWorkshopCatalogue, getCatalogueCategory, getGhostPlan } from './src/ui/contextualCatalogue';",
      "export { frames } from './src/data/frames';",
      "export { motors } from './src/data/motors';",
      "export { propellers } from './src/data/propellers';",
      "export { electronics } from './src/data/electronics';",
      "export { escs } from './src/data/escs';",
      "export { batteries } from './src/data/batteries';",
    ].join('\n'),
    resolveDir: fileURLToPath(new URL('../', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const api = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

const VEGA_IDS = [
  'propeller-vega-v240',
  'propeller-vega-v280',
  'propeller-vega-v300',
];
const required = api.electronics.filter((item) => item.required);
const emptyConfig = () => ({ mission: 'custom', electronics: [...required], payloadKg: 0 });

function makeStore(confirm = () => true) {
  return api.createConfigurationStore(emptyConfig(), {
    missionSelected: true,
    confirm: (message, removed) => confirm(message, removed),
  });
}

test('VEGA catalogue shows exactly the three dedicated two-blade propellers with mm sizes and model estimates', () => {
  const store = makeStore();
  assert.equal(store.setFrame('frame-aster-680').ok, true);
  assert.equal(store.setRotorCount(4).ok, true);

  const beforeMotor = api.getCatalogueCategory({
    mission: 'custom', frame: store.getContext().frame, rotorCount: 4,
    electronics: required, payloadKg: 0,
  }, 'propeller', true);
  assert.equal(beforeMotor.status, 'locked');
  assert.match(beforeMotor.reason, /Requires/i);
  assert.match(beforeMotor.reason, /Motors/i);
  assert.deepEqual(beforeMotor.options.map((option) => option.id), VEGA_IDS);
  assert.equal(beforeMotor.options.every((option) => option.state === 'locked' && !option.selectable), true);
  assert.ok(beforeMotor.options.every((option) => option.missing.some((item) => item.id === 'motor')));
  assert.equal(beforeMotor.options.some((option) => option.id.startsWith('propeller-p')), false,
    'Aster-specific propellers never appear in VEGA');

  assert.equal(store.setMotor('motor-m3508').ok, true);
  assert.equal(store.setPropeller('propeller-vega-v280').ok, true);
  const config = {
    mission: 'custom', frame: store.getContext().frame, rotorCount: 4,
    motor: store.getContext().motor, propeller: store.getContext().propeller,
    electronics: required, payloadKg: 0,
  };
  const category = api.buildWorkshopCatalogue(config, true)
    .find((item) => item.id === 'propeller');
  assert.deepEqual(category.options.map((option) => option.id), VEGA_IDS);
  assert.deepEqual(category.options.map((option) => option.name), [
    'V240 24" Two-Blade',
    'V280 28" Two-Blade',
    'V300 30" Two-Blade',
  ]);
  assert.equal(api.propellers.some((item) => item.id === 'propeller-vega-v280-tri'), false);
  const specs = Object.fromEntries(category.options.map((option) => [
    option.id,
    Object.fromEntries(option.specs.map((row) => [row.label, row.value])),
  ]));
  assert.equal(specs['propeller-vega-v240'].Diameter, '24" (609.6 mm)');
  assert.equal(specs['propeller-vega-v280'].Diameter, '28" (711.2 mm)');
  assert.equal(specs['propeller-vega-v300'].Diameter, '30" (762 mm)');
  assert.equal(specs['propeller-vega-v280'].Blades, '2');
  assert.equal(specs['propeller-vega-v280'].Mass, '0.200 kg (estimate)');
  assert.equal(specs['propeller-vega-v240'].Mass, '0.155 kg (estimate)');
  assert.equal(specs['propeller-vega-v300'].Mass, '0.235 kg (estimate)');
  assert.equal(store.setPropeller('propeller-vega-v280-tri').ok, false,
    'removed three-blade option cannot be selected');
  assert.match(specs['propeller-vega-v280'].Compatibility, /virtual geometric fit/i);
  assert.match(specs['propeller-vega-v280']['Data status'], /estimate|unverified/i);
  assert.equal(category.options.find((option) => option.id === 'propeller-vega-v280').quantity, '4');
  assert.equal(category.options.find((option) => option.id === 'propeller-vega-v280').state, 'installed');

  assert.equal(store.setRotorCount(6).ok, true);
  const sixConfig = {
    mission: 'custom', frame: store.getContext().frame, rotorCount: 6,
    motor: store.getContext().motor, propeller: store.getContext().propeller,
    electronics: required, payloadKg: 0,
  };
  const sixCategory = api.buildWorkshopCatalogue(sixConfig, true)
    .find((item) => item.id === 'propeller');
  assert.equal(sixCategory.options.find((option) => option.id === 'propeller-vega-v280').quantity, '6',
    'required quantity follows six-rotor Hexa layout');
  assert.equal(store.getContext().propeller.id, 'propeller-vega-v280',
    'propeller selection is preserved across Quad to Hexa');
});

test('Aster catalogue remains intact and frame switching removes incompatible propeller selections', () => {
  const config = emptyConfig();
  const sceneCalls = [];
  const scene = {
    setDroneFrame: (rotor, frame) => { sceneCalls.push(['frame', rotor, frame]); return Promise.resolve(); },
    setSelectedMotor: (id) => { sceneCalls.push(['motor', id]); return Promise.resolve(); },
    setSelectedPropeller: (id) => { sceneCalls.push(['propeller', id]); return Promise.resolve(); },
    setSelectedEsc: () => Promise.resolve(),
    setSelectedBattery: () => Promise.resolve(),
    setFrontPayload: () => Promise.resolve(),
    setSelectedLiDAR: () => Promise.resolve(),
    setSelectedThermalCamera: () => Promise.resolve(),
  };
  const controller = api.createConfigurationController({
    configuration: config,
    scene,
    missionSelected: true,
    confirm: () => true,
  });

  // Aster 450 preserves its six approved propeller options.
  assert.equal(controller.setFrame('frame-aster-450').ok, true);
  assert.equal(controller.setMotor('motor-m2216').ok, true);
  const asterCategory = api.buildWorkshopCatalogue(config, true)
    .find((item) => item.id === 'propeller');
  assert.deepEqual(asterCategory.options.map((option) => option.id), [
    'propeller-p9045', 'propeller-p9045-guarded',
    'propeller-p8038-3', 'propeller-p8038-3-guarded',
    'propeller-p9045-3', 'propeller-p9045-3-guarded',
  ]);
  assert.equal(controller.setPropeller('propeller-p9045').ok, true);

  // Switching Aster -> VEGA removes the Aster-specific selection and geometry call.
  assert.equal(controller.setFrame('frame-aster-680').ok, true);
  assert.equal(config.propeller, undefined);
  assert.equal(sceneCalls.some((call) => call[0] === 'propeller' && call[1] === undefined), true);
  const vegaCategory = api.buildWorkshopCatalogue(config, true)
    .find((item) => item.id === 'propeller');
  assert.deepEqual(vegaCategory.options.map((option) => option.id), VEGA_IDS);
  assert.equal(controller.setPropeller('propeller-p9045').ok, false,
    'Aster propeller cannot be injected into VEGA');
  assert.equal(controller.setRotorCount(4).ok, true);
  assert.equal(controller.setMotor('motor-m3508').ok, true);
  assert.equal(controller.setPropeller('propeller-vega-v300').ok, true);

  // VEGA -> Aster removes the VEGA selection and restores the Aster catalogue.
  assert.equal(controller.setFrame('frame-aster-450').ok, true);
  assert.equal(config.propeller, undefined);
  assert.equal(controller.setPropeller('propeller-vega-v300').ok, false,
    'VEGA propeller cannot be injected into Aster');
  assert.equal(controller.setMotor('motor-m2216').ok, true);
  assert.equal(controller.setPropeller('propeller-p9045').ok, true);
  assert.equal(config.propeller.id, 'propeller-p9045');
});

test('VEGA propeller dependency chain and ghost visibility unlock only after motor installation', () => {
  const store = makeStore();
  assert.equal(store.setFrame('frame-aster-680').ok, true);
  assert.equal(store.setPropeller('propeller-vega-v240').ok, false);
  assert.ok(store.setPropeller('propeller-vega-v240').missing.length > 0);
  assert.equal(store.setRotorCount(4).ok, true);
  const withoutMotor = store.setPropeller('propeller-vega-v240');
  assert.equal(withoutMotor.ok, false);
  assert.equal(withoutMotor.missing.some((item) => item.id === 'motor'), true);
  assert.equal(store.getContext().propeller, undefined);

  const frameRotorConfig = {
    mission: 'custom', frame: store.getContext().frame, rotorCount: 4,
    electronics: required, payloadKg: 0,
  };
  const lockedPlan = api.getGhostPlan(frameRotorConfig, true)
    .find((item) => item.componentId === 'propeller');
  assert.ok(lockedPlan);
  assert.equal(lockedPlan.state, 'locked');
  assert.equal(lockedPlan.selectable, false);

  assert.equal(store.setMotor('motor-m3508').ok, true);
  const readyConfig = {
    ...frameRotorConfig, motor: store.getContext().motor,
  };
  const availablePlan = api.getGhostPlan(readyConfig, true)
    .find((item) => item.componentId === 'propeller');
  assert.ok(availablePlan);
  assert.equal(availablePlan.state, 'available');
  assert.equal(availablePlan.selectable, true);

  assert.equal(store.setPropeller('propeller-vega-v240').ok, true);
  const installedConfig = { ...readyConfig, propeller: store.getContext().propeller };
  assert.equal(api.getGhostPlan(installedConfig, true)
    .some((item) => item.componentId === 'propeller'), false,
  'installed propeller category leaves the ghost plan');
  assert.equal(store.setPropeller('propeller-vega-v300').ok, true);
  assert.equal(store.getContext().propeller.id, 'propeller-vega-v300');
  assert.equal(store.setPropeller(undefined).ok, true);
  assert.equal(store.getContext().propeller, undefined);
});
