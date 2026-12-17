import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import * as THREE from 'three';

const root = fileURLToPath(new URL('../', import.meta.url));
const bundle = await build({
  stdin: {
    contents: "export { createMotorController } from './src/three/components/motorController';",
    resolveDir: root,
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  plugins: [{
    name: 'local-gltf',
    setup(build) {
      build.onResolve({ filter: /modelLoader$/ }, () => ({
        path: 'modelLoader',
        namespace: 'local',
      }));
      build.onLoad({ filter: /.*/, namespace: 'local' }, () => ({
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
const { createMotorController } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`
);

function createFrame() {
  const frame = new THREE.Group();
  frame.name = 'Vega_Root';
  for (const [layout, count] of [['Quad', 4], ['Hexa', 6]]) {
    for (let index = 1; index <= count; index += 1) {
      const mount = new THREE.Group();
      mount.name = `VegaMotorMount_${layout}_${String(index).padStart(2, '0')}`;
      frame.add(mount);
    }
  }
  return frame;
}

function createHarness() {
  const frame = createFrame();
  let currentRotorCount = 4;
  let propellerClears = 0;
  let propellerMounts = 0;
  const deps = {
    getFrame: () => frame,
    isFrameAssembled: () => true,
    isFallback: () => false,
    getCurrentFrameId: () => 'frame-aster-680',
    getCurrentRotorCount: () => currentRotorCount,
    getLoadedFrameId: () => 'frame-aster-680',
    getLoadedRotorCount: () => currentRotorCount,
    loadMotionAsset: async () => { throw new Error('Aster motion is not used by VEGA.'); },
    afterRequired: (action) => action(),
    isFlightDemoActive: () => false,
    cancelFlightDemo: () => {},
    clearPropellers: () => { propellerClears += 1; },
    mountPropellers: () => { propellerMounts += 1; },
    motorCache: new Map(),
  };
  return {
    frame,
    controller: createMotorController(deps),
    setRotorCount: (count) => { currentRotorCount = count; },
    getPropellerClears: () => propellerClears,
    getPropellerMounts: () => propellerMounts,
  };
}

test('VEGA mounts one motor and arm-end housing per active arm for quad and hexa', async () => {
  const harness = createHarness();
  const { frame, controller } = harness;

  await controller.ready;
  assert.equal(controller.getMotors().length, 0, 'no motor is mounted before selection');
  assert.equal(controller.hasSelection(), false);

  await controller.setSelected('motor-m3508');
  await controller.ready;
  assert.equal(controller.getMotors().length, 4);
  assert.deepEqual(
    controller.getMotors().map((motor) => motor.name),
    ['VegaMotor_Quad_01', 'VegaMotor_Quad_02', 'VegaMotor_Quad_03', 'VegaMotor_Quad_04'],
  );
  assert.deepEqual(
    controller.getMotors().map((motor) => motor.userData.motorId),
    Array(4).fill('motor-m3508'),
  );
  assert.equal(controller.getMotors().every((motor) => motor.userData.layout === 'quad'), true);
  assert.equal(controller.getMotors().every((motor) => motor.userData.rotorCount === 4), true);
  for (let index = 1; index <= 4; index += 1) {
    const suffix = String(index).padStart(2, '0');
    const anchor = frame.getObjectByName(`VegaMotorMount_Quad_${suffix}`);
    assert.equal(anchor.children.length, 1, `Quad mount ${suffix} has one propulsion assembly`);
    const motor = anchor.children[0];
    assert.equal(motor.name, `VegaMotor_Quad_${suffix}`);
    assert.equal(motor.userData.vegaPropulsion, true);
    const housing = motor.getObjectByName(`VegaMotorMountHousing_Quad_${suffix}`);
    assert.ok(housing, `Quad mount ${suffix} housing`);
    assert.ok(motor.getObjectByName(`SelectedMotorVisual_Quad_${suffix}`), 'selected motor visual');
    assert.ok(motor.getObjectByName(`VegaMotor_Quad_${suffix}_PropellerMount`), 'propeller axis anchor');
    assert.ok(
      motor.getObjectByName('MediumMotor_M3508_Base'),
      'M3508 uses its distinct medium motor model',
    );
    assert.equal(frame.getObjectByName(`VegaMotorMount_Hexa_${suffix}`).children.length, 0);
  }
  assert.ok(controller.duration > 0 && controller.isMotionActive());
  assert.equal(controller.isAssembled(), false);
  const first = controller.getMotors()[0];
  assert.ok(first.position.y > 0.1, 'propulsion assembly starts above its arm-end node');
  assert.equal(controller.getMotors()[0].getObjectByName('SelectedMotorVisual_Quad_01').position.y, 0.108);

  const propMountsBeforeSeat = harness.getPropellerMounts();
  controller.seek(controller.duration);
  assert.equal(controller.isAssembled(), true);
  assert.equal(controller.isMotionActive(), false);
  assert.equal(controller.getMotors().every((motor) => motor.position.y === 0), true);
  assert.ok(harness.getPropellerMounts() > propMountsBeforeSeat,
    'VEGA motor completion retries the selected propeller stage on the new anchors');

  // Rotor-count changes remount the same selected motor family onto six arms.
  harness.setRotorCount(6);
  await controller.remount();
  await controller.ready;
  assert.equal(controller.getMotors().length, 6);
  assert.deepEqual(
    controller.getMotors().map((motor) => motor.name),
    ['VegaMotor_Hexa_01', 'VegaMotor_Hexa_02', 'VegaMotor_Hexa_03',
      'VegaMotor_Hexa_04', 'VegaMotor_Hexa_05', 'VegaMotor_Hexa_06'],
  );
  for (let index = 1; index <= 6; index += 1) {
    const anchor = frame.getObjectByName(`VegaMotorMount_Hexa_${String(index).padStart(2, '0')}`);
    assert.equal(anchor.children.length, 1);
    assert.equal(anchor.children[0].children.length, 2, 'housing and motor share one assembly root');
    assert.equal(anchor.children[0].userData.motorId, 'motor-m3508');
  }
  for (let index = 1; index <= 4; index += 1) {
    assert.equal(
      frame.getObjectByName(`VegaMotorMount_Quad_${String(index).padStart(2, '0')}`).children.length,
      0,
      'inactive Quad mounts keep no motor or housing',
    );
  }

  controller.clear();
  assert.equal(controller.getMotors().length, 0);
  for (let index = 1; index <= 6; index += 1) {
    assert.equal(
      frame.getObjectByName(`VegaMotorMount_Hexa_${String(index).padStart(2, '0')}`).children.length,
      0,
    );
  }
  assert.ok(harness.getPropellerClears() > 0, 'motor swaps clear propellers before removal');
});

test('VEGA motor switching replaces every active propulsion assembly and settles on the latest choice', async () => {
  const harness = createHarness();
  const { frame, controller } = harness;
  await controller.setSelected('motor-m3508');
  await controller.ready;
  const oldMotor = controller.getMotors()[0];
  const oldHousing = oldMotor.getObjectByName('VegaMotorMountHousing_Quad_01');

  await controller.setSelected('motor-m4012');
  await controller.ready;
  assert.ok(oldMotor.parent === null, 'switched-off motor is removed from the arm node');
  assert.ok(oldHousing.parent === oldMotor, 'housing stays owned by its removed assembly');
  assert.ok(
    frame.getObjectByName('VegaMotorMountHousing_Quad_01') !== oldHousing,
    'switched-off housing is removed cleanly',
  );
  assert.equal(controller.getMotors().length, 4);
  assert.equal(controller.getMotors().every((motor) => motor.userData.motorId === 'motor-m4012'), true);
  assert.ok(controller.getMotors()[0].getObjectByName('MediumMotor_M4012_Base'));
  for (let index = 1; index <= 4; index += 1) {
    assert.equal(
      frame.getObjectByName(`VegaMotorMount_Quad_${String(index).padStart(2, '0')}`).children.length,
      1,
      'no duplicate propulsion assemblies after switching',
    );
  }

  // Rapid selections resolve in order and only the newest motor remains.
  const pending = [
    controller.setSelected('motor-m3508'),
    controller.setSelected('motor-m4012'),
    controller.setSelected('motor-m5010'),
  ];
  await Promise.all(pending);
  await controller.ready;
  assert.equal(controller.getMotors().length, 4);
  assert.equal(controller.getMotors().every((motor) => motor.userData.motorId === 'motor-m5010'), true);
  assert.ok(controller.getMotors()[0].getObjectByName('MediumMotor_M5010_Base'));
  assert.equal(controller.getSelectedId(), 'motor-m5010');
  for (let index = 1; index <= 4; index += 1) {
    const anchor = frame.getObjectByName(`VegaMotorMount_Quad_${String(index).padStart(2, '0')}`);
    assert.equal(anchor.children.length, 1);
    assert.equal(anchor.children[0].userData.motorId, 'motor-m5010');
  }

  await controller.setSelected(undefined);
  assert.equal(controller.getMotors().length, 0);
  for (let index = 1; index <= 4; index += 1) {
    assert.equal(
      frame.getObjectByName(`VegaMotorMount_Quad_${String(index).padStart(2, '0')}`).children.length,
      0,
    );
  }
});
