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
const suffix = (index) => String(index).padStart(2, '0');
const mounts = (frame) => Array.from({ length: 4 }, (_, index) =>
  frame.getObjectByName(`SmallQuad_MotorMount_${suffix(index + 1)}`));
const motorRoots = (frame) => Array.from({ length: 4 }, (_, index) =>
  frame.getObjectByName(`SmallQuad_Motor_${suffix(index + 1)}`));
const propRoots = (frame) => Array.from({ length: 4 }, (_, index) =>
  frame.getObjectByName(`SmallQuad_Propeller_${suffix(index + 1)}`));
const nutRoots = (frame) => Array.from({ length: 4 }, (_, index) =>
  frame.getObjectByName(`SmallQuad_PropNut_${suffix(index + 1)}`));
const near = (a, b, tolerance = 1e-6) => Math.abs(a - b) < tolerance;
const motorVariants = {
  'motor-m2216': {
    prefix: 'SmallMotorOpen_',
    coils: 'SmallMotorOpen_Coil_01',
    signature: 'SmallMotorOpen_Base',
    anchorY: 0.027,
    diameter: 0.034,
  },
  'motor-m2814': {
    prefix: 'SmallMotor_M2814_',
    coils: 'SmallMotor_M2814_Coils',
    signature: 'SmallMotor_M2814_Base',
    anchorY: 0.029,
    diameter: 0.038,
  },
  'motor-m3110': {
    prefix: 'SmallMotor_M3110_',
    coils: 'SmallMotor_M3110_Coils',
    signature: 'SmallMotor_M3110_Base',
    anchorY: 0.0295,
    diameter: 0.040,
  },
};

const installMotor = async (id, seconds = null) => {
  select('motor', id);
  await droneView.motorReady;
  const seekTo = seconds ?? droneView.motorSelectionDuration;
  droneView.seekSelectionAnimation(seekTo);
  await wait(0);
};

const assertOnlyVariant = (frame, id) => {
  const variant = motorVariants[id];
  const roots = motorRoots(frame);
  check(roots.every(Boolean), `${id}: four runtime motor roots exist`);
  check(new Set(roots).size === 4, `${id}: four distinct runtime roots`);
  for (const [index, root] of roots.entries()) {
    const suffixIndex = suffix(index + 1);
    check(root.name === `SmallQuad_Motor_${suffixIndex}`, `${id}: stable runtime root name`);
    check(root.userData.motorId === id, `${id}: runtime root provenance`);
    check(root.getObjectByName(`${variant.prefix}Base`), `${id}: approved Base mesh`);
    check(root.getObjectByName(`${variant.prefix}Bell`), `${id}: approved Bell mesh`);
    check(root.getObjectByName(variant.coils), `${id}: visible copper coils`);
    check(root.getObjectByName(`${variant.prefix}Shaft`), `${id}: approved Shaft mesh`);
    for (const [otherId, other] of Object.entries(motorVariants)) {
      if (otherId !== id) {
        check(!root.getObjectByName(`${other.prefix}Base`), `${id}: no ${otherId} geometry`);
      }
    }
    const anchor = root.getObjectByName(`SmallQuad_Motor${suffixIndex}_PropellerMount`);
    check(anchor, `${id}: runtime propeller anchor`);
    check(near(anchor.position.y, variant.anchorY, 1e-6),
      `${id}: anchor Y ${anchor.position.y.toFixed(5)} m`);
    const visual = root.getObjectByName(`SelectedMotorVisual_${suffixIndex}`);
    check(visual, `${id}: one selected visual per runtime root`);
    check(visual.getObjectByName(anchor.name) === anchor,
      `${id}: anchor is reachable through the selected visual`);
    check(visual.scale.x === 1 && visual.scale.y === 1 && visual.scale.z === 1,
      `${id}: true scale 1,1,1`);
    check(root.scale.x === 1 && root.scale.y === 1 && root.scale.z === 1,
      `${id}: runtime wrapper scale 1,1,1`);
    const size = (() => {
      const box = new THREE.Box3();
      visual.traverse((part) => {
        if (!part.isMesh) return;
        let cursor = part;
        while (cursor && cursor !== visual) {
          if (cursor.name === `SmallQuad_Motor${suffixIndex}_PropellerMount`) return;
          cursor = cursor.parent;
        }
        box.expandByObject(part);
      });
      return box.getSize(new THREE.Vector3());
    })();
    const diameter = Math.max(size.x, size.z);
    check(Math.abs(diameter - variant.diameter) < 0.004,
      `${id}: true diameter ${diameter.toFixed(4)} m`);
    const shaft = root.getObjectByName(`${variant.prefix}Shaft`);
    shaft.geometry.computeBoundingBox();
    const shaftCenter = shaft.geometry.boundingBox.getCenter(new THREE.Vector3());
    check(Math.abs(shaftCenter.x) < 1e-5 && Math.abs(shaftCenter.z) < 1e-5,
      `${id}: shaft centered on the motor axis`);
  }
  for (const [index, mount] of mounts(frame).entries()) {
    const found = mount.children.filter((child) => child.name === `SmallQuad_Motor_${suffix(index + 1)}`);
    check(found.length === 1, `${id}: exactly one motor on mount ${suffix(index + 1)}`);
  }
};

const assertPropsAtAnchors = (frame, id) => {
  const variant = motorVariants[id];
  const props = propRoots(frame);
  const nuts = nutRoots(frame);
  check(props.every(Boolean) && nuts.every(Boolean), `${id}: four propellers and nuts exist`);
  for (let index = 0; index < 4; index += 1) {
    const suffixIndex = suffix(index + 1);
    const motor = motorRoots(frame)[index];
    const anchor = motor.getObjectByName(`SmallQuad_Motor${suffixIndex}_PropellerMount`);
    check(anchor, `${id}: mount ${suffixIndex} anchor`);
    check(near(anchor.position.y, variant.anchorY, 1e-6), `${id}: mount ${suffixIndex} anchor height`);
    check(props[index].parent === anchor, `${id}: propeller ${suffixIndex} parented to its anchor`);
    check(nuts[index].parent === anchor, `${id}: prop nut ${suffixIndex} parented to its anchor`);
    const anchorWorld = anchor.getWorldPosition(new THREE.Vector3());
    const propWorld = props[index].getWorldPosition(new THREE.Vector3());
    check(propWorld.distanceTo(anchorWorld) < 1e-6,
      `${id}: propeller ${suffixIndex} seated exactly on the anchor plane`);
  }
};

let droneView;
try {
  stage('load configurator and assemble Aster 450');
  ({ droneView } = await import('/src/main.ts'));
  const { configuration } = await import('/src/configurator/configuration.ts');
  await droneView.modelReady;
  select('frame', 'frame-aster-450');
  let frame = await droneView.modelReady;
  droneView.seekSelectionAnimation(droneView.frameSelectionDuration);
  await droneView.requiredElectronicsReady;
  await wait(0);
  check(!droneView.requiredElectronicsActive, 'required electronics remain complete');
  check(droneView.assemblyStatus === 'idle', 'assembly mode remains idle');
  frame.updateMatrixWorld(true);
  const armBefore = frame.getObjectByName('SmallQuad_Arm_01').matrixWorld.clone();
  frame.updateMatrixWorld(true);
  check(mounts(frame).every(Boolean), 'four motor mounts exist');

  stage('M2216 -> M2814 -> M3110 -> M2216 with visible installation motion');
  const finalTransforms = [];
  for (const id of ['motor-m2216', 'motor-m2814', 'motor-m3110', 'motor-m2216']) {
    select('motor', id);
    await droneView.motorReady;
    check(configuration.motor?.id === id, `${id}: selected in configuration`);
    check(droneView.selectionAnimationPhase === 'motor', `${id}: motor installation stage only`);
    const roots = motorRoots(frame);
    check(roots.every(Boolean), `${id}: four roots after load`);
    const start = roots[0].position.clone();
    check(start.y > 0.05, `${id}: starts detached (${start.y.toFixed(4)} m)`);
    droneView.seekSelectionAnimation(droneView.motorSelectionDuration * 0.5);
    const middle = roots[0].position.clone();
    check(middle.y < start.y - 0.005 && middle.y > 0,
      `${id}: visibly approaches at mid (${start.y.toFixed(4)} -> ${middle.y.toFixed(4)})`);
    droneView.seekSelectionAnimation(droneView.motorSelectionDuration);
    check(droneView.selectionAnimationPhase === 'idle', `${id}: motor animation finishes`);
    const finalPosition = roots[0].position.clone();
    check(finalPosition.length() < 1e-5, `${id}: final runtime transform is seated`);
    check(roots.every((root) => root.position.length() < 1e-5), `${id}: all four are seated`);
    check(roots[0].quaternion.angleTo(new THREE.Quaternion()) < 1e-5,
      `${id}: final runtime rotation is the mount identity`);
    finalTransforms.push(finalPosition.clone());
    assertOnlyVariant(frame, id);
    check(near(frame.getObjectByName('SmallQuad_Arm_01').matrixWorld.elements[12],
      armBefore.elements[12], 1e-6), `${id}: frame animation not replayed`);
    check(!droneView.requiredElectronicsActive, `${id}: required electronics not replayed`);
  }
  check(finalTransforms.every((transform) => transform.distanceTo(finalTransforms[0]) < 1e-6),
    'all three motor variants use the same seated runtime transform');

  stage('propellers reinstall at each motor-specific anchor height');
  select('propeller', 'propeller-p9045');
  await droneView.propellerReady;
  droneView.seekSelectionAnimation(droneView.propellerSelectionDuration);
  assertPropsAtAnchors(frame, 'motor-m2216');
  const anchorHeights = { 'motor-m2216': 0.027 };

  for (const id of ['motor-m2814', 'motor-m3110']) {
    const oldProps = propRoots(frame);
    const oldNuts = nutRoots(frame);
    const oldMotors = motorRoots(frame);
    select('motor', id);
    check(oldProps.every((root) => root.parent === null), `${id}: old propellers removed first`);
    check(oldNuts.every((root) => root.parent === null), `${id}: old prop nuts removed first`);
    check(oldMotors.every((root) => root.parent === null), `${id}: old motors removed`);
    check(configuration.propeller?.id === 'propeller-p9045',
      `${id}: propeller selection retained`);
    await droneView.motorReady;
    check(motorRoots(frame).filter(Boolean).length === 4, `${id}: four new motors loaded`);
    check(propRoots(frame).every((root) => !root), `${id}: propellers wait for motor seating`);
    droneView.seekSelectionAnimation(droneView.motorSelectionDuration);
    await droneView.propellerReady;
    check(droneView.selectionAnimationPhase === 'propeller', `${id}: propeller reinstall begins after motors`);
    droneView.seekSelectionAnimation(droneView.propellerSelectionDuration);
    assertOnlyVariant(frame, id);
    assertPropsAtAnchors(frame, id);
    anchorHeights[id] = motorRoots(frame)[0]
      .getObjectByName('SmallQuad_Motor01_PropellerMount').position.y;
    check(near(frame.getObjectByName('SmallQuad_Arm_01').matrixWorld.elements[12],
      armBefore.elements[12], 1e-6), `${id}: arm transform unchanged during motor/prop swap`);
  }
  check(near(anchorHeights['motor-m2814'] - anchorHeights['motor-m2216'], 0.002, 1e-6),
    'M2814 anchor is 2.0 mm above M2216');
  check(near(anchorHeights['motor-m3110'] - anchorHeights['motor-m2814'], 0.0005, 1e-6),
    'M3110 anchor is 0.5 mm above M2814');
  check(near(anchorHeights['motor-m3110'] - anchorHeights['motor-m2216'], 0.0025, 1e-6),
    'M3110 anchor is 2.5 mm above M2216');

  stage('rapid motor changes leave only the final M3110 and its propellers');
  select('motor', 'motor-m2216');
  select('motor', 'motor-m2814');
  select('motor', 'motor-m3110');
  check(configuration.motor?.id === 'motor-m3110', 'rapid final selection is M3110');
  await droneView.motorReady;
  droneView.seekSelectionAnimation(droneView.motorSelectionDuration);
  await droneView.propellerReady;
  droneView.seekSelectionAnimation(droneView.propellerSelectionDuration);
  assertOnlyVariant(frame, 'motor-m3110');
  assertPropsAtAnchors(frame, 'motor-m3110');
  check(motorRoots(frame).filter(Boolean).length === 4, 'rapid changes leave exactly four motors');
  check(motorRoots(frame).every((root) => root.getObjectByName('SmallMotor_M3110_Base')),
    'rapid changes leave only M3110 geometry');

  stage('M3110 runtime clearance/alignment');
  const m3110Root = motorRoots(frame)[0];
  const m3110Visual = m3110Root.getObjectByName('SelectedMotorVisual_01');
  const m3110Anchor = m3110Root.getObjectByName('SmallQuad_Motor01_PropellerMount');
  const mountWorld = mounts(frame)[0].getWorldPosition(new THREE.Vector3());
  const anchorWorld = m3110Anchor.getWorldPosition(new THREE.Vector3());
  check(near(anchorWorld.x, mountWorld.x, 1e-6) && near(anchorWorld.z, mountWorld.z, 1e-6),
    'M3110 propeller anchor remains on the mount axis');
  check(near(m3110Anchor.position.y, 0.0295, 1e-6), 'M3110 anchor remains at 29.5 mm');
  check(m3110Visual.scale.x === 1 && m3110Visual.scale.y === 1 && m3110Visual.scale.z === 1,
    'M3110 has no runtime scaling');
  const m3110Size = new THREE.Box3()
    .setFromObject(m3110Root.getObjectByName('SmallMotor_M3110_Bell'))
    .getSize(new THREE.Vector3());
  check(Math.abs(Math.max(m3110Size.x, m3110Size.z) - 0.040) < 0.004,
    'M3110 remains at its approved 40 mm diameter');
  check(m3110Root.getObjectByName('SmallMotor_M3110_Bell')
    && m3110Root.getObjectByName('SmallMotor_M3110_Coils'),
  'M3110 open bell and copper ventilation geometry are present');

  check(errors.length === 0, `browser errors: ${errors.join('; ')}`);
  document.querySelector('#smoke-result').textContent =
    'PASS: Aster 450 exposes M2216/M2814/M3110 at true approved sizes; all use the same runtime motor roots and installation animation; M2216/M2814/M3110 switch without stale geometry; propeller anchors remain at 27.0/29.0/29.5 mm and propellers reinstall exactly on the new anchors; rapid changes leave only M3110; frame/required-electronics animation is not replayed; no browser errors';
} catch (error) {
  document.querySelector('#smoke-result').textContent =
    `FAIL: ${error.stack ?? error}; browser errors: ${errors.join('; ')}`;
} finally {
  console.warn = originalWarn;
  console.error = originalError;
}
