import * as THREE from 'three';

const errors = [];
window.addEventListener('error', (event) => errors.push(event.message));
window.addEventListener('unhandledrejection', (event) => errors.push(String(event.reason)));
const originalWarn = console.warn;
const originalError = console.error;
console.warn = (...args) => { errors.push(args.join(' ')); originalWarn(...args); };
console.error = (...args) => { errors.push(args.join(' ')); originalError(...args); };

const check = (value, message) => { if (!value) throw new Error(message); };
const stage = (message) => { document.querySelector('#smoke-result').textContent = `RUNNING: ${message}`; };
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const select = (id, value) => {
  const control = document.getElementById(id);
  control.value = value;
  control.dispatchEvent(new Event('change', { bubbles: true }));
};
const optionalToggle = (id) =>
  document.querySelector(`input[name="optional-electronics"][value="${id}"]`);
const suffix = (index) => String(index).padStart(2, '0');
const props = (frame) => Array.from({ length: 4 }, (_, index) =>
  frame.getObjectByName(`SmallQuad_Propeller_${suffix(index + 1)}`));
const nuts = (frame) => Array.from({ length: 4 }, (_, index) =>
  frame.getObjectByName(`SmallQuad_PropNut_${suffix(index + 1)}`));
const motors = (frame) => Array.from({ length: 4 }, (_, index) =>
  frame.getObjectByName(`SmallQuad_Motor_${suffix(index + 1)}`));
const near = (a, b, tolerance = 1e-6) => Math.abs(a - b) < tolerance;
const expected = {
  'propeller-p9045': {
    bladeCount: 2,
    diameter: 0.229,
    triangles: 2696,
    cw: '/models/propellers/small/small_propeller_cw.glb',
    ccw: '/models/propellers/small/small_propeller_ccw.glb',
  },
  'propeller-p8038-3': {
    bladeCount: 3,
    diameter: 0.204,
    triangles: 3608,
    cw: '/models/propellers/small/8in-3blade/cw.glb',
    ccw: '/models/propellers/small/8in-3blade/ccw.glb',
  },
  'propeller-p9045-3': {
    bladeCount: 3,
    diameter: 0.229,
    triangles: 3608,
    cw: '/models/propellers/small/9in-3blade/cw.glb',
    ccw: '/models/propellers/small/9in-3blade/ccw.glb',
  },
};

const geometryMetrics = (visual) => {
  visual.updateWorldMatrix(true, true);
  const center = visual.parent.getWorldPosition(new THREE.Vector3());
  const vertex = new THREE.Vector3();
  let triangles = 0;
  let radius = 0;
  visual.traverse((part) => {
    if (!part.isMesh) return;
    const geometry = part.geometry;
    triangles += geometry.index ? geometry.index.count / 3 : geometry.attributes.position.count / 3;
    for (let index = 0; index < geometry.attributes.position.count; index++) {
      vertex.fromBufferAttribute(geometry.attributes.position, index).applyMatrix4(part.matrixWorld);
      radius = Math.max(radius, Math.hypot(vertex.x - center.x, vertex.z - center.z));
    }
  });
  return { triangles, diameter: radius * 2 };
};

const assertVariant = (frame, id) => {
  const variant = expected[id];
  const roots = props(frame);
  const caps = nuts(frame);
  check(roots.every(Boolean), `${id}: four propellers`);
  check(new Set(roots).size === 4, `${id}: four distinct prop roots`);
  check(caps.every(Boolean), `${id}: four retaining caps`);
  check(new Set(caps).size === 4, `${id}: four distinct cap roots`);
  check(frame.getObjectsByProperty('name', 'SmallQuad_Propeller_01').length === 1,
    `${id}: exactly one runtime root per motor`);
  for (const [index, root] of roots.entries()) {
    const suffixIndex = suffix(index + 1);
    const handedness = index % 2 === 0 ? 'cw' : 'ccw';
    check(root.name === `SmallQuad_Propeller_${suffixIndex}`, `${id}: stable root name`);
    check(root.userData.propellerId === id, `${id}: root provenance`);
    check(root.userData.bladeCount === variant.bladeCount, `${id}: root blade count`);
    check(root.userData.handedness === handedness, `${id}: ${handedness} root`);
    const visual = root.getObjectByName(`SelectedPropellerVisual_${suffixIndex}`);
    check(visual, `${id}: selected visual`);
    check(visual.userData.propellerId === id, `${id}: visual provenance`);
    check(visual.userData.bladeCount === variant.bladeCount, `${id}: visual blade count`);
    check(visual.userData.handedness === handedness, `${id}: visual handedness`);
    check(visual.userData.assetUrl === variant[handedness], `${id}: ${handedness} asset URL`);
    const metrics = geometryMetrics(visual);
    check(metrics.triangles === variant.triangles,
      `${id}: ${handedness} triangles ${metrics.triangles}`);
    check(Math.abs(metrics.diameter - variant.diameter) < 0.006,
      `${id}: true diameter ${metrics.diameter.toFixed(4)} m`);
    check(visual.scale.x === 1 && visual.scale.y === 1 && visual.scale.z === 1,
      `${id}: scale 1,1,1`);
    check(root.scale.x === 1 && root.scale.y === 1 && root.scale.z === 1,
      `${id}: runtime scale 1,1,1`);
    check(visual.parent === root, `${id}: visual belongs to runtime root`);
    check(caps[index].parent === root.parent, `${id}: cap shares the motor anchor`);
    check(caps[index].getObjectByName(`SelectedPropNutVisual_${suffixIndex}`),
      `${id}: one cap visual`);
  }
};

const installProp = async (id) => {
  select('propeller', id);
  await droneView.propellerReady;
  droneView.seekSelectionAnimation(droneView.propellerSelectionDuration);
  await wait(0);
};

const visiblePropellerIds = () => [...document.getElementById('propeller').options]
  .filter((option) => option.value && !option.hidden)
  .map((option) => option.value);

let droneView;
try {
  stage('load configurator and assemble Aster 450');
  ({ droneView } = await import('/src/main.ts'));
  const { configuration } = await import('/src/configurator/configuration.ts');
  const { propellers } = await import('/src/data/propellers.ts');
  await droneView.modelReady;
  select('frame', 'frame-aster-450');
  const frame = await droneView.modelReady;
  droneView.seekSelectionAnimation(droneView.frameSelectionDuration);
  await droneView.requiredElectronicsReady;
  select('motor', 'motor-m2814');
  await droneView.motorReady;
  droneView.seekSelectionAnimation(droneView.motorSelectionDuration);
  await wait(0);
  check(droneView.selectionAnimationPhase === 'idle', 'motor seats before propeller tests');

  stage('Aster 450 exposes only approved small propeller choices');
  check(document.getElementById('propeller').options.length === propellers.length + 1,
    'full catalog remains in the native select');
  check(JSON.stringify(visiblePropellerIds()) === JSON.stringify([
    'propeller-p9045', 'propeller-p9045-guarded',
    'propeller-p8038-3', 'propeller-p8038-3-guarded',
    'propeller-p9045-3', 'propeller-p9045-3-guarded',
  ]), `Aster visible propellers: ${visiblePropellerIds().join(', ')}`);
  const trigger = document.getElementById('propeller-trigger');
  trigger.click();
  const menuIds = [...document.querySelectorAll('#propeller-options [data-value]')]
    .map((item) => item.dataset.value)
    .filter(Boolean);
  trigger.click();
  check(JSON.stringify(menuIds) === JSON.stringify([
    'propeller-p9045', 'propeller-p9045-guarded',
    'propeller-p8038-3', 'propeller-p8038-3-guarded',
    'propeller-p9045-3', 'propeller-p9045-3-guarded',
  ]), `custom menu propellers: ${menuIds.join(', ')}`);
  const propellerLabel = (id) => [...document.getElementById('propeller').options]
    .find((option) => option.value === id)?.textContent ?? '';
  check(propellerLabel('propeller-p9045').includes('Two-Blade'), 'P9045 label identifies two blades');
  check(propellerLabel('propeller-p8038-3').includes('Three-Blade'), '8-inch label identifies three blades');
  check(propellerLabel('propeller-p9045-3').includes('Three-Blade'), '9-inch label identifies three blades');
  for (const id of ['propeller-p9045-guarded', 'propeller-p8038-3-guarded',
    'propeller-p9045-3-guarded']) {
    check(propellerLabel(id).includes('+ Guards'), `${id} label identifies the guard configuration`);
  }
  check(!visiblePropellerIds().includes('propeller-p1555'), '15-inch prop hidden on Aster');
  check(!visiblePropellerIds().includes('propeller-p2480'), '24-inch prop hidden on Aster');

  stage('existing two-blade P9045 uses only its original pair');
  await installProp('propeller-p9045');
  assertVariant(frame, 'propeller-p9045');
  check(document.getElementById('validation-status').textContent === 'Incomplete',
    'two-blade selection does not add the three-blade load warning');
  check(!document.getElementById('validation-messages').textContent
    .includes('Three-blade propellers'), 'two-blade selection has no three-blade warning');

  stage('8-inch three-blade installs four correct handed assets');
  const twoBladeRoots = props(frame).filter(Boolean);
  const twoBladeNuts = nuts(frame).filter(Boolean);
  select('propeller', 'propeller-p8038-3');
  check(twoBladeRoots.every((root) => root.parent === null), 'old two-blade roots removed first');
  check(twoBladeNuts.every((root) => root.parent === null), 'old two-blade caps removed first');
  await droneView.propellerReady;
  droneView.seekSelectionAnimation(droneView.propellerSelectionDuration);
  await wait(0);
  assertVariant(frame, 'propeller-p8038-3');
  check(document.getElementById('validation-status').textContent === 'Incomplete',
    'three-blade selection shows conservative load warning in an incomplete build');
  check(document.getElementById('validation-messages').textContent
    .includes('Three-blade propellers increase motor and ESC load'),
  'three-blade warning text visible');

  stage('9-inch three-blade installs and replaces all geometry');
  const eightInchRoots = props(frame);
  const eightInchNuts = nuts(frame);
  await installProp('propeller-p9045-3');
  check(eightInchRoots.every((root) => root.parent === null), 'old 8-inch roots removed');
  check(eightInchNuts.every((root) => root.parent === null), 'old 8-inch caps removed');
  assertVariant(frame, 'propeller-p9045-3');
  check(props(frame).filter(Boolean).length === 4, 'exactly four 9-inch three-blade props');
  check(nuts(frame).filter(Boolean).length === 4, 'exactly four caps');

  stage('switch back to the existing two-blade without stale geometry');
  await installProp('propeller-p9045');
  assertVariant(frame, 'propeller-p9045');
  check(props(frame).filter(Boolean).length === 4, 'four two-blade props restored');

  stage('rapid propeller changes leave only the final 9-inch three-blade');
  select('propeller', 'propeller-p9045');
  select('propeller', 'propeller-p8038-3');
  select('propeller', 'propeller-p9045-3');
  await droneView.propellerReady;
  droneView.seekSelectionAnimation(droneView.propellerSelectionDuration);
  await wait(20);
  assertVariant(frame, 'propeller-p9045-3');
  check(props(frame).every((root) => root.userData.propellerId === 'propeller-p9045-3'),
    'rapid switch leaves only the final propeller variant');

  stage('motor changes retain the selected three-blade and reinstall on new anchors');
  await installProp('propeller-p8038-3');
  const beforeMotorSwapProps = props(frame);
  const beforeMotorSwapNuts = nuts(frame);
  select('motor', 'motor-m3110');
  check(beforeMotorSwapProps.every((root) => root.parent === null), 'props removed before motor swap');
  check(beforeMotorSwapNuts.every((root) => root.parent === null), 'caps removed before motor swap');
  await droneView.motorReady;
  check(!props(frame).some(Boolean), 'props wait for new motor seating');
  droneView.seekSelectionAnimation(droneView.motorSelectionDuration);
  await droneView.propellerReady;
  droneView.seekSelectionAnimation(droneView.propellerSelectionDuration);
  await wait(0);
  check(configuration.propeller?.id === 'propeller-p8038-3', '8-inch propeller selection retained');
  check(configuration.motor?.id === 'motor-m3110', 'M3110 selected');
  assertVariant(frame, 'propeller-p8038-3');
  for (const [index, motor] of motors(frame).entries()) {
    const anchor = motor.getObjectByName(`SmallQuad_Motor${suffix(index + 1)}_PropellerMount`);
    check(near(anchor.position.y, 0.0295), `M3110 anchor ${index + 1}`);
    check(props(frame)[index].parent === anchor, `prop ${index + 1} on M3110 anchor`);
  }

  stage('M2216 also accepts the 8-inch three-blade');
  select('motor', 'motor-m2216');
  await droneView.motorReady;
  droneView.seekSelectionAnimation(droneView.motorSelectionDuration);
  await droneView.propellerReady;
  droneView.seekSelectionAnimation(droneView.propellerSelectionDuration);
  assertVariant(frame, 'propeller-p8038-3');
  for (const [index, motor] of motors(frame).entries()) {
    const anchor = motor.getObjectByName(`SmallQuad_Motor${suffix(index + 1)}_PropellerMount`);
    check(near(anchor.position.y, 0.027), `M2216 anchor ${index + 1}`);
    check(props(frame)[index].parent === anchor, `prop ${index + 1} on M2216 anchor`);
  }

  stage('three-blade propellers spin correctly in flight demos');
  optionalToggle('electronics-lidar').click();
  const deadline = Date.now() + 10000;
  while (!droneView.getFlightDemoAvailability().lidar.available) {
    if (Date.now() > deadline) throw new Error('LiDAR demo did not become available');
    await wait(30);
  }
  const runtimeProps = props(frame);
  const baseRotations = runtimeProps.map((prop) => prop.rotation.z);
  check(droneView.startFlightDemo('lidar'), 'LiDAR demo starts with three-blade props');
  droneView.seekFlightDemo(1.3);
  await wait(0);
  const spinSigns = runtimeProps.map((prop, index) => Math.sign(prop.rotation.z - baseRotations[index]));
  check(runtimeProps.some((prop, index) => Math.abs(prop.rotation.z - baseRotations[index]) > 0.05),
    'three-blade propellers spin');
  check(spinSigns[0] === spinSigns[2] && spinSigns[1] === spinSigns[3]
    && spinSigns[0] === -spinSigns[1], 'CW/CCW spin directions preserved');
  droneView.cancelFlightDemo();
  await wait(30);
  check(runtimeProps.every((prop, index) => Math.abs(prop.rotation.z - baseRotations[index]) < 1e-6),
    'three-blade spin restores after demo');

  stage('incompatible programmatic prop cannot remain on Aster 450');
  select('propeller', 'propeller-p1555');
  await wait(0);
  check(configuration.propeller === undefined, 'hidden incompatible prop is cleared');
  check(document.getElementById('propeller').value === '', 'native select resets');
  check(!props(frame).some(Boolean), 'incompatible prop leaves no geometry');
  check(!nuts(frame).some(Boolean), 'incompatible prop leaves no caps');

  stage('clearing the frame restores the plain catalog');
  select('frame', '');
  await droneView.modelReady;
  check(document.getElementById('propeller').options.length === propellers.length + 1,
    'native options remain complete');
  check(visiblePropellerIds().length === propellers.filter((item) => !item.guardId).length,
    'all plain propeller options visible without a frame');
  check(visiblePropellerIds().every((id) => !id.includes('guarded')),
    'guarded variants stay hidden without an Aster 450 frame');
  check(configuration.propeller === undefined, 'clearing frame does not silently restore a prop');

  check(errors.length === 0, `browser errors: ${errors.join('; ')}`);
  document.querySelector('#smoke-result').textContent =
    'PASS: Aster 450 exposes paired plain and guarded P9045 two-blade, 8-inch three-blade and 9-inch three-blade variants; each uses its own CW/CCW GLBs with true sizes and triangle counts; switching and rapid switching remove old props/caps and leave only the final four; motor changes retain the selected three-blade and reinstall on M3110/M2216 anchors; three-blade props spin with preserved CW/CCW directions; hidden incompatible values are cleared; no browser errors';
} catch (error) {
  document.querySelector('#smoke-result').textContent =
    `FAIL: ${error.stack ?? error}; browser errors: ${errors.join('; ')}`;
} finally {
  console.warn = originalWarn;
  console.error = originalError;
}
