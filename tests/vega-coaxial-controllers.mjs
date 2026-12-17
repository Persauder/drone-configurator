import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const bundle = await build({
  stdin: {
    contents: [
      "export { createMotorController } from './src/three/components/motorController';",
      "export { createPropellerController } from './src/three/components/propellerController';",
      "export { createVegaFrameController } from './src/three/scene/vegaFrameController';",
    ].join('\n'),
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
const { createMotorController, createPropellerController, createVegaFrameController } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`
);

function isEffectivelyVisible(object, root) {
  let current = object;
  while (current) {
    if (!current.visible) return false;
    if (current === root) return true;
    current = current.parent;
  }
  return false;
}

const housingTop = 0.108;
const COAXIAL_MOTOR_ID = 'motor-vega-coaxial-reinforced';
const SEATS = {
  [COAXIAL_MOTOR_ID]: { variant: 'M5010', bottom: -0.077, top: 0.0595 },
};

function createFrame() {
  const frame = new THREE.Group();
  frame.name = 'Vega_Root';
  for (const [layout, count] of [['Quad', 4], ['Hexa', 6]]) {
    for (let index = 1; index <= count; index += 1) {
      const suffix = String(index).padStart(2, '0');
      const mount = new THREE.Group();
      mount.name = `VegaMotorMount_${layout}_${suffix}`;
      const plate = new THREE.Mesh(
        new THREE.BoxGeometry(0.1, 0.01, 0.1),
        new THREE.MeshBasicMaterial(),
      );
      plate.name = 'VegaMotorMount_Template_Mesh';
      mount.add(plate);
      frame.add(mount);
      const unit = new THREE.Group();
      unit.name = `VegaRotorUnit_${layout}_${suffix}`;
      const stabilizer = new THREE.Group();
      stabilizer.name = `VegaStabilizer_${layout}_${suffix}`;
      const stabilizerFoot = new THREE.Group();
      stabilizerFoot.name = `VegaStabilizer_${layout}_${suffix}_Foot`;
      stabilizer.add(stabilizerFoot);
      unit.add(stabilizer);
      frame.add(unit);
    }
  }
  const skidL = new THREE.Group();
  skidL.name = 'VegaLanding_Skid_L';
  const skidR = new THREE.Group();
  skidR.name = 'VegaLanding_Skid_R';
  frame.add(skidL, skidR);
  return frame;
}

function createMotorHarness(customFrame) {
  const frame = customFrame ?? createFrame();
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

function stabilizerStates(frame) {
  const states = {};
  frame.traverse((part) => {
    if (/^VegaStabilizer_(?:Quad|Hexa)_\d{2}$/.test(part.name)) {
      states[part.name] = isEffectivelyVisible(part, frame);
    }
  });
  return states;
}

function mountPlateStates(frame) {
  const states = {};
  frame.traverse((part) => {
    if (!/^VegaMotorMount_(?:Quad|Hexa)_\d{2}$/.test(part.name)) return;
    const plates = part.children.filter((child) => child.isMesh);
    if (plates.length === 0) return;
    states[part.name] = plates.every((plate) => isEffectivelyVisible(plate, frame));
  });
  return states;
}

function motorRootsOnMount(mount) {
  return mount.children.filter((child) => child.name.startsWith('VegaMotor_'));
}

test('VEGA standard motors keep one standard motor visual and visible additional stands per arm', async () => {
  const harness = createMotorHarness();
  const { frame, controller } = harness;
  await controller.setSelected('motor-m4012');
  await controller.ready;
  assert.equal(controller.getMotors().length, 4);
  for (let index = 1; index <= 4; index += 1) {
    const suffix = String(index).padStart(2, '0');
    const mount = frame.getObjectByName(`VegaMotorMount_Quad_${suffix}`);
    const roots = motorRootsOnMount(mount);
    assert.equal(roots.length, 1, 'one standard motor root per arm');
    const root = roots[0];
    assert.equal(root.name, `VegaMotor_Quad_${suffix}`);
    assert.equal(root.children.length, 2, 'housing + single standard motor visual');
    assert.ok(root.getObjectByName(`VegaMotorMountHousing_Quad_${suffix}`),
      'standard arm-end housing preserved');
    const standardVisual = root.getObjectByName(`SelectedMotorVisual_Quad_${suffix}`);
    assert.equal(standardVisual.position.y, housingTop,
      'standard motor keeps its existing seat height');
    assert.equal(root.userData.motorCount, undefined);
    assert.ok(root.getObjectByName('MediumMotor_M4012_Base'));
    assert.ok(root.getObjectByName(`VegaMotor_Quad_${suffix}_PropellerMount`));
    assert.equal(root.getObjectByName(`VegaMotor_Quad_${suffix}_TopPropellerMount`), undefined);
    assert.equal(root.getObjectByName(`VegaMotor_Quad_${suffix}_BottomPropellerMount`), undefined);
  }
  assert.equal(Object.values(mountPlateStates(frame)).every(Boolean), true,
    'standard motor mode keeps the standard arm-end mounting plates visible');
  assert.equal(Object.values(stabilizerStates(frame)).every(Boolean), true,
    'standard motor mode keeps all additional stabilizer stands visible');
  assert.equal(frame.getObjectByName('VegaLanding_Skid_L').visible, true);
  assert.equal(frame.getObjectByName('VegaLanding_Skid_R').visible, true);
  controller.seek(controller.duration);
  assert.equal(controller.isAssembled(), true);
});

test('VEGA coaxial motor controller mounts one compact integrated module per arm with top/bottom mounts and hides stands', async () => {
  const harness = createMotorHarness();
  const { frame, controller } = harness;
  await controller.setSelected(COAXIAL_MOTOR_ID);
  await controller.ready;
  const arms = controller.getMotors();
  assert.equal(arms.length, 4, 'Quad coaxial has 4 motor blocks, not 8');
  assert.equal(arms.every((arm) => arm.userData.motorCount === 1), true);
  assert.equal(arms.every((arm) => arm.userData.motorBlockCount === 1), true);
  assert.equal(arms.every((arm) => arm.userData.representedRotorCount === 2), true);
  assert.equal(arms.every((arm) => arm.userData.propellerCount === 2), true);
  assert.equal(arms.every((arm) => arm.userData.coaxialModule === true), true);
  assert.equal(arms.every((arm) => arm.userData.propulsionArchitecture === 'coaxial'), true);
  assert.equal(arms.every((arm) => arm.userData.rotorCount === 4), true,
    'arm/layout count remains 4');

  for (let index = 1; index <= 4; index += 1) {
    const suffix = String(index).padStart(2, '0');
    const mount = frame.getObjectByName(`VegaMotorMount_Quad_${suffix}`);
    const roots = motorRootsOnMount(mount);
    assert.equal(roots.length, 1, 'one motor block per arm');
    const root = roots[0];
    assert.equal(root.name, `VegaMotor_Quad_${suffix}`);
    assert.equal(root.children.length, 1,
      'only one integrated coaxial module visual; no standard arm-end adapter housing');
    assert.equal(root.getObjectByName(`VegaMotorMountHousing_Quad_${suffix}`), undefined,
      'standard arm-end adapter housing not used by coaxial pod');
    assert.equal(root.getObjectByName(`VegaArmEndHousing_Quad_${suffix}`), undefined);
    const visual = root.getObjectByName(`SelectedMotorVisual_Quad_${suffix}`);
    assert.ok(visual);
    assert.equal(visual.userData.role, 'coaxial-module');
    assert.equal(visual.position.y, 0, 'coaxial housing is centered on the arm end');
    assert.ok(root.getObjectByName('VegaCoaxialMotor_Reinforced_Housing'), 'single reinforced module housing');
    assert.ok(root.getObjectByName('VegaCoaxialMotor_Reinforced_CoolingFinsLower'));
    assert.ok(root.getObjectByName('VegaCoaxialMotor_Reinforced_CoolingFinsUpper'));
    assert.ok(root.getObjectByName('VegaCoaxialMotor_Reinforced_CopperAccent'));
    assert.ok(root.getObjectByName('VegaCoaxialMotor_Reinforced_ArmClamp'));
    assert.ok(root.getObjectByName('VegaCoaxialMotor_Reinforced_ArmClampBand'));
    assert.equal(root.getObjectByName('MediumMotor_M4012_Base'), undefined,
      'no separate standard motors are instantiated');
    assert.equal(root.getObjectByName(`VegaCoaxialMast_Quad_${suffix}`), undefined,
      'no long exposed mast or shaft');
    assert.equal(root.getObjectByName(`VegaCoaxialUpperMotor_Quad_${suffix}`), undefined,
      'no separate upper motor assembly');

    const topAnchor = root.getObjectByName(`VegaMotor_Quad_${suffix}_TopPropellerMount`);
    const bottomAnchor = root.getObjectByName(`VegaMotor_Quad_${suffix}_BottomPropellerMount`);
    assert.ok(topAnchor, 'visual top propeller mounting point');
    assert.ok(bottomAnchor, 'visual bottom propeller mounting point');
    const topLocal = topAnchor.getWorldPosition(new THREE.Vector3());
    const bottomLocal = bottomAnchor.getWorldPosition(new THREE.Vector3());
    const rootWorld = root.getWorldPosition(new THREE.Vector3());
    assert.ok(Math.abs(topLocal.x - bottomLocal.x) < 1e-9
      && Math.abs(topLocal.z - bottomLocal.z) < 1e-9,
    'top and bottom mounts share one vertical axis');
    assert.ok(Math.abs((topLocal.y - rootWorld.y) - SEATS[COAXIAL_MOTOR_ID].top) < 1e-6);
    assert.ok(Math.abs((bottomLocal.y - rootWorld.y) - SEATS[COAXIAL_MOTOR_ID].bottom) < 1e-6);
    assert.ok(topLocal.y > rootWorld.y, 'upper propeller mounts above the arm centerline');
    assert.ok(bottomLocal.y < rootWorld.y, 'lower propeller mounts below the arm centerline');
    assert.ok(topLocal.y > bottomLocal.y);

    const housing = root.getObjectByName('VegaCoaxialMotor_Reinforced_Housing');
    const housingBox = new THREE.Box3().setFromObject(housing);
    assert.ok(housingBox.min.y - rootWorld.y < -0.045,
      'housing extends below the horizontal arm centerline');
    assert.ok(housingBox.max.y - rootWorld.y > 0.045,
      'housing extends above the horizontal arm centerline');
  }

  assert.equal(Object.values(mountPlateStates(frame)).every((visible) => visible === false), true,
    'standard arm-end mounting plates hidden for coaxial pod');
  assert.equal(Object.values(stabilizerStates(frame)).every((visible) => visible === false), true,
    'additional stabilization stands hidden for coaxial motor module');
  assert.equal(frame.getObjectByName('VegaLanding_Skid_L').visible, true,
    'main U-shaped landing skid preserved');
  assert.equal(frame.getObjectByName('VegaLanding_Skid_R').visible, true);

  assert.ok(controller.duration > 0 && controller.isMotionActive());
  assert.ok(controller.getMotors()[0].position.y > 0.1,
    'module uses the existing modular install transition');
  controller.seek(controller.duration);
  assert.equal(controller.isAssembled(), true);
  assert.equal(controller.getMotors().every((motor) => motor.position.y === 0), true);
  assert.ok(harness.getPropellerMounts() > 0,
    'selected propeller arrangement remounts after coaxial modules seat');

  // The three removed three-option coaxial motor IDs no longer mount anything.
  for (const removed of [
    'motor-vega-coaxial-m3508', 'motor-vega-coaxial-m4012', 'motor-vega-coaxial-m5010',
  ]) {
    await controller.setSelected(removed);
    await controller.ready;
    assert.equal(controller.getMotors().length, 0, `${removed} removed from runtime`);
    assert.equal(motorRootsOnMount(frame.getObjectByName('VegaMotorMount_Quad_01')).length, 0);
    assert.equal(frame.getObjectByName('VegaMotorMount_Template_Mesh').visible, true,
      'clearing motors restores standard mounting plates');
  }
  // Restore the single reinforced coaxial motor selection before Hexa check.
  await controller.setSelected(COAXIAL_MOTOR_ID);
  await controller.ready;
  assert.equal(controller.getMotors().length, 4);
  assert.equal(controller.getMotors().every((arm) => arm.userData.motorId === COAXIAL_MOTOR_ID), true);

  // Hexa coaxial keeps 6 motor blocks / arms and hides all six additional stands.
  harness.setRotorCount(6);
  await controller.remount();
  await controller.ready;
  assert.equal(controller.getMotors().length, 6);
  assert.deepEqual(controller.getMotors().map((arm) => arm.name), [
    'VegaMotor_Hexa_01', 'VegaMotor_Hexa_02', 'VegaMotor_Hexa_03',
    'VegaMotor_Hexa_04', 'VegaMotor_Hexa_05', 'VegaMotor_Hexa_06',
  ]);
  assert.equal(controller.getMotors().every((arm) => arm.userData.motorBlockCount === 1), true);
  const hexaStandStates = Object.entries(stabilizerStates(frame))
    .filter(([name]) => name.includes('_Hexa_'));
  assert.equal(hexaStandStates.length, 6);
  assert.equal(hexaStandStates.every(([, visible]) => visible === false), true);
  const hexaPlateStates = Object.entries(mountPlateStates(frame))
    .filter(([name]) => name.includes('_Hexa_'));
  assert.equal(hexaPlateStates.length, 6);
  assert.equal(hexaPlateStates.every(([, visible]) => visible === false), true);

  // Coaxial -> standard restores stands/plates and removes obsolete coaxial geometry.
  await controller.setSelected('motor-m4012');
  await controller.ready;
  const standardArms = controller.getMotors();
  assert.equal(standardArms.length, 6);
  for (let index = 1; index <= 6; index += 1) {
    const suffix = String(index).padStart(2, '0');
    const root = standardArms[index - 1];
    assert.equal(root.name, `VegaMotor_Hexa_${suffix}`);
    assert.equal(root.children.length, 2);
    assert.ok(root.getObjectByName(`VegaMotorMountHousing_Hexa_${suffix}`));
    assert.equal(root.getObjectByName('VegaCoaxialMotor_Reinforced_Housing'), undefined);
    assert.equal(root.getObjectByName(`VegaMotor_Hexa_${suffix}_TopPropellerMount`), undefined);
    assert.ok(root.getObjectByName(`VegaMotor_Hexa_${suffix}_PropellerMount`));
    assert.ok(root.getObjectByName('MediumMotor_M4012_Base'));
  }
  assert.equal(Object.values(mountPlateStates(frame)).every(Boolean), true,
    'standard arm-end mounting plates restored for standard motor');
  assert.equal(Object.values(stabilizerStates(frame)).every(Boolean), true,
    'additional stands restored for standard motor');
  assert.equal(frame.getObjectByName('VegaLanding_Skid_L').visible, true);
});

test('coaxial/standard motor rapid switching is race-safe and leaves no duplicate modules', async () => {
  const harness = createMotorHarness();
  const { frame, controller } = harness;
  await controller.setSelected('motor-m3508');
  await controller.ready;
  controller.seek(controller.duration);
  const oldStandard = controller.getMotors()[0];

  const pending = [
    controller.setSelected(COAXIAL_MOTOR_ID),
    controller.setSelected('motor-m4012'),
    controller.setSelected(COAXIAL_MOTOR_ID),
  ];
  await Promise.all(pending);
  await controller.ready;
  const latest = controller.getMotors();
  assert.equal(latest.length, 4);
  assert.equal(latest.every((arm) => arm.userData.motorId === COAXIAL_MOTOR_ID), true);
  assert.equal(latest.every((arm) => arm.userData.coaxialModule === true), true);
  assert.equal(oldStandard.parent, null);
  for (let index = 1; index <= 4; index += 1) {
    const suffix = String(index).padStart(2, '0');
    const mount = frame.getObjectByName(`VegaMotorMount_Quad_${suffix}`);
    const roots = motorRootsOnMount(mount);
    assert.equal(roots.length, 1);
    const root = roots[0];
    assert.equal(root.children.length, 1);
    assert.ok(root.getObjectByName('VegaCoaxialMotor_Reinforced_Housing'));
    assert.equal(root.getObjectByName('MediumMotor_M4012_Base'), undefined);
  }
  assert.equal(Object.values(mountPlateStates(frame)).every((visible) => !visible), true);
  assert.equal(Object.values(stabilizerStates(frame)).every((visible) => !visible), true);

  // Rapidly switching back settles on standard with stands restored.
  const back = [
    controller.setSelected(COAXIAL_MOTOR_ID),
    controller.setSelected('motor-m4012'),
  ];
  await Promise.all(back);
  await controller.ready;
  assert.equal(controller.getMotors().length, 4);
  assert.equal(controller.getMotors().every((arm) => arm.userData.motorId === 'motor-m4012'), true);
  for (let index = 1; index <= 4; index += 1) {
    const suffix = String(index).padStart(2, '0');
    const root = frame.getObjectByName(`VegaMotor_Quad_${suffix}`);
    assert.equal(root.children.length, 2);
    assert.ok(root.getObjectByName('MediumMotor_M4012_Base'));
    assert.equal(root.getObjectByName(`VegaCoaxialMast_Quad_${suffix}`), undefined);
    assert.equal(root.getObjectByName('VegaCoaxialMotor_Reinforced_Housing'), undefined);
  }
  assert.equal(Object.values(mountPlateStates(frame)).every(Boolean), true);
  assert.equal(Object.values(stabilizerStates(frame)).every(Boolean), true);
});

function makeRuntimeMotors(layout, rotorCount, motorId, coaxial) {
  const cap = layout === 'quad' ? 'Quad' : 'Hexa';
  const motors = [];
  for (let index = 1; index <= rotorCount; index += 1) {
    const suffix = String(index).padStart(2, '0');
    const rootGroup = new THREE.Group();
    rootGroup.name = `VegaMotor_${cap}_${suffix}`;
    rootGroup.userData.motorId = motorId;
    if (coaxial) {
      const seats = SEATS[motorId];
      if (!seats) throw new Error(`No coaxial seats for ${motorId}`);
      const bottom = new THREE.Object3D();
      bottom.name = `VegaMotor_${cap}_${suffix}_BottomPropellerMount`;
      bottom.position.set(0, seats.bottom, 0);
      const top = new THREE.Object3D();
      top.name = `VegaMotor_${cap}_${suffix}_TopPropellerMount`;
      top.position.set(0, seats.top, 0);
      rootGroup.add(bottom, top);
    } else {
      const anchor = new THREE.Object3D();
      anchor.name = `VegaMotor_${cap}_${suffix}_PropellerMount`;
      anchor.position.set(0, housingTop + 0.039, 0);
      rootGroup.add(anchor);
    }
    motors.push(rootGroup);
  }
  return motors;
}

function createPropellerHarness() {
  const frame = new THREE.Group();
  frame.name = 'Vega_Root';
  let frameId = 'frame-aster-680';
  let rotorCount = 4;
  let layout = 'quad';
  let motorId = COAXIAL_MOTOR_ID;
  let architecture = 'coaxial';
  let motors = makeRuntimeMotors(layout, rotorCount, motorId, architecture === 'coaxial');
  let loadedFrameId = frameId;
  let loadedRotorCount = rotorCount;
  const deps = {
    getFrame: () => frame,
    isFrameAssembled: () => true,
    isMotorAssembled: () => true,
    getMotors: () => motors,
    isFallback: () => false,
    getCurrentFrameId: () => frameId,
    getCurrentRotorCount: () => rotorCount,
    getPropulsionArchitecture: () => architecture,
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
    setArchitecture(next) {
      architecture = next;
      motors = makeRuntimeMotors(layout, rotorCount, motorId, architecture === 'coaxial');
    },
    setMotorId(nextMotorId) {
      motorId = nextMotorId;
      motors = makeRuntimeMotors(layout, rotorCount, motorId, architecture === 'coaxial');
    },
    setVega(layoutName, count, nextMotorId = motorId, nextArchitecture = architecture) {
      frameId = 'frame-aster-680';
      layout = layoutName;
      rotorCount = count;
      loadedFrameId = frameId;
      loadedRotorCount = rotorCount;
      motorId = nextMotorId;
      architecture = nextArchitecture;
      motors = makeRuntimeMotors(layout, rotorCount, motorId, architecture === 'coaxial');
    },
    setAster() {
      frameId = 'frame-aster-450';
      rotorCount = 4;
      loadedFrameId = frameId;
      loadedRotorCount = rotorCount;
      architecture = 'standard';
      motors = [];
    },
  };
}

const bottomAnchorFor = (motor, layout, index) => motor.getObjectByName(
  `VegaMotor_${layout === 'quad' ? 'Quad' : 'Hexa'}_${String(index).padStart(2, '0')}_BottomPropellerMount`,
);
const topAnchorFor = (motor, layout, index) => motor.getObjectByName(
  `VegaMotor_${layout === 'quad' ? 'Quad' : 'Hexa'}_${String(index).padStart(2, '0')}_TopPropellerMount`,
);

test('coaxial motor automatically pairs one bottom open-bore CCW and one top CW propeller per motor block', async () => {
  const harness = createPropellerHarness();
  const { controller } = harness;
  await controller.setSelected('propeller-vega-v280');
  await controller.ready;
  const props = controller.getPropellers();
  assert.equal(props.length, 8, '4 motor blocks x 2 propellers = 8');
  assert.deepEqual(props.map((prop) => prop.name), [
    'VegaCoaxialPropeller_Quad_01_Bottom', 'VegaCoaxialPropeller_Quad_01_Top',
    'VegaCoaxialPropeller_Quad_02_Bottom', 'VegaCoaxialPropeller_Quad_02_Top',
    'VegaCoaxialPropeller_Quad_03_Bottom', 'VegaCoaxialPropeller_Quad_03_Top',
    'VegaCoaxialPropeller_Quad_04_Bottom', 'VegaCoaxialPropeller_Quad_04_Top',
  ]);
  assert.deepEqual(props.map((prop) => prop.userData.coaxialRole),
    ['bottom', 'top', 'bottom', 'top', 'bottom', 'top', 'bottom', 'top']);
  assert.deepEqual(props.map((prop) => prop.userData.handedness),
    ['ccw', 'cw', 'ccw', 'cw', 'ccw', 'cw', 'ccw', 'cw']);
  assert.equal(props.every((prop) => prop.userData.bladeCount === 2), true);
  assert.equal(props.every((prop) => prop.userData.propulsionArchitecture === 'coaxial'), true);
  assert.equal(props.every((prop) => prop.userData.rotorCount === 4), true);
  assert.equal(props.every((prop) => prop.userData.motorId === COAXIAL_MOTOR_ID), true);
  assert.deepEqual(props.map((prop) => prop.userData.armIndex), [1, 1, 2, 2, 3, 3, 4, 4]);
  assert.deepEqual(props.map((prop) => prop.userData.representedRotorIndex), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.ok(controller.duration > 0.28 && controller.isMotionActive());
  assert.ok(props[0].position.y > 0.05 && props[1].position.y > 0.05);

  for (let index = 1; index <= 4; index += 1) {
    const suffix = String(index).padStart(2, '0');
    const motor = harness.motors[index - 1];
    const bottomAnchor = bottomAnchorFor(motor, 'quad', index);
    const topAnchor = topAnchorFor(motor, 'quad', index);
    assert.equal(bottomAnchor.children.length, 1);
    assert.equal(topAnchor.children.length, 1);
    const bottomProp = bottomAnchor.children[0];
    const topProp = topAnchor.children[0];
    assert.equal(bottomProp, props[(index - 1) * 2]);
    assert.equal(topProp, props[(index - 1) * 2 + 1]);
    assert.equal(bottomProp.userData.coaxialRole, 'bottom');
    assert.equal(topProp.userData.coaxialRole, 'top');
    assert.equal(bottomProp.userData.hubVariant, 'M5010');
    assert.equal(topProp.userData.hubVariant, 'M5010');
    const bottomVisual = bottomProp.getObjectByName(`VegaCoaxialPropellerVisual_Quad_${suffix}_Bottom`);
    const topVisual = topProp.getObjectByName(`VegaCoaxialPropellerVisual_Quad_${suffix}_Top`);
    assert.ok(bottomVisual && topVisual);
    assert.equal(bottomVisual.userData.assetUrl, '/models/propellers/vega/coaxial/v280_lower_ccw.glb');
    assert.equal(topVisual.userData.assetUrl, '/models/propellers/vega/v280_cw.glb');
    assert.ok(bottomProp.getObjectByName('VegaCoaxProp_V280_CCW'));
    assert.ok(topProp.getObjectByName('VegaProp_V280_CW'));
    for (const variant of ['M3508', 'M4012', 'M5010']) {
      assert.equal(bottomProp.getObjectByName(`VegaCoaxProp_V280_CCW_Hub_${variant}`).visible,
        variant === 'M5010');
      assert.equal(bottomProp.getObjectByName(`VegaCoaxProp_V280_CCW_Bearing_${variant}`).visible,
        variant === 'M5010');
      assert.equal(topProp.getObjectByName(`VegaProp_V280_CW_Hub_${variant}`).visible,
        variant === 'M5010');
    }
    let bottomCaps = 0;
    bottomProp.traverse((part) => { if (/RetainingCap/.test(part.name)) bottomCaps += 1; });
    let topCaps = 0;
    topProp.traverse((part) => { if (/RetainingCap/.test(part.name)) topCaps += 1; });
    assert.equal(bottomCaps, 0);
    assert.equal(topCaps, 1);
  }

  controller.seek(controller.duration);
  assert.equal(controller.isMotionActive(), false);
  assert.equal(controller.getPropellers().every((prop) => prop.position.y === 0), true);
  for (let index = 1; index <= 4; index += 1) {
    const motor = harness.motors[index - 1];
    const bottomAnchor = bottomAnchorFor(motor, 'quad', index);
    const topAnchor = topAnchorFor(motor, 'quad', index);
    const bottomProp = controller.getPropellers()[(index - 1) * 2];
    const topProp = controller.getPropellers()[(index - 1) * 2 + 1];
    bottomProp.updateWorldMatrix(true, true);
    topProp.updateWorldMatrix(true, true);
    bottomAnchor.updateWorldMatrix(true, true);
    topAnchor.updateWorldMatrix(true, true);
    const bottomWorld = bottomProp.getWorldPosition(new THREE.Vector3());
    const topWorld = topProp.getWorldPosition(new THREE.Vector3());
    assert.ok(bottomWorld.distanceTo(bottomAnchor.getWorldPosition(new THREE.Vector3())) < 1e-9);
    assert.ok(topWorld.distanceTo(topAnchor.getWorldPosition(new THREE.Vector3())) < 1e-9);
    assert.ok(Math.abs(topWorld.x - bottomWorld.x) < 1e-9
      && Math.abs(topWorld.z - bottomWorld.z) < 1e-9);
    assert.ok(topWorld.y > bottomWorld.y);
  }

  // The single reinforced motor uses the M5010 hub/bearing adapters on all
  // VEGA propellers; Hexa X12 mounts 6 motor blocks x 2 propellers = 12.
  const oldQuad = [...props];
  harness.setVega('hexa', 6, COAXIAL_MOTOR_ID, 'coaxial');
  await controller.mountSelected();
  await controller.ready;
  const hexaProps = controller.getPropellers();
  assert.equal(hexaProps.length, 12);
  for (const old of oldQuad) assert.equal(old.parent, null);
  assert.equal(hexaProps[0].name, 'VegaCoaxialPropeller_Hexa_01_Bottom');
  assert.equal(hexaProps[1].name, 'VegaCoaxialPropeller_Hexa_01_Top');
  assert.equal(hexaProps[10].name, 'VegaCoaxialPropeller_Hexa_06_Bottom');
  assert.equal(hexaProps[11].name, 'VegaCoaxialPropeller_Hexa_06_Top');
  for (let index = 1; index <= 6; index += 1) {
    assert.equal(bottomAnchorFor(harness.motors[index - 1], 'hexa', index).children.length, 1);
    assert.equal(topAnchorFor(harness.motors[index - 1], 'hexa', index).children.length, 1);
  }
});

test('switching coaxial motor back to standard motor restores single-propeller behavior without stale geometry', async () => {
  const harness = createPropellerHarness();
  const { controller } = harness;
  await controller.setSelected('propeller-vega-v300');
  await controller.ready;
  controller.seek(controller.duration);
  const coaxialProps = [...controller.getPropellers()];
  assert.equal(coaxialProps.length, 8);

  harness.setVega('quad', 4, 'motor-m4012', 'standard');
  await controller.mountSelected();
  await controller.ready;
  controller.seek(controller.duration);
  const standardProps = controller.getPropellers();
  assert.equal(standardProps.length, 4, '4 motor blocks x 1 propeller = 4');
  assert.deepEqual(standardProps.map((prop) => prop.name), [
    'VegaPropeller_Quad_01', 'VegaPropeller_Quad_02',
    'VegaPropeller_Quad_03', 'VegaPropeller_Quad_04',
  ]);
  assert.deepEqual(standardProps.map((prop) => prop.userData.handedness),
    ['cw', 'ccw', 'cw', 'ccw']);
  assert.equal(standardProps.every((prop) => prop.userData.propellerId === 'propeller-vega-v300'), true);
  assert.equal(standardProps.every((prop) => prop.userData.coaxialRole === undefined), true);
  for (const old of coaxialProps) assert.equal(old.parent, null);
  for (let index = 1; index <= 4; index += 1) {
    const motor = harness.motors[index - 1];
    const suffix = String(index).padStart(2, '0');
    const anchor = motor.getObjectByName(`VegaMotor_Quad_${suffix}_PropellerMount`);
    assert.equal(anchor.children.length, 1);
    assert.equal(anchor.children[0], standardProps[index - 1]);
    assert.equal(bottomAnchorFor(motor, 'quad', index), undefined,
      'standard motor creates no coaxial bottom mount');
  }

  // Back to coaxial motor reuses the independently selected propeller as pair.
  harness.setVega('hexa', 6, COAXIAL_MOTOR_ID, 'coaxial');
  await controller.mountSelected();
  await controller.ready;
  assert.equal(controller.getPropellers().length, 12);
  assert.equal(controller.getPropellers().every((prop) => prop.userData.propellerId === 'propeller-vega-v300'), true);

  // Race safety: coaxial load in flight cannot overwrite switch back to standard.
  harness.setVega('quad', 4, COAXIAL_MOTOR_ID, 'coaxial');
  const coaxialRequest = controller.setSelected('propeller-vega-v240');
  harness.setVega('quad', 4, 'motor-m4012', 'standard');
  const standardRequest = controller.mountSelected();
  await Promise.all([coaxialRequest, standardRequest]);
  await controller.ready;
  const latest = controller.getPropellers();
  assert.equal(latest.length, 4);
  assert.equal(latest.every((prop) => prop.userData.propellerId === 'propeller-vega-v240'), true);
  assert.equal(latest.some((prop) => prop.userData.coaxialRole !== undefined), false);
  for (let index = 1; index <= 4; index += 1) {
    assert.equal(bottomAnchorFor(harness.motors[index - 1], 'quad', index), undefined);
    const anchor = harness.motors[index - 1].getObjectByName(
      `VegaMotor_Quad_${String(index).padStart(2, '0')}_PropellerMount`,
    );
    assert.equal(anchor.children.length, 1);
  }

  // Removed three-blade VEGA option and Aster props never mount coaxially.
  harness.setVega('quad', 4, COAXIAL_MOTOR_ID, 'coaxial');
  await controller.setSelected('propeller-vega-v280-tri');
  await controller.ready;
  assert.equal(controller.getPropellers().length, 0);
  await controller.setSelected('propeller-p9045');
  await controller.ready;
  assert.equal(controller.getPropellers().length, 0);
  assert.equal(bottomAnchorFor(harness.motors[0], 'quad', 1).children.length, 0);
  assert.equal(topAnchorFor(harness.motors[0], 'quad', 1).children.length, 0);

  // Coaxial motors are VEGA-only; an Aster frame mounts neither module nor props.
  harness.setAster();
  await controller.mountSelected();
  await controller.ready;
  assert.equal(controller.getPropellers().length, 0);
});

const actualGltfLoader = new GLTFLoader();
async function loadActualVegaTemplates() {
  const load = async (name) => {
    const buffer = await readFile(new URL(`../public/models/frames/vega/${name}`, import.meta.url));
    const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
    return await new Promise((resolve, reject) => actualGltfLoader.parse(arrayBuffer, '', resolve, reject));
  };
  const [core, quad, hexa] = await Promise.all([
    load('vega_core.glb'), load('vega_quad.glb'), load('vega_hexa.glb'),
  ]);
  return { core: core.scene, quad: quad.scene, hexa: hexa.scene };
}

function countNamed(root, pattern, { visible = false, total = false } = {}) {
  let count = 0;
  root.traverse((part) => {
    if (!pattern.test(part.name)) return;
    if (total || (visible && isEffectivelyVisible(part, root))) count += 1;
  });
  return count;
}

function directMountFrames(frame) {
  const states = {};
  frame.traverse((part) => {
    if (!/^VegaMotorMount_(?:Quad|Hexa)_\d{2}$/.test(part.name)) return;
    const plates = part.children.filter((child) => child.isMesh);
    if (plates.length === 0) return;
    states[part.name] = {
      direct: plates.every((plate) => plate.visible),
      effective: plates.every((plate) => isEffectivelyVisible(plate, frame)),
    };
  });
  return states;
}

function createDirectMeshFrame() {
  const frame = new THREE.Group();
  frame.name = 'Vega_Root';
  const geometry = new THREE.BoxGeometry(0.13, 0.06, 0.13);
  const material = new THREE.MeshBasicMaterial();
  for (const [layout, count] of [['Quad', 4], ['Hexa', 6]]) {
    for (let index = 1; index <= count; index += 1) {
      const suffix = String(index).padStart(2, '0');
      const mount = new THREE.Mesh(geometry, material);
      mount.name = `VegaMotorMount_${layout}_${suffix}`;
      mount.position.set(index * 0.25, 0.436, layout === 'Hexa' ? -0.125 : 0.125);
      mount.rotation.set(0, index * 0.3, 0);
      mount.scale.set(1, 1, 1);
      frame.add(mount);
      const stabilizer = new THREE.Group();
      stabilizer.name = `VegaStabilizer_${layout}_${suffix}`;
      frame.add(stabilizer);
    }
  }
  const skidL = new THREE.Group();
  skidL.name = 'VegaLanding_Skid_L';
  const skidR = new THREE.Group();
  skidR.name = 'VegaLanding_Skid_R';
  frame.add(skidL, skidR);
  return frame;
}

function createActualAssemblyHarness(frameController, initialRotorCount = 4) {
  const frame = frameController.root;
  let currentRotorCount = initialRotorCount;
  let architecture = 'standard';
  let propellerController;
  const motorDeps = {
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
    clearPropellers: () => { propellerController?.clear(); },
    mountPropellers: () => {
      if (propellerController?.hasSelection()) void propellerController.mountSelected();
    },
    motorCache: new Map(),
  };
  const motorController = createMotorController(motorDeps);
  const propellerDeps = {
    getFrame: () => frame,
    isFrameAssembled: () => true,
    isMotorAssembled: () => motorController.isAssembled(),
    getMotors: () => motorController.getMotors(),
    isFallback: () => false,
    getCurrentFrameId: () => 'frame-aster-680',
    getCurrentRotorCount: () => currentRotorCount,
    getPropulsionArchitecture: () => architecture,
    getLoadedFrameId: () => 'frame-aster-680',
    getLoadedRotorCount: () => currentRotorCount,
    loadMotionAsset: async () => { throw new Error('VEGA propellers use procedural seating.'); },
    afterRequired: (action) => action(),
    isFlightDemoActive: () => false,
    cancelFlightDemo: () => {},
    propellerCache: new Map(),
  };
  propellerController = createPropellerController(propellerDeps);
  const settleMotor = async () => {
    await motorController.ready;
    if (motorController.isMotionActive()) motorController.seek(motorController.duration);
    if (propellerController.hasSelection()) {
      await propellerController.ready;
      if (propellerController.isMotionActive()) propellerController.seek(propellerController.duration);
    }
  };
  return {
    frame,
    motorController,
    propellerController,
    setRotorCount(next) { currentRotorCount = next; },
    async selectMotor(id) {
      architecture = id === COAXIAL_MOTOR_ID ? 'coaxial' : 'standard';
      await motorController.setSelected(id);
      await settleMotor();
    },
    async remountMotor() {
      await motorController.remount();
      await settleMotor();
    },
    async clearMotor() {
      architecture = 'standard';
      await motorController.setSelected(undefined);
      await settleMotor();
    },
    async selectPropeller(id) {
      await propellerController.setSelected(id);
      await propellerController.ready;
      if (propellerController.isMotionActive()) propellerController.seek(propellerController.duration);
    },
  };
}

test('actual production VEGA GLB mounts hide only plate visuals for coaxial modules and restore standard mode', async () => {
  const templates = await loadActualVegaTemplates();
  const frameController = createVegaFrameController(templates, 'quad');
  const frame = frameController.root;
  // The loaded production GLBs expose each mount as a grouped multi-primitive node.
  const productionMount = frame.getObjectByName('VegaMotorMount_Quad_01');
  assert.ok(productionMount);
  assert.equal(productionMount.isMesh, undefined, 'production mount anchor is a logical group');
  assert.ok(productionMount.children.some((child) => child.isMesh),
    'production mount exposes one or more plate mesh children');
  for (const child of productionMount.children.filter((part) => part.isMesh)) {
    assert.equal(child.name.startsWith('VegaMotorMount_Template_Mesh'), true);
  }

  const harness = createMotorHarness(frame);
  const { controller } = harness;
  await controller.setSelected('motor-m4012');
  await controller.ready;
  controller.seek(controller.duration);
  assert.equal(controller.getMotors().length, 4);
  let plates = directMountFrames(frame);
  assert.equal(Object.keys(plates).length, 10, 'all Quad and Hexa mounts expose plate children');
  assert.equal(Object.values(plates).every((state) => state.direct), true,
    'standard motor selection keeps all plate meshes visible on their anchors');
  assert.equal(Object.entries(plates)
    .filter(([name]) => name.includes('_Quad_'))
    .every(([, state]) => state.effective), true,
  'active Quad plate meshes are effectively visible');
  assert.equal(countNamed(frame, /^VegaStabilizer_Quad_\d{2}$/, { visible: true }), 4);
  for (let index = 1; index <= 4; index += 1) {
    const suffix = String(index).padStart(2, '0');
    const mount = frame.getObjectByName(`VegaMotorMount_Quad_${suffix}`);
    assert.equal(isEffectivelyVisible(mount, frame), true, `standard mount anchor ${suffix} visible`);
    assert.ok(mount.getObjectByName(`VegaMotorMountHousing_Quad_${suffix}`));
    assert.ok(mount.getObjectByName(`SelectedMotorVisual_Quad_${suffix}`));
  }

  await controller.setSelected(COAXIAL_MOTOR_ID);
  await controller.ready;
  controller.seek(controller.duration);
  assert.equal(controller.getMotors().length, 4);
  plates = directMountFrames(frame);
  assert.equal(Object.values(plates).every((state) => !state.direct && !state.effective), true,
    'coaxial selection hides plate meshes directly and through the ancestor hierarchy');
  for (let index = 1; index <= 4; index += 1) {
    const suffix = String(index).padStart(2, '0');
    const mount = frame.getObjectByName(`VegaMotorMount_Quad_${suffix}`);
    const motorRoot = mount.getObjectByName(`VegaMotor_Quad_${suffix}`);
    assert.equal(isEffectivelyVisible(mount, frame), true,
      'logical mount anchor stays visible for coaxial attachment');
    assert.equal(isEffectivelyVisible(motorRoot, frame), true,
      'coaxial module and its propeller anchor hierarchy remain effectively visible');
    assert.ok(motorRoot.getObjectByName('VegaCoaxialMotor_Reinforced_Housing'));
    assert.equal(motorRoot.getObjectByName(`VegaMotorMountHousing_Quad_${suffix}`), undefined,
      'obsolete standard housing is removed for coaxial modules');
    assert.equal(mount.children.filter((child) => child.isMesh).every((child) => !child.visible), true);
  }
  assert.equal(countNamed(frame, /^VegaStabilizer_(?:Quad|Hexa)_\d{2}$/, { visible: true }), 0);

  // No motor restores frame default plates/stabilizers and removes coaxial visuals.
  await controller.setSelected(undefined);
  await controller.ready;
  assert.equal(controller.getMotors().length, 0);
  plates = directMountFrames(frame);
  assert.equal(Object.values(plates).every((state) => state.direct), true);
  assert.equal(Object.entries(plates)
    .filter(([name]) => name.includes('_Quad_'))
    .every(([, state]) => state.effective), true);
  assert.equal(countNamed(frame, /^VegaStabilizer_Quad_\d{2}$/, { visible: true }), 4);
  assert.equal(countNamed(frame, /^VegaMotor_(?:Quad|Hexa)_\d{2}$/, { total: true }), 0);
  assert.equal(countNamed(frame, /VegaCoaxialMotor_/, { total: true }), 0);
});

test('direct mesh mounting nodes are normalized into logical anchors preserving transforms and visibility', async () => {
  const frame = createDirectMeshFrame();
  const original = frame.getObjectByName('VegaMotorMount_Quad_01');
  assert.equal(original.isMesh, true, 'fixture begins as a direct mesh mounting node');
  const originalPosition = original.position.clone();
  const originalQuaternion = original.quaternion.clone();
  const originalScale = original.scale.clone();
  const harness = createMotorHarness(frame);
  const { controller } = harness;

  await controller.setSelected('motor-m4012');
  await controller.ready;
  controller.seek(controller.duration);
  assert.equal(controller.getMotors().length, 4);
  const anchor = frame.getObjectByName('VegaMotorMount_Quad_01');
  assert.ok(anchor);
  assert.equal(anchor.isMesh, undefined, 'mount is normalized to a logical group anchor');
  assert.deepEqual(anchor.position.toArray(), originalPosition.toArray());
  assert.deepEqual(anchor.quaternion.toArray(), originalQuaternion.toArray());
  assert.deepEqual(anchor.scale.toArray(), originalScale.toArray());
  const plate = anchor.children.find((child) => child.isMesh);
  assert.ok(plate);
  assert.equal(plate.name, 'VegaMotorMount_Quad_01_Plate');
  assert.equal(plate.position.length(), 0, 'visual mesh keeps local identity transform');
  assert.equal(plate.quaternion.angleTo(new THREE.Quaternion()), 0);
  assert.equal(isEffectivelyVisible(plate, frame), true, 'standard plate visible');
  const standardRoot = anchor.getObjectByName('VegaMotor_Quad_01');
  assert.ok(standardRoot);
  assert.equal(isEffectivelyVisible(standardRoot, frame), true);

  await controller.setSelected(COAXIAL_MOTOR_ID);
  await controller.ready;
  controller.seek(controller.duration);
  const coaxialAnchor = frame.getObjectByName('VegaMotorMount_Quad_01');
  equalsTransform(coaxialAnchor, originalPosition, originalQuaternion, originalScale);
  const coaxialPlate = coaxialAnchor.children.find((child) => child.isMesh);
  assert.equal(coaxialPlate.visible, false);
  assert.equal(isEffectivelyVisible(coaxialPlate, frame), false,
    'hiding the plate visual must not rely on hiding the parent anchor');
  const coaxialRoot = coaxialAnchor.getObjectByName('VegaMotor_Quad_01');
  assert.equal(isEffectivelyVisible(coaxialAnchor, frame), true);
  assert.equal(isEffectivelyVisible(coaxialRoot, frame), true,
    'installed coaxial module remains visible inside the logical anchor');
  assert.ok(coaxialRoot.getObjectByName('VegaCoaxialMotor_Reinforced_Housing'));
  assert.equal(coaxialRoot.getObjectByName('VegaMotorMountHousing_Quad_01'), undefined);
  assert.equal(countNamed(frame, /^VegaStabilizer_(?:Quad|Hexa)_\d{2}$/, { visible: true }), 0);

  await controller.setSelected(undefined);
  await controller.ready;
  assert.equal(controller.getMotors().length, 0);
  const restoredAnchor = frame.getObjectByName('VegaMotorMount_Quad_01');
  equalsTransform(restoredAnchor, originalPosition, originalQuaternion, originalScale);
  const restoredPlate = restoredAnchor.children.find((child) => child.isMesh);
  assert.equal(restoredPlate.visible, true);
  assert.equal(isEffectivelyVisible(restoredPlate, frame), true);
  assert.equal(countNamed(frame, /^VegaStabilizer_Quad_\d{2}$/, { visible: true }), 4);

  // Rapid replacement still leaves exactly one coaxial module and hidden plates.
  const rapid = [
    controller.setSelected(COAXIAL_MOTOR_ID),
    controller.setSelected('motor-m4012'),
    controller.setSelected(COAXIAL_MOTOR_ID),
  ];
  await Promise.all(rapid);
  await controller.ready;
  controller.seek(controller.duration);
  for (let index = 1; index <= 4; index += 1) {
    const suffix = String(index).padStart(2, '0');
    const mount = frame.getObjectByName(`VegaMotorMount_Quad_${suffix}`);
    const motors = mount.children.filter((child) => child.name.startsWith('VegaMotor_'));
    assert.equal(motors.length, 1);
    assert.equal(motors[0].userData.motorId, COAXIAL_MOTOR_ID);
    assert.equal(isEffectivelyVisible(motors[0], frame), true);
    const plate = mount.children.find((child) => child.isMesh);
    assert.equal(isEffectivelyVisible(plate, frame), false);
  }
});

function equalsTransform(object, position, quaternion, scale) {
  assert.deepEqual(object.position.toArray(), position.toArray());
  assert.deepEqual(object.quaternion.toArray(), quaternion.toArray());
  assert.deepEqual(object.scale.toArray(), scale.toArray());
}

test('actual production X8 and X12 coaxial assemblies keep exact visual instance counts across transitions', async () => {
  const templates = await loadActualVegaTemplates();
  const frameController = createVegaFrameController(templates, 'quad');
  const harness = createActualAssemblyHarness(frameController, 4);
  const { frame, motorController, propellerController } = harness;
  await harness.selectMotor(COAXIAL_MOTOR_ID);
  await harness.selectPropeller('propeller-vega-v300');

  const assertCoaxialCounts = (layout, arms, blocks, propsPerArm) => {
    assert.equal(countNamed(frame, new RegExp(`^VegaRotorUnit_${layout}_\\d{2}$`), { visible: true }),
      arms, `${layout}: active arm units`);
    assert.equal(countNamed(frame, new RegExp(`^VegaArm_${layout}_\\d{2}$`), { visible: true }), arms);
    assert.equal(countNamed(frame, new RegExp(`^VegaMotor_${layout}_\\d{2}$`), { visible: true }),
      blocks, `${layout}: coaxial visual motor blocks`);
    assert.equal(motorController.getMotors().length, arms);
    assert.equal(motorController.getMotors().every((root) => isEffectivelyVisible(root, frame)), true);
    assert.equal(motorController.getMotors().every((root) => root.children.length === 1), true);
    assert.equal(propellerController.getPropellers().length, arms * 2);
    assert.equal(propellerController.getPropellers().every((prop) => isEffectivelyVisible(prop, frame)), true,
      'all coaxial propeller roots remain effectively visible');
    assert.equal(countNamed(frame, new RegExp(`^VegaCoaxialPropeller_${layout}_\\d{2}_(?:Top|Bottom)$`), {
      visible: true,
    }), arms * 2);
    assert.equal(countNamed(frame, /^VegaMotorMountHousing_/, { total: true }), 0,
      'zero obsolete standard housings');
    assert.equal(countNamed(frame, /^VegaArmEndHousing_/, { total: true }), 0);
    assert.equal(countNamed(frame, /^VegaStabilizer_(?:Quad|Hexa)_\d{2}$/, { visible: true }), 0,
      'zero visible standard stabilizers');
    const plates = directMountFrames(frame);
    assert.equal(Object.values(plates).every((state) => !state.direct && !state.effective), true,
      'standard mount plates remain hidden');
    const anchors = frameController.root.children
      .flatMap((unit) => unit.children)
      .filter((part) => part.name === `VegaMotorMount_${layout}_01`);
    assert.ok(anchors.length === 1 && isEffectivelyVisible(anchors[0], frame));
    // Coaxial module root children include the single module visual, not a standard adapter housing.
    for (const root of motorController.getMotors()) {
      assert.equal(root.getObjectByName(`SelectedMotorVisual_${layout}_${root.name.slice(-2)}`)?.userData.role,
        'coaxial-module');
    }
  };

  assertCoaxialCounts('Quad', 4, 4, 2);
  assert.equal(countNamed(frame, /^VegaMotor_Hexa_\d{2}$/, { visible: true }), 0);
  assert.equal(countNamed(frame, /^VegaCoaxialPropeller_Hexa_/, { total: true }), 0);

  // Quad/X8 -> Hexa/X12
  frameController.setTarget('hexa', { animate: false });
  harness.setRotorCount(6);
  await harness.remountMotor();
  assertCoaxialCounts('Hexa', 6, 6, 2);
  assert.equal(countNamed(frame, /^VegaMotor_Quad_\d{2}$/, { visible: true }), 0);
  assert.equal(countNamed(frame, /^VegaRotorUnit_Quad_\d{2}$/, { visible: true }), 0);

  // Hexa/X12 -> Quad/X8
  frameController.setTarget('quad', { animate: false });
  harness.setRotorCount(4);
  await harness.remountMotor();
  assertCoaxialCounts('Quad', 4, 4, 2);
  assert.equal(countNamed(frame, /^VegaCoaxialPropeller_Hexa_/, { total: true }), 0);

  // Quad/X8 -> standard restores plates/housings and single propellers.
  await harness.selectMotor('motor-m4012');
  assert.equal(motorController.getMotors().length, 4);
  assert.equal(propellerController.getPropellers().length, 4);
  assert.equal(Object.values(directMountFrames(frame)).every((state) => state.direct), true);
  assert.equal(Object.entries(directMountFrames(frame))
    .filter(([name]) => name.includes('_Quad_'))
    .every(([, state]) => state.effective), true);
  assert.equal(countNamed(frame, /^VegaStabilizer_Quad_\d{2}$/, { visible: true }), 4);
  assert.equal(countNamed(frame, /^VegaMotorMountHousing_Quad_\d{2}$/, { visible: true }), 4);
  assert.equal(countNamed(frame, /VegaCoaxialMotor_/, { total: true }), 0);

  // Standard -> coaxial again -> no motor returns default frame with no stale visuals.
  await harness.selectMotor(COAXIAL_MOTOR_ID);
  assertCoaxialCounts('Quad', 4, 4, 2);
  await harness.clearMotor();
  assert.equal(motorController.getMotors().length, 0);
  assert.equal(propellerController.getPropellers().length, 0);
  assert.equal(countNamed(frame, /^VegaMotor_(?:Quad|Hexa)_\d{2}$/, { total: true }), 0);
  assert.equal(countNamed(frame, /VegaCoaxialPropeller_|VegaPropeller_/, { total: true }), 0);
  assert.equal(Object.values(directMountFrames(frame)).every((state) => state.direct), true);
  assert.equal(Object.entries(directMountFrames(frame))
    .filter(([name]) => name.includes('_Quad_'))
    .every(([, state]) => state.effective), true);
  assert.equal(countNamed(frame, /^VegaStabilizer_Quad_\d{2}$/, { visible: true }), 4);
});

