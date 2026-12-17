import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: [
      "export * from './src/three/scene/vegaFrameController';",
      "export * from './src/three/animationTimings';",
      "export { Group, Object3D, Vector3, Quaternion } from 'three';",
    ].join('\n'),
    resolveDir: fileURLToPath(new URL('../', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const {
  createVegaFrameController, vegaStateForRotorCount,
  VEGA_FRAME_TIMING, SELECTION_TIMING,
  Group, Object3D, Vector3, Quaternion,
} = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`
);

function makeNode(name, position = [0, 0, 0], rotationY = 0) {
  const node = new Object3D();
  node.name = name;
  node.position.set(...position);
  if (rotationY !== 0) {
    node.quaternion.setFromAxisAngle(new Vector3(0, 1, 0), rotationY);
  }
  node.scale.set(1, 1, 1);
  return node;
}

function addSharedBase(root) {
  root.add(makeNode('VegaCore_LowerChassis', [0, 0.41, 0]));
  root.add(makeNode('VegaCore_ArmHubRing', [0, 0.439, 0]));
  root.add(makeNode('VegaCore_PayloadMountPlate', [0, 0.374, 0]));
  root.add(makeNode('VegaCore_PayloadRail_L', [-0.116, 0.342, 0]));
  root.add(makeNode('VegaCore_PayloadRail_R', [0.116, 0.342, 0]));
  root.add(makeNode('VegaLanding_Skid_L', [-0.27, 0.03, 0]));
  root.add(makeNode('VegaLanding_Skid_R', [0.27, 0.03, 0]));
  for (let index = 1; index <= 4; index++) {
    const sign = index <= 2 ? -1 : 1;
    const other = index % 2 === 0 ? 1 : -1;
    root.add(makeNode(`VegaLanding_MountCollar_0${index}`, [sign * 0.2, 0.3, other * 0.2]));
  }
}

function addShell(root, variant) {
  root.add(makeNode(`VegaShell_${variant}`, [0, 0.48, 0]));
  root.add(makeNode(`VegaShell_${variant}_BaseTrim`, [0, 0.46, 0]));
  root.add(makeNode(`VegaShell_${variant}_PanelSeam`, [0, 0.55, 0]));
}

function addRotorLayout(root, layout, angles, rootRadius, tipRadius) {
  for (let index = 1; index <= angles.length; index++) {
    const suffix = String(index).padStart(2, '0');
    const angle = angles[index - 1] * Math.PI / 180;
    const dx = Math.cos(angle);
    const dz = -Math.sin(angle);
    const rotation = layout === 'quad' ? -angle : -angle;
    const arm = makeNode(
      `VegaArm_${suffix}`,
      [dx * rootRadius, 0.436, dz * rootRadius],
      rotation,
    );
    arm.add(makeNode(`VegaArm_${suffix}_ClampLatch`, [0.026, 0, 0.043]));
    root.add(arm);
    root.add(makeNode(
      `VegaMotorMount_${suffix}`,
      [dx * tipRadius, 0.436, dz * tipRadius],
      rotation,
    ));
  }
}

function makeTemplates() {
  const sources = {};
  const buildScene = (layout) => {
    const scene = new Group();
    scene.name = 'Scene';
    const root = new Group();
    root.name = 'Vega_Root';
    scene.add(root);
    addSharedBase(root);
    if (layout === 'core') {
      addShell(root, 'Neutral');
    } else if (layout === 'quad') {
      addShell(root, 'Quad');
      addRotorLayout(root, 'quad', [45, 135, 225, 315], 0.3, 0.94);
    } else {
      addShell(root, 'Hexa');
      addRotorLayout(root, 'hexa', [0, 60, 120, 180, 240, 300], 0.3, 0.94);
    }
    sources[layout] = new Map(root.children.map((node) => [node.name, node]));
    return scene;
  };
  return {
    templates: {
      core: buildScene('core'),
      quad: buildScene('quad'),
      hexa: buildScene('hexa'),
    },
    sources,
  };
}

function snapshotBase(base) {
  return {
    visible: base.visible,
    children: base.children.map((child) => ({
      name: child.name,
      position: child.position.toArray(),
      quaternion: child.quaternion.toArray(),
      scale: child.scale.toArray(),
      visible: child.visible,
      parent: child.parent,
    })),
  };
}

function assertBaseUnchanged(base, initial, label) {
  assert.equal(base.visible, true, `${label}: shared base visible`);
  assert.equal(base.children.length, initial.children.length, `${label}: shared base child count`);
  initial.children.forEach((expected, index) => {
    const actual = base.children[index];
    assert.equal(actual.name, expected.name, `${label}: shared base child identity`);
    assert.equal(actual.parent, base, `${label}: shared base parent`);
    assert.deepEqual(actual.position.toArray(), expected.position,
      `${label}: ${expected.name} position stays fixed`);
    assert.deepEqual(actual.quaternion.toArray(), expected.quaternion,
      `${label}: ${expected.name} rotation stays fixed`);
    assert.deepEqual(actual.scale.toArray(), expected.scale,
      `${label}: ${expected.name} scale stays fixed`);
    assert.equal(actual.visible, expected.visible, `${label}: ${expected.name} visibility`);
  });
}

function isEffectivelyVisible(object, root) {
  let current = object;
  while (current) {
    if (!current.visible) return false;
    if (current === root) return true;
    current = current.parent;
  }
  return false;
}

function visibleNamed(root, pattern) {
  const names = [];
  root.traverse((object) => {
    if (pattern.test(object.name) && isEffectivelyVisible(object, root)) names.push(object.name);
  });
  return names;
}

function assertSettled(controller, expectedShell, expectedArms, label) {
  assert.equal(controller.isAnimating, false, `${label}: animation settled`);
  assert.equal(controller.target, expectedShell, `${label}: target state`);
  assert.equal(controller.getVisibleShell(), expectedShell, `${label}: final enclosure`);
  assert.equal(controller.getVisibleArmCount(), expectedArms, `${label}: final arm count`);
  const visibleShellNames = visibleNamed(
    controller.root, /^VegaShell_(?:Neutral|Quad|Hexa)$/,
  );
  assert.equal(visibleShellNames.length, 1, `${label}: exactly one visible enclosure`);
  const armNames = visibleNamed(controller.root, /^VegaArm_/);
  const mountNames = visibleNamed(controller.root, /^VegaMotorMount_/);
  assert.equal(armNames.length, expectedArms, `${label}: visible arm nodes`);
  assert.equal(mountNames.length, expectedArms, `${label}: visible mount nodes`);
  assert.equal(new Set(armNames).size, armNames.length, `${label}: no duplicate arms`);
  assert.equal(new Set(mountNames).size, mountNames.length, `${label}: no duplicate mounts`);
  const names = [];
  controller.root.traverse((object) => names.push(object.name));
  assert.equal(new Set(names).size, names.length, `${label}: unique persistent object names`);
  const latchNames = visibleNamed(
    controller.root, /^VegaClampLatch_(?:Quad|Hexa)_\d{2}$/,
  );
  assert.equal(latchNames.length, expectedArms, `${label}: one clamp latch per visible arm`);
  for (const name of latchNames) {
    const latch = controller.root.getObjectByName(name);
    assert.equal(latch.rotation.y, 0, `${label}: ${name} seated closed`);
  }

  const stabilizerNames = visibleNamed(
    controller.root, /^VegaStabilizer_(?:Quad|Hexa)_\d{2}$/,
  );
  assert.equal(stabilizerNames.length, expectedArms, `${label}: one stabilizer leg per active arm`);
  const activeCap = expectedShell === 'quad' ? 'Quad' : expectedShell === 'hexa' ? 'Hexa' : undefined;
  if (activeCap) {
    assert.equal(stabilizerNames.every((name) => name.startsWith(`VegaStabilizer_${activeCap}_`)), true,
      `${label}: stabilizers follow the active layout`);
    for (const name of stabilizerNames) {
      const foot = controller.root.getObjectByName(`${name}_Foot`);
      assert.ok(foot, `${label}: ${name} green foot exists`);
      foot.geometry.computeBoundingBox();
      assert.ok(Math.abs(foot.geometry.boundingBox.min.y - 0.105) < 1e-5,
        `${label}: ${name} foot stops clearly above the skid landing plane`);
      assert.ok(controller.root.getObjectByName(`${name}_Metal`), `${label}: ${name} brace hardware exists`);
      assert.ok(controller.root.getObjectByName(`${name}_Graphite`), `${label}: ${name} strut body exists`);
    }
  } else {
    assert.deepEqual(stabilizerNames, [], `${label}: no stabilizers in core`);
  }

  for (const groupName of [
    'VegaShellGroup_Neutral', 'VegaShellGroup_Quad', 'VegaShellGroup_Hexa',
  ]) {
    const group = controller.root.getObjectByName(groupName);
    assert.ok(group, `${label}: ${groupName} exists`);
    assert.equal(group.position.length(), 0, `${label}: ${groupName} seated transform`);
  }
  for (const object of controller.root.children) {
    if (!object.name.startsWith('VegaRotorUnit_')) continue;
    assert.equal(object.position.length(), 0, `${label}: ${object.name} seated transform`);
    const layoutMatches = (expectedShell === 'quad' && object.name.includes('_Quad_'))
      || (expectedShell === 'hexa' && object.name.includes('_Hexa_'));
    assert.equal(object.visible, layoutMatches, `${label}: ${object.name} visibility`);
  }
}

function advance(controller, step = 1 / 60, onStep) {
  let guard = 0;
  while (controller.isAnimating && guard++ < 600) {
    controller.update(step);
    onStep?.();
  }
  assert.equal(controller.isAnimating, false, 'animation reached final state');
}

function assertActiveArmTransforms(controller, templatesMap, layout, count, label) {
  const cap = layout === 'quad' ? 'Quad' : 'Hexa';
  for (let index = 1; index <= count; index++) {
    const indexText = String(index).padStart(2, '0');
    const arm = controller.root.getObjectByName(`VegaArm_${cap}_${indexText}`);
    const mount = controller.root.getObjectByName(`VegaMotorMount_${cap}_${indexText}`);
    assert.ok(arm && mount, `${label}: ${cap} rotor ${index} exists`);
    const sourceArm = templatesMap[layout].get(`VegaArm_${indexText}`);
    const sourceMount = templatesMap[layout].get(`VegaMotorMount_${indexText}`);
    assert.ok(sourceArm && sourceMount, `${label}: template rotor ${index}`);
    assert.deepEqual(arm.position.toArray(), sourceArm.position.toArray(),
      `${label}: arm ${index} final position`);
    assert.deepEqual(arm.quaternion.toArray(), sourceArm.quaternion.toArray(),
      `${label}: arm ${index} final rotation`);
    assert.deepEqual(arm.scale.toArray(), sourceArm.scale.toArray(),
      `${label}: arm ${index} final scale`);
    assert.deepEqual(mount.position.toArray(), sourceMount.position.toArray(),
      `${label}: mount ${index} final position`);
    assert.deepEqual(mount.quaternion.toArray(), sourceMount.quaternion.toArray(),
      `${label}: mount ${index} final rotation`);
  }
}

test('VEGA starts in neutral core with zero arms and one persistent shared chassis', () => {
  const { templates } = makeTemplates();
  const controller = createVegaFrameController(templates, 'core');
  assert.equal(controller.root.name, 'Vega_Root');
  assert.equal(controller.isAnimating, false);
  assert.equal(controller.duration, 0);
  assert.equal(controller.target, 'core');
  assert.equal(controller.getVisibleShell(), 'core');
  assert.equal(controller.getVisibleArmCount(), 0);
  assert.equal(visibleNamed(controller.root, /^VegaArm_/).length, 0);
  assert.equal(visibleNamed(controller.root, /^VegaMotorMount_/).length, 0);
  const base = controller.root.getObjectByName('VegaSharedBase');
  assert.ok(base?.getObjectByName('VegaCore_LowerChassis'));
  assert.ok(base?.getObjectByName('VegaCore_PayloadMountPlate'));
  assert.ok(base?.getObjectByName('VegaLanding_Skid_L'));
  assert.ok(base?.getObjectByName('VegaLanding_Skid_R'));
  assert.equal(base.children.filter((child) => /^VegaLanding_Skid_/.test(child.name)).length, 2);
  assert.equal(vegaStateForRotorCount(undefined), 'core');
  assert.equal(vegaStateForRotorCount(4), 'quad');
  assert.equal(vegaStateForRotorCount(6), 'hexa');
  assert.equal(vegaStateForRotorCount(8), 'core');
});

test('VEGA performs all six modular transitions with correct shells, arms and stationary shared chassis', () => {
  const { templates, sources } = makeTemplates();
  const controller = createVegaFrameController(templates, 'core');
  const base = controller.root.getObjectByName('VegaSharedBase');
  const baseInitial = snapshotBase(base);
  const initialRootChildren = [...controller.root.children];
  const initialRoot = controller.root;

  const armCounts = { core: 0, quad: 4, hexa: 6 };
  const transitions = [
    ['core', 'quad', 4, [0.8, 1.2], 0.85],
    ['quad', 'hexa', 6, [1.2, 1.8], 1.28],
    ['hexa', 'quad', 4, [1.2, 1.8], 1.28],
    ['quad', 'core', 0, [0.8, 1.2], 0.87],
    ['core', 'hexa', 6, [0.8, 1.2], 0.91],
    ['hexa', 'core', 0, [0.8, 1.2], 0.93],
  ];

  for (const [from, to, arms, range, expectedDuration] of transitions) {
    assert.equal(controller.getVisibleShell(), from, `${from}->${to}: start shell`);
    controller.setTarget(to);
    assert.equal(controller.isAnimating, true, `${from}->${to}: starts animation`);
    assert.equal(controller.target, to, `${from}->${to}: target`);
    assert.ok(controller.duration >= range[0] && controller.duration <= range[1],
      `${from}->${to}: duration ${controller.duration.toFixed(2)} s in range`);
    assert.ok(Math.abs(controller.duration - expectedDuration) < 0.02,
      `${from}->${to}: configured duration ${expectedDuration} s`);

    let maxVisibleShells = 0;
    let maxVisibleArms = 0;
    advance(controller, 1 / 60, () => {
      const visibleShells = visibleNamed(
        controller.root, /^VegaShell_(?:Neutral|Quad|Hexa)$/,
      );
      maxVisibleShells = Math.max(maxVisibleShells, visibleShells.length);
      assert.ok(visibleShells.length <= 1,
        `${from}->${to}: never shows duplicate shells`);
      const visibleArms = visibleNamed(controller.root, /^VegaArm_/);
      maxVisibleArms = Math.max(maxVisibleArms, visibleArms.length);
      assert.ok(visibleArms.length <= 6, `${from}->${to}: no duplicate arms`);
      const quadArms = visibleNamed(controller.root, /^VegaArm_Quad_/).length;
      const hexaArms = visibleNamed(controller.root, /^VegaArm_Hexa_/).length;
      assert.ok(quadArms === 0 || hexaArms === 0,
        `${from}->${to}: obsolete arms clear before the new arm layout appears`);
      assert.equal(controller.root, initialRoot, `${from}->${to}: persistent root`);
      assertBaseUnchanged(base, baseInitial, `${from}->${to}`);
      assert.deepEqual(controller.root.children, initialRootChildren,
        `${from}->${to}: persistent child set`);
    });
    assert.ok(controller.duration > 0, `${from}->${to}: positive duration`);
    assert.ok(maxVisibleShells <= 1, `${from}->${to}: single shell`);
    assert.ok(maxVisibleArms <= Math.max(armCounts[from], armCounts[to]),
      `${from}->${to}: bounded visible arms`);
    assertSettled(controller, to, arms, `${from}->${to}`);
    assertBaseUnchanged(base, baseInitial, `${from}->${to} settled`);
    if (to !== 'core') {
      assertActiveArmTransforms(controller, sources, to, arms, `${from}->${to}`);
    }
  }
});

test('VEGA arm clamp latches open before removal and close after arm seating', () => {
  const { templates } = makeTemplates();
  const controller = createVegaFrameController(templates, 'core');

  // Install: arms approach with the latch open, then the latch closes at seat.
  controller.setTarget('quad');
  controller.seek(0.24 + 0.52 * 0.35);
  const installingLatch = controller.root.getObjectByName('VegaClampLatch_Quad_01');
  const installingUnit = controller.root.getObjectByName('VegaRotorUnit_Quad_01');
  assert.ok(installingLatch, 'installing arm exposes clamp latch');
  assert.ok(installingLatch.rotation.y < -0.5,
    'latch stays open while arm is still approaching');
  assert.ok(installingUnit.position.length() > 0.02,
    'arm is still sliding toward its base while latch is open');
  controller.seek(0.24 + 0.52 * 0.96);
  assert.ok(Math.abs(installingLatch.rotation.y) < 0.15,
    'latch closes at the end of arm seating');
  assert.ok(installingUnit.position.length() < 0.005,
    'arm is nearly seated when latch closes');
  controller.finish();

  // Removal: latch releases before arm travels away from base.
  controller.setTarget('core');
  controller.seek(0.08);
  const removingLatch = controller.root.getObjectByName('VegaClampLatch_Quad_01');
  const removingUnit = controller.root.getObjectByName('VegaRotorUnit_Quad_01');
  assert.ok(removingLatch, 'removing arm exposes clamp latch');
  assert.ok(removingLatch.rotation.y < -0.5,
    'latch is nearly fully released early in removal');
  assert.ok(removingUnit.position.length() < 0.035,
    'latch releases before arm has travelled far');
  controller.seek(0.25);
  assert.ok(removingLatch.rotation.y < -0.5, 'latch remains open as arm clears base');
  assert.ok(removingUnit.position.length() > 0.10,
    'arm travels clear after latch release');
  controller.finish();
  assertSettled(controller, 'core', 0, 'clamp animation settles core');
  for (const latch of controller.root.children) {
    const candidates = [];
    latch.traverse((part) => {
      if (/^VegaClampLatch_(?:Quad|Hexa)_\d{2}$/.test(part.name)) candidates.push(part);
    });
    for (const part of candidates) assert.equal(part.rotation.y, 0, 'hidden latches reset closed');
  }
});

test('VEGA rapid switching cancels obsolete transitions and settles on the latest target', () => {
  const { templates } = makeTemplates();
  const controller = createVegaFrameController(templates, 'core');
  const base = controller.root.getObjectByName('VegaSharedBase');
  const baseInitial = snapshotBase(base);
  const root = controller.root;
  const childSet = [...controller.root.children];

  controller.setTarget('quad');
  assert.ok(Math.abs(controller.duration - 0.85) < 1e-9);
  controller.update(0.2);
  assert.equal(controller.isAnimating, true);
  controller.setTarget('hexa');
  assert.equal(controller.target, 'hexa');
  assert.equal(controller.isAnimating, true);
  assert.equal(controller.getVisibleShell(), 'quad');
  controller.update(0.16);
  controller.setTarget('quad');
  controller.update(0.08);
  controller.setTarget('core');
  assert.equal(controller.target, 'core');
  // Old callbacks/motions are gone: settling reaches the latest target only.
  advance(controller, 1 / 60, () => {
    assertBaseUnchanged(base, baseInitial, 'rapid switch');
    assert.equal(controller.root, root);
  });
  assertSettled(controller, 'core', 0, 'rapid core');
  assert.equal(controller.update(10), false);
  assertSettled(controller, 'core', 0, 'no stale updates');

  // Mid-flight replacement: only the latest (Hexa) arrangement remains.
  controller.setTarget('quad');
  controller.update(0.25);
  assert.ok(visibleNamed(controller.root, /^VegaArm_/).length <= 4);
  controller.setTarget('hexa');
  advance(controller, 1 / 60, () => {
    assert.ok(visibleNamed(controller.root, /^VegaArm_/).length <= 6);
    assert.ok(visibleNamed(controller.root, /^VegaArm_Quad_/).length <= 4);
  });
  assertSettled(controller, 'hexa', 6, 'latest hexa wins');
  assert.deepEqual(controller.root.children, childSet, 'persistent child set');
  assertBaseUnchanged(base, baseInitial, 'latest hexa base');
});

test('VEGA seek, finish and cancel complete cleanly without stale geometry', () => {
  const { templates } = makeTemplates();
  const controller = createVegaFrameController(templates, 'core');
  controller.setTarget('quad');
  assert.equal(controller.seek(0.1), true);
  assert.equal(controller.isAnimating, true);
  assert.equal(controller.seek(10), true);
  assert.equal(controller.isAnimating, false);
  assertSettled(controller, 'quad', 4, 'seek quad');
  assert.equal(controller.seek(1), false);

  controller.setTarget('hexa');
  controller.update(0.2);
  controller.cancel();
  assert.equal(controller.isAnimating, false);
  assertSettled(controller, 'hexa', 6, 'cancel settles latest');
  assert.equal(controller.update(1), false);

  controller.setTarget('core');
  controller.finish();
  assertSettled(controller, 'core', 0, 'finish core');
});

test('VEGA timing constants stay centralized and Aster timing remains unchanged', () => {
  assert.ok(VEGA_FRAME_TIMING.armInstall > 0);
  assert.ok(VEGA_FRAME_TIMING.armRemove > 0);
  assert.ok(VEGA_FRAME_TIMING.shellLift > 0);
  assert.ok(VEGA_FRAME_TIMING.shellSeat > 0);
  assert.ok(VEGA_FRAME_TIMING.armStagger > 0 && VEGA_FRAME_TIMING.armStagger < 0.1);
  assert.equal(SELECTION_TIMING.frame.speed, 4.8);
});
