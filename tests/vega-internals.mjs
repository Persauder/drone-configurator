import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import * as THREE from 'three';

const root = fileURLToPath(new URL('../', import.meta.url));
const bundle = await build({
  stdin: {
    contents: [
      "export { createVegaShellController } from './src/three/scene/vegaShellController';",
      "export { createVegaFrameController } from './src/three/scene/vegaFrameController';",
      "export { createVegaInternalsController } from './src/three/components/vegaInternalsController';",
      "export { createVegaAvionicsDetails } from './src/three/scene/vegaAvionics';",
      "export { VEGA_INTERNAL_KIT_PATH, VEGA_INTERNAL_SLOTS, VEGA_INTERNAL_REQUIRED_ORDER, VEGA_SHELL_TIMING } from './src/three/vegaInternalModels';",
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
const api = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`
);
const {
  createVegaShellController, createVegaFrameController, createVegaInternalsController,
  createVegaAvionicsDetails, VEGA_INTERNAL_KIT_PATH, VEGA_INTERNAL_SLOTS,
  VEGA_INTERNAL_REQUIRED_ORDER, VEGA_SHELL_TIMING,
  Group, Object3D, Vector3, PerspectiveCamera, Box3,
} = api;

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

function makeCameraHarness() {
  const camera = new PerspectiveCamera(45, 1, 0.03, 100);
  camera.position.set(2.4, 1.9, 2.8);
  const controls = {
    target: new Vector3(0, 0.35, 0),
    minDistance: 1.2,
    updates: 0,
    update() { this.updates += 1; },
  };
  return { camera, controls };
}

function createInternalsHarness(initial = 'quad', options = {}) {
  const frame = createVegaFrameController(makeVegaTemplates(), initial);
  const { camera, controls } = makeCameraHarness();
  let rotorCount = initial === 'hexa' ? 6 : (options.rotorCount ?? 4);
  let coaxial = options.coaxial === true;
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

function wrapperByName(internalsRoot, name) {
  return internalsRoot.children.find((child) => child.name === name);
}

function parseGlb(bytes) {
  assert.equal(bytes.readUInt32LE(0), 0x46546c67);
  const length = bytes.readUInt32LE(12);
  return JSON.parse(bytes.subarray(20, 20 + length).toString('utf8'));
}

test('shared VEGA shell controller supports open, close, cancel and restore', () => {
  const applied = [];
  const shell = createVegaShellController({
    apply: (amount) => applied.push(amount),
    openSeconds: 0.34,
    closeSeconds: 0.30,
  });
  assert.equal(shell.amount, 0);
  assert.equal(shell.targetOpen, false);
  shell.open();
  assert.equal(shell.isAnimating, true);
  assert.equal(shell.targetOpen, true);
  for (let i = 0; i < 120 && shell.isAnimating; i += 1) shell.update(1 / 60);
  assert.equal(shell.amount, 1);
  assert.equal(shell.isAnimating, false);

  shell.close();
  assert.equal(shell.targetOpen, false);
  shell.update(0.08);
  assert.ok(shell.amount > 0 && shell.amount < 1);
  const held = shell.amount;
  shell.cancel();
  assert.equal(shell.isAnimating, false);
  assert.equal(shell.amount, held, 'cancel holds current pose without stale updates');
  assert.equal(shell.update(1), false);
  assert.equal(shell.amount, held);

  shell.restore();
  assert.equal(shell.amount, 0);
  assert.equal(shell.targetOpen, false);
  shell.open();
  shell.update(0.12);
  shell.restore();
  assert.equal(shell.amount, 0, 'restore seats the cover closed immediately');
  assert.equal(applied.at(-1), 0);
});

test('white shell moves independently of chassis, arms and internal electronics root', () => {
  const frame = createVegaFrameController(makeVegaTemplates(), 'quad');
  const shellGroup = frame.root.getObjectByName('VegaShellGroup_Quad');
  const base = frame.root.getObjectByName('VegaSharedBase');
  const arm = frame.root.getObjectByName('VegaArm_Quad_01');
  const internal = frame.internalElectronicsRoot;
  assert.ok(shellGroup && base && arm && internal);
  assert.equal(internal.name, 'VegaInternalElectronics');
  assert.equal(internal.parent, frame.root);
  const baseBefore = base.position.clone();
  const armBefore = arm.position.clone();
  const internalBefore = internal.position.clone();

  frame.openShell();
  assert.equal(frame.isShellOpen(), true);
  assert.equal(frame.isShellAnimating(), true);
  frame.update(0.10);
  assert.ok(shellGroup.position.y > 0 && shellGroup.position.z < 0,
    'open shell lifts and slides clear of the bay');
  assert.deepEqual(base.position.toArray(), baseBefore.toArray(), 'chassis stays fixed');
  assert.deepEqual(arm.position.toArray(), armBefore.toArray(), 'arms stay fixed');
  assert.deepEqual(internal.position.toArray(), internalBefore.toArray(),
    'installed electronics root stays fixed');
  frame.update(1);
  assert.equal(frame.getShellOpenAmount(), 1);
  assert.equal(shellGroup.position.y, VEGA_SHELL_TIMING.liftHeight);
  assert.equal(shellGroup.position.z, -VEGA_SHELL_TIMING.slideBack);
  frame.closeShell();
  frame.update(1);
  assert.equal(frame.getShellOpenAmount(), 0);
  assert.ok(Math.abs(shellGroup.position.x) < 1e-9
    && Math.abs(shellGroup.position.y) < 1e-9
    && Math.abs(shellGroup.position.z) < 1e-9, 'closed shell seats back on the chassis');

  // Restore also seats any partially open cover, and layout changes reset it.
  frame.openShell();
  frame.update(0.05);
  frame.cancelShell();
  assert.ok(frame.getShellOpenAmount() > 0 && frame.getShellOpenAmount() < 1);
  frame.restoreShell();
  assert.equal(frame.getShellOpenAmount(), 0);
  frame.openShell();
  frame.update(1);
  frame.setTarget('hexa');
  assert.equal(frame.getShellOpenAmount(), 0);
  assert.equal(frame.isShellOpen(), false);
  frame.finish();
});

test('VEGA required internal electronics mount automatically with one shell open/close and camera restore', async () => {
  const { frame, internals, camera, controls } = createInternalsHarness('quad');
  let opens = 0;
  let closes = 0;
  const originalOpen = frame.openShell.bind(frame);
  const originalClose = frame.closeShell.bind(frame);
  frame.openShell = () => { opens += 1; originalOpen(); };
  frame.closeShell = () => { closes += 1; originalClose(); };
  const startCamera = camera.position.clone();
  const startTarget = controls.target.clone();
  const startMin = controls.minDistance;

  await internals.mountRequired();
  const internalRoot = frame.internalElectronicsRoot;
  assert.ok(wrapperByName(internalRoot, 'VegaInternalBay'), 'bay tray present');
  for (const key of VEGA_INTERNAL_REQUIRED_ORDER) {
    const wrapper = wrapperByName(internalRoot, VEGA_INTERNAL_SLOTS[key].runtimeName);
    assert.ok(wrapper, `${key}: required internal object exists automatically`);
    assert.equal(wrapper.userData.vegaInternalElectronics, true);
    assert.equal(wrapper.parent, internalRoot, `${key}: separate modular root object`);
    assert.equal(wrapper.userData.role, VEGA_INTERNAL_SLOTS[key].role);
    assert.equal(wrapper.children.length, 1, `${key}: modular visual child`);
  }
  assert.equal(wrapperByName(internalRoot, 'VegaInternal_ESC'), undefined,
    'ESC appears only after selection');
  assert.equal(wrapperByName(internalRoot, 'VegaInternal_Battery'), undefined,
    'battery appears only after selection');
  assert.equal(internals.isActive(), true, 'installation sequence is active');
  assert.ok(frame.isShellOpen(), 'cover lifts for automatic required installation');
  assert.equal(opens, 1, 'cover opens once for the whole required-electronics batch');
  assert.equal(closes, 0, 'cover stays open while installing required components');

  let shellWasOpen = false;
  advance(frame, internals, 2, 1 / 60, () => {
    if (frame.getShellOpenAmount() > 0.5) shellWasOpen = true;
  });
  assert.equal(shellWasOpen, true);
  assert.equal(internals.isActive(), false);
  assert.equal(opens, 1, 'automatic required batch opens the cover once');
  assert.equal(closes, 1, 'automatic required batch closes the cover once');
  assert.equal(frame.isShellOpen(), false);
  assert.equal(frame.getShellOpenAmount(), 0);
  assert.deepEqual(camera.position.toArray(), startCamera.toArray(), 'previous camera view restored');
  assert.deepEqual(controls.target.toArray(), startTarget.toArray());
  assert.equal(controls.minDistance, startMin);

  for (const key of VEGA_INTERNAL_REQUIRED_ORDER) {
    const name = VEGA_INTERNAL_SLOTS[key].runtimeName;
    const wrapper = wrapperByName(internalRoot, name);
    assert.equal(wrapper.visible, true, `${name}: visible after seating`);
    assert.deepEqual(wrapper.position.toArray(), [...VEGA_INTERNAL_SLOTS[key].slot],
      `${name}: seated in its visual slot`);
    assert.deepEqual(wrapper.scale.toArray(), [1, 1, 1]);
    assert.equal(wrapper.getObjectByName(`${name}_Visual`) !== undefined, true);
  }
  const antenna = wrapperByName(internalRoot, 'VegaExternal_RCAntenna');
  assert.ok(antenna.position.z < -0.1, 'external RC antenna sits near the rear of the shell');
  const antennaBox = new Box3().setFromObject(antenna);
  assert.ok(antennaBox.max.y > 0.60, 'antenna tip rises visibly above the closed white shell');
  assert.equal(antenna.userData.role, 'rc-antenna-companion');

  // The clean white top deck has no external GNSS puck / IMU service hatch.
  const avionics = createVegaAvionicsDetails();
  const avionicsNames = [];
  avionics.traverse((part) => avionicsNames.push(part.name));
  for (const removed of ['VegaAvionics_GNSSPuck', 'VegaAvionics_IMUPlate',
    'VegaAvionics_IMUBase', 'VegaAvionics_IMUStatus']) {
    assert.equal(avionicsNames.includes(removed), false, `${removed}: removed from top deck`);
  }
  assert.ok(avionicsNames.includes('VegaAvionics_AvionicsBay_L'));
  assert.ok(avionicsNames.includes('VegaAvionics_StructuralBrace_Front'));
});

test('selected ESC and battery appear only after selection, animate internally, and replace without duplicates', async () => {
  const { frame, internals, camera, controls } = createInternalsHarness('quad');
  const startCamera = camera.position.clone();
  const startTarget = controls.target.clone();
  let opens = 0;
  let closes = 0;
  const originalOpen = frame.openShell.bind(frame);
  const originalClose = frame.closeShell.bind(frame);
  frame.openShell = () => { opens += 1; originalOpen(); };
  frame.closeShell = () => { closes += 1; originalClose(); };
  await internals.mountRequired();
  advance(frame, internals, 2);
  opens = 0;
  closes = 0;

  await internals.setSelectedEsc('esc-v70');
  const internalRoot = frame.internalElectronicsRoot;
  assert.ok(wrapperByName(internalRoot, 'VegaInternal_ESC'), 'selected ESC instantiated internally');
  assert.equal(wrapperByName(internalRoot, 'VegaInternal_ESC').userData.selectedCatalogId, 'esc-v70');
  assert.equal(wrapperByName(internalRoot, 'VegaInternal_ESC').userData.selectedCatalogName, 'V70');
  assert.equal(wrapperByName(internalRoot, 'VegaInternal_Battery'), undefined);
  assert.equal(wrapperByName(internalRoot, 'VegaInternal_ESC').children.length, 4,
    'Quad individual ESC is shown as 4 separate modules in the grouped bank');
  advance(frame, internals, 1.6);
  assert.equal(internals.isActive(), false);
  assert.equal(opens, 1);
  assert.equal(closes, 1);
  assert.deepEqual(camera.position.toArray(), startCamera.toArray());
  assert.deepEqual(controls.target.toArray(), startTarget.toArray());
  assert.deepEqual(wrapperByName(internalRoot, 'VegaInternal_ESC').position.toArray(),
    [...VEGA_INTERNAL_SLOTS.esc.slot]);

  // Rapid ESC replacement mid-animation leaves only the latest module.
  const firstPromise = internals.setSelectedEsc('esc-v55');
  await firstPromise;
  advance(frame, internals, 0.12);
  const oldEsc = wrapperByName(internalRoot, 'VegaInternal_ESC');
  await internals.setSelectedEsc('esc-v70');
  assert.equal(oldEsc.parent, null, 'obsolete ESC visual removed cleanly');
  const escObjects = internalRoot.children.filter((child) => child.name === 'VegaInternal_ESC');
  assert.equal(escObjects.length, 1, 'no duplicate ESC objects after rapid switch');
  assert.equal(escObjects[0].userData.selectedCatalogId, 'esc-v70');
  advance(frame, internals, 1.8);
  assert.equal(internals.isActive(), false);
  assert.equal(frame.isShellOpen(), false);
  assert.equal(frame.getShellOpenAmount(), 0);
  assert.deepEqual(camera.position.toArray(), startCamera.toArray());
  assert.equal(escObjects[0].parent, internalRoot);
  assert.equal(internalRoot.children.filter((child) => child.name === 'VegaInternal_ESC').length, 1);

  // Battery selection mirrors ESC; switching and removing leaves no stale object.
  await internals.setSelectedBattery('battery-b6-10000');
  const batteryWrapper = wrapperByName(internalRoot, 'VegaInternal_Battery');
  assert.equal(batteryWrapper.userData.selectedCatalogId, 'battery-b6-10000');
  assert.equal(batteryWrapper.userData.selectedCatalogName, 'B6 10000');
  assert.ok(batteryWrapper.getObjectByName('VegaBattery_B6_10000_Case'),
    'selected battery uses its own VEGA GLB');
  advance(frame, internals, 1.8);
  assert.equal(internals.getMountedBatteryId(), 'battery-b6-10000');
  await internals.setSelectedBattery('battery-b8-12000');
  const b8Wrapper = wrapperByName(internalRoot, 'VegaInternal_Battery');
  assert.equal(b8Wrapper.userData.selectedCatalogId, 'battery-b8-12000');
  assert.ok(b8Wrapper.getObjectByName('VegaBattery_B8_12000_Case'));
  assert.equal(b8Wrapper.getObjectByName('VegaBattery_B6_10000_Case'), undefined);
  advance(frame, internals, 1.8);
  assert.equal(internals.getMountedBatteryId(), 'battery-b8-12000');
  assert.equal(internalRoot.children.filter((child) => child.name === 'VegaInternal_Battery').length, 1);
  assert.deepEqual(wrapperByName(internalRoot, 'VegaInternal_Battery').position.toArray(),
    [...VEGA_INTERNAL_SLOTS.battery.slot]);
  await internals.setSelectedBattery(undefined);
  assert.equal(wrapperByName(internalRoot, 'VegaInternal_Battery'), undefined);
  await internals.setSelectedEsc(undefined);
  assert.equal(wrapperByName(internalRoot, 'VegaInternal_ESC'), undefined);
  assert.equal(internalRoot.children.length, 5,
    'bay tray + three required components + antenna companion; no selected ESC/battery');
  assert.equal(wrapperByName(internalRoot, 'VegaInternalBay') !== undefined, true);
});

test('VEGA battery family loads each own GLB, removes replaced packs, focuses its slot and supports layouts/coaxial metadata', async () => {
  const harness = createInternalsHarness('quad');
  const { frame, internals, camera, controls, setRotorCount, setCoaxial } = harness;
  const internalRoot = frame.internalElectronicsRoot;
  const startCamera = camera.position.clone();
  const startTarget = controls.target.clone();
  let opens = 0;
  let closes = 0;
  const originalOpen = frame.openShell.bind(frame);
  const originalClose = frame.closeShell.bind(frame);
  frame.openShell = () => { opens += 1; originalOpen(); };
  frame.closeShell = () => { closes += 1; originalClose(); };
  await internals.mountRequired();
  advance(frame, internals, 2);
  opens = 0;
  closes = 0;

  const expectedSlotWorld = new Vector3(...VEGA_INTERNAL_SLOTS.battery.slot);
  const expectBattery = async (id, label, rootName, ledCount) => {
    await internals.setSelectedBattery(id);
    const wrapper = wrapperByName(internalRoot, 'VegaInternal_Battery');
    assert.ok(wrapper, `${id}: wrapper exists`);
    assert.equal(wrapper.userData.selectedCatalogId, id);
    assert.equal(wrapper.userData.selectedCatalogName, label);
    assert.equal(wrapper.userData.replaceable, true);
    assert.equal(wrapper.children.length, 1, `${id}: independent battery visual object`);
    assert.ok(wrapper.getObjectByName(`${rootName}_Case`), `${id}: own case GLB`);
    assert.ok(wrapper.getObjectByName(`${rootName}_HandleGrip`), `${id}: carrying handle`);
    assert.ok(wrapper.getObjectByName(`${rootName}_LEDPanel`), `${id}: LED indicator`);
    assert.ok(wrapper.getObjectByName(`${rootName}_ConnectorGuard`), `${id}: protected connector`);
    assert.ok(wrapper.getObjectByName(`${rootName}_LED_0${ledCount}`));
    assert.equal(wrapper.getObjectByName(`${rootName}_LED_0${ledCount + 1}`), undefined);
    assert.equal(internalRoot.children.filter((child) => child.name === 'VegaInternal_Battery').length, 1,
      `${id}: no duplicate battery`);
    assert.equal(internals.isActive(), true);
    assert.equal(frame.isShellOpen(), true);
    // During installation the camera moves toward the internal battery slot,
    // while the battery wrapper is hidden/not yet seated until installed.
    advance(frame, internals, 0.45);
    const targetWorld = new Vector3(...VEGA_INTERNAL_SLOTS.battery.slot);
    targetWorld.y += 0.020;
    assert.ok(controls.target.distanceTo(targetWorld) < 0.08,
      `${id}: camera focuses on internal battery slot`);
    assert.ok(camera.position.distanceTo(startCamera) > 0.05);
    advance(frame, internals, 1.6);
    assert.equal(internals.isActive(), false);
    assert.equal(opens, 1);
    assert.equal(closes, 1);
    assert.equal(frame.isShellOpen(), false);
    assert.equal(frame.getShellOpenAmount(), 0);
    assert.deepEqual(wrapper.position.toArray(), [...VEGA_INTERNAL_SLOTS.battery.slot]);
    assert.equal(wrapper.visible, true);
    assert.deepEqual(camera.position.toArray(), startCamera.toArray());
    assert.deepEqual(controls.target.toArray(), startTarget.toArray());
    opens = 0;
    closes = 0;
  };

  await expectBattery('battery-b6-10000', 'B6 10000', 'VegaBattery_B6_10000', 3);
  await expectBattery('battery-b8-12000', 'B8 12000', 'VegaBattery_B8_12000', 4);
  const oldBattery = wrapperByName(internalRoot, 'VegaInternal_Battery');
  await internals.setSelectedBattery('battery-b12-16000');
  assert.equal(oldBattery.parent, null, 'previous battery removed before new battery installs');
  assert.equal(wrapperByName(internalRoot, 'VegaInternal_Battery')
    .getObjectByName('VegaBattery_B12_16000_Case') !== undefined, true);
  advance(frame, internals, 1.8);
  assert.equal(wrapperByName(internalRoot, 'VegaInternal_Battery')
    .getObjectByName('VegaBattery_B12_16000_Latch_L_01') !== undefined, true);

  // Rapid switching mid-animation leaves only the latest battery visual.
  await internals.setSelectedBattery('battery-b6-10000');
  advance(frame, internals, 0.12);
  await internals.setSelectedBattery('battery-b12-16000');
  assert.equal(internalRoot.children.filter((child) => child.name === 'VegaInternal_Battery').length, 1);
  assert.equal(internals.getMountedBatteryId(), 'battery-b12-16000');
  advance(frame, internals, 1.8);
  assert.equal(frame.isShellOpen(), false);
  assert.deepEqual(camera.position.toArray(), startCamera.toArray());

  // Hexa and conceptual coaxial layouts keep the independent battery mounted.
  setRotorCount(6);
  setCoaxial(true);
  await internals.refreshLayout();
  const battery = wrapperByName(internalRoot, 'VegaInternal_Battery');
  assert.ok(battery);
  assert.equal(battery.userData.selectedCatalogId, 'battery-b12-16000');
  assert.equal(battery.userData.coaxialConcept, true);
  assert.equal(battery.userData.quantitySemantics, 'conceptual-coaxial-unavailable');
  assert.equal(internalRoot.children.filter((child) => child.name === 'VegaInternal_Battery').length, 1);
  assert.ok(wrapperByName(internalRoot, 'VegaInternal_ESC') === undefined);
  assert.ok(wrapperByName(internalRoot, 'VegaInternal_FlightController'));
  assert.ok(wrapperByName(internalRoot, 'VegaInternal_GNSS'));
  assert.ok(wrapperByName(internalRoot, 'VegaInternal_RCReceiver'));
  assert.ok(wrapperByName(internalRoot, 'VegaExternal_RCAntenna'));

  // Closed white shell keeps the battery hidden inside; Show Internals reveals it.
  internals.showInternals();
  advance(frame, internals, 0.5);
  assert.equal(frame.getShellOpenAmount(), 1);
  assert.equal(wrapperByName(internalRoot, 'VegaInternal_Battery').visible, true);
  internals.closeInternals();
  advance(frame, internals, 1.0);
  assert.equal(frame.getShellOpenAmount(), 0);
  assert.deepEqual(camera.position.toArray(), startCamera.toArray());
});

test('VEGA ESC family maps each catalog ID to its own distinct GLB and preserves individual grouped quantity semantics', async () => {
  const { frame, internals, camera, controls, setRotorCount, setCoaxial } = createInternalsHarness('quad');
  const startCamera = camera.position.clone();
  const startTarget = controls.target.clone();
  await internals.mountRequired();
  advance(frame, internals, 2);
  const internalRoot = frame.internalElectronicsRoot;

  const expectEsc = async (id, label, bodyName, moduleCount) => {
    await internals.setSelectedEsc(id);
    const wrapper = wrapperByName(internalRoot, 'VegaInternal_ESC');
    assert.ok(wrapper, `${id}: wrapper exists`);
    assert.equal(wrapper.userData.selectedCatalogId, id);
    assert.equal(wrapper.userData.selectedCatalogName, label);
    assert.equal(wrapper.userData.escTopology, 'individual');
    assert.equal(wrapper.userData.escGroupedPresentation, true);
    assert.equal(wrapper.userData.escVisualModuleCount, moduleCount);
    assert.equal(wrapper.children.length, moduleCount,
      `${id}: ${moduleCount} separate individual ESC module objects`);
    for (let index = 0; index < moduleCount; index += 1) {
      const module = wrapper.getObjectByName(
        `VegaInternal_ESC_${String(index + 1).padStart(2, '0')}`,
      );
      assert.ok(module, `${id}: module ${index + 1}`);
      assert.equal(module.userData.selectedCatalogId, id);
      assert.equal(module.userData.escTopology, 'individual');
      assert.equal(module.userData.escModuleIndex, index + 1);
      assert.ok(module.getObjectByName(bodyName), `${id}: own GLB body in module ${index + 1}`);
    }
    assert.equal(internalRoot.children.filter((child) => child.name === 'VegaInternal_ESC').length, 1,
      `${id}: no duplicate grouped ESC wrapper`);
    advance(frame, internals, 1.8);
    assert.equal(frame.isShellOpen(), false);
    assert.equal(frame.getShellOpenAmount(), 0);
    assert.deepEqual(camera.position.toArray(), startCamera.toArray());
    assert.deepEqual(controls.target.toArray(), startTarget.toArray());
    return wrapper;
  };

  const quadV40 = await expectEsc('esc-v40', 'V40', 'VegaESC_V40_Body', 4);
  assert.equal(quadV40.userData.escPhysicalQuantity, 4);
  assert.equal(quadV40.userData.escQuantitySemantics, 'individual-per-arm');
  const quadV55 = await expectEsc('esc-v55', 'V55', 'VegaESC_V55_Body', 4);
  assert.equal(quadV55.getObjectByName('VegaInternal_ESC_01')
    .getObjectByName('VegaESC_V55_CoolingFin_09') !== undefined, true);
  const quadV70 = await expectEsc('esc-v70', 'V70', 'VegaESC_V70_CentralBody', 4);
  assert.equal(quadV70.getObjectByName('VegaInternal_ESC_01')
    .getObjectByName('VegaESC_V70_HeavyFin_05') !== undefined, true);
  assert.equal(quadV70.getObjectByName('VegaESC_V40_Body'), undefined);
  assert.equal(quadV70.getObjectByName('VegaESC_V55_Body'), undefined);

  // Hexa changes the conceptual grouped bank to 6 separate modules.
  setRotorCount(6);
  await internals.refreshLayout();
  const hexaV70 = wrapperByName(internalRoot, 'VegaInternal_ESC');
  assert.equal(hexaV70.userData.selectedCatalogId, 'esc-v70');
  assert.equal(hexaV70.userData.escRotorCount, 6);
  assert.equal(hexaV70.userData.escVisualModuleCount, 6);
  assert.equal(hexaV70.children.length, 6);
  assert.equal(internals.getMountedEscModuleCount(), 6);
  assert.equal(hexaV70.userData.escPhysicalQuantity, 6);
  assert.equal(internalRoot.children.filter((child) => child.name === 'VegaInternal_ESC').length, 1);
  const box = new Box3().setFromObject(hexaV70);
  const min = box.min.clone().sub(hexaV70.position);
  const max = box.max.clone().sub(hexaV70.position);
  assert.ok(max.x - min.x <= 0.200 + 1e-4, 'Hexa ESC bank fits the allocated bay width');
  assert.ok(max.z - min.z <= 0.092 + 1e-4, 'Hexa ESC bank fits the allocated bay depth');
  assert.ok(box.max.y < 0.55, 'ESC bank remains under the closed white shell');

  // Coaxial keeps electrical/quantity estimates conceptual/unavailable in metadata.
  setCoaxial(true);
  await internals.refreshLayout();
  const coaxialV70 = wrapperByName(internalRoot, 'VegaInternal_ESC');
  assert.equal(coaxialV70.userData.escCoaxialConcept, true);
  assert.equal(coaxialV70.userData.escQuantitySemantics, 'conceptual-coaxial-unavailable');
  assert.equal(coaxialV70.userData.escPhysicalQuantity, undefined);
  assert.equal(coaxialV70.children.length, 6, 'Hexa coaxial still shows 6 conceptual arm modules');
  await internals.setSelectedEsc(undefined);
  assert.equal(wrapperByName(internalRoot, 'VegaInternal_ESC'), undefined);
  assert.equal(internals.getMountedEscModuleCount(), 0);
});

test('Raise/Lower Cover button toggles the white shell independently and Show Internals still restores camera', async () => {
  const { frame, internals, camera, controls } = createInternalsHarness('quad');
  await internals.mountRequired();
  advance(frame, internals, 2);
  const startCamera = camera.position.clone();
  const startTarget = controls.target.clone();

  assert.equal(internals.raiseCover(), true);
  assert.equal(frame.isShellOpen(), true);
  advance(frame, internals, 0.5);
  assert.equal(frame.getShellOpenAmount(), 1);
  assert.equal(internals.isActive(), false, 'manual cover raise is not an installation sequence');
  assert.deepEqual(camera.position.toArray(), startCamera.toArray(),
    'Raise Cover does not disturb the current camera view');
  assert.deepEqual(controls.target.toArray(), startTarget.toArray());

  assert.equal(internals.toggleCover(), false);
  advance(frame, internals, 0.5);
  assert.equal(frame.isShellOpen(), false);
  assert.equal(frame.getShellOpenAmount(), 0);
  assert.deepEqual(camera.position.toArray(), startCamera.toArray());

  // Rapid Raise/Lower requests settle on the latest requested cover state.
  assert.equal(internals.raiseCover(), true);
  advance(frame, internals, 0.08);
  internals.lowerCover();
  advance(frame, internals, 0.08);
  internals.raiseCover();
  advance(frame, internals, 0.6);
  assert.equal(frame.isShellOpen(), true);
  assert.equal(frame.getShellOpenAmount(), 1);

  // Lower Cover after Show Internals closes the shell and restores the prior camera view.
  internals.lowerCover();
  advance(frame, internals, 0.5);
  internals.showInternals();
  advance(frame, internals, 0.5);
  assert.ok(camera.position.distanceTo(startCamera) > 0.05);
  assert.equal(internals.lowerCover(), true);
  advance(frame, internals, 0.6);
  assert.equal(frame.isShellOpen(), false);
  assert.equal(frame.getShellOpenAmount(), 0);
  assert.ok(camera.position.distanceTo(startCamera) < 1e-6,
    'closing the cover after Show Internals restores the previous camera view');
  assert.ok(controls.target.distanceTo(startTarget) < 1e-6);
});

test('Show Internals / Close Cover toggles the shared shell without moving electronics or changing configuration', async () => {
  const { frame, internals, camera, controls } = createInternalsHarness('quad');
  await internals.mountRequired();
  advance(frame, internals, 2);
  await internals.setSelectedEsc('esc-v40');
  advance(frame, internals, 1.8);
  const internalRoot = frame.internalElectronicsRoot;
  const internalRootWorld = internalRoot.getWorldPosition(new Vector3());
  const esc = wrapperByName(internalRoot, 'VegaInternal_ESC');
  const escWorld = esc.getWorldPosition(new Vector3());
  const shellGroup = frame.root.getObjectByName('VegaShellGroup_Quad');
  const startCamera = camera.position.clone();
  const startTarget = controls.target.clone();

  assert.equal(internals.showInternals(), true);
  assert.equal(internals.isOpen(), true);
  advance(frame, internals, 0.10);
  assert.ok(camera.position.distanceTo(startCamera) > 0.05,
    'inspector camera moves toward the internal bay');
  advance(frame, internals, 1.0);
  assert.equal(frame.getShellOpenAmount(), 1);
  assert.ok(shellGroup.position.y > 0.1);
  assert.deepEqual(internalRoot.getWorldPosition(new Vector3()).toArray(),
    internalRootWorld.toArray(), 'installed electronics stay stationary while cover is open');
  assert.deepEqual(esc.getWorldPosition(new Vector3()).toArray(), escWorld.toArray());
  assert.equal(esc.parent, internalRoot);
  assert.equal(wrapperByName(internalRoot, 'VegaInternal_ESC') !== undefined, true,
    'inspecting does not change configuration / installed ESC');
  assert.ok(camera.position.distanceTo(startCamera) > 0.1);

  assert.equal(internals.closeInternals(), true);
  advance(frame, internals, 1.0);
  assert.equal(frame.isShellOpen(), false);
  assert.equal(frame.getShellOpenAmount(), 0);
  assert.equal(internals.isOpen(), false);
  assert.ok(camera.position.distanceTo(startCamera) < 1e-6, 'previous camera view restored');
  assert.ok(controls.target.distanceTo(startTarget) < 1e-6);

  // Rapid cover toggle cancels stale animations and settles on the latest state.
  internals.toggleInternals();
  advance(frame, internals, 0.08);
  internals.toggleInternals();
  advance(frame, internals, 1.0);
  assert.equal(internals.isOpen(), false);
  assert.equal(frame.getShellOpenAmount(), 0);
  assert.equal(frame.isShellAnimating(), false);

  // Toggling "Close Cover" mid-installation cancels cleanly instead of re-opening.
  await internals.setSelectedEsc('esc-v70');
  advance(frame, internals, 0.18);
  assert.equal(internals.toggleInternals(), false);
  assert.equal(frame.getShellOpenAmount(), 0);
  assert.equal(internals.isActive(), false);
  assert.equal(wrapperByName(internalRoot, 'VegaInternal_ESC').userData.selectedCatalogId, 'esc-v70');
  assert.ok(camera.position.distanceTo(startCamera) < 1e-6);

  // Clearing restores the cover/camera and removes all modular electronics.
  internals.showInternals();
  advance(frame, internals, 0.4);
  internals.clear();
  assert.equal(frame.getShellOpenAmount(), 0);
  assert.equal(internals.isOpen(), false);
  assert.equal(internalRoot.children.length, 0);
  assert.ok(camera.position.distanceTo(startCamera) < 1e-6);
});

test('VEGA internal kit GLB exposes separate modular electronics and a compact external antenna', async () => {
  assert.equal(VEGA_INTERNAL_KIT_PATH, '/models/electronics/vega/vega_internal_electronics.glb');
  const glb = parseGlb(await readFile(new URL(
    '../public/models/electronics/vega/vega_internal_electronics.glb', import.meta.url)));
  const names = new Set(glb.nodes.map((node) => node.name));
  for (const name of [
    'VegaInternalElectronicsKit', 'VegaInternalBay', 'VegaInternal_FC',
    'VegaInternal_GNSS', 'VegaInternal_RCReceiver', 'VegaInternal_ESC',
    'VegaInternal_Battery', 'VegaExternal_RCAntenna',
    'VegaExternal_RCAntenna_BracketBase', 'VegaExternal_RCAntenna_Riser',
    'VegaExternal_RCAntenna_Body', 'VegaExternal_RCAntenna_Tip',
  ]) {
    assert.ok(names.has(name), `kit node ${name}`);
  }
  assert.ok(glb.nodes.some((node) => node.name.startsWith('VegaInternal_FC_PCB')));
  assert.ok(glb.nodes.some((node) => node.name.startsWith('VegaInternal_GNSS_CeramicPatch')));
  assert.ok(glb.nodes.some((node) => node.name.startsWith('VegaInternal_RCReceiver_Case')));
  assert.ok(glb.nodes.some((node) => node.name.startsWith('VegaInternal_ESC_Fin_')));
  assert.ok(glb.nodes.some((node) => node.name.startsWith('VegaInternal_Battery_Pack')));
  assert.equal(glb.animations?.length ?? 0, 0);
  const materials = new Set(glb.materials.map((material) => material.name));
  assert.ok(materials.has('VegaInternal_Graphite'));
  assert.ok(materials.has('VegaInternal_Rubber'));
  assert.ok(materials.has('VegaInternal_PCB'));
  assert.equal([...materials].some((name) => /SmallQuad_/.test(name)), false);
});
