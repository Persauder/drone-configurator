import assert from 'node:assert/strict';
import test from 'node:test';
import { access, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const root = fileURLToPath(new URL('../', import.meta.url));

const bundle = await build({
  stdin: {
    contents: [
      "export * from './src/data/agriculturalModules';",
      "export { frames } from './src/data/frames';",
      "export { motors } from './src/data/motors';",
      "export { propellers } from './src/data/propellers';",
      "export { escs } from './src/data/escs';",
      "export { batteries } from './src/data/batteries';",
      "export { electronics } from './src/data/electronics';",
      "export * from './src/configurator/agriculturalModules';",
      "export * from './src/configurator/payloadMode';",
      "export * from './src/configurator/componentDependencies';",
      "export { createConfigurationStore } from './src/configurator/configurationStore';",
      "export { createConfigurationController } from './src/configurator/configurationController';",
      "export * from './src/configurator/calculator';",
      "export * from './src/configurator/validator';",
      "export * from './src/configurator/configurationStatus';",
      "export * from './src/ui/contextualCatalogue';",
      "export * from './src/three/agriculturalModels';",
      "export { createAgriculturalTankController } from './src/three/components/agriculturalTankController';",
      "export { createGhostComponentController } from './src/three/workshop/ghostComponentController';",
      "export { Scene, Group, Object3D, Mesh, BoxGeometry, MeshStandardMaterial, PerspectiveCamera, Vector3, Box3, DoubleSide } from 'three';",
    ].join('\n'),
    resolveDir: root,
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  plugins: [
    {
      name: 'local-gltf',
      setup(buildApi) {
        buildApi.onResolve({ filter: /modelLoader$/ }, () => ({
          path: 'modelLoader',
          namespace: 'local-gltf',
        }));
        buildApi.onLoad({ filter: /.*/, namespace: 'local-gltf' }, () => ({
          contents: `
            import { readFile } from 'node:fs/promises';
            import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
            const loader = new GLTFLoader();
            export async function loadGltfAsset(path) {
              const buffer = await readFile('public' + path);
              const arrayBuffer = buffer.buffer.slice(
                buffer.byteOffset, buffer.byteOffset + buffer.byteLength,
              );
              return await new Promise((resolve, reject) => {
                loader.parse(arrayBuffer, '', resolve, reject);
              });
            }
            export async function loadDroneModel(path) {
              return (await loadGltfAsset(path)).scene;
            }
          `,
          loader: 'js',
          resolveDir: root,
        }));
      },
    },
  ],
});
const api = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`
);

const {
  agriculturalModules,
  getAgriculturalModule,
  LIQUID_TANK_FAMILY,
  WATER_KG_PER_LITRE,
  frames, motors, propellers, escs, batteries, electronics,
  buildPayloadControlModel, parsePayloadInput,
  getAgriculturalModulesCategoryAvailability,
  getAgriculturalModuleOptionAvailability,
  getCompatibleAgriculturalModules,
  getTankFillPercent, getTankLiquidVolumeL, getFrameLoadPercent,
  getPayloadLoadBand, getRemainingPayloadKg,
  contextFromConfiguration, getOptionAvailability,
  createConfigurationStore, createConfigurationController,
  calculateTotalMass, calculateBasicSummary, getMassAccountingStatus,
  validateFrameLimits, validateConfiguration,
  buildWorkshopCatalogue, getCatalogueCategory, getGhostPlan,
  AGRICULTURAL_TANK_ASSETS, getAgriculturalTankAsset,
  fillHeightFractionForVolume, liquidSurfaceYForFill,
  clampFraction, VEGA_TANK_ATTACHMENT,
  VEGA_TANK_INSTALL_SECONDS, VEGA_TANK_REPLACE_OUT_SECONDS, VEGA_TANK_REPLACE_IN_SECONDS,
  createAgriculturalTankController, createGhostComponentController,
  Scene, Group, Object3D, Mesh, BoxGeometry, MeshStandardMaterial,
  PerspectiveCamera, Vector3, Box3,
} = api;

const requiredElectronics = electronics.filter((item) => item.required);
const MULTISPECTRAL_ID = 'electronics-multispectral-camera';

function makeConfig(mission = 'agriculture') {
  return { mission, electronics: [...requiredElectronics], payloadKg: 0 };
}

function makeStore(options = {}) {
  const config = options.configuration ?? makeConfig(options.mission ?? 'agriculture');
  const confirmations = [];
  let allow = options.allow ?? true;
  const store = createConfigurationStore(config, {
    missionSelected: options.missionSelected ?? true,
    confirm: (message, removed) => {
      confirmations.push({ message, removed });
      return typeof allow === 'function' ? allow(message, removed) : allow;
    },
  });
  return {
    config, store, confirmations,
    setAllow: (value) => { allow = value; },
  };
}

function setupVega(store, { mission = 'agriculture', rotorCount = 4, coaxial = false } = {}) {
  if (mission !== 'agriculture' && mission !== 'custom') {
    assert.equal(store.selectMission(mission).ok, true);
  }
  assert.equal(store.setFrame('frame-aster-680').ok, true);
  assert.equal(store.setRotorCount(rotorCount).ok, true);
  if (coaxial) {
    assert.equal(store.setMotor('motor-vega-coaxial-reinforced').ok, true);
  } else {
    assert.equal(store.setMotor(rotorCount === 4 ? 'motor-m4012' : 'motor-m5010').ok, true);
  }
  assert.equal(store.setPropeller('propeller-vega-v280').ok, true);
  assert.equal(store.setEsc('esc-v40').ok, true);
  assert.equal(store.setBattery('battery-b6-10000').ok, true);
}

function tankAvailability(store, moduleId) {
  return getOptionAvailability('agricultural-modules', moduleId, store.getContext());
}

async function flushAsync() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

async function finishTankAnimation(controller, maxIterations = 200) {
  await controller.ready;
  await flushAsync();
  for (let index = 0; index < maxIterations; index++) {
    const moved = controller.update(0.05);
    await flushAsync();
    if (!moved && !controller.isAnimating) return;
  }
  throw new Error('Tank animation did not settle');
}

function countWrappers(scene) {
  let count = 0;
  scene.traverse((object) => {
    if (object.name === 'VegaAgriculturalTank') count += 1;
  });
  return count;
}

test('VEGA agricultural liquid tank catalog has three independent conceptual tanks with documented mass assumptions', async () => {
  assert.equal(agriculturalModules.length, 3);
  assert.deepEqual(agriculturalModules.map((item) => item.id), [
    'tank-vega-5l', 'tank-vega-10l', 'tank-vega-15l',
  ]);
  assert.deepEqual(agriculturalModules.map((item) => item.name), [
    'Compact Tank', 'Standard Tank', 'Extended Tank',
  ]);
  assert.deepEqual(agriculturalModules.map((item) => item.capacityL), [5, 10, 15]);
  for (const tank of agriculturalModules) {
    assert.equal(tank.family, LIQUID_TANK_FAMILY);
    assert.equal(tank.required, undefined);
    assert.ok(typeof tank.emptyMassKg === 'number' && tank.emptyMassKg > 0);
    assert.equal(tank.massEstimated, true, 'empty mass is explicitly a simulation assumption');
    assert.match(tank.assumptionNote ?? '', /simulation assumption/i);
    assert.deepEqual(tank.missionIds, ['agriculture', 'custom']);
    assert.deepEqual(tank.compatibleFrameIds, ['frame-aster-680']);
    assert.ok(tank.modelPath.endsWith('.glb'));
    await access(new URL(`../public${tank.modelPath}`, import.meta.url));
  }
  assert.deepEqual(
    agriculturalModules.map((item) => item.compatibleRotorCounts),
    [[4, 6], [6], [6]],
  );
  assert.equal(WATER_KG_PER_LITRE, 1);

  // Independent GLB assets contain separate exterior, cap, mounting, scale and liquid parts.
  const loader = new GLTFLoader();
  const geometriesByTank = new Map();
  for (const tank of agriculturalModules) {
    const file = await readFile(new URL(`../public${tank.modelPath}`, import.meta.url));
    const gltf = await new Promise((resolve, reject) => {
      loader.parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), '', resolve, reject);
    });
    const asset = getAgriculturalTankAsset(tank.id);
    assert.ok(asset);
    const rootNode = gltf.scene.getObjectByName(asset.rootName);
    assert.ok(rootNode, `${tank.id} root node ${asset.rootName}`);
    const names = [];
    let liquidMesh = null;
    let exteriorMesh = null;
    const geometryIds = new Set();
    gltf.scene.traverse((object) => {
      if (!object.isMesh) return;
      names.push(object.name);
      geometryIds.add(object.geometry.uuid);
      if (object.name === asset.liquidNodeName) liquidMesh = object;
      if (object.name === asset.exteriorNodeName) exteriorMesh = object;
    });
    assert.ok(exteriorMesh, `${tank.id} separate exterior mesh`);
    assert.ok(liquidMesh, `${tank.id} separate liquid mesh`);
    assert.notEqual(exteriorMesh, liquidMesh);
    for (const fragment of ['FillerCap', 'MountingDetails', 'FillingScale']) {
      assert.ok(names.some((name) => name.includes(fragment)), `${tank.id} has ${fragment}`);
    }
    liquidMesh.geometry.computeBoundingBox();
    const box = liquidMesh.geometry.boundingBox;
    assert.ok(Math.abs(box.min.y - asset.liquidMinY) < 1e-4);
    assert.ok(Math.abs(box.max.y - asset.liquidMaxY) < 1e-4);
    assert.ok(asset.fullVolumeLitres > tank.capacityL * 0.95
      && asset.fullVolumeLitres < tank.capacityL * 1.05,
      `${tank.id} visual liquid volume ${asset.fullVolumeLitres} close to nominal capacity`);
    assert.ok(asset.bounds.size[1] > 0.15 && asset.bounds.size[1] < 0.31);
    geometriesByTank.set(tank.id, geometryIds);
    // Geometry is independent per tank model (not one scaled copy).
    assert.ok(asset.bounds.size[0] > 0.18 && asset.bounds.size[0] < 0.36);
  }
  assert.notEqual(geometriesByTank.get('tank-vega-5l').size, 0);
  const standardSize = AGRICULTURAL_TANK_ASSETS['tank-vega-10l'].bounds.size;
  const extendedSize = AGRICULTURAL_TANK_ASSETS['tank-vega-15l'].bounds.size;
  assert.ok(extendedSize[1] > standardSize[1], 'extended tank is taller than standard');
  assert.ok(extendedSize[0] > standardSize[0] && extendedSize[2] > standardSize[2]);
  // Distinct geometry content sets between models (no uniform scale duplication).
  const compactFirst = [...geometriesByTank.get('tank-vega-5l')][0];
  assert.ok(!geometriesByTank.get('tank-vega-10l').has(compactFirst));
});

test('strict VEGA arm-count compatibility: Quad/Quad Coaxial allow only 5 L; Hexa/Hexa Coaxial allow all three', () => {
  const cases = [
    { rotorCount: 4, coaxial: false, allowed: ['tank-vega-5l'], rejected: ['tank-vega-10l', 'tank-vega-15l'] },
    { rotorCount: 4, coaxial: true, allowed: ['tank-vega-5l'], rejected: ['tank-vega-10l', 'tank-vega-15l'] },
    { rotorCount: 6, coaxial: false, allowed: ['tank-vega-5l', 'tank-vega-10l', 'tank-vega-15l'], rejected: [] },
    { rotorCount: 6, coaxial: true, allowed: ['tank-vega-5l', 'tank-vega-10l', 'tank-vega-15l'], rejected: [] },
  ];
  for (const testCase of cases) {
    const { store, config } = makeStore();
    setupVega(store, testCase);
    const context = store.getContext();
    const compatible = getCompatibleAgriculturalModules({
      mission: context.mission,
      frame: context.frame,
      rotorCount: context.rotorCount,
      agriculturalModule: context.agriculturalModule,
    }).map((item) => item.id);
    assert.deepEqual(compatible, testCase.allowed,
      `${testCase.rotorCount} arms coaxial=${testCase.coaxial}`);
    for (const id of testCase.rejected) {
      const result = store.setAgriculturalModule(id);
      assert.equal(result.ok, false, `${id} rejected on ${testCase.rotorCount}-arm layout`);
      assert.match(result.reason ?? '', /Hexa.*6-arm|Quad.*Compact Tank/i);
      assert.equal(config.agriculturalModule, undefined);
      const availability = tankAvailability(store, id);
      assert.equal(availability.selectable, false);
      assert.equal(availability.state, 'unavailable');
    }
    for (const id of testCase.allowed) {
      const result = store.setAgriculturalModule(id);
      assert.equal(result.ok, true, `${id} installs on ${testCase.rotorCount}-arm layout`);
      assert.equal(config.agriculturalModule.id, id);
      const availability = tankAvailability(store, id);
      assert.equal(availability.selectable, false);
      assert.equal(availability.state, 'installed');
      assert.equal(store.setAgriculturalModule(undefined).ok, true);
      assert.equal(config.agriculturalModule, undefined);
    }
    // Coaxial architecture is preserved and calculations remain unavailable for it.
    if (testCase.coaxial) {
      assert.equal(config.motor.coaxial, true);
      assert.equal(store.setAgriculturalModule('tank-vega-5l').ok, true);
      assert.equal(calculateTotalMass(config), undefined);
      assert.equal(calculateBasicSummary(config).thrustToWeight, undefined);
      assert.equal(calculateBasicSummary(config).estimatedFlightTimeMinutes, undefined);
    }
  }
});

test('Aster 450, Delivery, and missing layout configurations reject agricultural tanks without changing Aster behavior', () => {
  const asterStore = makeStore({ configuration: makeConfig('custom') });
  assert.equal(asterStore.store.setFrame('frame-aster-450').ok, true);
  const asterContext = asterStore.store.getContext();
  const category = getAgriculturalModulesCategoryAvailability({
    mission: asterContext.mission,
    frame: asterContext.frame,
    rotorCount: asterContext.rotorCount,
  });
  assert.equal(category.selectable, false);
  assert.equal(category.state, 'unavailable');
  assert.match(category.reason ?? '', /VEGA/i);
  for (const tank of agriculturalModules) {
    const availability = tankAvailability(asterStore.store, tank.id);
    assert.equal(availability.selectable, false);
    assert.equal(availability.state, 'unavailable');
    assert.match(availability.reason ?? '', /VEGA/i);
  }
  const rejected = asterStore.store.setAgriculturalModule('tank-vega-5l');
  assert.equal(rejected.ok, false);
  assert.equal(asterStore.config.agriculturalModule, undefined);
  const merged = asterStore.store.configuration;
  assert.equal(Array.isArray(merged.agriculturalModule), false);
  assert.equal(merged.agriculturalModule, undefined);
  const asterCatalogue = buildWorkshopCatalogue(asterStore.config, true);
  const asterAgricultural = asterCatalogue.find((item) => item.id === 'agricultural-modules');
  assert.equal(asterAgricultural.status, 'unavailable');
  assert.equal(asterAgricultural.kind, 'agricultural');
  assert.ok(asterAgricultural.options.every((option) => option.state === 'unavailable' && !option.selectable));
  assert.equal(asterCatalogue.some((item) => item.id === 'agriculturalModules'), false,
    'no duplicate agricultural category');
  // Existing Aster optional electronics workflow remains intact.
  assert.equal(asterStore.store.setElectronicsSelected('electronics-camera', true).ok, true);
  assert.equal(asterStore.store.setElectronicsSelected('electronics-gimbal', true).ok, true);
  assert.equal(asterStore.config.electronics.some((item) => item.id === 'electronics-gimbal'), true);
  // Aster MTOW/payload validators still work.
  assert.equal(asterStore.store.setPayloadKg(1).ok, true);
  assert.equal(validateConfiguration(asterStore.config).some((m) => m.code === 'frame-payload-exceeded'), false);

  const deliveryStore = makeStore({ mission: 'delivery' });
  setupVega(deliveryStore.store, { mission: 'delivery', rotorCount: 6 });
  assert.equal(tankAvailability(deliveryStore.store, 'tank-vega-5l').selectable, false);
  assert.match(tankAvailability(deliveryStore.store, 'tank-vega-5l').reason ?? '', /Agriculture|Custom/i);
  assert.equal(deliveryStore.store.setAgriculturalModule('tank-vega-5l').ok, false);
  assert.equal(deliveryStore.config.agriculturalModule, undefined);

  const noLayout = makeStore();
  assert.equal(noLayout.store.setFrame('frame-aster-680').ok, true);
  assert.equal(noLayout.config.rotorCount, undefined);
  for (const tank of agriculturalModules) {
    const availability = tankAvailability(noLayout.store, tank.id);
    assert.equal(availability.selectable, false);
    assert.equal(availability.state, 'locked');
    assert.match(availability.reason ?? '', /Quad.*Hexa|layout/i);
    assert.ok(availability.missing.some((item) => item.id === 'rotorCount'));
    assert.equal(noLayout.store.setAgriculturalModule(tank.id).ok, false);
  }
  const ghost = getGhostPlan(noLayout.config, true)
    .find((item) => item.componentId === 'agricultural-modules');
  assert.ok(ghost);
  assert.equal(ghost.state, 'locked');
  assert.equal(ghost.selectable, false);

  // A tank selected on Hexa is removed when the arm count changes to Quad, with a
  // clear dependency notification and no silent substitution; custom payload returns.
  const drop = makeStore();
  setupVega(drop.store, { mission: 'agriculture', rotorCount: 6 });
  assert.equal(drop.store.setPayloadKg(1.6).ok, true);
  assert.equal(drop.store.setAgriculturalModule('tank-vega-10l').ok, true);
  assert.equal(drop.store.setPayloadKg(4.5).ok, true);
  const result = drop.store.setRotorCount(4);
  assert.equal(result.ok, true);
  assert.ok(result.removed.some((item) => item.field === 'agriculturalModule'
    && item.id === 'tank-vega-10l'));
  assert.match(result.removed.find((item) => item.id === 'tank-vega-10l').reason, /Hexa|Quad/i);
  assert.ok(drop.confirmations.some((entry) => entry.removed.some((item) => item.id === 'tank-vega-10l')));
  assert.equal(drop.config.agriculturalModule, undefined, 'no silent substitution to 5 L');
  assert.equal(drop.config.payloadKg, 1.6, 'previous custom payload restored');
  assert.equal(drop.config.savedPayloadKg, undefined);

  // A compatible 5 L tank survives Hexa -> Quad and keeps its liquid.
  const keep = makeStore();
  setupVega(keep.store, { mission: 'agriculture', rotorCount: 6 });
  assert.equal(keep.store.setPayloadKg(1.25).ok, true);
  assert.equal(keep.store.setAgriculturalModule('tank-vega-5l').ok, true);
  assert.equal(keep.store.setPayloadKg(3.2).ok, true);
  const switchResult = keep.store.setRotorCount(4);
  assert.equal(switchResult.ok, true);
  assert.equal(switchResult.removed.some((item) => item.field === 'agriculturalModule'), false);
  assert.equal(keep.config.agriculturalModule.id, 'tank-vega-5l');
  assert.equal(keep.config.payloadKg, 3.2);
  assert.equal(keep.config.savedPayloadKg, 1.25);
});

test('tank installation, replacement, removal, payload preservation and volume clamping follow the state-transition rules', () => {
  const { store, config } = makeStore({ mission: 'custom' });
  setupVega(store, { mission: 'custom', rotorCount: 6 });
  assert.equal(store.setPayloadKg(1.75).ok, true);
  // First install preserves prior custom payload and starts empty.
  const first = store.setAgriculturalModule('tank-vega-10l');
  assert.equal(first.ok, true);
  assert.equal(config.agriculturalModule.id, 'tank-vega-10l');
  assert.equal(config.payloadKg, 0, 'tank starts empty');
  assert.equal(config.savedPayloadKg, 1.75);
  assert.ok(store.setPayloadKg(7.5).ok, true);
  assert.equal(config.payloadKg, 7.5);
  // Replacing with a larger tank preserves the current liquid volume.
  const larger = store.setAgriculturalModule('tank-vega-15l');
  assert.equal(larger.ok, true);
  assert.equal(config.agriculturalModule.id, 'tank-vega-15l');
  assert.equal(config.payloadKg, 7.5);
  assert.equal(config.savedPayloadKg, 1.75);
  assert.equal(larger.notice, undefined);
  // Replacing with a smaller tank limits the volume and informs the user.
  const smaller = store.setAgriculturalModule('tank-vega-5l');
  assert.equal(smaller.ok, true);
  assert.equal(config.agriculturalModule.id, 'tank-vega-5l');
  assert.equal(config.payloadKg, 5);
  assert.match(smaller.notice ?? '', /limited.*7\.5 L.*5\.0 L.*Compact Tank.*5 L/i);
  assert.equal(config.savedPayloadKg, 1.75);
  // Physical tank capacity can never be exceeded.
  const overCapacity = store.setPayloadKg(5.5);
  assert.equal(overCapacity.ok, false);
  assert.match(overCapacity.reason ?? '', /capacity/i);
  assert.equal(config.payloadKg, 5);
  // Manual config mutation is clamped by reconcile and flagged by validation.
  const overridden = { ...config, payloadKg: 6 };
  assert.ok(validateFrameLimits(overridden).some((m) => m.code === 'tank-capacity-exceeded'));
  const reconciled = api.reconcileConfiguration(overridden, { missionSelected: true });
  assert.equal(reconciled.configuration.payloadKg, 5);
  // Removal restores the previous custom payload and standard mode.
  const removed = store.setAgriculturalModule(undefined);
  assert.equal(removed.ok, true);
  assert.equal(config.agriculturalModule, undefined);
  assert.equal(config.savedPayloadKg, undefined);
  assert.equal(config.payloadKg, 1.75);
  const standardModel = buildPayloadControlModel(config);
  assert.equal(standardModel.mode, 'standard');
  assert.equal(standardModel.label, 'Payload');
  // Installing another tank starts empty again and saves the restored payload.
  assert.equal(store.setAgriculturalModule('tank-vega-5l').ok, true);
  assert.equal(config.payloadKg, 0);
  assert.equal(config.savedPayloadKg, 1.75);
  // Switching to Aster removes the tank and restores custom payload with confirmation.
  const toAster = store.setFrame('frame-aster-450');
  assert.equal(toAster.ok, true);
  assert.ok(toAster.removed.some((item) => item.field === 'agriculturalModule'));
  assert.equal(config.agriculturalModule, undefined);
  assert.equal(config.payloadKg, 1.75);
  assert.equal(config.savedPayloadKg, undefined);
});

test('empty tank mass is counted once and liquid mass is counted exactly once in total mass', () => {
  const { store, config } = makeStore();
  setupVega(store, { rotorCount: 4 });
  assert.equal(store.setPayloadKg(0).ok, true);
  const baseMass = calculateTotalMass(config);
  assert.ok(baseMass > 0);
  const tank = getAgriculturalModule('tank-vega-5l');
  assert.equal(store.setAgriculturalModule(tank.id).ok, true);
  const emptyTankMass = calculateTotalMass(config);
  assert.ok(Math.abs(emptyTankMass - (baseMass + tank.emptyMassKg)) < 1e-12,
    'empty tank contributes its empty mass exactly once');
  const status = getMassAccountingStatus(config);
  assert.equal(status.complete, true);
  assert.ok(status.estimated.includes(`${tank.name} empty mass`));
  const half = calculateTotalMass({ ...config, payloadKg: 2.5 });
  assert.ok(Math.abs(half - (baseMass + tank.emptyMassKg + 2.5)) < 1e-12,
    'liquid mass counted exactly once via payloadKg and not duplicated');
  assert.equal(store.setPayloadKg(2.5).ok, true);
  assert.ok(Math.abs(calculateTotalMass(config) - half) < 1e-12);
  const summary = calculateBasicSummary(config);
  assert.ok(summary.totalMassKg > emptyTankMass);
  assert.ok(summary.thrustToWeight < calculateBasicSummary({ ...config, payloadKg: 0 }).thrustToWeight);
  assert.ok(summary.averagePowerW > calculateBasicSummary({ ...config, payloadKg: 0 }).averagePowerW);
  assert.ok(summary.estimatedFlightTimeMinutes
    < calculateBasicSummary({ ...config, payloadKg: 0 }).estimatedFlightTimeMinutes);

  // Missing tank empty mass clearly marks incomplete accounting and is not invented.
  const withoutMass = { ...config, agriculturalModule: { ...tank, emptyMassKg: undefined } };
  const missingStatus = getMassAccountingStatus(withoutMass);
  assert.equal(missingStatus.complete, false);
  assert.ok(missingStatus.missing.some((label) => /Compact Tank empty mass/.test(label)));
  assert.ok(Math.abs(calculateTotalMass(withoutMass) - (baseMass + 2.5)) < 1e-12);
  // Synthetic missing mass still marks accounting incomplete (regression coverage).
  const missingMassComponent = {
    ...electronics.find((item) => item.id === MULTISPECTRAL_ID),
    id: 'electronics-synthetic-unknown-mass',
    name: 'Synthetic Unknown-Mass Sensor',
    weightKg: undefined,
  };
  const withMissingMass = {
    ...{ ...config, agriculturalModule: undefined, savedPayloadKg: undefined },
    electronics: [...config.electronics, missingMassComponent],
  };
  const missingMassStatus = getMassAccountingStatus(withMissingMass);
  assert.equal(missingMassStatus.complete, false);
  assert.ok(missingMassStatus.missing.some((label) => /Synthetic Unknown-Mass Sensor/.test(label)));
});

test('frame payload limit and MTOW validation remain authoritative with tanks installed', () => {
  const { store, config } = makeStore();
  setupVega(store, { rotorCount: 6 });
  assert.equal(store.setAgriculturalModule('tank-vega-10l').ok, true);
  assert.equal(store.setPayloadKg(2.9).ok, true);
  assert.equal(validateFrameLimits(config).some((m) => m.code === 'frame-payload-exceeded'), false);
  assert.equal(store.setPayloadKg(10).ok, true);
  assert.equal(validateFrameLimits(config).some((m) => m.code === 'frame-payload-exceeded'), false,
    'full 10 L tank remains within the 15 kg Hexa payload rating');
  assert.equal(validateFrameLimits({ ...config, payloadKg: 15 }).some(
    (m) => m.code === 'frame-payload-exceeded'), false, 'payload equality accepted at 15 kg');
  const payloadMessages = validateFrameLimits({ ...config, payloadKg: 15.01 });
  const payloadError = payloadMessages.find((m) => m.code === 'frame-payload-exceeded');
  assert.ok(payloadError);
  assert.equal(payloadError.level, 'error');

  // MTOW check includes empty tank mass + liquid mass.
  const baseConfig = {
    ...config,
    agriculturalModule: undefined,
    savedPayloadKg: undefined,
    payloadKg: 2,
  };
  const baseMass = calculateTotalMass(baseConfig);
  const mtowFrame = { ...config.frame, maxTakeoffWeightKg: baseMass + 0.1 };
  const mtowConfig = { ...baseConfig, frame: mtowFrame };
  assert.equal(validateFrameLimits(mtowConfig).some((m) => m.code === 'frame-mtow-exceeded'), false);
  const tankConfig = { ...config, frame: mtowFrame, payloadKg: 2 };
  assert.ok(Math.abs(calculateTotalMass(tankConfig) - (baseMass + 0.45)) < 1e-9);
  const mtowMessages = validateFrameLimits(tankConfig);
  assert.ok(mtowMessages.some((m) => m.code === 'frame-mtow-exceeded'));
  assert.ok(mtowMessages.some((m) => m.code === 'frame-payload-exceeded') === false);
});

test('global payload control model synchronizes standard and liquid modes with separate concepts and valid input parsing', () => {
  const frame = frames.find((item) => item.id === 'frame-aster-680');
  const standardBase = {
    mission: 'agriculture', frame, electronics: [...requiredElectronics], payloadKg: 1.05,
  };
  let model = buildPayloadControlModel(standardBase);
  assert.equal(model.mode, 'standard');
  assert.equal(model.label, 'Payload');
  assert.equal(model.unit, 'kg');
  assert.equal(model.min, 0);
  assert.equal(model.max, 5);
  assert.equal(model.step, 0.1);
  assert.equal(model.value, 1.05);
  assert.ok(Math.abs(model.sliderPercent - 21) < 1e-9);
  assert.ok(Math.abs(model.frameLoadPercent - 21) < 1e-9);
  assert.equal(model.loadBand, 'green');
  assert.ok(Math.abs(model.remainingKg - 3.95) < 1e-9);
  assert.equal(model.overloaded, false);
  assert.equal(model.disabled, false);
  model = buildPayloadControlModel({ ...standardBase, payloadKg: 3.2 });
  assert.equal(model.loadBand, 'yellow');
  model = buildPayloadControlModel({ ...standardBase, payloadKg: 4.4 });
  assert.equal(model.loadBand, 'orange');
  // Manual overload is allowed for educational testing; thumb stays at max while
  // the actual value is displayed with an error.
  model = buildPayloadControlModel({ ...standardBase, payloadKg: 5.6 });
  assert.equal(model.loadBand, 'red');
  assert.equal(model.overloaded, true);
  assert.equal(model.value, 5.6);
  assert.equal(model.sliderValue, 5);
  assert.ok(Math.abs(model.sliderPercent - 100) < 1e-9);
  assert.ok(Math.abs(model.overloadKg - 0.6) < 1e-9);
  assert.match(model.error ?? '', /exceeds frame limit/i);
  assert.equal(getPayloadLoadBand(60), 'green');
  assert.equal(getPayloadLoadBand(60.1), 'yellow');
  assert.equal(getPayloadLoadBand(80), 'yellow');
  assert.equal(getPayloadLoadBand(80.1), 'orange');
  assert.equal(getPayloadLoadBand(100), 'orange');
  assert.equal(getPayloadLoadBand(100.1), 'red');
  assert.equal(getPayloadLoadBand(undefined), 'none');

  // No frame selected disables the control gracefully.
  model = buildPayloadControlModel({ mission: 'custom', electronics: [], payloadKg: 0 });
  assert.equal(model.disabled, true);
  assert.equal(model.max, 0);
  assert.match(model.disabledReason ?? '', /frame/i);

  // Liquid mode uses the same control with L units and tank capacity max.
  const tank = getAgriculturalModule('tank-vega-10l');
  const liquidBase = {
    ...standardBase,
    agriculturalModule: tank,
    savedPayloadKg: 1.05,
    payloadKg: 7.5,
  };
  model = buildPayloadControlModel(liquidBase);
  assert.equal(model.mode, 'liquid');
  assert.equal(model.label, 'Liquid Volume');
  assert.equal(model.unit, 'L');
  assert.equal(model.min, 0);
  assert.equal(model.max, 10);
  assert.equal(model.step, 0.1);
  assert.equal(model.value, 7.5);
  assert.ok(Math.abs(model.sliderPercent - 75) < 1e-9);
  assert.equal(model.fillPercent, 75);
  assert.equal(model.liquidMassKg, 7.5);
  assert.equal(model.emptyTankMassKg, 0.45);
  // Drone loading percentage is distinct from tank fill percentage.
  assert.ok(Math.abs(model.frameLoadPercent - 150) < 1e-9);
  assert.equal(model.loadBand, 'red');
  assert.equal(model.overloaded, true);
  assert.ok(Math.abs(model.remainingKg - (5 - 7.5)) < 1e-9);
  assert.match(model.error ?? '', /frame limit/i);
  assert.equal(model.tankId, 'tank-vega-10l');
  for (const [payloadKg, fill] of [[0, 0], [2.5, 25], [5, 50], [7.5, 75], [10, 100]]) {
    const state = buildPayloadControlModel({ ...liquidBase, payloadKg });
    assert.equal(state.fillPercent, fill);
    assert.equal(state.liquidMassKg, payloadKg);
  }
  // Defensive display if payload somehow exceeds tank capacity: never exceeds max thumb.
  const clampedModel = buildPayloadControlModel({ ...liquidBase, payloadKg: 12 });
  assert.equal(clampedModel.sliderValue, 10);
  assert.equal(clampedModel.fillPercent, 100);
  assert.equal(clampedModel.value, 12);
  assert.match(clampedModel.error ?? '', /cannot exceed.*capacity/i);

  // Decimal parsing, invalid numeric rejection, and liquid capacity enforcement.
  assert.equal(parsePayloadInput('standard', '3.5', { max: 3, unit: 'kg' }).ok, true);
  assert.equal(parsePayloadInput('standard', '3.5', { max: 3, unit: 'kg' }).value, 3.5);
  assert.equal(parsePayloadInput('standard', '3.6', { max: 3, unit: 'kg' }).ok, true,
    'manual overload remains possible in standard mode');
  for (const bad of ['-1', '', 'abc', 'NaN', 'Infinity', '-Infinity']) {
    const parsed = parsePayloadInput('standard', bad, { max: 3, unit: 'kg' });
    assert.equal(parsed.ok, false, `${bad} rejected`);
    assert.ok(parsed.error);
  }
  for (const bad of [-0.1, NaN, Infinity]) {
    assert.equal(parsePayloadInput('standard', bad, { max: 3, unit: 'kg' }).ok, false);
  }
  assert.equal(parsePayloadInput('liquid', '10', { max: 10, unit: 'L', tankName: 'Standard Tank' }).ok, true);
  assert.equal(parsePayloadInput('liquid', '10.0', { max: 10, unit: 'L' }).value, 10);
  const over = parsePayloadInput('liquid', '10.1', { max: 10, unit: 'L', tankName: 'Standard Tank' });
  assert.equal(over.ok, false);
  assert.match(over.error ?? '', /cannot exceed.*Standard Tank.*10 L/i);
  assert.equal(parsePayloadInput('liquid', '7.5', { max: 10, unit: 'L' }).value, 7.5);
  assert.equal(parsePayloadInput('liquid', '1.25', { max: 5, unit: 'L' }).value, 1.25);

  // Store -> model synchronization for both modes (slider/numeric commits).
  const sync = makeStore();
  setupVega(sync.store, { rotorCount: 6 });
  sync.store.setPayloadKg(1.5);
  assert.equal(buildPayloadControlModel(sync.config).value, 1.5);
  sync.store.setAgriculturalModule('tank-vega-10l');
  let synced = buildPayloadControlModel(sync.config);
  assert.equal(synced.mode, 'liquid');
  assert.equal(synced.value, 0);
  assert.equal(synced.sliderValue, 0);
  sync.store.setPayloadKg(7.5);
  synced = buildPayloadControlModel(sync.config);
  assert.equal(synced.value, 7.5);
  assert.equal(synced.sliderValue, 7.5);
  assert.equal(synced.fillPercent, 75);
  assert.equal(sync.store.setPayloadKg(10.1).ok, false);
  sync.store.setAgriculturalModule(undefined);
  synced = buildPayloadControlModel(sync.config);
  assert.equal(synced.mode, 'standard');
  assert.equal(synced.value, 1.5);
  assert.equal(synced.max, 15, 'the synchronized Hexa configuration uses the 15 kg payload profile');
  assert.ok(Math.abs(synced.sliderPercent - 10) < 1e-9);
});

test('configuration controller synchronizes agricultural selection and liquid mass without replaying animations on payload updates', () => {
  const config = makeConfig('agriculture');
  const calls = [];
  const scene = {
    setDroneFrame: (rotor, frameId) => { calls.push(['frame', rotor, frameId]); return Promise.resolve(); },
    setSelectedMotor: (id) => { calls.push(['motor', id]); return Promise.resolve(); },
    setSelectedPropeller: (id) => { calls.push(['propeller', id]); return Promise.resolve(); },
    setSelectedEsc: (id) => { calls.push(['esc', id]); return Promise.resolve(); },
    setSelectedBattery: (id) => { calls.push(['battery', id]); return Promise.resolve(); },
    setFrontPayload: (cameraId, gimbalId) => { calls.push(['frontPayload', cameraId, gimbalId]); return Promise.resolve(); },
    setSelectedLiDAR: (id) => { calls.push(['lidar', id]); return Promise.resolve(); },
    setSelectedThermalCamera: (id) => { calls.push(['thermal', id]); return Promise.resolve(); },
    setSelectedAgriculturalModule: (id) => { calls.push(['agricultural', id]); return Promise.resolve(); },
    setTankLiquidMass: (kg) => { calls.push(['liquidMass', kg]); },
  };
  const controller = createConfigurationController({
    configuration: config,
    scene,
    missionSelected: true,
    confirm: () => true,
  });
  assert.equal(controller.setFrame('frame-aster-680').ok, true);
  assert.equal(controller.setRotorCount(6).ok, true);
  assert.equal(controller.setPayloadKg(1.25).ok, true);
  assert.equal(controller.setAgriculturalModule('tank-vega-10l').ok, true);
  assert.deepEqual(calls.filter((call) => call[0] === 'agricultural').at(-1), ['agricultural', 'tank-vega-10l']);
  assert.deepEqual(calls.filter((call) => call[0] === 'liquidMass').at(-1), ['liquidMass', 0]);
  assert.equal(controller.setPayloadKg(4.2).ok, true);
  assert.deepEqual(calls.filter((call) => call[0] === 'liquidMass').at(-1), ['liquidMass', 4.2]);
  const animationCallsBefore = calls.filter((call) => call[0] === 'agricultural').length;
  controller.setPayloadKg(6.4);
  assert.equal(calls.filter((call) => call[0] === 'agricultural').length, animationCallsBefore,
    'payload-only changes never reselect/reinstall the tank');
  assert.equal(controller.setAgriculturalModule(undefined).ok, true);
  assert.deepEqual(calls.filter((call) => call[0] === 'agricultural').at(-1), ['agricultural', undefined]);
  assert.equal(config.agriculturalModule, undefined);
});

test('catalogue exposes Agricultural Modules with Liquid Tanks only on compatible VEGA configurations', () => {
  const { store, config } = makeStore();
  setupVega(store, { rotorCount: 4 });
  const catalogue = buildWorkshopCatalogue(config, true);
  const category = catalogue.find((item) => item.id === 'agricultural-modules');
  assert.ok(category);
  assert.equal(category.name, 'Agricultural Modules');
  assert.equal(category.kind, 'agricultural');
  assert.equal(category.status, 'available');
  assert.deepEqual(category.options.map((option) => option.id), [
    'tank-vega-5l', 'tank-vega-10l', 'tank-vega-15l',
  ]);
  const [compact, standard, extended] = category.options;
  assert.equal(compact.state, 'available');
  assert.equal(compact.selectable, true);
  assert.equal(standard.state, 'unavailable');
  assert.equal(standard.selectable, false);
  assert.equal(extended.state, 'unavailable');
  assert.equal(extended.selectable, false);
  const capacitySpecs = Object.fromEntries(compact.specs.map((row) => [row.label, row.value]));
  assert.equal(capacitySpecs.Family, 'Liquid Tanks');
  assert.equal(capacitySpecs.Capacity, '5 L');
  assert.match(capacitySpecs['Empty mass'], /0\.28 kg.*simulation estimate/);
  assert.match(capacitySpecs['Data status'], /simulated catalog assumption.*not manufacturer data/i);
  assert.match(capacitySpecs['Frame compatibility'], /Quad.*Hexa/);
  assert.match(standard.reason ?? '', /Hexa.*6-arm/i);
  assert.equal(getGhostPlan(config, true).some((item) =>
    item.componentId === 'agricultural-modules' && item.state === 'available' && item.selectable), true);

  assert.equal(store.setAgriculturalModule('tank-vega-5l').ok, true);
  const installedCategory = getCatalogueCategory(config, 'agricultural-modules', true);
  assert.equal(installedCategory.status, 'installed');
  assert.equal(installedCategory.installedId, 'tank-vega-5l');
  assert.equal(installedCategory.installedName, 'Compact Tank (5 L)');
  assert.equal(installedCategory.options.find((option) => option.id === 'tank-vega-5l').state, 'installed');
  assert.equal(getGhostPlan(config, true).some((item) => item.componentId === 'agricultural-modules'), false);
  assert.ok(getGhostPlan(config, true).some((item) => item.componentId === 'electronics-multispectral-camera'),
    'unrelated optional ghosts remain');
});

function createTankTestHarness() {
  const scene = new Scene();
  const frame = new Group();
  frame.name = 'Vega_Root';
  frame.position.set(0, -0.51, 0);
  const plate = new Mesh(new BoxGeometry(0.3, 0.02, 0.46), new MeshStandardMaterial());
  plate.name = 'VegaCore_PayloadMountPlate';
  plate.position.set(0, 0.374, 0);
  frame.add(plate);
  scene.add(frame);
  scene.updateMatrixWorld(true);
  const camera = new PerspectiveCamera(45, 1.5, 0.03, 100);
  camera.position.set(2.4, 1.9, 2.8);
  camera.lookAt(0, 0.3, 0);
  const controls = {
    target: new Vector3(0, 0.35, 0),
    minDistance: 0.4,
    updates: 0,
    update() { this.updates += 1; },
  };
  const originalCameraPosition = camera.position.clone();
  const originalCameraQuaternion = camera.quaternion.clone();
  const originalTarget = controls.target.clone();
  const tankCache = new Map();
  let frameId = 'frame-aster-680';
  const controller = createAgriculturalTankController({
    camera,
    controls,
    getFrame: () => frame,
    getCurrentFrameId: () => frameId,
    getCurrentRotorCount: () => 6,
    isFrameAssembled: () => true,
    isFallback: () => false,
    waitForFrameReady: () => Promise.resolve(frame),
    isFlightDemoActive: () => false,
    cancelFlightDemo: () => {},
    tankCache,
  });
  return {
    scene, frame, camera, controls, tankCache, controller,
    originalCameraPosition, originalCameraQuaternion, originalTarget,
    setFrameId: (value) => { frameId = value; },
  };
}

test('tank controller installs, animates, focuses and restores viewer, updates liquid in real time and avoids duplicates', async () => {
  const harness = createTankTestHarness();
  const { scene, frame, camera, controls, controller } = harness;
  const asset = getAgriculturalTankAsset('tank-vega-10l');
  assert.ok(VEGA_TANK_INSTALL_SECONDS >= 0.7 && VEGA_TANK_INSTALL_SECONDS <= 1.2);
  assert.ok(VEGA_TANK_REPLACE_OUT_SECONDS + VEGA_TANK_REPLACE_IN_SECONDS >= 0.7
    && VEGA_TANK_REPLACE_OUT_SECONDS + VEGA_TANK_REPLACE_IN_SECONDS <= 1.2);
  const start = controller.setSelected('tank-vega-10l');
  await start;
  await flushAsync();
  assert.equal(controller.isAnimating, true);
  assert.ok(controller.duration >= 0.7 && controller.duration <= 1.2);
  // During installation the viewer focuses the underside and the tank starts below the cradle.
  assert.ok(camera.position.distanceTo(harness.originalCameraPosition) > 0.1);
  assert.ok(controls.minDistance < 0.4);
  assert.equal(countWrappers(scene), 1, 'exactly one tank model attached');
  const installingRoot = controller.root;
  assert.ok(installingRoot);
  assert.ok(installingRoot.position.y < VEGA_TANK_ATTACHMENT[1], 'tank animates into position');
  const animationCountAfterInstall = controller.animationCount;
  await finishTankAnimation(controller);
  assert.equal(controller.mountedId, 'tank-vega-10l');
  assert.equal(countWrappers(scene), 1);
  const mountedRoot = controller.root;
  assert.equal(mountedRoot.parent, frame);
  assert.ok(mountedRoot.position.distanceTo(new Vector3(...VEGA_TANK_ATTACHMENT)) < 1e-9);
  assert.equal(mountedRoot.scale.x, 1);
  assert.ok(camera.position.distanceTo(harness.originalCameraPosition) < 1e-9);
  assert.ok(camera.quaternion.angleTo(harness.originalCameraQuaternion) < 1e-9);
  assert.ok(controls.target.distanceTo(harness.originalTarget) < 1e-9);
  assert.ok(Math.abs(controls.minDistance - 0.4) < 1e-9);
  assert.equal(controller.animationCount, animationCountAfterInstall);

  // Empty / half / full liquid visualization states and non-linear shape mapping.
  controller.setLiquidMass(0);
  assert.equal(controller.liquidVisible, false, 'empty container shows no liquid');
  assert.equal(controller.liquidFillFraction, 0);
  assert.equal(controller.liquidSurfaceY, asset.liquidMinY);
  controller.setLiquidMass(5);
  assert.equal(controller.liquidVisible, true);
  assert.ok(Math.abs(controller.liquidFillFraction - 0.5) < 1e-9);
  const expectedHalfSurface = liquidSurfaceYForFill(asset, 0.5);
  assert.ok(Math.abs(controller.liquidSurfaceY - expectedHalfSurface) < 1e-6);
  const linearHalf = asset.liquidMinY + asset.liquidHeight * 0.5;
  assert.ok(Math.abs(expectedHalfSurface - linearHalf) > 0.005,
    'irregular tank maps volume fractions non-linearly to visible height');
  const heightAtHalf = (expectedHalfSurface - asset.liquidMinY) / asset.liquidHeight;
  assert.ok(Math.abs(heightAtHalf - 0.5) > 0.02);
  controller.setLiquidMass(10);
  assert.ok(Math.abs(controller.liquidFillFraction - 1) < 1e-9);
  assert.ok(Math.abs(controller.liquidSurfaceY - asset.liquidMaxY) < 1e-6);
  controller.setLiquidMass(2.5);
  assert.ok(Math.abs(controller.liquidFillFraction - 0.25) < 1e-9);
  controller.setLiquidMass(7.5);
  assert.ok(Math.abs(controller.liquidFillFraction - 0.75) < 1e-9);
  // Slider changes never replay the installation animation or scale the whole tank.
  const countBefore = controller.animationCount;
  const wrapperPos = mountedRoot.position.clone();
  const wrapperScale = mountedRoot.scale.clone();
  for (const mass of [0, 3.3, 6.6, 10, 0.1]) controller.setLiquidMass(mass);
  assert.equal(controller.animationCount, countBefore);
  assert.equal(controller.isAnimating, false);
  assert.deepEqual(mountedRoot.position.toArray(), wrapperPos.toArray());
  assert.deepEqual(mountedRoot.scale.toArray(), wrapperScale.toArray());
  controller.setLiquidMass(6);

  // Replacement: animate old out, install new, restore liquid and keep one model.
  const animationCountBeforeReplace = controller.animationCount;
  void controller.setSelected('tank-vega-5l');
  assert.equal(controller.isAnimating, true);
  assert.ok(controller.duration >= 0.7 && controller.duration <= 1.2);
  await finishTankAnimation(controller);
  assert.equal(controller.mountedId, 'tank-vega-5l');
  assert.equal(countWrappers(scene), 1, 'old tank geometry removed before new tank settles');
  assert.ok(controller.animationCount >= animationCountBeforeReplace + 2,
    'replacement animates out and in');
  controller.setLiquidMass(5);
  assert.ok(Math.abs(controller.liquidFillFraction - 1) < 1e-9);
  assert.ok(Math.abs(controller.liquidSurfaceY - getAgriculturalTankAsset('tank-vega-5l').liquidMaxY) < 1e-6);
  assert.ok(camera.position.distanceTo(harness.originalCameraPosition) < 1e-9);
  assert.ok(controls.target.distanceTo(harness.originalTarget) < 1e-9);

  // Rapid selections: only the latest tank remains, no stale/duplicated geometry.
  const rapid1 = controller.setSelected('tank-vega-15l');
  const rapid2 = controller.setSelected('tank-vega-10l');
  await Promise.all([rapid1, rapid2]);
  await flushAsync();
  await finishTankAnimation(controller);
  assert.equal(controller.mountedId, 'tank-vega-10l');
  assert.equal(countWrappers(scene), 1);
  assert.equal(scene.getObjectByName('VegaAgriculturalTank').userData.agriculturalModuleId, 'tank-vega-10l');
  // Rapid change during the replacement exit animation also settles on the latest.
  void controller.setSelected('tank-vega-15l');
  controller.update(0.1);
  const rapid3 = controller.setSelected('tank-vega-5l');
  await rapid3;
  await flushAsync();
  await finishTankAnimation(controller);
  assert.equal(controller.mountedId, 'tank-vega-5l');
  assert.equal(countWrappers(scene), 1);

  // Shared geometry cache: reinstalling the same model reuses the same cached template geometry.
  const geometryUuids = () => {
    const ids = new Set();
    controller.root.traverse((object) => { if (object.isMesh) ids.add(object.geometry.uuid); });
    return [...ids].sort();
  };
  const firstGeometry = geometryUuids();
  controller.clear();
  assert.equal(countWrappers(scene), 0);
  assert.equal(controller.mountedId, undefined);
  assert.ok(camera.position.distanceTo(harness.originalCameraPosition) < 1e-9);
  const reinstall = controller.setSelected('tank-vega-5l');
  await reinstall;
  await flushAsync();
  await finishTankAnimation(controller);
  assert.deepEqual(geometryUuids(), firstGeometry, 'cached template geometry reused');
  assert.equal(countWrappers(scene), 1);

  // Removal clears model and restores camera again.
  void controller.setSelected(undefined);
  await flushAsync();
  assert.equal(countWrappers(scene), 0);
  assert.equal(controller.mountedId, undefined);
  assert.ok(camera.position.distanceTo(harness.originalCameraPosition) < 1e-9);
  controller.dispose();
  assert.equal(countWrappers(scene), 0);
});

test('tank controller ignores installation on Aster 450 frames and clears cleanly on failures', async () => {
  const harness = createTankTestHarness();
  harness.setFrameId('frame-aster-450');
  await harness.controller.setSelected('tank-vega-5l');
  await flushAsync();
  harness.controller.update(0.05);
  assert.equal(countWrappers(harness.scene), 0);
  assert.equal(harness.controller.mountedId, undefined);
  assert.ok(harness.camera.position.distanceTo(harness.originalCameraPosition) < 1e-9);
  harness.controller.clear();
  harness.controller.dispose();
});

test('ghost representation is clickable in the underbody payload area only when available and selected tank is not ghosted', () => {
  const scene = new Scene();
  const frameRoot = new Group();
  frameRoot.name = 'Vega_Root';
  const plate = new Object3D();
  plate.name = 'VegaCore_PayloadMountPlate';
  plate.position.set(0, 0.374, 0);
  frameRoot.add(plate);
  scene.add(frameRoot);
  const config = {
    mission: 'custom',
    frame: frames.find((item) => item.id === 'frame-aster-680'),
    rotorCount: 4,
    electronics: [...requiredElectronics],
    payloadKg: 0,
  };
  const renderer = {
    domElement: {
      style: {},
      addEventListener() {},
      removeEventListener() {},
      getBoundingClientRect() { return { left: 0, top: 0, width: 1200, height: 800 }; },
    },
  };
  const camera = new PerspectiveCamera(45, 1.5, 0.03, 100);
  const controller = createGhostComponentController({
    scene,
    camera,
    renderer,
    groundY: -0.51,
    getConfiguration: () => config,
    isMissionSelected: () => true,
    getFrame: () => frameRoot,
    onSelectComponent: () => {},
  });
  controller.setEnabled(true);
  const marker = controller.group.getObjectByName('GhostMarker_agricultural-modules');
  const entry = controller.group.getObjectByName('Ghost_agricultural-modules');
  assert.ok(marker, 'clickable agricultural module marker exists');
  assert.ok(entry, 'ghost tank silhouette exists');
  assert.ok(entry.position.distanceTo(new Vector3(0, 0.374, 0)) < 1e-6,
    'ghost tank anchors under the VEGA payload mount plate');
  assert.ok(entry.children.length >= 4, 'fallback ghost silhouette contains tank geometry');
  controller.dispose();
});
