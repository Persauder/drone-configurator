import assert from 'node:assert/strict';
import test from 'node:test';
import { access, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const root = fileURLToPath(new URL('../', import.meta.url));

const configBundle = await build({
  stdin: {
    contents: [
      "export * from './src/three/cameraModels';",
      "export * from './src/data/electronics';",
      "export * from './src/configurator/componentDependencies';",
      "export { createConfigurationStore } from './src/configurator/configurationStore';",
      "export { createConfigurationController } from './src/configurator/configurationController';",
      "export { calculateTotalMass } from './src/configurator/calculator';",
      "export { buildWorkshopCatalogue, getCatalogueCategory, getGhostPlan } from './src/ui/contextualCatalogue';",
      "export { frames } from './src/data/frames';",
      "export { motors } from './src/data/motors';",
      "export { propellers } from './src/data/propellers';",
      "export { escs } from './src/data/escs';",
      "export { batteries } from './src/data/batteries';",
    ].join('\n'),
    resolveDir: root,
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const api = await import(
  `data:text/javascript;base64,${Buffer.from(configBundle.outputFiles[0].text).toString('base64')}`
);

const runtimeBundle = await build({
  stdin: {
    contents: [
      "export { createVegaFrameController } from './src/three/scene/vegaFrameController';",
      "export { createVegaInternalsController } from './src/three/components/vegaInternalsController';",
      "export { resolveOpticalAnchor } from './src/three/demos/opticalAnchor';",
      "export { VEGA_FRONT_CAMERA_SLOT, VEGA_FRONT_CAMERA_TIMING, VEGA_FRONT_CAMERA_TILT } from './src/three/vegaInternalModels';",
      "export { VEGA_RGB_CAMERA_ROOT, VEGA_RGB_CAMERA_LENS_ANCHOR, VEGA_RGB_CAMERA_RUNTIME_NAME } from './src/three/cameraModels';",
      "export { Group, Object3D, Vector3, PerspectiveCamera, Box3 } from 'three';",
    ].join('\n'),
    resolveDir: root,
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  plugins: [{
    name: 'local-gltf',
    setup(buildApi) {
      buildApi.onResolve({ filter: /modelLoader$/ }, () => ({
        path: 'modelLoader',
        namespace: 'local',
      }));
      buildApi.onLoad({ filter: /.*/, namespace: 'local' }, () => ({
        contents: `
          import { readFile } from 'node:fs/promises';
          import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
          const loader = new GLTFLoader();
          export async function loadGltfAsset(path) {
            const buffer = await readFile('public' + path);
            const arrayBuffer = buffer.buffer.slice(
              buffer.byteOffset,
              buffer.byteOffset + buffer.byteLength,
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
  }],
});
const runtime = await import(
  `data:text/javascript;base64,${Buffer.from(runtimeBundle.outputFiles[0].text).toString('base64')}`
);
const {
  createVegaFrameController, createVegaInternalsController, resolveOpticalAnchor,
  VEGA_FRONT_CAMERA_SLOT, VEGA_FRONT_CAMERA_TIMING, VEGA_FRONT_CAMERA_TILT,
  VEGA_RGB_CAMERA_ROOT, VEGA_RGB_CAMERA_LENS_ANCHOR, VEGA_RGB_CAMERA_RUNTIME_NAME,
  Group, Object3D, Vector3, PerspectiveCamera, Box3,
} = runtime;

const required = api.electronics.filter((item) => item.required);

function parseGlb(bytes) {
  assert.equal(bytes.readUInt32LE(0), 0x46546c67);
  const length = bytes.readUInt32LE(12);
  return JSON.parse(bytes.subarray(20, 20 + length).toString('utf8'));
}

function makeNode(name, position = [0, 0, 0]) {
  const node = new Object3D();
  node.name = name;
  node.position.set(...position);
  return node;
}

function makeVegaTemplates() {
  const createLayout = (layout) => {
    const scene = new Group();
    const root = new Group();
    root.name = 'Vega_Root';
    scene.add(root);
    root.add(makeNode('VegaCore_LowerChassis', [0, 0.41, 0]));
    root.add(makeNode('VegaCore_ArmHubRing', [0, 0.439, 0]));
    root.add(makeNode('VegaCore_PayloadMountPlate', [0, 0.374, 0]));
    root.add(makeNode('VegaLanding_Skid_L', [-0.27, 0.03, 0]));
    root.add(makeNode('VegaLanding_Skid_R', [0.27, 0.03, 0]));
    const variant = layout === 'core' ? 'Neutral' : layout === 'quad' ? 'Quad' : 'Hexa';
    root.add(makeNode(`VegaShell_${variant}`, [0, 0.48, 0]));
    root.add(makeNode(`VegaShell_${variant}_BaseTrim`, [0, 0.46, 0]));
    root.add(makeNode(`VegaShell_${variant}_PanelSeam`, [0, 0.55, 0]));
    const count = layout === 'core' ? 0 : layout === 'quad' ? 4 : 6;
    for (let index = 1; index <= count; index += 1) {
      const suffix = String(index).padStart(2, '0');
      const angle = (2 * Math.PI * (index - 1)) / count;
      const dx = Math.cos(angle);
      const dz = -Math.sin(angle);
      const arm = makeNode(`VegaArm_${suffix}`, [dx * 0.3, 0.436, dz * 0.3]);
      arm.add(makeNode(`VegaArm_${suffix}_ClampLatch`, [0.026, 0, 0.043]));
      root.add(arm);
      root.add(makeNode(`VegaMotorMount_${suffix}`, [dx * 0.94, 0.436, dz * 0.94]));
    }
    return scene;
  };
  return {
    core: createLayout('core'),
    quad: createLayout('quad'),
    hexa: createLayout('hexa'),
  };
}

function advance(frame, internals, seconds, step = 1 / 60, onStep) {
  let elapsed = 0;
  while (elapsed < seconds - 1e-9) {
    const dt = Math.min(step, seconds - elapsed);
    frame.update(dt);
    internals?.update(dt);
    elapsed += dt;
    onStep?.(elapsed);
  }
}

function createHarness(initial = 'quad') {
  const frame = createVegaFrameController(makeVegaTemplates(), initial);
  const camera = new PerspectiveCamera(45, 1, 0.03, 100);
  camera.position.set(2.4, 1.9, 2.8);
  const controls = {
    target: new Vector3(0, 0.35, 0),
    minDistance: 1.2,
    updates: 0,
    update() { this.updates += 1; },
  };
  let rotorCount = initial === 'hexa' ? 6 : 4;
  let coaxial = false;
  const internals = createVegaInternalsController({
    camera,
    controls,
    getInternalsRoot: () => frame.internalElectronicsRoot,
    getVegaController: () => frame,
    isVegaActive: () => true,
    getRotorCount: () => rotorCount,
    isCoaxial: () => coaxial,
  });
  return {
    frame, internals, camera, controls,
    setRotorCount: (count) => { rotorCount = count; },
    setCoaxial: (value) => { coaxial = value; },
  };
}

function names(root, exact) {
  const found = [];
  root.traverse((part) => {
    if (part.name === exact) found.push(part);
  });
  return found;
}

test('VEGA RGB camera asset is a distinct conceptual integrated front model with editable source', async () => {
  assert.equal(api.CAMERA_CATALOG_ID, 'electronics-camera');
  assert.equal(api.VEGA_RGB_CAMERA_MODEL_PATH, '/models/electronics/vega/vega_rgb_camera.glb');
  assert.equal(api.VEGA_RGB_CAMERA_ROOT, 'VegaRGB_Camera');
  assert.equal(api.VEGA_RGB_CAMERA_LENS_ANCHOR, 'VegaRGB_Camera_LensAnchor');
  const camera = api.electronics.find((item) => item.id === 'electronics-camera');
  assert.ok(camera);
  assert.equal(camera.name, 'Camera');
  assert.equal(camera.required, false, 'global catalog required flag stays unchanged for Aster');
  assert.equal(camera.weightKg, 0.12);
  assert.equal(camera.averagePowerW, 6);
  assert.equal(camera.operatingVoltage, 12);

  const glbBytes = await readFile(new URL(
    '../public/models/electronics/vega/vega_rgb_camera.glb', import.meta.url));
  const glb = parseGlb(glbBytes);
  const nodeNames = new Set(glb.nodes.map((node) => node.name));
  for (const name of [
    'VegaRGB_Camera', 'VegaRGB_Camera_Housing', 'VegaRGB_Camera_FrontBezel',
    'VegaRGB_Camera_RearMount', 'VegaRGB_Camera_LensBarrel', 'VegaRGB_Camera_LensRing',
    'VegaRGB_Camera_LensRingInner', 'VegaRGB_Camera_LensGlass',
    'VegaRGB_Camera_LensInnerHalo', 'VegaRGB_Camera_LensAnchor',
    'VegaRGB_Camera_SideMount_L', 'VegaRGB_Camera_SideMount_R',
    'VegaRGB_Camera_SideBolt_L', 'VegaRGB_Camera_SideBolt_R',
    'VegaRGB_Camera_TiltTrunnion_L', 'VegaRGB_Camera_TiltTrunnion_R',
    'VegaRGB_Camera_FrontScrew_01', 'VegaRGB_Camera_StatusLED',
  ]) {
    assert.ok(nodeNames.has(name), `VEGA camera node ${name}`);
  }
  assert.equal([...nodeNames].some((name) => /SmallCamera|SmallQuad|Gimbal/i.test(name)), false,
    'does not reuse the Aster spherical camera or gimbal hierarchy');
  assert.equal(new Set(glb.nodes.map((node) => node.name)).size, glb.nodes.length,
    'unique camera node names');
  assert.equal(glb.animations?.length ?? 0, 0);
  assert.equal(glb.cameras?.length ?? 0, 0);
  assert.equal(glb.extensions?.KHR_lights_punctual?.lights?.length ?? 0, 0);

  const materials = new Map(glb.materials.map((material) => [material.name, material]));
  for (const name of [
    'VegaCamera_Graphite', 'VegaCamera_GraphiteDark', 'VegaCamera_Carbon',
    'VegaCamera_Metal', 'VegaCamera_Glass', 'VegaCamera_Green',
  ]) {
    assert.ok(materials.has(name), `VEGA camera material ${name}`);
  }
  const metal = materials.get('VegaCamera_Metal').pbrMetallicRoughness;
  assert.ok(metal.metallicFactor > 0.7, 'lens ring uses a subtle metallic material');
  const graphite = materials.get('VegaCamera_Graphite').pbrMetallicRoughness;
  const graphiteLuminance = 0.2126 * graphite.baseColorFactor[0]
    + 0.7152 * graphite.baseColorFactor[1] + 0.0722 * graphite.baseColorFactor[2];
  assert.ok(graphiteLuminance < 0.08, 'housing is graphite-black');

  const loader = new GLTFLoader();
  const loaded = await new Promise((resolve, reject) => {
    loader.parse(
      glbBytes.buffer.slice(glbBytes.byteOffset, glbBytes.byteOffset + glbBytes.byteLength),
      '', resolve, reject,
    );
  });
  loaded.scene.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(loaded.scene);
  const size = bounds.getSize(new THREE.Vector3());
  const width = size.x;
  const height = size.y;
  const depth = size.z;
  assert.ok(width > 0.11 && width < 0.15, `compact rounded rectangular width ${width}`);
  assert.ok(height > 0.035 && height < 0.06, `compact rounded rectangular height ${height}`);
  assert.ok(depth > 0.065 && depth < 0.10, `compact integrated depth ${depth}`);
  assert.ok(width > depth && depth > height, 'wide rectangular nose camera proportions');
  const anchor = glb.nodes.find((node) => node.name === 'VegaRGB_Camera_LensAnchor');
  assert.ok(anchor);
  assert.deepEqual(anchor.translation.map((value) => Math.round(value * 1e6) / 1e6),
    [0, 0, 0.036], 'identity lens anchor points forward on glTF +Z');
  assert.equal(anchor.rotation, undefined);

  const exported = await readFile(
    'E:/Drone project/vega_medium/exports/electronics/vega_rgb_camera.glb',
  );
  assert.ok(exported.equals(glbBytes), 'web GLB matches the editable-source export');
  await access('E:/Drone project/vega_medium/components/electronics/vega_rgb_camera.blend');
  await access('E:/Drone project/vega_medium/scripts/build_vega_rgb_camera.py');
});

test('VEGA auto-installs the existing camera record as required without duplicating or inventing specs', () => {
  const config = { mission: 'custom', electronics: [...required], payloadKg: 0 };
  const store = api.createConfigurationStore(config, {
    missionSelected: true,
    confirm: () => true,
  });
  assert.equal(store.setFrame('frame-aster-680').ok, true);
  const vega = api.frames.find((frame) => frame.id === 'frame-aster-680');
  assert.ok(vega);
  assert.equal(config.electronics.filter((item) => item.id === 'electronics-camera').length, 1,
    'RGB camera is auto-installed once on VEGA');
  assert.equal(config.electronics.find((item) => item.id === 'electronics-camera'), api.electronics
    .find((item) => item.id === 'electronics-camera'),
  'reuses the existing shared camera record');
  assert.deepEqual(api.getRequiredElectronicsForFrame('frame-aster-680').map((item) => item.id), [
    'electronics-flight-controller', 'electronics-gnss', 'electronics-rc-receiver',
    'electronics-camera',
  ]);
  assert.deepEqual(api.getRequiredElectronicsForFrame('frame-aster-450').map((item) => item.id), [
    'electronics-flight-controller', 'electronics-gnss', 'electronics-rc-receiver',
  ]);
  assert.deepEqual(api.electronics.filter((item) => item.required).map((item) => item.id), [
    'electronics-flight-controller', 'electronics-gnss', 'electronics-rc-receiver',
  ], 'global required electronics remain FC/GNSS/receiver only');

  const massWithCamera = api.calculateTotalMass(config);
  const withoutCamera = {
    ...config,
    electronics: config.electronics.filter((item) => item.id !== 'electronics-camera'),
  };
  assert.ok(Math.abs(massWithCamera - api.calculateTotalMass(withoutCamera) - 0.12) < 1e-12,
    'camera mass is counted exactly once using the existing 0.12 kg record');

  assert.equal(store.setRotorCount(4).ok, true);
  assert.equal(store.setMotor('motor-m3508').ok, true);
  assert.equal(store.setPropeller('propeller-vega-v280').ok, true);
  assert.equal(store.setEsc('esc-v40').ok, true);
  assert.equal(store.setBattery('battery-b6-10000').ok, true);
  assert.equal(config.electronics.filter((item) => item.id === 'electronics-camera').length, 1,
    'rotor, motor, propeller, ESC and battery changes preserve one camera');
  assert.equal(store.setRotorCount(6).ok, true);
  assert.equal(store.setMotor('motor-vega-coaxial-reinforced').ok, true);
  assert.equal(store.setEsc('esc-v55').ok, true);
  assert.equal(store.setBattery('battery-b8-12000').ok, true);
  assert.equal(store.setPropeller('propeller-vega-v300').ok, true);
  assert.equal(config.electronics.filter((item) => item.id === 'electronics-camera').length, 1);
  assert.equal(store.setElectronicsSelected('electronics-camera', true).ok, true);
  assert.equal(config.electronics.filter((item) => item.id === 'electronics-camera').length, 1,
    'repeated camera selection never duplicates the record');

  const removal = store.setElectronicsSelected('electronics-camera', false);
  assert.equal(removal.ok, false);
  assert.match(removal.reason, /required/i);
  assert.equal(config.electronics.some((item) => item.id === 'electronics-camera'), true);

  const context = api.contextFromConfiguration(config, { missionSelected: true });
  for (const [id, pattern] of [
    ['electronics-gimbal', /unavailable/i],
    ['electronics-thermal-camera', /unavailable/i],
    ['electronics-lidar', /reserved/i],
  ]) {
    const availability = api.getElectronicsAvailability(id, context);
    assert.equal(availability.state, 'unavailable', `${id} unavailable on VEGA`);
    assert.equal(availability.selectable, false);
    assert.match(availability.reason, pattern);
    const selection = store.setElectronicsSelected(id, true);
    assert.equal(selection.ok, false, `${id} selection rejected on VEGA`);
    assert.equal(config.electronics.some((item) => item.id === id), false);
  }
  const multispectralRecord = api.electronics.find((item) => item.id === 'electronics-multispectral-camera');
  assert.ok(multispectralRecord, 'VEGA multispectral optional electronics record exists');
  assert.equal(multispectralRecord.name, 'Multispectral Camera');
  assert.equal(multispectralRecord.required, false);
  assert.equal(multispectralRecord.integratedSensorExtension, true);
  assert.equal(multispectralRecord.specificationsUnavailable, undefined);
  assert.equal(multispectralRecord.weightKg, 0.050, 'reference-based simulation mass');
  assert.equal(multispectralRecord.averagePowerW, 1.716, 'reference-based simulation power');
  assert.equal(multispectralRecord.operatingVoltage, 5.2, 'reference-based simulation voltage');
  const multispectralAvailability = api.getElectronicsAvailability('electronics-multispectral-camera', context);
  assert.equal(multispectralAvailability.state, 'available');
  assert.equal(multispectralAvailability.selectable, true);
  assert.equal(api.getFutureModuleAvailability('future-multispectral-camera', context).implemented, false);

  const categories = api.buildWorkshopCatalogue(config, true);
  const requiredCategory = categories.find((category) => category.id === 'required-electronics');
  assert.deepEqual(requiredCategory.options.map((option) => option.id), [
    'electronics-flight-controller', 'electronics-gnss', 'electronics-rc-receiver',
    'electronics-camera',
  ]);
  const cameraOption = requiredCategory.options.find((option) => option.id === 'electronics-camera');
  assert.equal(cameraOption.installed, true);
  assert.equal(cameraOption.state, 'installed');
  const cameraSpecs = Object.fromEntries(cameraOption.specs.map((row) => [row.label, row.value]));
  assert.equal(cameraSpecs.Mass, '0.120 kg');
  assert.equal(cameraSpecs.Category, 'imaging');
  assert.equal(cameraSpecs['Average power'], '6 W');
  assert.equal(cameraSpecs['Operating voltage'], '12 V');
  assert.equal(cameraSpecs.Installation, 'Required, single-instance');
  assert.match(cameraSpecs['Specification status'], /Documented.*catalogue baseline.*not manufacturer-verified/i);
  assert.match(cameraSpecs.Dependencies, /Required on VEGA and auto-installed once/i);
  assert.equal(categories.some((category) => category.id === 'electronics-camera'), false,
    'no separate optional camera-selection category on VEGA');
  assert.equal(categories.find((category) => category.id === 'electronics-gimbal').status, 'unavailable');
  assert.equal(categories.find((category) => category.id === 'electronics-thermal-camera').status, 'unavailable');
  assert.equal(categories.find((category) => category.id === 'electronics-lidar').status, 'unavailable');
  const multispectralCategory = categories.find((category) => category.id === 'electronics-multispectral-camera');
  assert.ok(multispectralCategory, 'multispectral camera is an optional electronics category');
  assert.equal(multispectralCategory.kind, 'electronics');
  assert.equal(multispectralCategory.status, 'available');
  const multispectralOption = multispectralCategory.options[0];
  assert.equal(multispectralOption.id, 'electronics-multispectral-camera');
  assert.equal(multispectralOption.state, 'available');
  assert.ok(multispectralOption.specs.some((row) => row.label === 'Mass' && row.value === '0.050 kg'));
  assert.ok(multispectralOption.specs.some((row) => row.label === 'Average power' && row.value === '1.716 W'));
  assert.ok(multispectralOption.specs.some((row) => row.label === 'Operating voltage' && row.value === '5.2 V'));
  assert.ok(multispectralOption.specs.some((row) => row.label === 'Installation'
    && row.value === 'Optional, integrated sensor extension'));
  assert.match(multispectralOption.specs.find((row) => row.label === 'Specification status').value,
    /Estimated.*project estimate.*reference-based simulation.*not manufacturer-verified/i);
  const future = categories.find((category) => category.id === 'future-modules');
  assert.equal(future.options.some((option) => option.id === 'future-multispectral-camera'), false);
  assert.equal(categories.some((category) => category.id === 'electronics-camera'), false);

  // Ghost plan does not offer unavailable VEGA optional electronics as selectable.
  const ghost = api.getGhostPlan(config, true);
  for (const id of ['electronics-gimbal', 'electronics-thermal-camera', 'electronics-lidar']) {
    const item = ghost.find((entry) => entry.componentId === id);
    assert.ok(item);
    assert.equal(item.selectable, false);
  }
  assert.equal(ghost.some((item) => item.componentId === 'electronics-camera'), false);
  const multispectralGhost = ghost.find((item) => item.componentId === 'electronics-multispectral-camera');
  assert.ok(multispectralGhost);
  assert.equal(multispectralGhost.selectable, true);
});

test('Aster camera availability and gimbal dependency remain unchanged while VEGA rules stay frame-scoped', () => {
  const config = { mission: 'custom', electronics: [...required], payloadKg: 0 };
  let allow = false;
  const removedMessages = [];
  const store = api.createConfigurationStore(config, {
    missionSelected: true,
    confirm: (message, removed) => {
      removedMessages.push({ message, removed });
      return allow;
    },
  });
  assert.equal(store.setFrame('frame-aster-450').ok, true);
  assert.equal(config.electronics.some((item) => item.id === 'electronics-camera'), false,
    'Aster keeps the camera optional');
  assert.equal(store.setElectronicsSelected('electronics-camera', true).ok, true);
  assert.equal(store.setElectronicsSelected('electronics-gimbal', true).ok, true);
  assert.equal(store.setElectronicsSelected('electronics-thermal-camera', true).ok, true);
  assert.equal(store.setElectronicsSelected('electronics-lidar', true).ok, true);

  const asterContext = api.contextFromConfiguration(config, { missionSelected: true });
  assert.equal(api.getElectronicsAvailability('electronics-camera', asterContext).state, 'installed');
  assert.equal(api.getElectronicsAvailability('electronics-gimbal', asterContext).installed, true);
  assert.equal(api.getElectronicsAvailability('electronics-thermal-camera', asterContext).installed, true);
  assert.equal(api.getElectronicsAvailability('electronics-lidar', asterContext).installed, true);
  const asterCatalogue = api.buildWorkshopCatalogue(config, true);
  assert.equal(asterCatalogue.find((category) => category.id === 'required-electronics')
    .options.length, 3);
  assert.equal(asterCatalogue.find((category) => category.id === 'electronics-camera').status,
    'installed');
  assert.ok(asterCatalogue.find((category) => category.id === 'electronics-gimbal'));

  // Switching to VEGA warns about incompatible Aster-only electronics and auto-adds camera.
  allow = true;
  assert.equal(store.setFrame('frame-aster-680').ok, true);
  assert.equal(config.frame.id, 'frame-aster-680');
  assert.equal(config.electronics.filter((item) => item.id === 'electronics-camera').length, 1);
  for (const id of ['electronics-gimbal', 'electronics-thermal-camera', 'electronics-lidar']) {
    assert.equal(config.electronics.some((item) => item.id === id), false);
  }
  const warning = removedMessages.at(-1);
  assert.ok(warning.removed.some((item) => item.id === 'electronics-gimbal'));
  assert.ok(warning.removed.some((item) => item.id === 'electronics-thermal-camera'));
  assert.ok(warning.removed.some((item) => item.id === 'electronics-lidar'));

  // Switching back to Aster preserves the existing camera record as optional.
  allow = true;
  assert.equal(store.setFrame('frame-aster-450').ok, true);
  assert.equal(config.electronics.some((item) => item.id === 'electronics-camera'), true);
  const asterAgain = api.buildWorkshopCatalogue(config, true);
  const cameraOption = asterAgain.find((category) => category.id === 'electronics-camera')
    .options[0];
  assert.ok(cameraOption.specs.some((row) => row.label === 'Installation'
    && row.value === 'Optional, single-instance'));
  assert.equal(asterAgain.find((category) => category.id === 'required-electronics').options.length, 3);

  // Reconcile stays pure and adds camera without mutating the input.
  const input = {
    mission: 'custom',
    frame: api.frames.find((frame) => frame.id === 'frame-aster-680'),
    electronics: [...required],
    payloadKg: 0,
  };
  const snapshot = JSON.stringify(input);
  const reconciled = api.reconcileConfiguration(input, { missionSelected: true });
  assert.equal(JSON.stringify(input), snapshot);
  assert.equal(reconciled.configuration.electronics.filter((item) => item.id === 'electronics-camera').length, 1);
});

test('VEGA integrated camera mounts on shared chassis, animates into its nose mount, stays single and survives changes', async () => {
  const { frame, internals, camera, controls, setCoaxial } = createHarness('quad');
  const mount = frame.frontCameraMount;
  assert.ok(mount, 'persistent front camera mount exists');
  assert.equal(mount.name, 'VegaFrontCameraMount');
  assert.deepEqual(mount.position.toArray(), [...VEGA_FRONT_CAMERA_SLOT]);
  assert.ok(VEGA_FRONT_CAMERA_SLOT[2] >= 0.29,
    'camera mount is projected forward of the chassis nose with room for its bracket');
  assert.equal(mount.parent?.name, 'VegaSharedBase', 'mount lives on shared chassis, not shell');
  const bracket = mount.getObjectByName('VegaFrontCameraBracket');
  assert.ok(bracket, 'dedicated fixed chassis mounting bracket exists');
  assert.equal(bracket.parent, mount);
  assert.equal(bracket.userData.vegaFrontCameraBracket, true);
  assert.equal(bracket.userData.role, 'fixed-chassis-camera-mount-bracket');
  for (const partName of [
    'VegaFrontCameraBracket_BasePlate', 'VegaFrontCameraBracket_RearGasket',
    'VegaFrontCameraBracket_LowerCradle', 'VegaFrontCameraBracket_Yoke_L',
    'VegaFrontCameraBracket_Yoke_R', 'VegaFrontCameraBracket_PivotPin_L',
    'VegaFrontCameraBracket_PivotPin_R', 'VegaFrontCameraBracket_PivotCap_L',
    'VegaFrontCameraBracket_PivotCap_R', 'VegaFrontCameraBracket_BaseBolt_01',
  ]) {
    assert.ok(bracket.getObjectByName(partName), `mount bracket part ${partName}`);
  }
  assert.equal(internals.hasFrontCamera(), false);
  assert.equal(internals.getFrontCameraRoot(), undefined);

  const startCamera = camera.position.clone();
  const startTarget = controls.target.clone();
  const startMin = controls.minDistance;
  const mountWorld = mount.getWorldPosition(new Vector3());
  await internals.mountRequired();
  assert.equal(internals.isActive(), true);
  assert.equal(frame.isShellOpen(), true);

  let focusedFront = false;
  let cameraVisibleBeforeSettle = false;
  let movedBeforeSeat = false;
  let cameraWrapper;
  let shellClosedDuringCamera = false;
  const totalSeconds = 2.2;
  let elapsed = 0;
  let firstPose;
  while (elapsed < totalSeconds - 1e-9) {
    const dt = Math.min(1 / 60, totalSeconds - elapsed);
    frame.update(dt);
    internals.update(dt);
    elapsed += dt;
    const root = internals.getFrontCameraRoot();
    if (root && root.visible) {
      cameraWrapper = root;
      cameraVisibleBeforeSettle = true;
      if (!firstPose) firstPose = root.position.clone();
      if (root.position.length() > 0.005) movedBeforeSeat = true;
      if (!frame.isShellOpen() && frame.getShellOpenAmount() <= 0.001) {
        shellClosedDuringCamera = true;
      }
    }
    if (controls.target.distanceTo(mountWorld) < 0.015) focusedFront = true;
  }

  assert.equal(internals.isActive(), false);
  assert.equal(internals.hasFrontCamera(), true);
  const cameraRoot = internals.getFrontCameraRoot();
  assert.ok(cameraRoot);
  assert.equal(cameraRoot.name, VEGA_RGB_CAMERA_RUNTIME_NAME);
  assert.equal(cameraRoot.parent, mount);
  assert.equal(cameraRoot.userData.vegaFrontCamera, true);
  assert.equal(cameraRoot.userData.catalogId, 'electronics-camera');
  assert.equal(cameraRoot.userData.role, 'required-front-rgb-camera');
  assert.equal(cameraRoot.userData.required, true);
  assert.equal(cameraRoot.position.length(), 0, 'camera seats exactly at its mount origin');
  assert.deepEqual(cameraRoot.scale.toArray(), [1, 1, 1]);
  assert.equal(cameraRoot.visible, true);
  assert.ok(cameraVisibleBeforeSettle, 'camera is visible near its mount during installation');
  assert.ok(firstPose && firstPose.length() > 0.04, 'camera starts offset near the mount');
  assert.ok(movedBeforeSeat, 'camera animates from near-mount offset to final seat');
  assert.ok(focusedFront, 'viewer camera focuses on the front nose during installation');
  assert.ok(shellClosedDuringCamera, 'camera settles after the internal shell installation closes');
  assert.deepEqual(camera.position.toArray(), startCamera.toArray(),
    'previous viewer camera is restored after camera installation');
  assert.deepEqual(controls.target.toArray(), startTarget.toArray());
  assert.equal(controls.minDistance, startMin);

  const visualRoots = names(frame.root, VEGA_RGB_CAMERA_ROOT);
  const lensAnchors = names(frame.root, VEGA_RGB_CAMERA_LENS_ANCHOR);
  const wrappers = names(frame.root, VEGA_RGB_CAMERA_RUNTIME_NAME);
  assert.equal(visualRoots.length, 1, 'exactly one VEGA camera visual root');
  assert.equal(lensAnchors.length, 1, 'exactly one optical lens anchor');
  assert.equal(wrappers.length, 1, 'exactly one camera mount wrapper');
  const lensAnchor = internals.getFrontCameraLensAnchor();
  assert.equal(lensAnchor, lensAnchors[0]);
  assert.equal(lensAnchor.parent, visualRoots[0]);
  const anchorWorld = lensAnchor.getWorldPosition(new Vector3());
  const anchorDir = lensAnchor.getWorldDirection(new Vector3());
  assert.ok(anchorWorld.z > mountWorld.z + 0.02, 'lens sits forward of the mount on the VEGA +Z nose');
  assert.ok(Math.abs(anchorDir.z - 1) < 1e-6, 'VEGA lens anchor points forward along +Z');
  assert.equal(resolveOpticalAnchor(frame.root, cameraRoot, undefined, 'rgb'), lensAnchor,
    'shared optical anchor resolver selects the VEGA lens anchor for RGB preview');

  // Camera sits at the front nose below the white shell and above the payload cradle.
  const box = new Box3().setFromObject(cameraRoot);
  assert.ok(box.min.y < 0.461 && box.max.y < 0.461, 'camera fits below the shell lip');
  assert.ok(box.max.z > 0.325 && box.max.z < 0.345,
    'camera and bracket project the lens slightly forward of the chassis / shell nose');
  assert.ok(box.min.z > 0.24, 'camera rear remains socketed behind the fixed bracket flange');
  assert.ok(box.min.y > 0.38, 'camera is integrated into the nose, not hanging underneath');
  const bracketBox = new Box3().setFromObject(bracket);
  assert.ok(bracketBox.max.z > box.min.z && bracketBox.min.z < box.min.z + 0.02,
    'fixed bracket overlaps and supports the rear of the camera');
  assert.ok(bracketBox.min.y < box.min.y, 'lower cradle supports the camera from underneath');
  assert.ok(bracketBox.max.x > box.max.x && bracketBox.min.x < box.min.x,
    'yoke arms and pivot caps wrap both sides of the camera');

  // Opening/closing the shell moves only the shell; the camera and bracket stay fixed.
  const cameraWorldBefore = cameraRoot.getWorldPosition(new Vector3());
  const mountWorldBefore = mount.getWorldPosition(new Vector3());
  const bracketWorldBefore = bracket.getWorldPosition(new Vector3());
  internals.raiseCover();
  advance(frame, internals, 0.55);
  assert.equal(frame.getShellOpenAmount(), 1);
  assert.ok(cameraRoot.getWorldPosition(new Vector3()).distanceTo(cameraWorldBefore) < 1e-7,
    'camera is stationary when the white shell opens');
  assert.ok(mount.getWorldPosition(new Vector3()).distanceTo(mountWorldBefore) < 1e-7);
  assert.ok(bracket.getWorldPosition(new Vector3()).distanceTo(bracketWorldBefore) < 1e-7,
    'fixed chassis bracket is stationary when the white shell opens');
  internals.lowerCover();
  advance(frame, internals, 0.55);
  internals.showInternals();
  advance(frame, internals, 0.55);
  assert.ok(cameraRoot.getWorldPosition(new Vector3()).distanceTo(cameraWorldBefore) < 1e-7,
    'Show Internals also keeps the integrated camera fixed');
  internals.closeInternals();
  advance(frame, internals, 0.7);

  // Layout/rotor and architecture changes move only the shell/arms; camera persists.
  frame.setTarget('hexa');
  advance(frame, internals, 1.6);
  assert.equal(frame.getVisibleArmCount(), 6);
  assert.equal(internals.getFrontCameraRoot(), cameraRoot);
  assert.equal(names(frame.root, VEGA_RGB_CAMERA_ROOT).length, 1);
  assert.equal(cameraRoot.parent, mount);
  assert.deepEqual(mount.position.toArray(), [...VEGA_FRONT_CAMERA_SLOT]);
  frame.setTarget('quad');
  advance(frame, internals, 1.6);
  assert.equal(frame.getVisibleArmCount(), 4);
  assert.equal(internals.getFrontCameraRoot(), cameraRoot);
  assert.equal(names(frame.root, VEGA_RGB_CAMERA_ROOT).length, 1);
  setCoaxial(true);
  await internals.refreshLayout();
  assert.equal(internals.getFrontCameraRoot(), cameraRoot);
  assert.equal(names(frame.root, VEGA_RGB_CAMERA_ROOT).length, 1);

  // ESC/battery selection sequences must not recreate or duplicate the camera.
  await internals.setSelectedEsc('esc-v40');
  advance(frame, internals, 1.6);
  assert.equal(internals.getFrontCameraRoot(), cameraRoot);
  assert.equal(names(frame.root, VEGA_RGB_CAMERA_ROOT).length, 1);
  await internals.setSelectedBattery('battery-b6-10000');
  advance(frame, internals, 1.6);
  assert.equal(internals.getFrontCameraRoot(), cameraRoot);
  assert.equal(names(frame.root, VEGA_RGB_CAMERA_ROOT).length, 1);
  assert.equal(cameraRoot.parent, mount);
  assert.equal(cameraRoot.position.length(), 0);

  // Clearing the VEGA internals removes the camera cleanly.
  internals.clear();
  assert.equal(internals.hasFrontCamera(), false);
  assert.equal(internals.getFrontCameraRoot(), undefined);
  assert.equal(names(frame.root, VEGA_RGB_CAMERA_ROOT).length, 0);
  assert.equal(names(frame.root, VEGA_RGB_CAMERA_LENS_ANCHOR).length, 0);
});

test('VEGA front camera dynamically tilts around its side pivot while its preview anchor follows', async () => {
  assert.ok(VEGA_FRONT_CAMERA_TILT.minDegrees < 0);
  assert.ok(VEGA_FRONT_CAMERA_TILT.maxDegrees > 0);
  assert.equal(VEGA_FRONT_CAMERA_TILT.defaultDegrees, 0);
  assert.deepEqual([...VEGA_FRONT_CAMERA_TILT.pivot], [0, 0.004, -0.010]);

  const { frame, internals, camera, controls } = createHarness('quad');
  await internals.mountRequired();
  advance(frame, internals, 2.2);
  const cameraRoot = internals.getFrontCameraRoot();
  const pivot = internals.getFrontCameraTiltPivot();
  const lensAnchor = internals.getFrontCameraLensAnchor();
  const visualRoot = names(frame.root, VEGA_RGB_CAMERA_ROOT)[0];
  assert.ok(cameraRoot && pivot && lensAnchor && visualRoot);
  assert.equal(pivot.name, 'VegaFrontCamera_TiltPivot');
  assert.equal(pivot.parent, cameraRoot);
  assert.equal(visualRoot.parent, pivot, 'camera head rotates around its side pivot');
  const bracket = frame.root.getObjectByName('VegaFrontCameraBracket');
  assert.ok(bracket);
  assert.equal(bracket.parent, frame.frontCameraMount);
  assert.equal(visualRoot.parent === bracket, false, 'bracket is fixed to chassis, not tilt head');
  const bracketWorldBefore = bracket.getWorldPosition(new Vector3());
  assert.deepEqual(pivot.position.toArray(), [...VEGA_FRONT_CAMERA_TILT.pivot]);
  assert.ok(Math.abs(pivot.rotation.x) < 1e-9);
  assert.ok(Math.abs(internals.getFrontCameraTilt()) < 1e-9);
  assert.ok(Math.abs(internals.getFrontCameraTiltTarget()) < 1e-9);
  assert.equal(internals.isFrontCameraTiltSweepEnabled(), false);

  const neutralAnchorWorld = lensAnchor.getWorldPosition(new Vector3());
  const neutralDirection = lensAnchor.getWorldDirection(new Vector3());
  assert.ok(Math.abs(neutralDirection.z - 1) < 1e-6);

  // Downward target (-20°) animates smoothly instead of snapping.
  assert.equal(internals.setFrontCameraTilt(-20), -20);
  assert.equal(internals.getFrontCameraTiltTarget(), -20);
  assert.equal(internals.getFrontCameraTilt(), 0, 'tilt is dynamically animated');
  advance(frame, internals, 0.06);
  const partial = internals.getFrontCameraTilt();
  assert.ok(partial < 0 && partial > -20, `partial tilt ${partial}`);
  assert.ok(pivot.rotation.x > 0, 'positive X rotation pitches the lens downward');
  advance(frame, internals, 0.5);
  assert.ok(Math.abs(internals.getFrontCameraTilt() + 20) < 1e-6);
  assert.ok(Math.abs(pivot.rotation.x - THREE.MathUtils.degToRad(20)) < 1e-6);
  const downDirection = lensAnchor.getWorldDirection(new Vector3());
  const downAnchorWorld = lensAnchor.getWorldPosition(new Vector3());
  assert.ok(downDirection.y < -0.3 && downDirection.z > 0.9,
    'tilted-down lens anchor looks downward while remaining forward');
  assert.ok(downAnchorWorld.y < neutralAnchorWorld.y - 0.008,
    'lens moves downward as the camera tilts down');
  assert.ok(bracket.getWorldPosition(new Vector3()).distanceTo(bracketWorldBefore) < 1e-7,
    'fixed chassis bracket stays stationary while the camera head tilts');
  assert.equal(resolveOpticalAnchor(frame.root, cameraRoot, undefined, 'rgb'), lensAnchor,
    'preview anchor remains the physical tilting lens anchor');

  // Positive degrees look upward and all requests clamp to mechanical limits.
  assert.equal(internals.setFrontCameraTilt(99), VEGA_FRONT_CAMERA_TILT.maxDegrees);
  advance(frame, internals, 0.6);
  assert.ok(Math.abs(internals.getFrontCameraTilt() - VEGA_FRONT_CAMERA_TILT.maxDegrees) < 1e-6);
  const upDirection = lensAnchor.getWorldDirection(new Vector3());
  assert.ok(upDirection.y > 0.1 && upDirection.z > 0.9,
    'positive tilt raises the optical axis');
  assert.equal(internals.setFrontCameraTilt(-99, { immediate: true }),
    VEGA_FRONT_CAMERA_TILT.minDegrees);
  assert.equal(internals.getFrontCameraTilt(), VEGA_FRONT_CAMERA_TILT.minDegrees);
  assert.ok(Math.abs(pivot.rotation.x
    - THREE.MathUtils.degToRad(Math.abs(VEGA_FRONT_CAMERA_TILT.minDegrees))) < 1e-6);

  // Manual nudges update the target and keep the tilt single-object dynamic.
  internals.setFrontCameraTilt(0, { immediate: true });
  assert.equal(internals.nudgeFrontCameraTilt(-6), -6);
  assert.equal(internals.getFrontCameraTiltTarget(), -6);
  advance(frame, internals, 0.2);
  assert.ok(Math.abs(internals.getFrontCameraTilt() + 6) < 1e-6);

  // Automatic tilt sweep continuously moves the camera head within its limits.
  internals.setFrontCameraTiltSweep(true);
  assert.equal(internals.isFrontCameraTiltSweepEnabled(), true);
  let minSeen = Infinity;
  let maxSeen = -Infinity;
  for (let step = 0; step < 240; step += 1) {
    frame.update(1 / 60);
    internals.update(1 / 60);
    const angle = internals.getFrontCameraTilt();
    minSeen = Math.min(minSeen, angle);
    maxSeen = Math.max(maxSeen, angle);
  }
  assert.ok(maxSeen - minSeen > 12, `dynamic sweep moved across ${maxSeen - minSeen} degrees`);
  assert.ok(minSeen >= VEGA_FRONT_CAMERA_TILT.minDegrees - 1e-6);
  assert.ok(maxSeen <= VEGA_FRONT_CAMERA_TILT.maxDegrees + 1e-6);
  const sweepDirection = lensAnchor.getWorldDirection(new Vector3());
  assert.ok(sweepDirection.length() > 0.99);

  internals.setFrontCameraTiltSweep(false);
  assert.equal(internals.isFrontCameraTiltSweepEnabled(), false);
  const stoppedAngle = internals.getFrontCameraTilt();
  advance(frame, internals, 0.4);
  assert.ok(Math.abs(internals.getFrontCameraTilt() - stoppedAngle) < 0.01,
    'stopping sweep settles on the current angle without snapping');
  assert.equal(names(frame.root, VEGA_RGB_CAMERA_ROOT).length, 1);
  assert.equal(names(frame.root, 'VegaFrontCamera_TiltPivot').length, 1);

  // The camera and its tilt state survive shell motion and other layout changes.
  internals.raiseCover();
  advance(frame, internals, 0.55);
  assert.ok(Math.abs(internals.getFrontCameraTilt() - stoppedAngle) < 0.01);
  const afterShellDirection = lensAnchor.getWorldDirection(new Vector3());
  assert.ok(afterShellDirection.distanceTo(sweepDirection) < 0.02);
  frame.setTarget('hexa');
  advance(frame, internals, 1.6);
  assert.equal(internals.getFrontCameraRoot(), cameraRoot);
  assert.equal(internals.getFrontCameraTiltPivot(), pivot);
  assert.equal(cameraRoot.parent, frame.frontCameraMount);
  assert.equal(names(frame.root, VEGA_RGB_CAMERA_ROOT).length, 1);
  assert.equal(names(frame.root, 'VegaFrontCamera_TiltPivot').length, 1);
  assert.ok(Math.abs(internals.getFrontCameraTilt() - stoppedAngle) < 0.01);
  assert.ok(camera.position.distanceTo(new Vector3(2.4, 1.9, 2.8)) < 1e-6);
  assert.ok(controls.target.distanceTo(new Vector3(0, 0.35, 0)) < 1e-6);
});

test('VEGA camera installation timing constants are compact and camera-only sequence retries safely', async () => {
  assert.ok(VEGA_FRONT_CAMERA_TIMING.focusSeconds >= 0.2 && VEGA_FRONT_CAMERA_TIMING.focusSeconds <= 0.4);
  assert.ok(VEGA_FRONT_CAMERA_TIMING.installSeconds >= 0.25 && VEGA_FRONT_CAMERA_TIMING.installSeconds <= 0.5);
  assert.ok(VEGA_FRONT_CAMERA_TIMING.restoreSeconds >= 0.2 && VEGA_FRONT_CAMERA_TIMING.restoreSeconds <= 0.35);
  assert.equal(VEGA_FRONT_CAMERA_TIMING.restoreSeconds, 0.26);
  assert.ok(VEGA_FRONT_CAMERA_TIMING.startOffset[2] > 0.05, 'camera approaches from slightly forward/above');
  assert.ok(VEGA_FRONT_CAMERA_SLOT[1] < 0.461, 'front camera slot sits below the shell lip');

  const { frame, internals, camera, controls } = createHarness('hexa');
  await internals.mountRequired();
  advance(frame, internals, 2.2);
  const firstCamera = internals.getFrontCameraRoot();
  assert.ok(firstCamera);
  const savedPosition = camera.position.clone();
  const savedTarget = controls.target.clone();

  // A repeated required mount is idempotent and never duplicates geometry.
  await internals.mountRequired();
  assert.equal(internals.isActive(), false, 'settled required electronics do not replay');
  advance(frame, internals, 0.2);
  assert.equal(internals.getFrontCameraRoot(), firstCamera);
  assert.equal(names(frame.root, VEGA_RGB_CAMERA_ROOT).length, 1);
  assert.deepEqual(camera.position.toArray(), savedPosition.toArray());
  assert.deepEqual(controls.target.toArray(), savedTarget.toArray());
});
