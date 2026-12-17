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
const poll = async (predicate, timeout = 10000) => {
  const start = performance.now();
  while (!predicate()) {
    if (performance.now() - start > timeout) throw new Error('poll timeout');
    await wait(20);
  }
};
const select = (id, value) => {
  const control = document.getElementById(id);
  control.value = value;
  control.dispatchEvent(new Event('change', { bubbles: true }));
};
const near = (a, b, tolerance = 1e-5) => Math.abs(a - b) < tolerance;
const guardName = (index) => `SmallQuad_PropGuard_0${index}`;
const guardRoots = (frame) => [1, 2, 3, 4].map((index) => frame.getObjectByName(guardName(index)));
const propRoots = (frame) => [1, 2, 3, 4].map((index) => frame.getObjectByName(`SmallQuad_Propeller_0${index}`));
const motorMounts = (frame) => [1, 2, 3, 4].map((index) =>
  frame.getObjectByName(`SmallQuad_MotorMount_0${index}`));
const worldPosition = (object) => object.getWorldPosition(new THREE.Vector3());
const countNamed = (scene, name) => scene.getObjectsByProperty('name', name).length;
const ringRadii = (guard) => {
  const ring = guard.getObjectByName('PropGuard_Ring');
  const positions = ring.geometry.attributes.position;
  let min = Infinity;
  let max = 0;
  for (let index = 0; index < positions.count; index++) {
    const radius = Math.hypot(positions.getX(index), positions.getZ(index));
    min = Math.min(min, radius);
    max = Math.max(max, radius);
  }
  return { min, max };
};

try {
  stage('propeller selector owns guarded variants; no separate guard UI');
  const { droneView } = await import('/src/main.ts');
  const { configuration } = await import('/src/configurator/configuration.ts');
  const { resolvePropeller } = await import('/src/data/propellers.ts');
  const { calculateTotalMass } = await import('/src/configurator/calculator.ts');
  await droneView.modelReady;

  check(!document.getElementById('prop-guard-control'), 'separate Propeller protection block is removed');
  check(!document.getElementById('prop-guard-circular'), 'separate guard checkbox is removed');
  check(!document.body.textContent.includes('Propeller protection'), 'old guard section text is gone');

  select('frame', 'frame-aster-450');
  let frame = await droneView.modelReady;
  droneView.seekSelectionAnimation(droneView.frameSelectionDuration);
  await droneView.requiredElectronicsReady;
  await wait(0);
  select('esc', 'esc-v25');
  await droneView.escReady;
  droneView.seekSelectionAnimation(droneView.escSelectionDuration);
  select('battery', 'battery-b4-4000');
  await droneView.batteryReady;
  droneView.seekSelectionAnimation(droneView.batterySelectionDuration);
  select('motor', 'motor-m2216');
  await droneView.motorReady;
  droneView.seekSelectionAnimation(droneView.motorSelectionDuration);

  const optionIds = [...document.getElementById('propeller').options]
    .filter((option) => option.value).map((option) => option.value);
  for (const id of ['propeller-p9045', 'propeller-p9045-guarded',
    'propeller-p8038-3', 'propeller-p8038-3-guarded',
    'propeller-p9045-3', 'propeller-p9045-3-guarded']) {
    check(optionIds.includes(id), `${id} is in the propeller selector`);
  }
  const visibleOptions = [...document.getElementById('propeller').options]
    .filter((option) => option.value && !option.hidden).map((option) => option.value);
  check(visibleOptions.length === 6, `Aster shows six plain/guarded propeller choices (${visibleOptions.length})`);
  check(visibleOptions.every((id) => id.includes('guarded')
    || ['propeller-p9045', 'propeller-p8038-3', 'propeller-p9045-3'].includes(id)),
  'Aster hides large propellers');

  stage('plain propeller variant creates zero guards');
  select('propeller', 'propeller-p9045');
  await droneView.propellerReady;
  droneView.seekSelectionAnimation(droneView.propellerSelectionDuration);
  check(propRoots(frame).every(Boolean), 'plain 9-inch two-blade propellers installed');
  check(guardRoots(frame).every((guard) => !guard), 'plain variant has no guards');
  check(countNamed(droneView.scene, 'SmallQuad_PropGuardMount_01') === 0, 'plain variant has no guard anchors');
  const plainMass = calculateTotalMass(configuration);
  check(!configuration.propeller.guardId, 'plain propeller has no guardId');

  stage('guarded 9-inch two-blade selects guard + propeller as one configuration');
  select('propeller', 'propeller-p9045-guarded');
  check(configuration.propeller.id === 'propeller-p9045-guarded', 'guarded propeller stored in configuration');
  check(configuration.propeller.guardId === 'propguard-compact-9in', 'guarded prop references compact 9-inch guard');
  check(propRoots(frame).every((prop) => !prop), 'old propellers clear before the new configuration');
  check(resolvePropeller(configuration.propeller.id)?.guardId === 'propguard-compact-9in',
    'configuration resolves the guard through propeller metadata');
  await droneView.propGuardReady;
  check(droneView.selectionAnimationPhase === 'prop-guard', 'guard stage starts as part of propeller selection');
  check(droneView.propGuardSelectionDuration > 0.2 && droneView.propGuardSelectionDuration < 0.4,
    `guard stage lasts ${droneView.propGuardSelectionDuration.toFixed(2)} s`);

  const guards9 = guardRoots(frame);
  check(guards9.every(Boolean), 'four compact 9-inch guards exist');
  check([1, 2, 3, 4].every((index) => countNamed(droneView.scene, guardName(index)) === 1),
    'exactly one object per guard');
  check(countNamed(droneView.scene, 'SmallQuad_PropGuard_05') === 0, 'never a fifth guard');
  check(propRoots(frame).every((prop) => !prop), 'propellers wait for the guards');
  check(guards9.every((guard) => guard.scale.equals(new THREE.Vector3(1, 1, 1))), 'guard scale is 1');
  check(guards9.every((guard) => guard.getWorldScale(new THREE.Vector3())
    .distanceTo(new THREE.Vector3(1, 1, 1)) < 1e-5), 'guard world scale is 1');
  for (const guard of guards9) {
    const radii = ringRadii(guard);
    check(near(radii.min, 0.1185, 2e-4) && near(radii.max, 0.1215, 2e-4),
      `compact 9-inch ring radius ${radii.min.toFixed(4)}..${radii.max.toFixed(4)} m`);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(guard.getWorldQuaternion(new THREE.Quaternion()));
    check(up.distanceTo(new THREE.Vector3(0, 1, 0)) < 1e-5, 'guard ring stays horizontal');
  }
  const guardedMass = calculateTotalMass(configuration);
  check(near(guardedMass - plainMass, 4 * 0.01969, 1e-9),
    `guarded mass adds four 9-inch guards exactly once (${guardedMass - plainMass})`);
  check(document.getElementById('total-mass').textContent === `${guardedMass.toFixed(2)} kg`,
    'summary mass reflects the guarded propeller variant');

  const anchors = [1, 2, 3, 4].map((index) => frame.getObjectByName(`SmallQuad_PropGuardMount_0${index}`));
  check(anchors.every(Boolean), 'four guard anchors exist');
  check(guards9.every((guard, index) => guard.parent === anchors[index]
    && anchors[index].parent === motorMounts(frame)[index]), 'guards use MotorMount-derived anchors');
  check(guards9[0].visible && guards9[0].position.length() > 0.05,
    'first visible guard starts above and outward');
  check(guards9.slice(1).every((guard) => !guard.visible), 'later guards wait for their stagger');
  droneView.seekSelectionAnimation(0.10);
  check(guards9[0].visible && guards9[0].position.length() > 0.0005
    && guards9[0].position.length() < 0.09, 'Guard01 moves toward its mount');
  check(!guards9[3].visible, 'Guard04 waits for its short stagger');
  check(propRoots(frame).every((prop) => !prop), 'no propeller enters mid-install');

  droneView.seekSelectionAnimation(droneView.propGuardSelectionDuration);
  await droneView.propellerReady;
  check(droneView.selectionAnimationPhase === 'propeller', 'propeller stage follows the guard stage');
  droneView.seekSelectionAnimation(droneView.propellerSelectionDuration);
  check(propRoots(frame).every(Boolean), 'four propellers install inside the guards');
  for (let index = 0; index < 4; index++) {
    const radii = ringRadii(guards9[index]);
    check(radii.min > 0.115, 'ring inner radius clears the 9-inch blade tip');
    check(worldPosition(guards9[index]).distanceTo(worldPosition(motorMounts(frame)[index])) < 1e-5,
      'seated guard is centered on its motor axis');
    const outward = worldPosition(motorMounts(frame)[index]).setY(0).normalize();
    const strut = guards9[index].getObjectByName('PropGuard_Strut_A');
    const center = new THREE.Box3().setFromObject(strut).getCenter(new THREE.Vector3());
    const direction = center.sub(worldPosition(guards9[index])).setY(0).normalize();
    check(direction.dot(outward) > 0.999, 'Strut_A follows the arm direction');
  }

  stage('guarded 8-inch variant uses its own smaller ring and mass');
  select('propeller', 'propeller-p8038-3-guarded');
  await droneView.propGuardReady;
  droneView.seekSelectionAnimation(droneView.propGuardSelectionDuration);
  await droneView.propellerReady;
  droneView.seekSelectionAnimation(droneView.propellerSelectionDuration);
  const guards8 = guardRoots(frame);
  check(guards8.every(Boolean), 'four compact 8-inch guards exist');
  for (const guard of guards8) {
    const radii = ringRadii(guard);
    check(near(radii.min, 0.1055, 2e-4) && near(radii.max, 0.1085, 2e-4),
      `compact 8-inch ring radius ${radii.min.toFixed(4)}..${radii.max.toFixed(4)} m`);
  }
  const plain8038Mass = calculateTotalMass({
    ...configuration, propeller: resolvePropeller('propeller-p8038-3'),
  });
  check(near(calculateTotalMass(configuration) - plain8038Mass, 4 * 0.01754, 1e-9),
    '8-inch guarded variant adds four 8-inch guard masses once');
  check(propRoots(frame).every(Boolean), '8-inch guarded propellers installed');

  stage('switching back to plain removes all guard geometry');
  select('propeller', 'propeller-p9045-3');
  await droneView.propellerReady;
  droneView.seekSelectionAnimation(droneView.propellerSelectionDuration);
  check(guardRoots(frame).every((guard) => !guard), 'plain 9-inch three-blade has no guards');
  check(countNamed(droneView.scene, 'SmallQuad_PropGuardMount_01') === 0, 'plain variant removes guard anchors');
  check(propRoots(frame).every(Boolean), 'plain propellers remain installed');

  stage('guarded 9-inch three-blade survives motor replacement');
  select('propeller', 'propeller-p9045-3-guarded');
  await droneView.propGuardReady;
  droneView.seekSelectionAnimation(droneView.propGuardSelectionDuration);
  await droneView.propellerReady;
  droneView.seekSelectionAnimation(droneView.propellerSelectionDuration);
  const guards9_3 = guardRoots(frame);
  select('motor', 'motor-m3110');
  check(guardRoots(frame).every((guard, index) => guard === guards9_3[index]),
    'guards stay mounted while motors swap');
  await droneView.motorReady;
  droneView.seekSelectionAnimation(droneView.motorSelectionDuration);
  await droneView.propellerReady;
  droneView.seekSelectionAnimation(droneView.propellerSelectionDuration);
  check(guardRoots(frame).every((guard, index) => guard === guards9_3[index]),
    'guards keep identity after motor replacement');
  check(propRoots(frame).every(Boolean), 'guarded propellers reinstall on new motors');
  check([1, 2, 3, 4].every((index) => countNamed(droneView.scene, guardName(index)) === 1),
    'motor replacement leaves exactly four guards');

  stage('rapid variant switching leaves one clean guarded configuration');
  select('propeller', 'propeller-p9045');
  select('propeller', 'propeller-p8038-3-guarded');
  select('propeller', 'propeller-p9045-guarded');
  select('propeller', 'propeller-p9045-3-guarded');
  await droneView.propGuardReady;
  droneView.seekSelectionAnimation(droneView.propGuardSelectionDuration);
  await droneView.propellerReady;
  droneView.seekSelectionAnimation(droneView.propellerSelectionDuration);
  const finalGuards = guardRoots(frame);
  check(finalGuards.every(Boolean), 'final guarded variant has four guards');
  check([1, 2, 3, 4].every((index) => countNamed(droneView.scene, guardName(index)) === 1),
    'rapid switching leaves exactly four guards');
  check(countNamed(droneView.scene, 'SmallQuad_PropGuard_05') === 0, 'no fifth guard appears');
  for (const guard of finalGuards) {
    const radii = ringRadii(guard);
    check(near(radii.max, 0.1215, 2e-4), 'final guard uses the compact 9-inch ring');
  }
  check(configuration.propeller.id === 'propeller-p9045-3-guarded', 'final propeller variant is guarded 9-inch three-blade');
  check(propRoots(frame).every(Boolean), 'final configuration has four propellers');

  stage('LiDAR footprint and flight demo keep the guarded configuration physical');
  const lidarToggle = document.querySelector('input[name="optional-electronics"][value="electronics-lidar"]');
  lidarToggle.click();
  await poll(() => droneView.getFlightDemoAvailability()['lidar-course'].available);

  const guardedRadius = (() => {
    check(droneView.startFlightDemo('lidar-course'), 'guarded obstacle course starts');
    const radius = droneView.lidarTelemetry.course.safetyRadius;
    droneView.cancelFlightDemo();
    return radius;
  })();
  const guardedSize = new THREE.Box3().setFromObject(frame).getSize(new THREE.Vector3());
  const expectedRadius = Math.max(guardedSize.x, guardedSize.z) * 0.5 + 0.08;
  check(near(guardedRadius, expectedRadius, 1e-5), 'LiDAR radius uses guarded frame bounds');

  select('propeller', 'propeller-p9045-3');
  await droneView.propellerReady;
  droneView.seekSelectionAnimation(droneView.propellerSelectionDuration);
  await poll(() => droneView.getFlightDemoAvailability()['lidar-course'].available);
  check(droneView.startFlightDemo('lidar-course'), 'plain obstacle course starts');
  const plainRadius = droneView.lidarTelemetry.course.safetyRadius;
  droneView.cancelFlightDemo();
  await wait(20);
  check(guardedRadius > plainRadius + 0.015,
    `guarded footprint is larger than plain (${plainRadius.toFixed(3)} -> ${guardedRadius.toFixed(3)} m)`);

  select('propeller', 'propeller-p9045-3-guarded');
  await droneView.propGuardReady;
  droneView.seekSelectionAnimation(droneView.propGuardSelectionDuration);
  await droneView.propellerReady;
  droneView.seekSelectionAnimation(droneView.propellerSelectionDuration);
  await poll(() => droneView.getFlightDemoAvailability()['lidar-course'].available);
  check(droneView.startFlightDemo('lidar-course'), 'guarded flight demo starts again');
  const demoGuards = guardRoots(frame);
  check(demoGuards.every((guard) => guard.visible), 'guards stay visible during flight');
  const locals = demoGuards.map((guard) => ({
    position: guard.position.clone(), quaternion: guard.quaternion.clone(),
  }));
  const props = propRoots(frame);
  const propBase = props.map((prop) => prop.rotation.z);
  droneView.seekFlightDemo(2.1);
  check(props.some((prop, index) => Math.abs(prop.rotation.z - propBase[index]) > 0.05),
    'propellers spin inside the guards');
  check(demoGuards.every((guard, index) => guard.position.distanceTo(locals[index].position) < 1e-9
    && guard.quaternion.angleTo(locals[index].quaternion) < 1e-6), 'guards remain stationary');
  droneView.cancelFlightDemo();
  await wait(20);

  stage('same-frame rebuild re-derives guards from the propeller variant');
  select('frame', 'frame-aster-450');
  frame = await droneView.modelReady;
  droneView.seekSelectionAnimation(droneView.frameSelectionDuration);
  await droneView.requiredElectronicsReady;
  await wait(0);
  select('motor', 'motor-m3110');
  await droneView.motorReady;
  droneView.seekSelectionAnimation(droneView.motorSelectionDuration);
  await droneView.propGuardReady;
  droneView.seekSelectionAnimation(droneView.propGuardSelectionDuration);
  await droneView.propellerReady;
  droneView.seekSelectionAnimation(droneView.propellerSelectionDuration);
  check(guardRoots(frame).every(Boolean), 'same-frame rebuild restores four guards');
  check(propRoots(frame).every(Boolean), 'same-frame rebuild restores four propellers');
  check(configuration.propeller.guardId === 'propguard-compact-9in',
    'guarded propeller remains selected through the rebuild');

  stage('mixed rapid ESC + battery + motor + guarded propeller settles correctly');
  await Promise.all([
    droneView.setSelectedEsc('esc-v45'),
    droneView.setSelectedBattery('battery-b6-5000'),
    droneView.setSelectedMotor('motor-m3110'),
    droneView.setSelectedPropeller('propeller-p9045-3-guarded'),
  ]);
  let mixedState;
  let mixedSettled = false;
  for (let attempt = 0; attempt < 40; attempt++) {
    mixedState = {
      props: propRoots(frame).map(Boolean),
      guards: guardRoots(frame).map(Boolean),
      phase: droneView.selectionAnimationPhase,
      guardActive: droneView.propGuardActive,
      motorCount: [1, 2, 3, 4].filter((index) =>
        frame.getObjectByName(`SmallQuad_Motor_0${index}`)).length,
    };
    if (propRoots(frame).every(Boolean) && guardRoots(frame).every(Boolean)) {
      mixedSettled = true;
      break;
    }
    if (droneView.selectionAnimationPhase !== 'idle') {
      droneView.seekSelectionAnimation(1000);
    }
    await wait(40);
  }
  check(mixedSettled, `mixed state ${JSON.stringify(mixedState)}`);
  for (let index = 0; index < 10 && droneView.selectionAnimationPhase !== 'idle'; index++) {
    droneView.seekSelectionAnimation(1000);
  }
  check(propRoots(frame).every((prop) => prop && prop.position.length() < 1e-5),
    'mixed rapid switching seats four propellers');
  check(guardRoots(frame).every(Boolean), 'mixed rapid switching leaves four guards');
  check(frame.getObjectsByProperty('name', 'SmallQuad_ESC_4in1').length === 1,
    'mixed rapid switching leaves one ESC');
  check(frame.getObjectsByProperty('name', 'SmallQuad_Battery').length === 1,
    'mixed rapid switching leaves one battery');
  check([1, 2, 3, 4].every((index) => frame.getObjectByName(`SmallQuad_Motor_0${index}`)),
    'mixed rapid switching leaves four motors');

  stage('frame switch removes guarded geometry and selection');
  select('frame', 'frame-aster-680');
  await droneView.modelReady;
  await wait(30);
  check(configuration.propeller === undefined, 'incompatible frame clears the guarded propeller');
  check(countNamed(droneView.scene, 'SmallQuad_PropGuard_01') === 0
    && countNamed(droneView.scene, 'SmallQuad_PropGuardMount_01') === 0,
  'frame switch leaves no guard geometry or anchors');
  check(droneView.propGuardActive === false, 'scene reports no guard selection');

  check(errors.length === 0, `browser errors: ${errors.join('; ')}`);
  document.querySelector('#smoke-result').textContent =
    `PASS: no separate guard UI; guarded variants live in the propeller selector; plain variants create zero guards; compact 9-inch (237/243 mm, +${(4 * 0.01969).toFixed(5)} kg) and 8-inch (211/217 mm, +${(4 * 0.01754).toFixed(5)} kg) variants install guards before props; sequential install; motor/rapid switching leaves exactly four; guards persist through flight; LiDAR radius uses guarded bounds; frame switch clears; no browser errors`;
} catch (error) {
  document.querySelector('#smoke-result').textContent =
    `FAIL: ${error.stack ?? error}; browser errors: ${errors.join('; ')}`;
} finally {
  console.warn = originalWarn;
  console.error = originalError;
}
