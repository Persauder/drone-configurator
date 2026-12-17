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
const select = (id, value) => {
  const control = document.getElementById(id);
  control.value = value;
  control.dispatchEvent(new Event('change', { bubbles: true }));
};
const batteryRoots = (frame) => frame.getObjectsByProperty('name', 'SmallQuad_Battery');
const tierOf = (id) => ({ 'battery-b4-4000': 'Light', 'battery-b4-6000': 'Balanced',
  'battery-b6-5000': 'Endurance' })[id];
const bodyName = (tier) => `SmallBattery_${tier}_Body`;
const connectorName = (tier) => `SmallBattery_${tier}_Connector`;
const pixels = (viewer) => {
  const target = new THREE.WebGLRenderTarget(384, 384);
  viewer.renderer.setRenderTarget(target);
  viewer.renderer.render(viewer.scene, viewer.camera);
  const output = new Uint8Array(384 * 384 * 4);
  viewer.renderer.readRenderTargetPixels(target, 0, 0, 384, 384, output);
  viewer.renderer.setRenderTarget(null);
  target.dispose();
  return output;
};
const pixelChange = (a, b) => a.reduce((count, value, index) =>
  count + (Math.abs(value - b[index]) > 10 ? 1 : 0), 0);
const stopCenters = (frame) => {
  frame.updateMatrixWorld(true);
  const front = frame.getObjectByName('BatteryTray_FrontStop');
  const rear = frame.getObjectByName('BatteryTray_RearStop');
  const frontWorld = new THREE.Box3().setFromObject(front).getCenter(new THREE.Vector3());
  const rearWorld = new THREE.Box3().setFromObject(rear).getCenter(new THREE.Vector3());
  return {
    front: frame.worldToLocal(frontWorld).z,
    rear: frame.worldToLocal(rearWorld).z,
  };
};
const checkStops = (frame, stopMm, label) => {
  const centers = stopCenters(frame);
  check(Math.abs(centers.front - stopMm / 1000) < 1e-5,
    `${label}: front stop ${centers.front} vs ${stopMm / 1000}`);
  check(Math.abs(centers.rear + stopMm / 1000) < 1e-5,
    `${label}: rear stop ${centers.rear} vs ${-stopMm / 1000}`);
};

try {
  stage('load configurator');
  const { droneView } = await import('/src/main.ts');
  const { configuration } = await import('/src/configurator/configuration.ts');
  await droneView.modelReady;
  select('frame', 'frame-aster-450');
  let frame = await droneView.modelReady;
  check(droneView.selectionAnimationPhase === 'frame', 'Aster 450 starts frame-only assembly');
  check(batteryRoots(frame).length === 0, 'no battery exists before selection');
  droneView.seekSelectionAnimation(droneView.frameSelectionDuration);
  check(droneView.selectionAnimationPhase === 'idle' && batteryRoots(frame).length === 0,
    'finished frame has no battery');

  stage('Aster 450 exposes exactly Light/Balanced/Endurance');
  const batterySelect = document.getElementById('battery');
  const visibleIds = () => [...batterySelect.options]
    .filter((option) => option.value && !option.hidden).map((option) => option.value);
  check(JSON.stringify(visibleIds()) === JSON.stringify([
    'battery-b4-4000', 'battery-b4-6000', 'battery-b6-5000']),
  `Aster battery filter: ${JSON.stringify(visibleIds())}`);
  for (const id of ['battery-b6-10000', 'battery-b8-12000', 'battery-b12-16000']) {
    check([...batterySelect.options].find((option) => option.value === id)?.hidden,
      `${id} hidden on Aster 450`);
  }
  document.getElementById('battery-trigger').click();
  const menuIds = [...document.querySelectorAll('.custom-select-menu .custom-select-option')]
    .map((item) => item.dataset.value).filter(Boolean);
  document.getElementById('battery-trigger').click();
  check(JSON.stringify(menuIds) === JSON.stringify([
    'battery-b4-4000', 'battery-b4-6000', 'battery-b6-5000']),
  `custom battery menu exposes only the top family: ${JSON.stringify(menuIds)}`);
  select('battery', 'battery-b6-10000');
  await droneView.batteryReady;
  check(!droneView.scene.getObjectByName('SmallQuad_Battery') && batterySelect.value === '',
    'hidden large battery cannot remain selected on Aster 450');

  stage('one central ESC installs without a battery');
  select('esc', 'esc-v25');
  await droneView.escReady;
  check(droneView.selectionAnimationPhase === 'esc', 'ESC stage starts');
  check(batteryRoots(frame).length === 0, 'ESC stage is battery-free');
  droneView.seekSelectionAnimation(droneView.escSelectionDuration);
  check(droneView.selectionAnimationPhase === 'idle', 'ESC stage completes');
  const escRoot = frame.getObjectByName('SmallQuad_ESC_4in1');
  check(escRoot, 'one ESC exists before battery selection');
  frame.updateMatrixWorld(true);
  const escMatrix = escRoot.matrixWorld.clone();
  const motorCount = frame.getObjectsByProperty('name', 'SmallQuad_Motor_01').length;
  const propellerCount = frame.getObjectsByProperty('name', 'SmallQuad_Propeller_01').length;

  stage('Light approaches from above and seats on the top tray');
  select('battery', 'battery-b4-4000');
  await droneView.batteryReady;
  check(configuration.battery?.id === 'battery-b4-4000', 'Light updates configuration');
  check(droneView.selectionAnimationPhase === 'battery', 'battery-only installation starts');
  check(batteryRoots(frame).length === 1, 'exactly one battery root exists');
  check(frame.getObjectsByProperty('name', bodyName('Light')).length === 1,
    'exactly one Light body exists');
  check(!frame.getObjectByName(bodyName('Balanced')) && !frame.getObjectByName(bodyName('Endurance')),
    'no stale Balanced/Endurance body');
  const light = batteryRoots(frame)[0];
  const mount = frame.getObjectByName('SmallQuad_BatteryMount');
  check(light.parent === mount, 'battery is attached through SmallQuad_BatteryMount');
  check(Math.abs(mount.position.x) < 1e-6
    && Math.abs(mount.position.y - 0.00225) < 1e-6
    && Math.abs(mount.position.z) < 1e-6,
    `battery mount is the top-tray local transform (${mount.position.toArray()})`);
  check(Math.abs(mount.quaternion.y - Math.SQRT1_2) < 1e-6
    && Math.abs(mount.quaternion.w - Math.SQRT1_2) < 1e-6,
    'battery mount preserves the 90-degree pack orientation');
  const mountLocal = frame.worldToLocal(mount.getWorldPosition(new THREE.Vector3()));
  check(mountLocal.y > 0.03,
    `battery mount is on the top deck, not the old rear bay (${mountLocal.toArray()})`);
  checkStops(frame, 39.5, 'Light');
  check(light.visible, 'battery is visible in its detached start pose');
  const start = light.position.clone();
  check(start.y > 0.05 && Math.abs(start.x) < 1e-5 && light.scale.x < 0.95,
    `Light starts above the tray at reduced scale (${start.toArray()})`);
  const beforePixels = pixels(droneView);
  droneView.seekSelectionAnimation(droneView.batterySelectionDuration * 0.5);
  const middle = light.position.clone();
  check(middle.y < start.y - 0.01 && middle.y > 0,
    'Light visibly settles downward toward the tray');
  const changed = pixelChange(beforePixels, pixels(droneView));
  check(changed > 20, `battery installation changes rendered pixels (${changed})`);
  check(batteryRoots(frame).length === 1, 'battery motion never duplicates the pack');
  droneView.seekSelectionAnimation(droneView.batterySelectionDuration);
  check(droneView.selectionAnimationPhase === 'idle', 'battery stage completes');
  check(light.position.length() < 1e-5 && Math.abs(light.scale.x - 1) < 1e-5,
    'Light finishes at its local mount origin and full scale');
  frame.updateMatrixWorld(true);
  check(light.getWorldPosition(new THREE.Vector3())
    .distanceTo(mount.getWorldPosition(new THREE.Vector3())) < 1e-6,
    'final Light world transform equals the top tray mount');
  const connector = light.getObjectByName(connectorName('Light'));
  check(connector && connector.parent?.name === 'SmallBattery_Light',
    'Light XT60 connector remains part of the pack hierarchy');
  check(light.getObjectByName('SmallBattery_Light_ConnectorPin_Positive')
    && light.getObjectByName('SmallBattery_Light_ConnectorPin_Negative'),
    'both Light connector pins remain in the pack');
  frame.updateMatrixWorld(true);
  const lightWorld = frame.worldToLocal(light.getWorldPosition(new THREE.Vector3()));
  const connectorCenter = new THREE.Box3().setFromObject(connector).getCenter(new THREE.Vector3());
  const connectorWorld = frame.worldToLocal(connectorCenter);
  check(connectorWorld.z < lightWorld.z - 0.025,
    `Light connector protrudes rearward (${connectorWorld.toArray()})`);
  check(connector.visible && connector.scale.x > 0.99,
    'Light connector is visible at the final pose');
  check(frame.getObjectsByProperty('name', connectorName('Light')).length === 1,
    'exactly one Light connector exists');
  check(frame.getObjectsByProperty('name', 'SmallQuad_ESC_4in1').length === 1,
    'exactly one ESC remains in the lower bay');
  check(escRoot === frame.getObjectByName('SmallQuad_ESC_4in1')
    && escRoot.matrixWorld.elements.every((value, index) =>
      Math.abs(value - escMatrix.elements[index]) < 1e-6),
    'battery selection does not replay or move the ESC');
  check(frame.getObjectsByProperty('name', 'SmallQuad_Motor_01').length === motorCount,
    'battery selection does not install motors');
  check(frame.getObjectsByProperty('name', 'SmallQuad_Propeller_01').length === propellerCount,
    'battery selection does not install propellers');

  stage('Balanced and Endurance swap with their own stops');
  select('battery', 'battery-b4-6000');
  await droneView.batteryReady;
  droneView.seekSelectionAnimation(droneView.batterySelectionDuration);
  const balanced = batteryRoots(frame)[0];
  check(balanced && frame.getObjectsByProperty('name', bodyName('Balanced')).length === 1
    && !frame.getObjectByName(bodyName('Light')) && !frame.getObjectByName(bodyName('Endurance')),
    'Balanced replaces Light with one body');
  checkStops(frame, 52.5, 'Balanced');
  check(balanced.position.length() < 1e-5, 'Balanced seats at the mount');
  check(balanced.getObjectByName(connectorName('Balanced')), 'Balanced connector exists');

  select('battery', 'battery-b6-5000');
  await droneView.batteryReady;
  droneView.seekSelectionAnimation(droneView.batterySelectionDuration);
  const endurance = batteryRoots(frame)[0];
  check(endurance && frame.getObjectsByProperty('name', bodyName('Endurance')).length === 1
    && !frame.getObjectByName(bodyName('Light')) && !frame.getObjectByName(bodyName('Balanced')),
    'Endurance replaces Balanced with one body');
  checkStops(frame, 62.5, 'Endurance');
  check(endurance.position.length() < 1e-5, 'Endurance seats at the mount');
  check(endurance.getObjectByName(connectorName('Endurance')), 'Endurance connector exists');
  check(frame.getObjectsByProperty('name', 'SmallQuad_Battery').length === 1,
    'only one battery root exists after the tier sweep');

  stage('rapid Light -> Endurance -> Light -> Endurance ends with one Endurance');
  const rapid = [
    droneView.setSelectedBattery('battery-b4-4000'),
    droneView.setSelectedBattery('battery-b4-6000'),
    droneView.setSelectedBattery('battery-b6-5000'),
    droneView.setSelectedBattery('battery-b4-4000'),
    droneView.setSelectedBattery('battery-b6-5000'),
  ];
  await Promise.all(rapid);
  await droneView.batteryReady;
  droneView.seekSelectionAnimation(droneView.batterySelectionDuration);
  check(batteryRoots(frame).length === 1, 'rapid switching leaves exactly one battery');
  check(frame.getObjectsByProperty('name', bodyName('Endurance')).length === 1
    && !frame.getObjectByName(bodyName('Light')) && !frame.getObjectByName(bodyName('Balanced')),
    'rapid switching leaves only the final Endurance body');
  checkStops(frame, 62.5, 'rapid Endurance');

  stage('later stages run without replaying the battery');
  select('motor', 'motor-m2216');
  await droneView.motorReady;
  const enduranceNow = batteryRoots(frame)[0];
  check(droneView.selectionAnimationPhase === 'motor' && enduranceNow.position.length() < 1e-5,
    'motors install without moving the battery');
  const batteryMatrix = enduranceNow.matrixWorld.clone();
  droneView.seekSelectionAnimation(droneView.motorSelectionDuration);
  select('propeller', 'propeller-p9045');
  await droneView.propellerReady;
  check(droneView.selectionAnimationPhase === 'propeller'
    && enduranceNow.matrixWorld.elements.every((value, index) =>
      Math.abs(value - batteryMatrix.elements[index]) < 1e-6),
    'propellers install without moving the battery');
  droneView.seekSelectionAnimation(droneView.propellerSelectionDuration);

  stage('battery clearing and frame switching remove the pack');
  select('battery', '');
  await droneView.batteryReady;
  check(batteryRoots(frame).length === 0, 'clearing the battery removes it');
  check(escRoot === frame.getObjectByName('SmallQuad_ESC_4in1'), 'clearing battery keeps ESC');
  check(frame.getObjectByName('SmallQuad_Motor_01'), 'clearing battery keeps motors');
  check(frame.getObjectByName('SmallQuad_Propeller_01'), 'clearing battery keeps propellers');

  select('frame', 'frame-aster-680');
  const nextFrame = await droneView.modelReady;
  check(batteryRoots(nextFrame).length === 0
    && !droneView.scene.getObjectByName('SmallQuad_Battery'),
    'frame switch removes the old battery');
  check(droneView.selectionAnimationPhase === 'idle', 'frame switch cancels battery animation');

  check(errors.length === 0, `browser errors: ${errors.join('; ')}`);
  document.querySelector('#smoke-result').textContent =
    `PASS: Aster 450 exposes only Light/Balanced/Endurance; hidden large packs rejected; top-tray mount at the approved BatteryMount; Light/Balanced/Endurance swap from above with correct 39.5/52.5/62.5 mm stops and one body; rapid five-step switching ends with one Endurance; XT60 remains in the pack; ESC/motor/propeller stages independent; frame switch clears; no browser errors`;
} catch (error) {
  document.querySelector('#smoke-result').textContent =
    `FAIL: ${error.stack ?? error}; browser errors: ${errors.join('; ')}`;
} finally {
  console.warn = originalWarn;
  console.error = originalError;
}
