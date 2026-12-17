import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const bundle = await build({
  stdin: {
    contents: [
      "export { createGhostComponentController } from './src/three/workshop/ghostComponentController';",
      "export { getGhostPlan } from './src/ui/contextualCatalogue';",
      "export { VEGA_INTERNAL_SLOTS } from './src/three/vegaInternalModels';",
      "export { frames } from './src/data/frames';",
      "export { motors } from './src/data/motors';",
      "export { propellers } from './src/data/propellers';",
      "export { escs } from './src/data/escs';",
      "export { electronics } from './src/data/electronics';",
      "export { Scene, Group, PerspectiveCamera, Vector3, Box3 } from 'three';",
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
          export async function loadGltfAsset() {
            throw new Error('Ghost fallback path is used in this unit test.');
          }
          export async function loadDroneModel() {
            throw new Error('Ghost fallback path is used in this unit test.');
          }
        `,
        loader: 'js',
        resolveDir: root,
      }));
    },
  }],
});
const api = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`
);
const {
  createGhostComponentController, getGhostPlan, VEGA_INTERNAL_SLOTS,
  frames, motors, propellers, escs, electronics,
  Scene, Group, PerspectiveCamera, Vector3,
} = api;

function makeSceneFrame() {
  const scene = new Scene();
  const frameRoot = new Group();
  frameRoot.name = 'Vega_Root';
  // Match the runtime scene's ground/centering offset so world-space slot
  // positions are non-trivial.
  frameRoot.position.set(0.0, 0.51, 0.0);
  const internalRoot = new Group();
  internalRoot.name = 'VegaInternalElectronics';
  frameRoot.add(internalRoot);
  scene.add(frameRoot);
  scene.updateMatrixWorld(true);
  return { scene, frameRoot, internalRoot };
}

function makeConfiguration(overrides = {}) {
  const frame = frames.find((item) => item.id === 'frame-aster-680');
  const motor = motors.find((item) => item.id === 'motor-m3508');
  const propeller = propellers.find((item) => item.id === 'propeller-vega-v280');
  return {
    mission: 'custom',
    frame,
    rotorCount: 4,
    motor,
    propeller,
    esc: undefined,
    battery: undefined,
    electronics: electronics.filter((item) => item.required),
    payloadKg: 0,
    ...overrides,
  };
}

function makeController(configuration, scene) {
  const renderer = {
    domElement: {
      style: {},
      addEventListener() {},
      removeEventListener() {},
      getBoundingClientRect() {
        return { left: 0, top: 0, width: 1200, height: 800 };
      },
    },
  };
  const camera = new PerspectiveCamera(45, 1.5, 0.03, 100);
  const controller = createGhostComponentController({
    scene,
    camera,
    renderer,
    groundY: -0.51,
    getConfiguration: () => configuration,
    isMissionSelected: () => true,
    getFrame: () => scene.getObjectByName('Vega_Root'),
    onSelectComponent: () => {},
  });
  return { controller, renderer };
}

function markerNames(controller) {
  const markerRoot = controller.group.getObjectByName('GhostMarkers');
  return markerRoot.children.map((child) => child.name);
}

function entryNames(controller) {
  return controller.group.children
    .filter((child) => child.name.startsWith('Ghost_'))
    .map((child) => child.name);
}

test('VEGA ESC ghost icon uses the internal electronics bay ESC slot', () => {
  const { scene, frameRoot } = makeSceneFrame();
  const configuration = makeConfiguration();
  const plan = getGhostPlan(configuration, true);
  assert.ok(plan.some((item) => item.componentId === 'esc' && item.state === 'available'));
  const { controller } = makeController(configuration, scene);
  controller.setEnabled(true);
  const escEntry = controller.group.getObjectByName('Ghost_esc');
  const escMarker = controller.group.getObjectByName('GhostMarker_esc');
  assert.ok(escEntry, 'ESC ghost entry exists');
  assert.ok(escMarker, 'ESC ghost marker exists');
  const expected = new Vector3(...VEGA_INTERNAL_SLOTS.esc.slot).applyMatrix4(frameRoot.matrixWorld);
  assert.ok(escEntry.position.distanceTo(expected) < 1e-6,
    'ESC ghost sits in the internal bay ESC slot, not under the chassis');
  assert.ok(escMarker.position.distanceTo(expected.clone().add(new Vector3(0, 0.030, 0))) < 1e-6,
    'ESC marker sits just above the internal ESC slot');
  assert.equal(escEntry.rotation.y, 0, 'VEGA internal ESC ghost is not quarter-turned');
  assert.ok(escEntry.children.length > 3, 'VEGA internal ESC ghost silhouette is built');
  assert.equal(escMarker.visible, true);
  controller.dispose();
});

test('VEGA battery ghost icon uses the internal electronics bay battery slot', () => {
  const { scene, frameRoot } = makeSceneFrame();
  const configuration = makeConfiguration({
    esc: escs.find((item) => item.id === 'esc-v70'),
  });
  const plan = getGhostPlan(configuration, true);
  assert.ok(plan.some((item) => item.componentId === 'battery' && item.state === 'available'));
  const { controller } = makeController(configuration, scene);
  controller.setEnabled(true);
  const batteryEntry = controller.group.getObjectByName('Ghost_battery');
  const batteryMarker = controller.group.getObjectByName('GhostMarker_battery');
  assert.ok(batteryEntry, 'battery ghost entry exists');
  assert.ok(batteryMarker, 'battery ghost marker exists');
  const expected = new Vector3(...VEGA_INTERNAL_SLOTS.battery.slot)
    .applyMatrix4(frameRoot.matrixWorld);
  assert.ok(batteryEntry.position.distanceTo(expected) < 1e-6,
    'battery ghost sits in the internal bay battery slot, not on the top shell');
  assert.ok(batteryMarker.position.distanceTo(
    expected.clone().add(new Vector3(0, 0.045, 0)),
  ) < 1e-6, 'battery marker sits just above the internal battery slot');
  assert.ok(batteryEntry.children.length > 3, 'VEGA internal battery ghost silhouette is built');
  assert.equal(controller.group.getObjectByName('GhostMarker_esc'), undefined,
    'ESC is already installed, so only the battery ghost/marker remains');
  controller.dispose();
});

test('VEGA hides LiDAR and thermal camera ghost icons while keeping catalog/ghost plan entries', () => {
  const { scene } = makeSceneFrame();
  const configuration = makeConfiguration({
    esc: escs.find((item) => item.id === 'esc-v70'),
  });
  const plan = getGhostPlan(configuration, true);
  assert.ok(plan.some((item) => item.componentId === 'electronics-lidar'),
    'LiDAR still participates in the optional-electronics plan');
  assert.ok(plan.some((item) => item.componentId === 'electronics-thermal-camera'),
    'thermal camera still participates in the optional-electronics plan');
  const { controller } = makeController(configuration, scene);
  controller.setEnabled(true);
  const markers = markerNames(controller);
  const entries = entryNames(controller);
  assert.equal(markers.includes('GhostMarker_electronics-lidar'), false);
  assert.equal(markers.includes('GhostMarker_electronics-thermal-camera'), false);
  assert.equal(entries.includes('Ghost_electronics-lidar'), false);
  assert.equal(entries.includes('Ghost_electronics-thermal-camera'), false);
  // Battery ghost still renders in its new internal slot.
  assert.ok(markers.includes('GhostMarker_battery'));
  controller.dispose();
});
