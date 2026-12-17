import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const root = fileURLToPath(new URL('../', import.meta.url));

// Bundle the controller with a filesystem GLTF loader so node tests exercise
// the real exported VEGA propeller GLBs without a browser.
const bundle = await build({
  stdin: {
    contents: "export { createPropellerController } from './src/three/components/propellerController';",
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
const { createPropellerController } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`
);

const gltfLoader = new GLTFLoader();
async function loadMotorTemplate(filename) {
  const buffer = await readFile(new URL(`../public/models/motors/medium/${filename}`, import.meta.url));
  return await new Promise((resolve, reject) => gltfLoader.parse(
    buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength),
    '', resolve, reject,
  ));
}

const MOTOR_SPECS = {
  'motor-m3508': { file: 'm3508_580kv.glb', anchorY: 0.031 },
  'motor-m4012': { file: 'm4012_400kv.glb', anchorY: 0.039 },
  'motor-m5010': { file: 'm5010_320kv.glb', anchorY: 0.051 },
};
const motorTemplates = {};
for (const [id, spec] of Object.entries(MOTOR_SPECS)) {
  motorTemplates[id] = { scene: (await loadMotorTemplate(spec.file)).scene, anchorY: spec.anchorY };
}

function makeRuntimeMotors(layout, rotorCount, motorId) {
  const cap = layout === 'quad' ? 'Quad' : 'Hexa';
  const motors = [];
  for (let index = 1; index <= rotorCount; index += 1) {
    const suffix = String(index).padStart(2, '0');
    const template = motorTemplates[motorId].scene;
    const rootGroup = new THREE.Group();
    rootGroup.name = `VegaMotor_${cap}_${suffix}`;
    rootGroup.userData.vegaPropulsion = true;
    rootGroup.userData.motorId = motorId;
    const visual = template.clone(true);
    visual.name = `SelectedMotorVisual_${cap}_${suffix}`;
    visual.position.y = 0.108;
    // Locate the model-specific mounting anchor structurally and alias it to
    // the runtime name exactly as motorController does.
    let propellerMount;
    visual.traverse((part) => {
      if (!propellerMount && part.name.endsWith('_PropellerMount')) propellerMount = part;
    });
    if (!propellerMount) throw new Error('Motor template missing PropellerMount anchor.');
    propellerMount.name = `VegaMotor_${cap}_${suffix}_PropellerMount`;
    rootGroup.add(visual);
    motors.push(rootGroup);
  }
  return motors;
}

function makeHarness() {
  let frame = new THREE.Group();
  frame.name = 'Vega_Root';
  let frameId = 'frame-aster-680';
  let rotorCount = 4;
  let layout = 'quad';
  let motorId = 'motor-m4012';
  let motorAssembled = true;
  let motors = makeRuntimeMotors(layout, rotorCount, motorId);
  let loadedFrameId = frameId;
  let loadedRotorCount = rotorCount;

  const deps = {
    getFrame: () => frame,
    isFrameAssembled: () => true,
    isMotorAssembled: () => motorAssembled,
    getMotors: () => motors,
    isFallback: () => false,
    getCurrentFrameId: () => frameId,
    getCurrentRotorCount: () => rotorCount,
    getLoadedFrameId: () => loadedFrameId,
    getLoadedRotorCount: () => loadedRotorCount,
    loadMotionAsset: async () => { throw new Error('VEGA propellers use procedural seating.'); },
    afterRequired: (action) => action(),
    isFlightDemoActive: () => false,
    cancelFlightDemo: () => {},
    propellerCache: new Map(),
  };
  const controller = createPropellerController(deps);
  return {
    controller,
    get frame() { return frame; },
    get motors() { return motors; },
    setMotorAssembled(value) { motorAssembled = value; },
    setMotorId(nextMotorId) {
      motorId = nextMotorId;
      motors = makeRuntimeMotors(layout, rotorCount, motorId);
    },
    setVega(layoutName, count, nextMotorId = motorId) {
      frameId = 'frame-aster-680';
      layout = layoutName;
      rotorCount = count;
      loadedFrameId = frameId;
      loadedRotorCount = rotorCount;
      if (nextMotorId !== motorId) motorId = nextMotorId;
      motors = makeRuntimeMotors(layout, rotorCount, motorId);
    },
    setAster() {
      frameId = 'frame-aster-450';
      rotorCount = 4;
      loadedFrameId = frameId;
      loadedRotorCount = rotorCount;
      motors = [];
    },
  };
}

function anchorFor(motor, layout, index) {
  const cap = layout === 'quad' ? 'Quad' : 'Hexa';
  return motor.getObjectByName(`VegaMotor_${cap}_${String(index).padStart(2, '0')}_PropellerMount`);
}

test('VEGA propeller controller installs 4 Quad and 6 Hexa propellers on motor-specific anchors', async () => {
  const harness = makeHarness();
  const { controller } = harness;

  // No propellers before a selection.
  await controller.ready;
  assert.equal(controller.getPropellers().length, 0);

  // Not installed while the selected motor is still animating in.
  harness.setMotorAssembled(false);
  await controller.setSelected('propeller-vega-v280');
  await controller.ready;
  assert.equal(controller.getPropellers().length, 0);

  harness.setMotorAssembled(true);
  await controller.mountSelected();
  await controller.ready;
  const quadProps = controller.getPropellers();
  assert.equal(quadProps.length, 4);
  assert.deepEqual(quadProps.map((prop) => prop.name), [
    'VegaPropeller_Quad_01', 'VegaPropeller_Quad_02',
    'VegaPropeller_Quad_03', 'VegaPropeller_Quad_04',
  ]);
  assert.deepEqual(quadProps.map((prop) => prop.userData.handedness),
    ['cw', 'ccw', 'cw', 'ccw']);
  assert.deepEqual(quadProps.map((prop) => prop.userData.bladeCount), [2, 2, 2, 2]);
  assert.equal(quadProps.every((prop) => prop.userData.propellerId === 'propeller-vega-v280'), true);
  assert.equal(quadProps.every((prop) => prop.userData.motorId === 'motor-m4012'), true);
  assert.ok(controller.duration > 0 && controller.isMotionActive());
  assert.ok(quadProps[0].position.y > 0.05, 'propeller starts above its seated position');

  for (let index = 1; index <= 4; index += 1) {
    const suffix = String(index).padStart(2, '0');
    const anchor = anchorFor(harness.motors[index - 1], 'quad', index);
    assert.equal(anchor.children.length, 1, `Quad motor ${suffix} owns exactly one propeller`);
    const prop = anchor.children[0];
    assert.equal(prop, quadProps[index - 1]);
    const visualName = `VegaPropellerVisual_Quad_${suffix}`;
    const visual = prop.getObjectByName(visualName);
    assert.ok(visual, `Quad ${suffix} visual`);
    const expectedRoot = quadProps[index - 1].userData.handedness === 'cw'
      ? 'VegaProp_V280_CW' : 'VegaProp_V280_CCW';
    assert.ok(prop.getObjectByName(expectedRoot), `Quad ${suffix} resolves ${expectedRoot}`);
    assert.equal(prop.userData.hubVariant, 'M4012', 'wheel hub follows the installed motor');
    for (const motorHub of ['M3508', 'M4012', 'M5010']) {
      const hub = prop.getObjectByName(`${expectedRoot}_Hub_${motorHub}`);
      assert.ok(hub, `editable motor-adapted hub ${motorHub}`);
      assert.equal(hub.visible, motorHub === 'M4012',
        `only the ${motorHub} hub variant is visible for M4012`);
    }
    assert.ok(prop.getObjectByName(`${expectedRoot}_RetainingCap`), 'integrated retaining cap');
    assert.ok(prop.getObjectByName(`${expectedRoot}_PropellerMount`), 'mounting anchor preserved');
    let caps = 0;
    prop.traverse((part) => { if (/RetainingCap/.test(part.name)) caps += 1; });
    assert.equal(caps, 1, 'no duplicated retaining hardware');
    assert.equal(prop.getObjectByName('SmallQuad_PropNut_01'), undefined);
  }
  controller.seek(controller.duration);
  assert.equal(controller.isMotionActive(), false);
  assert.equal(controller.getPropellers().every((prop) => prop.position.y === 0), true);
  for (let index = 1; index <= 4; index += 1) {
    const prop = controller.getPropellers()[index - 1];
    prop.updateWorldMatrix(true, true);
    const anchor = anchorFor(harness.motors[index - 1], 'quad', index);
    anchor.updateWorldMatrix(true, true);
    const propWorld = prop.getWorldPosition(new THREE.Vector3());
    const anchorWorld = anchor.getWorldPosition(new THREE.Vector3());
    assert.ok(propWorld.distanceTo(anchorWorld) < 1e-9,
      `Quad motor ${index}: propeller seated at its motor-specific anchor`);
    assert.ok(Math.abs(propWorld.y - (0.108 + MOTOR_SPECS['motor-m4012'].anchorY)) < 1e-6);
  }

  // Motor-specific anchor heights are read from the actual motor models, not
  // from one shared hardcoded propeller height.
  const expectedHeights = {};
  for (const motorId of Object.keys(MOTOR_SPECS)) {
    harness.setMotorId(motorId);
    await controller.mountSelected();
    await controller.ready;
    controller.seek(controller.duration);
    const prop = controller.getPropellers()[0];
    prop.updateWorldMatrix(true, true);
    const anchor = anchorFor(harness.motors[0], 'quad', 1);
    anchor.updateWorldMatrix(true, true);
    const gap = prop.getWorldPosition(new THREE.Vector3()).distanceTo(
      anchor.getWorldPosition(new THREE.Vector3()),
    );
    assert.ok(gap < 1e-9, `${motorId}: propeller seated on motor anchor`);
    expectedHeights[motorId] = prop.getWorldPosition(new THREE.Vector3()).y;
    assert.ok(Math.abs(expectedHeights[motorId]
      - (0.108 + MOTOR_SPECS[motorId].anchorY)) < 1e-6, `${motorId} anchor height`);
    const hubSuffix = motorId === 'motor-m3508' ? 'M3508'
      : motorId === 'motor-m5010' ? 'M5010' : 'M4012';
    assert.equal(prop.userData.hubVariant, hubSuffix, `${motorId} selects matching hub`);
    assert.equal(prop.getObjectByName(`VegaProp_V280_CW_Hub_${hubSuffix}`).visible, true);
    assert.equal(prop.getObjectByName('VegaProp_V280_CW_Hub_M4012').visible, hubSuffix === 'M4012');
  }
  assert.ok(expectedHeights['motor-m3508'] < expectedHeights['motor-m4012']
    && expectedHeights['motor-m4012'] < expectedHeights['motor-m5010']);

  // Hexa: six propellers, alternating handedness, old Quad instances removed.
  const oldQuadProp = controller.getPropellers()[0];
  harness.setVega('hexa', 6, 'motor-m5010');
  await controller.mountSelected();
  await controller.ready;
  const hexaProps = controller.getPropellers();
  assert.equal(hexaProps.length, 6);
  assert.equal(oldQuadProp.parent, null, 'obsolete Quad propeller removed');
  assert.deepEqual(hexaProps.map((prop) => prop.name), [
    'VegaPropeller_Hexa_01', 'VegaPropeller_Hexa_02', 'VegaPropeller_Hexa_03',
    'VegaPropeller_Hexa_04', 'VegaPropeller_Hexa_05', 'VegaPropeller_Hexa_06',
  ]);
  assert.deepEqual(hexaProps.map((prop) => prop.userData.handedness),
    ['cw', 'ccw', 'cw', 'ccw', 'cw', 'ccw']);
  assert.equal(hexaProps.every((prop) => prop.userData.propellerId === 'propeller-vega-v280'), true,
    'propeller selection survives Quad -> Hexa remount');
  for (let index = 1; index <= 6; index += 1) {
    const anchor = anchorFor(harness.motors[index - 1], 'hexa', index);
    assert.equal(anchor.children.length, 1);
    assert.equal(anchor.children[0], hexaProps[index - 1]);
  }
  controller.seek(controller.duration);
  assert.ok(Math.abs(hexaProps[0].getWorldPosition(new THREE.Vector3()).y
    - (0.108 + MOTOR_SPECS['motor-m5010'].anchorY)) < 1e-6);
  assert.equal(hexaProps[0].userData.hubVariant, 'M5010');
  assert.equal(hexaProps[0].getObjectByName('VegaProp_V280_CW_Hub_M5010').visible, true);
  assert.equal(hexaProps[0].getObjectByName('VegaProp_V280_CW_Hub_M4012').visible, false);
  assert.ok(controller.duration > 0.28, 'Hexa staggered animation is longer than Quad base duration');
});

test('VEGA propeller replacement removes old instances and rapid switching settles on the latest choice', async () => {
  const harness = makeHarness();
  const { controller } = harness;
  await controller.setSelected('propeller-vega-v280');
  await controller.ready;
  controller.seek(controller.duration);
  const oldProps = [...controller.getPropellers()];
  const oldAnchorChildren = harness.motors.map((_, i) => anchorFor(harness.motors[i], 'quad', i + 1).children[0]);

  await controller.setSelected('propeller-vega-v240');
  await controller.ready;
  controller.seek(controller.duration);
  assert.equal(controller.getSelectedId(), 'propeller-vega-v240');
  assert.equal(controller.getPropellers().length, 4);
  for (const old of oldProps) assert.equal(old.parent, null, 'old propeller removed');
  assert.equal(controller.getPropellers().every((prop) => prop.userData.propellerId === 'propeller-vega-v240'), true);
  for (let index = 1; index <= 4; index += 1) {
    const anchor = anchorFor(harness.motors[index - 1], 'quad', index);
    assert.equal(anchor.children.length, 1, 'one propeller per anchor, no duplicates');
    assert.notEqual(anchor.children[0], oldAnchorChildren[index - 1]);
    const rootName = index % 2 === 1 ? 'VegaProp_V240_CW' : 'VegaProp_V240_CCW';
    assert.ok(anchor.children[0].getObjectByName(rootName), 'replacement uses new variant asset');
  }

  // Rapid selections: every call clears synchronously; the latest wins.
  const pending = [
    controller.setSelected('propeller-vega-v300'),
    controller.setSelected('propeller-vega-v240'),
    controller.setSelected('propeller-vega-v280'),
  ];
  await Promise.all(pending);
  await controller.ready;
  assert.equal(controller.getSelectedId(), 'propeller-vega-v280');
  assert.equal(controller.getPropellers().length, 4);
  assert.equal(
    controller.getPropellers().every((prop) => prop.userData.propellerId === 'propeller-vega-v280'),
    true,
  );
  for (let index = 1; index <= 4; index += 1) {
    const anchor = anchorFor(harness.motors[index - 1], 'quad', index);
    assert.equal(anchor.children.length, 1);
    assert.equal(anchor.children[0].userData.propellerId, 'propeller-vega-v280');
  }
  // The removed three-blade VEGA option cannot produce stale geometry.
  await controller.setSelected('propeller-vega-v280-tri');
  await controller.ready;
  assert.equal(controller.getPropellers().length, 0,
    'removed three-blade option resolves no runtime propellers');
  for (let index = 1; index <= 4; index += 1) {
    assert.equal(anchorFor(harness.motors[index - 1], 'quad', index).children.length, 0);
  }

  // Clearing removes every stale descendant from every anchor.
  controller.clear();
  assert.equal(controller.getPropellers().length, 0);
  for (let index = 1; index <= 4; index += 1) {
    assert.equal(anchorFor(harness.motors[index - 1], 'quad', index).children.length, 0);
  }
});

test('VEGA propeller controller rejects wrong frame families and bad rotor counts without stale props', async () => {
  const harness = makeHarness();
  const { controller } = harness;
  await controller.setSelected('propeller-vega-v300');
  await controller.ready;
  controller.seek(controller.duration);
  const old = controller.getPropellers()[0];
  assert.equal(controller.getPropellers().length, 4);

  // VEGA propeller must not remain mounted when switching to Aster 450.
  harness.setAster();
  await controller.mountSelected();
  await controller.ready;
  assert.equal(controller.getPropellers().length, 0);
  assert.equal(old.parent, null, 'VEGA geometry is removed on Aster frame switch');

  // Aster propeller must not mount on VEGA.
  harness.setVega('quad', 4, 'motor-m3508');
  await controller.setSelected('propeller-p9045');
  await controller.ready;
  assert.equal(controller.getPropellers().length, 0, 'Aster propeller rejected on VEGA');

  // Unknown/unsupported rotor count is rejected.
  harness.setVega('quad', 8, 'motor-m3508');
  await controller.setSelected('propeller-vega-v240');
  await controller.ready;
  assert.equal(controller.getPropellers().length, 0, 'unsupported VEGA rotor count rejected');

  // Returning to a valid VEGA layout mounts cleanly again.
  harness.setVega('hexa', 6, 'motor-m3508');
  await controller.setSelected('propeller-vega-v240');
  await controller.ready;
  assert.equal(controller.getPropellers().length, 6);
  assert.equal(controller.getPropellers().every((prop) => prop.userData.propellerId === 'propeller-vega-v240'), true);
});
