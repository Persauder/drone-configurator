import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import * as THREE from 'three';

const root = fileURLToPath(new URL('../', import.meta.url));

const configBundle = await build({
  stdin: {
    contents: [
      "export { electronics } from './src/data/electronics';",
      "export { frames } from './src/data/frames';",
      "export { motors } from './src/data/motors';",
      "export { propellers } from './src/data/propellers';",
      "export { escs } from './src/data/escs';",
      "export { batteries } from './src/data/batteries';",
      "export * from './src/configurator/componentDependencies';",
      "export * from './src/configurator/multispectralCamera';",
      "export { reconcileConfiguration } from './src/configurator/componentDependencies';",
      "export { createConfigurationStore } from './src/configurator/configurationStore';",
      "export { createConfigurationController } from './src/configurator/configurationController';",
      "export { filterElectronicsForMission, isOptionalElectronicsAvailableForMission } from './src/configurator/missionProfiles';",
      "export { calculateTotalMass, calculateCurrentAndPower, calculateBasicSummary } from './src/configurator/calculator';",
      "export { buildWorkshopCatalogue, getGhostPlan } from './src/ui/contextualCatalogue';",
    ].join('\n'),
    resolveDir: root,
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const configApi = await import(
  `data:text/javascript;base64,${Buffer.from(configBundle.outputFiles[0].text).toString('base64')}`
);

const demoBundle = await build({
  stdin: {
    contents: [
      "export * from './src/three/demos/vegetationConditionMap';",
      "export * from './src/three/demos/vegetationAnalysisReport';",
      "export * from './src/three/demos/multispectralOverlay';",
      "export * from './src/three/demos/multispectralDemoData';",
      "export * from './src/three/demos/multispectralDemoController';",
      "export { resolveOpticalAnchor } from './src/three/demos/opticalAnchor';",
      "export { createVegaMultispectralSensorExtension } from './src/three/vegaMultispectralSensor';",
      "export * from './src/three/demos/vegaFieldDemoData';",
      "export * from 'three';",
    ].join('\n'),
    resolveDir: root,
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
  plugins: [{
    name: 'vega-vegetation-loader-mock',
    setup(buildApi) {
      buildApi.onResolve({ filter: /modelLoader$/ }, () => ({
        path: 'modelLoader',
        namespace: 'vega-multispectral-mock',
      }));
      buildApi.onLoad({ filter: /.*/, namespace: 'vega-multispectral-mock' }, () => ({
        contents: `
          import * as THREE from 'three';
          export async function loadGltfAsset() {
            await Promise.resolve();
            const group = new THREE.Group();
            const mesh = new THREE.Mesh(
              new THREE.BoxGeometry(0.4, 0.5, 0.4),
              new THREE.MeshStandardMaterial({ color: 0x557744 }),
            );
            mesh.name = 'MockVegetationMesh';
            group.add(mesh);
            return { scene: group };
          }
          export async function loadDroneModel() { return (await loadGltfAsset()).scene; }
        `,
        loader: 'js',
        resolveDir: root,
      }));
    },
  }],
});
const demo = await import(
  `data:text/javascript;base64,${Buffer.from(demoBundle.outputFiles[0].text).toString('base64')}`
);
const {
  VEGETATION_CONDITIONS, VEGETATION_PROBLEM_REGIONS, VEGETATION_CONDITION_SCAN_BANDS,
  sampleVegetationConditionScore, classifyVegetationCondition,
  getVegetationConditionTexture, getVegetationConditionStats,
  getVegetationScanOrder, getVegetationConditionCanvas,
  createVegetationAnalysisReport,
  createMultispectralOverlay,
  createMultispectralDemoController,
  MULTISPECTRAL_DEMO_DURATION, MULTISPECTRAL_STAGES,
  getMultispectralStage, getMultispectralScanProgress,
  resolveOpticalAnchor, createVegaMultispectralSensorExtension,
  VEGA_FIELD_BOUNDARY, VEGA_FIELD_LANDING_POINT,
  Scene, Group, Object3D, Mesh, BoxGeometry, MeshStandardMaterial,
  PerspectiveCamera, Vector3, DirectionalLight, GridHelper, Color, Fog, Box3,
} = demo;

const required = configApi.electronics.filter((item) => item.required);
const MULTISPECTRAL_ID = 'electronics-multispectral-camera';

function vegaContext(mission, rotorCount, extras = {}) {
  const config = {
    mission,
    frame: configApi.frames.find((frame) => frame.id === 'frame-aster-680'),
    rotorCount,
    motor: configApi.motors.find((motor) => motor.id === 'motor-m3508'),
    propeller: configApi.propellers.find((propeller) => propeller.id === 'propeller-vega-v280'),
    esc: configApi.escs.find((esc) => esc.id === 'esc-v40'),
    battery: configApi.batteries.find((battery) => battery.id === 'battery-b6-10000'),
    electronics: [...required, configApi.electronics.find((item) => item.id === 'electronics-camera')],
    payloadKg: 0,
    ...extras,
  };
  return config;
}

test('Multispectral Camera is a VEGA Quad/Hexa optional electronics extension with reference-based simulation specs', () => {
  const record = configApi.electronics.find((item) => item.id === MULTISPECTRAL_ID);
  assert.ok(record);
  assert.equal(record.name, 'Multispectral Camera');
  assert.equal(record.required, false);
  assert.equal(record.integratedSensorExtension, true);
  assert.equal(record.specificationsUnavailable, undefined);
  assert.equal(record.weightKg, 0.050);
  assert.equal(record.averagePowerW, 1.716);
  assert.equal(record.operatingVoltage, 5.2);
  assert.equal(configApi.hasMultispectralCamera([record]), true);
  assert.equal(configApi.isVegaQuadOrHexaConfiguration('frame-aster-680', 4), true);
  assert.equal(configApi.isVegaQuadOrHexaConfiguration('frame-aster-680', 6), true);
  assert.equal(configApi.isVegaQuadOrHexaConfiguration('frame-aster-680', undefined), false);
  assert.equal(configApi.isVegaQuadOrHexaConfiguration('frame-aster-450', 4), false);

  const config = vegaContext('agriculture', 4);
  const store = configApi.createConfigurationStore(config, {
    missionSelected: true,
    confirm: () => true,
  });
  const noRotor = vegaContext('agriculture', undefined);
  const noRotorContext = configApi.contextFromConfiguration(noRotor, { missionSelected: true });
  const locked = configApi.getElectronicsAvailability(MULTISPECTRAL_ID, noRotorContext);
  assert.equal(locked.state, 'locked');
  assert.equal(locked.selectable, false);
  assert.match(locked.reason, /Quad.*Hexa|Hexa.*Quad/);

  const context = configApi.contextFromConfiguration(config, { missionSelected: true });
  assert.equal(configApi.getElectronicsAvailability(MULTISPECTRAL_ID, context).selectable, true);
  assert.equal(store.setElectronicsSelected(MULTISPECTRAL_ID, true).ok, true);
  assert.equal(config.electronics.filter((item) => item.id === MULTISPECTRAL_ID).length, 1);
  assert.equal(config.electronics.filter((item) => item.id === 'electronics-camera').length, 1,
    'required RGB Camera remains installed');

  // Reference-estimate mass/power are counted exactly once (not invented zero,
  // and not suppressed as previously unspecified catalogue data).
  const massWithSensor = configApi.calculateTotalMass(config);
  const withoutSensor = {
    ...config,
    electronics: config.electronics.filter((item) => item.id !== MULTISPECTRAL_ID),
  };
  assert.ok(Math.abs(massWithSensor - configApi.calculateTotalMass(withoutSensor) - 0.050) < 1e-9,
    'reference-estimate multispectral mass is counted exactly once');
  const power = configApi.calculateCurrentAndPower(config);
  assert.ok(Math.abs(power.electronicsPowerW - 13.016) < 1e-9,
    'required electronics + RGB camera + multispectral = 13.016 W electronically');
  assert.equal(typeof power.averagePowerW, 'number');
  assert.ok(power.averagePowerW > 0);
  const summary = configApi.calculateBasicSummary(config);
  assert.equal(typeof summary.averagePowerW, 'number');
  assert.ok(summary.averagePowerW > 0);

  // Standard and coaxial VEGA layouts preserve the optional selection and the
  // conceptual coaxial limitations (mass/power remain unavailable).
  assert.equal(store.setRotorCount(6).ok, true);
  assert.equal(config.electronics.some((item) => item.id === MULTISPECTRAL_ID), true);
  assert.equal(store.setMotor('motor-vega-coaxial-reinforced').ok, true);
  assert.equal(config.motor.coaxial, true);
  assert.equal(config.electronics.some((item) => item.id === MULTISPECTRAL_ID), true);
  assert.equal(config.electronics.some((item) => item.id === 'electronics-camera'), true);
  assert.equal(configApi.calculateTotalMass(config), undefined);
  assert.equal(configApi.calculateCurrentAndPower(config).electronicsPowerW, undefined);

  const catalogue = configApi.buildWorkshopCatalogue(config, true);
  const requiredCategory = catalogue.find((category) => category.id === 'required-electronics');
  assert.ok(requiredCategory.options.some((option) => option.id === 'electronics-camera'));
  assert.equal(requiredCategory.options.some((option) => option.id === MULTISPECTRAL_ID), false,
    'multispectral camera is optional, not a required module');
  const multispectralCategory = catalogue.find((category) => category.id === MULTISPECTRAL_ID);
  assert.ok(multispectralCategory, 'reuses optional electronics category, no separate modification category');
  assert.equal(multispectralCategory.kind, 'electronics');
  assert.equal(multispectralCategory.status, 'installed');
  const option = multispectralCategory.options[0];
  assert.ok(option.specs.some((row) => row.label === 'Mass' && row.value === '0.050 kg'));
  assert.ok(option.specs.some((row) => row.label === 'Average power' && row.value === '1.716 W'));
  assert.ok(option.specs.some((row) => row.label === 'Operating voltage' && row.value === '5.2 V'));
  assert.ok(option.specs.some((row) => row.label === 'Installation'
    && row.value === 'Optional, integrated sensor extension'));
  assert.match(option.specs.find((row) => row.label === 'Specification status').value,
    /Estimated.*project estimate.*reference-based simulation.*not manufacturer-verified/i);
  assert.match(option.specs.find((row) => row.label === 'Dependencies').value, /Requires Camera/i);
  assert.ok(option.electronicsImpact, 'optional multispectral card exposes a component impact preview');
  assert.equal(option.electronicsImpact.action, 'remove');
  const future = catalogue.find((category) => category.id === 'future-modules');
  assert.equal(future.options.some((entry) => entry.id === 'future-multispectral-camera'), false);

  // Removal is optional and preserves the required RGB camera.
  assert.equal(store.setElectronicsSelected(MULTISPECTRAL_ID, false).ok, true);
  assert.equal(config.electronics.some((item) => item.id === MULTISPECTRAL_ID), false);
  assert.equal(config.electronics.some((item) => item.id === 'electronics-camera'), true);
});

test('Multispectral Camera selection is rejected on Aster 450 and non-agricultural missions', () => {
  const asterConfig = {
    mission: 'professional',
    frame: configApi.frames.find((frame) => frame.id === 'frame-aster-450'),
    rotorCount: 4,
    electronics: [...required],
    payloadKg: 0,
  };
  const asterStore = configApi.createConfigurationStore(asterConfig, {
    missionSelected: true,
    confirm: () => true,
  });
  const asterContext = configApi.contextFromConfiguration(asterConfig, { missionSelected: true });
  const asterAvailability = configApi.getElectronicsAvailability(MULTISPECTRAL_ID, asterContext);
  assert.equal(asterAvailability.state, 'unavailable');
  assert.equal(asterAvailability.selectable, false);
  assert.match(asterAvailability.reason, /VEGA/i);
  assert.equal(asterStore.setElectronicsSelected(MULTISPECTRAL_ID, true).ok, false);
  assert.equal(asterConfig.electronics.some((item) => item.id === MULTISPECTRAL_ID), false);
  const asterCatalogue = configApi.buildWorkshopCatalogue(asterConfig, true);
  const asterCategory = asterCatalogue.find((category) => category.id === MULTISPECTRAL_ID);
  assert.ok(!asterCategory || asterCategory.status === 'unavailable');
  assert.equal(configApi.buildWorkshopCatalogue(asterConfig, true)
    .find((category) => category.id === 'required-electronics').options.length, 3,
  'Aster required electronics unchanged');

  const customAster = configApi.contextFromConfiguration({
    ...asterConfig,
    mission: 'custom',
  }, { missionSelected: true });
  assert.equal(configApi.getElectronicsAvailability(MULTISPECTRAL_ID, customAster).state, 'unavailable');

  const deliveryConfig = vegaContext('delivery', 4);
  const deliveryContext = configApi.contextFromConfiguration(deliveryConfig, { missionSelected: true });
  assert.equal(configApi.isOptionalElectronicsAvailableForMission('delivery', MULTISPECTRAL_ID), false);
  assert.equal(configApi.getElectronicsAvailability(MULTISPECTRAL_ID, deliveryContext).selectable, false);
  const deliveryStore = configApi.createConfigurationStore(deliveryConfig, {
    missionSelected: true,
    confirm: () => true,
  });
  assert.equal(deliveryStore.setElectronicsSelected(MULTISPECTRAL_ID, true).ok, false);

  // Switching from configured VEGA to Aster removes the VEGA-only extension with warning.
  let allow = false;
  const vegaConfig = vegaContext('custom', 4);
  const removed = [];
  const store = configApi.createConfigurationStore(vegaConfig, {
    missionSelected: true,
    confirm: (message, items) => { removed.push(...items); return allow; },
  });
  assert.equal(store.setElectronicsSelected(MULTISPECTRAL_ID, true).ok, true);
  allow = false;
  const declined = store.setFrame('frame-aster-450');
  assert.equal(declined.ok, false);
  assert.equal(vegaConfig.electronics.some((item) => item.id === MULTISPECTRAL_ID), true);
  allow = true;
  const switched = store.setFrame('frame-aster-450');
  assert.equal(switched.ok, true);
  assert.equal(vegaConfig.electronics.some((item) => item.id === MULTISPECTRAL_ID), false);
  assert.ok(removed.some((item) => item.id === MULTISPECTRAL_ID));

  // Configuration controller syncs the optional selection to the scene adapter.
  const calls = [];
  const fakeScene = {
    setDroneFrame: () => Promise.resolve(),
    setSelectedMotor: () => Promise.resolve(),
    setSelectedPropeller: () => Promise.resolve(),
    setSelectedEsc: () => Promise.resolve(),
    setSelectedBattery: () => Promise.resolve(),
    setFrontPayload: () => Promise.resolve(),
    setSelectedLiDAR: () => Promise.resolve(),
    setSelectedThermalCamera: () => Promise.resolve(),
    setSelectedMultispectralCamera: (id) => { calls.push(id); return Promise.resolve(); },
  };
  const syncedConfig = vegaContext('agriculture', 4);
  const controller = configApi.createConfigurationController({
    configuration: syncedConfig,
    scene: fakeScene,
    missionSelected: true,
    confirm: () => true,
  });
  controller.setElectronicsSelected(MULTISPECTRAL_ID, true);
  assert.equal(calls.at(-1), MULTISPECTRAL_ID);
  controller.setElectronicsSelected(MULTISPECTRAL_ID, false);
  assert.equal(calls.at(-1), undefined);
});

test('simulated vegetation condition map is deterministic, organic, healthy-dominant and reports percentages totaling 100', () => {
  assert.equal(VEGETATION_CONDITIONS.length, 5);
  assert.deepEqual(VEGETATION_CONDITIONS.map((category) => category.id), [
    'excellent', 'healthy', 'moderate', 'poor', 'critical',
  ]);
  assert.deepEqual(VEGETATION_CONDITIONS.map((category) => category.colorHex), [
    '#1d5a2c', '#77b347', '#d9c54a', '#d78636', '#c23d32',
  ]);
  for (const point of [[0.2, 0.3], [0.72, 0.63], [0.55, 0.45], [0.9, 0.9]]) {
    const first = sampleVegetationConditionScore(point[0], point[1]);
    const second = sampleVegetationConditionScore(point[0], point[1]);
    assert.equal(first, second, 'deterministic sample');
    assert.ok(first >= 0 && first <= 1);
  }
  const stats = getVegetationConditionStats();
  const statsAgain = getVegetationConditionStats();
  assert.deepEqual(stats, statsAgain);
  assert.equal(stats.totalSamples, 512 * 512);
  const percentages = VEGETATION_CONDITIONS.map((category) => stats.percentages[category.id]);
  assert.equal(percentages.reduce((sum, value) => sum + value, 0), 100);
  assert.ok(Number.isInteger(stats.percentages.excellent));
  assert.ok(stats.percentages.excellent + stats.percentages.healthy >= 75,
    'most of the field appears healthy/excellent');
  for (const id of ['excellent', 'healthy', 'moderate', 'poor', 'critical']) {
    assert.ok(stats.percentages[id] > 0, `category ${id} present`);
  }
  assert.ok(stats.percentages.moderate > stats.percentages.poor);
  assert.ok(stats.percentages.poor > stats.percentages.critical);
  assert.equal(classifyVegetationCondition(0.9), 'excellent');
  assert.equal(classifyVegetationCondition(0.6), 'healthy');
  assert.equal(classifyVegetationCondition(0.45), 'moderate');
  assert.equal(classifyVegetationCondition(0.3), 'poor');
  assert.equal(classifyVegetationCondition(0.1), 'critical');

  assert.equal(VEGETATION_PROBLEM_REGIONS.length, 5, 'several predefined stress regions');
  const regionCategories = new Set(VEGETATION_PROBLEM_REGIONS.map((region) => region.category));
  assert.ok(regionCategories.has('critical'));
  assert.ok(regionCategories.has('poor'));
  assert.ok(regionCategories.has('moderate'));
  for (const region of VEGETATION_PROBLEM_REGIONS) {
    assert.ok(region.radiusMeters >= 4 && region.radiusMeters <= 10, 'smaller localized stress areas');
    assert.ok(region.x >= -42 && region.x <= 43 && region.z >= 6.4 && region.z <= 91.4);
    assert.ok(region.label.length > 0);
  }

  assert.equal(VEGETATION_CONDITION_SCAN_BANDS, 10);
  assert.equal(getVegetationScanOrder(0, 0), 0);
  assert.equal(getVegetationScanOrder(0, 0.999), 1);
  assert.ok(getVegetationScanOrder(0.2, 0.5) < getVegetationScanOrder(0.2, 0.9));

  const texture = getVegetationConditionTexture();
  assert.equal(texture, getVegetationConditionTexture(), 'cached, not rebuilt per frame');
  assert.equal(texture.image.width, 512);
  assert.equal(texture.image.height, 512);
  assert.equal(texture.image.data.length, 512 * 512 * 4);
  assert.equal(texture.generateMipmaps, false);

  const canvas = getVegetationConditionCanvas?.(192);
  assert.equal(typeof document, 'undefined');
  assert.equal(canvas, undefined, 'browser canvas cache is skipped safely in Node tests');

  const snapshot = {
    firstBytes: Array.from(texture.image.data.slice(0, 16)),
    centerScore: sampleVegetationConditionScore(0.5, 0.5),
    centerColor: sampleVegetationConditionScore(0.5, 0.5),
  };
  assert.deepEqual(snapshot, {
    firstBytes: Array.from(texture.image.data.slice(0, 16)),
    centerScore: sampleVegetationConditionScore(0.5, 0.5),
    centerColor: sampleVegetationConditionScore(0.5, 0.5),
  });
});

test('vegetation analysis report matches the deterministic simulation map and totals 100%', () => {
  const stats = getVegetationConditionStats();
  const report = createVegetationAnalysisReport({ scanProgress: 0.48 });
  assert.equal(report.title, 'VEGETATION ANALYSIS');
  assert.equal(report.subtitle, 'Simulated results');
  assert.equal(report.simulated, true);
  assert.match(report.disclaimer, /Simulated/i);
  assert.equal(report.rows.length, 5);
  assert.deepEqual(report.rows.map((row) => row.label), [
    'Excellent condition', 'Healthy vegetation', 'Moderate stress',
    'Poor condition', 'Critical condition',
  ]);
  for (const row of report.rows) {
    assert.equal(row.percentage, stats.percentages[row.id], `report matches map for ${row.id}`);
  }
  assert.equal(report.rows.reduce((sum, row) => sum + row.percentage, 0), 100);
  assert.equal(report.totalPercentage, 100);
  assert.equal(report.scanCoveragePercent, 48);
  assert.equal(report.problemRegionCount, VEGETATION_PROBLEM_REGIONS.length);
  assert.ok(report.overallCondition.length > 0);
  const completed = createVegetationAnalysisReport({ scanProgress: 1 });
  assert.equal(completed.scanCoveragePercent, 100);
  assert.deepEqual(completed.rows.map((row) => row.percentage), report.rows.map((row) => row.percentage));
});

test('multispectral overlay affects only the selected field and preserves crop-row/material reuse invariants', () => {
  const overlay = createMultispectralOverlay();
  assert.equal(overlay.root.name, 'VegaMultispectralOverlay');
  assert.equal(overlay.root.userData.simulatedMultispectralOverlay, true);
  const box = new Box3().setFromObject(overlay.fieldPlane);
  const size = box.getSize(new Vector3());
  assert.ok(Math.abs(size.x - 85) < 0.01 && Math.abs(size.z - 85) < 0.01,
    'overlay covers only the selected 85 x 85 m field');
  assert.equal(overlay.fieldPlane.material.transparent, true);
  assert.equal(overlay.fieldPlane.material.depthWrite, false);
  assert.equal(overlay.fieldPlane.material.toneMapped, false);
  assert.equal(overlay.fieldPlane.material.uniforms.uConditionMap.value, getVegetationConditionTexture());
  const fakeCropTexture = new THREE.Texture();
  overlay.setFieldCropTexture(fakeCropTexture);
  assert.equal(overlay.fieldPlane.material.uniforms.uCropRows.value, fakeCropTexture);
  assert.equal(overlay.fieldPlane.material.uniforms.uHasCropRows.value, 1);
  overlay.update({ modeMix: 0, scanProgress: 0.5, problemReveal: 0 });
  assert.equal(overlay.fieldPlane.visible, false, 'RGB mode hides the false-color field overlay');
  assert.equal(overlay.problemRoot.visible, false);
  overlay.update({ modeMix: 0.5, scanProgress: 0.25, problemReveal: 0.5 });
  assert.equal(overlay.fieldPlane.visible, true);
  assert.equal(overlay.fieldPlane.material.uniforms.uModeMix.value, 0.5);
  assert.equal(overlay.fieldPlane.material.uniforms.uScanProgress.value, 0.25);
  assert.equal(overlay.problemRoot.visible, true);
  assert.equal(overlay.problemRoot.children.length, VEGETATION_PROBLEM_REGIONS.length * 2);
  for (const child of overlay.problemRoot.children) {
    assert.equal(child.visible, true);
    assert.ok(child.userData.problemRegionId);
    assert.ok(child.userData.conditionCategory);
  }
  overlay.update({ modeMix: 1, scanProgress: 1, problemReveal: 1 });
  assert.ok(overlay.fieldPlane.material.uniforms.uModeMix.value === 1);
  overlay.dispose();
  assert.equal(overlay.root.parent, null);
});

test('Aster-safe multispectral sensor extension is a compact procedural integrated sensor, not a large camera', () => {
  const extension = createVegaMultispectralSensorExtension();
  assert.equal(extension.root.name, 'VegaMultispectralSensorExtension');
  assert.equal(extension.root.userData.integratedSensorExtension, true);
  const box = new Box3().setFromObject(extension.root);
  const size = box.getSize(new Vector3());
  assert.ok(size.x < 0.1 && size.y < 0.1 && size.z < 0.1, `compact extension ${size.toArray()}`);
  const parent = new Group();
  parent.add(extension.root);
  extension.dispose();
  assert.equal(parent.children.length, 0, 'dispose removes the extension from its parent');
  assert.equal(extension.root.parent, null);
});

function createFakePreview() {
  const state = {
    open: false,
    mode: 'thermal',
    anchor: undefined,
    expanded: false,
    minimized: false,
    calls: [],
    setModeCalls: [],
  };
  const preview = {
    state,
    open(mode, anchor) {
      state.open = true;
      state.mode = mode;
      state.anchor = anchor;
      state.expanded = false;
      state.minimized = false;
      state.calls.push(['open', mode, anchor?.name]);
    },
    close() {
      if (state.open) state.calls.push(['close']);
      state.open = false;
      state.anchor = undefined;
      state.expanded = false;
      state.minimized = false;
    },
    setMode(mode) {
      state.mode = mode;
      state.setModeCalls.push(mode);
    },
    setAnchor(anchor) { state.anchor = anchor; },
    setExpanded(expanded) { state.expanded = expanded; if (expanded) state.minimized = false; },
    toggleExpanded() {
      if (!state.open) return false;
      state.expanded = !state.expanded;
      if (state.expanded) state.minimized = false;
      return state.expanded;
    },
    setMinimized(minimized) { state.minimized = minimized; if (minimized) state.expanded = false; },
    setThermalGain() {},
    setSmoothMotion() {},
    render() {},
    warmup() { return Promise.resolve(); },
    resize() {},
    get isOpen() { return state.open; },
    get mode() { return state.mode; },
    get anchor() { return state.anchor; },
    get isExpanded() { return state.expanded; },
    get isMinimized() { return state.minimized; },
  };
  return preview;
}

function createFrame() {
  const frame = new Group();
  frame.name = 'Vega_Root';
  frame.position.set(0, -0.25, 0);
  const mesh = new Mesh(new BoxGeometry(1.2, 0.55, 1.4), new MeshStandardMaterial());
  mesh.name = 'VegaCore_LowerChassis';
  frame.add(mesh);
  const anchor = new Object3D();
  anchor.name = 'VegaRGB_Camera_LensAnchor';
  anchor.position.set(0, 0.25, 0.85);
  frame.add(anchor);
  for (let index = 1; index <= 4; index++) {
    const prop = new Object3D();
    prop.name = `VegaPropeller_Quad_0${index}`;
    prop.rotation.y = index * 0.11;
    prop.userData.handedness = index % 2 === 1 ? 'cw' : 'ccw';
    frame.add(prop);
    const blade = new Mesh(new BoxGeometry(0.62, 0.02, 0.07), new MeshStandardMaterial());
    blade.name = `${prop.name}_Blade`;
    prop.add(blade);
  }
  frame.updateMatrixWorld(true);
  return { frame, anchor };
}

function createHarness(options = {}) {
  const scene = new Scene();
  const savedBackground = new Color(0x0b1018);
  const savedFog = new Fog(0x0b1018, 10, 24);
  scene.background = savedBackground;
  scene.fog = savedFog;
  const baseLight = new DirectionalLight(0xffffff, 2.4);
  baseLight.castShadow = true;
  scene.add(baseLight);
  const camera = new PerspectiveCamera(45, 1.6, 0.03, 100);
  camera.position.set(2.4, 1.9, 2.8);
  camera.quaternion.setFromEuler(new THREE.Euler(0.2, 0.3, -0.1));
  const controls = {
    target: new Vector3(0, 0.35, 0),
    enabled: true,
    minDistance: 0.4,
    maxDistance: 3.15,
    updates: 0,
    update() { this.updates += 1; },
  };
  const grid = new GridHelper(12, 24);
  scene.add(grid);
  const preview = createFakePreview();
  const { frame, anchor } = createFrame();
  scene.add(frame);
  let currentFrameId = options.frameId ?? 'frame-aster-680';
  let loadedFrameId = options.loadedFrameId ?? currentFrameId;
  let rotorCount = options.rotorCount === undefined ? 4 : options.rotorCount;
  let assembled = options.assembled ?? true;
  let fallback = options.fallback ?? false;
  let selectionMotion = options.selectionMotion ?? false;
  let assemblyActive = options.assemblyActive ?? false;
  let tilt = options.tilt ?? 0;
  let tiltSweep = options.tiltSweep ?? false;
  let multispectralSelected = options.multispectralSelected ?? true;
  const tiltCalls = [];
  const tiltSweepCalls = [];
  const deps = {
    scene, camera, controls, groundY: -0.51, grid, preview,
    getFrame: () => frame,
    getCurrentFrameId: () => currentFrameId,
    getLoadedFrameId: () => loadedFrameId,
    getCurrentRotorCount: () => rotorCount,
    isFrameAssembled: () => assembled,
    isFallback: () => fallback,
    isAssemblyActive: () => assemblyActive,
    isSelectionMotionActive: () => selectionMotion,
    getCameraAnchor: () => anchor,
    getCameraTilt: () => tilt,
    setCameraTilt: (degrees, opts) => {
      tilt = degrees;
      tiltCalls.push([degrees, Boolean(opts?.immediate)]);
      return true;
    },
    getCameraTiltSweep: () => tiltSweep,
    setCameraTiltSweep: (enabled) => {
      tiltSweep = enabled;
      tiltSweepCalls.push(enabled);
      return enabled;
    },
    isMultispectralSelected: () => multispectralSelected,
  };
  const controller = createMultispectralDemoController(deps);
  return {
    controller, scene, camera, controls, grid, preview, frame, anchor,
    savedBackground, savedFog, baseLight, tiltCalls, tiltSweepCalls,
    setFrameId: (value) => { currentFrameId = value; },
    setRotorCount: (value) => { rotorCount = value; },
    setMultispectralSelected: (value) => { multispectralSelected = value; },
    getTilt: () => tilt,
    getTiltSweep: () => tiltSweep,
  };
}

function countNamed(scene, name) {
  let count = 0;
  scene.traverse((part) => { if (part.name === name) count += 1; });
  return count;
}

function frameNdcExtent(camera, frame) {
  frame.updateWorldMatrix(true, true);
  const box = new Box3().setFromObject(frame);
  let maxExtent = 0;
  for (const x of [box.min.x, box.max.x]) {
    for (const y of [box.min.y, box.max.y]) {
      for (const z of [box.min.z, box.max.z]) {
        const projected = new Vector3(x, y, z).project(camera);
        maxExtent = Math.max(maxExtent, Math.abs(projected.x), Math.abs(projected.y));
      }
    }
  }
  return maxExtent;
}

function fieldNdcExtent(camera, groundY) {
  let maxExtent = 0;
  for (const [x, z] of VEGA_FIELD_BOUNDARY) {
    const projected = new Vector3(x, groundY, z).project(camera);
    maxExtent = Math.max(maxExtent, Math.abs(projected.x), Math.abs(projected.y));
  }
  return maxExtent;
}

test('Multispectral Demo availability requires VEGA Quad/Hexa plus the optional Multispectral Camera selection', () => {
  const harness = createHarness({ multispectralSelected: false });
  const unavailable = harness.controller.getAvailability();
  assert.equal(unavailable.available, false);
  assert.match(unavailable.reason, /Multispectral Camera/i);
  assert.equal(harness.controller.start(), false);
  assert.equal(harness.controller.active, false);

  harness.setMultispectralSelected(true);
  assert.equal(harness.controller.getAvailability().available, true);

  harness.setFrameId('frame-aster-450');
  const aster = harness.controller.getAvailability();
  assert.equal(aster.available, false);
  assert.match(aster.reason, /VEGA/i);
  harness.setFrameId('frame-aster-680');

  harness.setRotorCount(undefined);
  assert.equal(harness.controller.getAvailability().available, false);
  harness.setRotorCount(6);
  assert.equal(harness.controller.getAvailability().available, true);
  harness.setRotorCount(4);

  const opticalFrame = new Group();
  const asterAnchor = new Object3D();
  asterAnchor.name = 'SmallCamera_LensGlass';
  opticalFrame.add(asterAnchor);
  const resolved = resolveOpticalAnchor(opticalFrame, asterAnchor, undefined, 'multispectral');
  assert.equal(resolved, asterAnchor, 'multispectral preview reuses the optical camera anchor path');
});

test('Multispectral Demo runs all six stages, accumulates scan progress, switches modes and restores exact state', async () => {
  assert.equal(MULTISPECTRAL_DEMO_DURATION, 33.7);
  assert.ok(MULTISPECTRAL_DEMO_DURATION >= 25 && MULTISPECTRAL_DEMO_DURATION <= 35);
  assert.equal(MULTISPECTRAL_STAGES.length, 6);
  assert.deepEqual(MULTISPECTRAL_STAGES.map((stage) => stage.id), [
    'takeoff', 'identification', 'activation', 'scanning', 'problems', 'completion',
  ]);
  assert.equal(getMultispectralStage(0).stage.id, 'takeoff');
  assert.equal(getMultispectralStage(5).stage.id, 'identification');
  assert.equal(getMultispectralStage(7.5).stage.id, 'activation');
  assert.equal(getMultispectralStage(15).stage.id, 'scanning');
  assert.equal(getMultispectralStage(27).stage.id, 'problems');
  assert.equal(getMultispectralStage(31).stage.id, 'completion');
  assert.equal(getMultispectralScanProgress(0), 0);
  assert.equal(getMultispectralScanProgress(33.7), 1);

  const harness = createHarness({ tilt: -8, tiltSweep: true });
  const { controller, scene, camera, controls, grid, preview, frame, anchor } = harness;
  const originalParent = frame.parent;
  const originalFramePosition = frame.position.clone();
  const originalFrameQuaternion = frame.quaternion.clone();
  const originalFrameScale = frame.scale.clone();
  const originalCameraPosition = camera.position.clone();
  const originalCameraQuaternion = camera.quaternion.clone();
  const originalCameraFov = camera.fov;
  const originalCameraFar = camera.far;
  const originalCameraNear = camera.near;
  const originalTarget = controls.target.clone();
  const propRotations = [];
  frame.traverse((part) => {
    if (/^VegaPropeller_(?:Quad|Hexa)_\d+$/.test(part.name)) propRotations.push([part, part.rotation.y]);
  });
  preview.open('rgb', anchor);
  preview.setExpanded(true);

  assert.equal(controller.start(), true);
  assert.equal(controller.active, true);
  await controller.environment.ready;
  const envRoot = controller.root;
  assert.equal(envRoot.name, 'VegaAgriculturalEnvironment');
  assert.equal(countNamed(scene, 'VegaAgriculturalEnvironment'), 1);
  assert.equal(countNamed(scene, 'VegaFieldDemoRoot'), 1);
  assert.equal(countNamed(scene, 'VegaFieldOverlays'), 1);
  assert.equal(countNamed(scene, 'VegaMultispectralOverlay'), 1);
  assert.equal(countNamed(scene, 'VegaMultispectralFieldPlane'), 1);
  assert.equal(frame.parent?.name, 'VegaFieldDemoRoot');
  assert.equal(preview.isOpen, true, 'normal RGB feed displayed from takeoff');
  assert.equal(preview.mode, 'rgb');
  assert.equal(preview.isExpanded, false, 'opening the demo starts from the standard PiP preview');
  assert.equal(harness.tiltCalls.at(-1)[0], -22, 'approved camera tilt applied on launch');
  assert.equal(controls.enabled, false);
  assert.notEqual(scene.background, harness.savedBackground);
  assert.notEqual(scene.fog, harness.savedFog);
  assert.equal(grid.visible, false);

  let state = controller.state;
  assert.equal(state.stage, 'takeoff');
  assert.equal(state.cameraMode, 'rgb');
  assert.equal(state.modeMix, 0);
  assert.equal(state.scanProgress, 0);
  assert.ok(controller.cinematicCamera.getState().distance > 90, 'wide establishing shot');
  assert.ok(fieldNdcExtent(camera, -0.51) <= 0.95);
  assert.ok(frameNdcExtent(camera, frame) <= 1);

  // Stage 1 takeoff with spooling props and body inclination.
  controller.seek(0.8);
  const propEffects = controller.propellerEffects;
  assert.ok(propEffects.getState().speedNormalized > 0.1 && propEffects.getState().speedNormalized < 0.95);
  controller.seek(1.75);
  state = controller.state;
  assert.equal(state.stage, 'takeoff');
  assert.ok(state.cameraDistance >= controller.cinematicCamera.getState().fitDistance);
  assert.equal(preview.mode, 'rgb');
  assert.equal(state.cameraMode, 'rgb');

  // Stage 2 field identification: boundary reveal, natural terrain, "Field identified".
  controller.seek(5.3);
  state = controller.state;
  assert.equal(state.stage, 'identification');
  assert.equal(state.stageStatus, 'Field identified');
  assert.ok(state.boundaryReveal > 0 && state.boundaryReveal < 1);
  assert.equal(state.cameraMode, 'rgb');
  assert.equal(state.modeMix, 0, 'field stays naturally colored during identification');
  assert.equal(state.scanProgress, 0);
  assert.ok(fieldNdcExtent(camera, -0.51) > 1.2, 'normal flight does not fit the entire field');
  assert.ok(frameNdcExtent(camera, frame) <= 1);
  const fieldOverlays = envRoot.getObjectByName('VegaFieldOverlays');
  assert.equal(fieldOverlays.getObjectByName('VegaFieldBoundaryOutline').visible, true);

  // Stage 3 multispectral activation: smooth transition starts, legend status active.
  controller.seek(6.3);
  assert.equal(controller.state.cameraMode, 'rgb');
  assert.equal(controller.state.modeMix, 0);
  controller.update(0.2);
  state = controller.state;
  assert.equal(state.stage, 'activation');
  assert.equal(state.stageStatus, 'Multispectral scan active');
  assert.equal(state.cameraMode, 'multispectral');
  assert.equal(preview.mode, 'multispectral');
  assert.ok(state.modeMix > 0 && state.modeMix < 1, 'false-color visualization introduced smoothly');
  assert.ok(state.scanProgress > 0 && state.scanProgress < 0.2);
  assert.equal(controller.overlay.fieldPlane.visible, true);

  // Stage 4 scanning accumulates progress and preserves previously revealed regions.
  let previousScan = 0;
  for (const time of [10.5, 12, 15, 18, 21, 24, 25.5]) {
    controller.seek(time);
    state = controller.state;
    assert.equal(state.stage, 'scanning');
    assert.ok(state.scanProgress >= previousScan, `scan progress accumulates at ${time}`);
    assert.ok(state.scanProgress > 0 && state.scanProgress <= 1);
    previousScan = state.scanProgress;
    assert.equal(state.modeMix, 1);
    assert.equal(controller.overlay.fieldPlane.material.uniforms.uScanProgress.value > 0, true);
    assert.ok(frameNdcExtent(camera, frame) <= 1);
  }
  assert.ok(previousScan > 0.9);
  assert.equal(propRotations.filter(([prop, base]) => Math.abs(prop.rotation.y - base) > 0.1).length, 4);

  // PiP / expanded preview can switch without restarting or resetting scan.
  controller.seek(18);
  state = controller.state;
  const scanBeforeSwitch = state.scanProgress;
  const elapsedBeforeSwitch = state.elapsed;
  const droneBeforeSwitch = [...state.droneFieldPosition];
  const cameraPositionBeforeSwitch = camera.position.clone();
  const cameraQuaternionBeforeSwitch = camera.quaternion.clone();
  controller.pause();
  assert.equal(controller.togglePreviewExpanded(), true);
  assert.equal(controller.state.previewExpanded, true);
  controller.setCameraMode('rgb');
  state = controller.state;
  assert.equal(state.cameraMode, 'rgb');
  assert.equal(preview.mode, 'rgb');
  assert.equal(preview.isExpanded, true, 'expanded preview preserved during mode switch');
  assert.equal(preview.anchor, anchor, 'preview anchor preserved during mode switch');
  assert.equal(state.scanProgress, scanBeforeSwitch, 'scan progress preserved in RGB mode');
  assert.equal(state.elapsed, elapsedBeforeSwitch);
  assert.deepEqual(state.droneFieldPosition, droneBeforeSwitch);
  const mixAtSwitch = state.modeMix;
  controller.update(0.1);
  state = controller.state;
  assert.ok(state.modeMix < mixAtSwitch, 'RGB switch fades false-color overlay smoothly');
  assert.equal(state.elapsed, elapsedBeforeSwitch, 'paused mode switch does not advance flight');
  assert.equal(state.scanProgress, scanBeforeSwitch);
  assert.ok(camera.position.distanceTo(cameraPositionBeforeSwitch) < 1e-4,
    'camera position preserved during mode switch');
  assert.ok(camera.quaternion.angleTo(cameraQuaternionBeforeSwitch) < 1e-4,
    'camera orientation preserved during mode switch');
  controller.setCameraMode('multispectral');
  const mixAfterSwitchBack = controller.state.modeMix;
  controller.update(0.1);
  state = controller.state;
  assert.ok(state.modeMix > mixAfterSwitchBack, 'switching back fades false-color in smoothly');
  assert.equal(state.scanProgress, scanBeforeSwitch);
  assert.equal(preview.mode, 'multispectral');
  controller.resume();
  controller.update(0.2);
  assert.ok(controller.state.elapsed > elapsedBeforeSwitch, 'resumed timeline continues');

  // Stage 5 problem area presentation with outlines and markers metadata.
  controller.seek(26.2);
  state = controller.state;
  assert.equal(state.stage, 'problems');
  assert.ok(state.problemReveal > 0);
  assert.equal(state.scanProgress, 1);
  assert.equal(controller.overlay.problemRoot.visible, true);
  assert.ok(controller.overlay.problemRoot.children.every((child) => child.visible));
  controller.seek(28.5);
  state = controller.state;
  assert.ok(state.problemReveal >= 0.99);
  const projected = controller.projectFieldPoint(
    VEGETATION_PROBLEM_REGIONS[0].x,
    VEGETATION_PROBLEM_REGIONS[0].z,
  );
  assert.ok(projected && Number.isFinite(projected.x) && Number.isFinite(projected.y));
  assert.ok(frameNdcExtent(camera, frame) <= 1);

  // Stage 6 completion wide view + compact simulated analysis report.
  controller.seek(MULTISPECTRAL_DEMO_DURATION);
  state = controller.state;
  assert.equal(state.completed, true);
  assert.equal(state.stage, 'completion');
  assert.equal(state.landingComplete, true);
  assert.equal(state.scanProgress, 1);
  assert.equal(state.scanProgressPercent, 100);
  assert.equal(state.problemReveal, 1);
  assert.equal(state.previewOpen, true);
  assert.ok(state.cameraDistance > 120, 'final wide cinematic overview');
  assert.ok(frameNdcExtent(camera, frame) <= 0.95, 'VEGA visible at completion');
  assert.ok(fieldNdcExtent(camera, -0.51) <= 0.95, 'completed field map visible');
  assert.ok(Math.abs(state.droneFieldPosition[0] - VEGA_FIELD_LANDING_POINT.x) < 0.05);
  assert.ok(Math.abs(state.droneFieldPosition[2] - VEGA_FIELD_LANDING_POINT.z) < 0.05);
  assert.equal(state.analysisReport.title, 'VEGETATION ANALYSIS');
  assert.equal(state.analysisReport.subtitle, 'Simulated results');
  assert.equal(state.analysisReport.totalPercentage, 100);
  assert.equal(state.analysisReport.rows.reduce((sum, row) => sum + row.percentage, 0), 100);
  assert.equal(state.analysisReport.scanCoveragePercent, 100);
  assert.equal(state.analysisReport.problemRegionCount, VEGETATION_PROBLEM_REGIONS.length);
  assert.equal(state.analysisReport.simulated, true);
  assert.equal(propEffects.getState().speedNormalized, 0, 'props spin down after landing');

  // Restart reuses environment/overlay objects and resets scan/time/mode.
  const rootBeforeRestart = controller.root;
  controller.restart();
  state = controller.state;
  assert.equal(state.elapsed, 0);
  assert.equal(state.stage, 'takeoff');
  assert.equal(state.completed, false);
  assert.equal(state.scanProgress, 0);
  assert.equal(state.problemReveal, 0);
  assert.equal(state.cameraMode, 'rgb');
  assert.equal(state.modeMix, 0);
  assert.equal(state.previewOpen, true);
  assert.equal(preview.mode, 'rgb');
  assert.equal(controller.root, rootBeforeRestart);
  assert.equal(countNamed(scene, 'VegaAgriculturalEnvironment'), 1);
  assert.equal(countNamed(scene, 'VegaMultispectralOverlay'), 1);
  assert.equal(controller.overlay.fieldPlane.visible, false);
  assert.ok(controller.cinematicCamera.getState().distance > 90);
  for (const [prop, base] of propRotations) {
    assert.ok(Math.abs(prop.rotation.y - base) < 1e-6);
  }

  // Cancel restores exact frame, viewer, preview, props, atmosphere and config-related state.
  controller.cancel();
  assert.equal(controller.active, false);
  assert.equal(countNamed(scene, 'VegaAgriculturalEnvironment'), 0);
  assert.equal(countNamed(scene, 'VegaMultispectralOverlay'), 0);
  assert.equal(countNamed(scene, 'VegaFieldOverlays'), 0);
  assert.equal(countNamed(scene, 'VegaFieldDemoRoot'), 0);
  assert.equal(frame.parent, originalParent);
  assert.deepEqual(frame.position.toArray(), originalFramePosition.toArray());
  assert.deepEqual(frame.quaternion.toArray(), originalFrameQuaternion.toArray());
  assert.deepEqual(frame.scale.toArray(), originalFrameScale.toArray());
  assert.deepEqual(camera.position.toArray(), originalCameraPosition.toArray());
  assert.ok(camera.quaternion.angleTo(originalCameraQuaternion) < 1e-6);
  assert.equal(camera.fov, originalCameraFov);
  assert.equal(camera.near, originalCameraNear);
  assert.equal(camera.far, originalCameraFar);
  assert.deepEqual(controls.target.toArray(), originalTarget.toArray());
  assert.equal(controls.enabled, true);
  assert.equal(controls.minDistance, 0.4);
  assert.equal(controls.maxDistance, 3.15);
  assert.equal(preview.isOpen, true, 'previous manual RGB preview restored');
  assert.equal(preview.mode, 'rgb');
  assert.equal(preview.anchor, anchor);
  assert.equal(preview.isExpanded, true);
  assert.equal(harness.getTilt(), -8);
  assert.equal(harness.getTiltSweep(), true);
  for (const [prop, base] of propRotations) {
    assert.ok(Math.abs(prop.rotation.y - base) < 1e-6);
  }
  assert.equal(scene.background, harness.savedBackground);
  assert.equal(scene.fog, harness.savedFog);
  assert.equal(grid.visible, true);
  assert.equal(harness.baseLight.intensity, 2.4);
  assert.equal(harness.baseLight.castShadow, true);

  // Repeated launch/cancel works without stale resources or duplicate environments.
  assert.equal(controller.start(), true);
  await controller.environment.ready;
  assert.equal(countNamed(scene, 'VegaAgriculturalEnvironment'), 1);
  assert.equal(countNamed(scene, 'VegaMultispectralOverlay'), 1);
  controller.cancel();
  controller.cancel();
  assert.equal(countNamed(scene, 'VegaAgriculturalEnvironment'), 0);
  assert.equal(countNamed(scene, 'VegaMultispectralOverlay'), 0);
});
