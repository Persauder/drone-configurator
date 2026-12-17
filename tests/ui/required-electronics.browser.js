import * as THREE from 'three';

const errors = [];
window.addEventListener('error', (event) => errors.push(event.message));
window.addEventListener('unhandledrejection', (event) => errors.push(String(event.reason)));
const originalWarn = console.warn;
const originalError = console.error;
console.warn = (...args) => { errors.push(args.join(' ')); originalWarn(...args); };
console.error = (...args) => { errors.push(args.join(' ')); originalError(...args); };
const check = (condition, message) => { if (!condition) throw new Error(message); };
const stage = (message) => { document.querySelector('#smoke-result').textContent = `RUNNING: ${message}`; };
const select = (id, value) => {
  const control = document.getElementById(id);
  control.value = value;
  control.dispatchEvent(new Event('change', { bubbles: true }));
};
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const poll = async (predicate, timeout = 5000) => {
  const start = performance.now();
  while (!predicate()) {
    if (performance.now() - start > timeout) throw new Error('poll timeout');
    await wait(20);
  }
};
const requiredNames = [
  'SmallQuad_FlightController',
  'SmallQuad_GNSS',
  'SmallQuad_RCReceiver',
  'SmallQuad_RCAntenna',
];
const requiredMounts = {
  SmallQuad_FlightController: 'SmallQuad_FlightControllerMount',
  SmallQuad_GNSS: 'SmallQuad_GNSSMount',
  SmallQuad_RCReceiver: 'SmallQuad_RCReceiverMount',
  SmallQuad_RCAntenna: 'SmallQuad_AntennaMount',
};
const optionalNames = ['SmallQuad_Camera', 'SmallQuad_ThermalCamera', 'SmallQuad_Gimbal', 'SmallQuad_LiDAR'];

try {
  const { droneView } = await import('/src/main.ts');
  const { configuration } = await import('/src/configurator/configuration.ts');
  await droneView.modelReady;

  stage('select Aster and finish frame assembly');
  select('frame', 'frame-aster-450');
  let frame = await droneView.modelReady;
  check(droneView.selectionAnimationPhase === 'frame', 'Aster starts its frame-only assembly');
  droneView.seekSelectionAnimation(droneView.frameSelectionDuration);
  check(droneView.requiredElectronicsActive, 'required electronics start after frame assembly');
  check(droneView.requiredElectronicsStage === 'electronics-flight-controller',
    'Flight Controller is the first required stage');

  await droneView.requiredElectronicsReady;
  await wait(0);
  frame = droneView.scene.getObjectByName('SmallQuad_FlightController')?.parent?.parent ?? frame;

  stage('required electronics are installed automatically');
  for (const name of requiredNames) {
    const component = droneView.scene.getObjectByName(name);
    check(component, `${name} exists`);
    check(component.parent?.name === requiredMounts[name],
      `${name} uses ${requiredMounts[name]}`);
    check(component.scale.x === 1 && component.position.length() < 1e-6,
      `${name} settles at full scale and mount origin`);
    check(droneView.scene.getObjectsByProperty('name', name).length === 1,
      `${name} has exactly one runtime instance`);
  }
  check(!droneView.requiredElectronicsActive, 'required sequence completes');
  const batteryMount = droneView.scene.getObjectByName('SmallQuad_BatteryMount');
  const escMount = droneView.scene.getObjectByName('SmallQuad_ESCMount');
  const antennaMount = droneView.scene.getObjectByName('SmallQuad_AntennaMount');
  const antennaWorld = droneView.scene.getObjectByName('SmallQuad_RCAntenna')
    .getWorldPosition(new THREE.Vector3());
  const antennaWorldX = antennaWorld.x;
  const antennaWorldZ = antennaWorld.z;
  check(Math.abs(batteryMount.position.x) < 1e-6
    && Math.abs(batteryMount.position.y - 0.00225) < 1e-6
    && Math.abs(batteryMount.position.z) < 1e-6
    && batteryMount.parent?.name === 'SmallQuad_BatteryTray',
    'battery mount uses the approved top-tray transform');
  check(Math.abs(batteryMount.quaternion.y - Math.SQRT1_2) < 1e-6
    && Math.abs(batteryMount.quaternion.w - Math.SQRT1_2) < 1e-6,
    'battery mount keeps the 90-degree pack orientation');
  check(Math.abs(escMount.position.x) < 1e-6
    && Math.abs(escMount.position.y - 0.012) < 1e-6
    && Math.abs(escMount.position.z - 0.026) < 1e-6,
    'ESC mount uses the lower-central transform');
  for (const name of ['SmallQuad_FlightControllerMount', 'SmallQuad_GNSSMount',
    'SmallQuad_RCReceiverMount']) {
    const local = frame.worldToLocal(
      droneView.scene.getObjectByName(name).getWorldPosition(new THREE.Vector3()));
    check(local.y < 0.02, `${name} is in the lower internal bay (${local.toArray()})`);
  }
  check(Math.abs(antennaMount.position.x - 0.012) < 1e-6
    && Math.abs(antennaMount.position.y - 0.0397) < 1e-6
    && Math.abs(antennaMount.position.z + 0.005) < 1e-6
    && antennaMount.parent?.name === 'SmallQuad_AntennaBase',
    'RC antenna mount uses the new rear-right external transform');
  check(Math.abs(antennaWorldX - 0.012) < 1e-6
    && Math.abs(antennaWorldZ + 0.108) < 1e-6,
    `RC antenna is at the rear-right external location (${antennaWorldX}, ${antennaWorldZ})`);
  for (const name of optionalNames) {
    check(!droneView.scene.getObjectByName(name), `${name} is not installed automatically`);
  }
  check(!droneView.scene.getObjectByName('SmallQuad_ESC_4in1'), 'ESC is not automatic');
  check(!droneView.scene.getObjectByName('SmallQuad_Battery'), 'battery is not automatic');
  check(!droneView.scene.getObjectByName('SmallQuad_Motor_01'), 'motors are not automatic');
  check(!droneView.scene.getObjectByName('SmallQuad_Propeller_01'), 'propellers are not automatic');

  stage('required electronics UI and selectable components');
  const requiredItems = [...document.querySelectorAll('#required-electronics-list li')];
  check(requiredItems.length === 3, 'required electronics list still shows three components');
  check(requiredItems.every((item) => !item.querySelector('input')), 'required electronics have no checkboxes');
  const optionalInputs = [...document.querySelectorAll('input[name="optional-electronics"]')];
  check(optionalInputs.length === 4, 'four optional electronics remain');
  check(optionalInputs.every((input) => !input.checked), 'optional electronics are not auto-selected');
  check(![...document.querySelectorAll('select option')].some((option) =>
    option.value === 'electronics-rc-antenna'), 'RC antenna is not a selectable component');

  stage('battery/ESC/motor/propeller changes do not replay required electronics');
  const matrixBefore = requiredNames.map((name) => {
    const object = droneView.scene.getObjectByName(name);
    object.updateMatrixWorld(true);
    return object.matrixWorld.clone();
  });
  select('battery', 'battery-b4-4000');
  await droneView.batteryReady;
  const batteryRoot = droneView.scene.getObjectByName('SmallQuad_Battery');
  const connector = batteryRoot?.getObjectByName('SmallBattery_Light_Connector');
  check(batteryRoot && connector?.parent?.name === 'SmallBattery_Light',
    'Light XT60 connector remains in the battery hierarchy');
  frame.updateMatrixWorld(true);
  const batteryWorld = frame.worldToLocal(batteryRoot.getWorldPosition(new THREE.Vector3()));
  const connectorCenter = new THREE.Box3().setFromObject(connector).getCenter(new THREE.Vector3());
  const connectorWorld = frame.worldToLocal(connectorCenter);
  check(connectorWorld.z < batteryWorld.z - 0.025,
    `battery connector is externally rear-facing (${connectorWorld.toArray()})`);
  check(connector.visible && connector.scale.x > 0.99
    && droneView.scene.getObjectsByProperty('name', 'SmallQuad_Battery').length === 1,
    'one visible battery with an externally accessible connector');
  droneView.seekSelectionAnimation(droneView.batterySelectionDuration);
  batteryRoot.updateMatrixWorld(true);
  const batteryMatrixBeforeEsc = batteryRoot.matrixWorld.clone();
  select('esc', 'esc-v25');
  await droneView.escReady;
  const escRoot = droneView.scene.getObjectByName('SmallQuad_ESC_4in1');
  check(escRoot && escRoot.parent === escMount
    && droneView.scene.getObjectsByProperty('name', 'SmallQuad_ESC_4in1').length === 1,
    'one ESC is installed in the new front bay');
  batteryRoot.updateMatrixWorld(true);
  check(batteryRoot.matrixWorld.elements.every((value, element) =>
    Math.abs(value - batteryMatrixBeforeEsc.elements[element]) < 1e-6),
    'ESC selection replays the ESC only and leaves the battery untouched');
  select('motor', 'motor-m2216');
  await droneView.motorReady;
  select('propeller', 'propeller-p9045');
  await droneView.propellerReady;
  check(!droneView.requiredElectronicsActive, 'required sequence stays finished');

  stage('mission, payload and optional electronics do not replay required electronics');
  const cameraToggle = document.querySelector('input[name="optional-electronics"][value="electronics-camera"]');
  const gimbalToggle = document.querySelector('input[name="optional-electronics"][value="electronics-gimbal"]');
  for (const toggle of [cameraToggle, gimbalToggle]) {
    toggle.checked = true;
    toggle.dispatchEvent(new Event('change', { bubbles: true }));
  }
  await wait(50);
  check(configuration.electronics.some((item) => item.id === 'electronics-camera')
    && configuration.electronics.some((item) => item.id === 'electronics-gimbal'),
    'optional electronics can be selected independently');
  select('mission', 'agriculture');
  await wait(30);
  select('mission', 'delivery');
  await wait(30);
  const payload = document.getElementById('payload');
  payload.value = '500';
  payload.dispatchEvent(new Event('input', { bubbles: true }));
  await wait(50);
  for (const toggle of [cameraToggle, gimbalToggle]) {
    toggle.checked = false;
    toggle.dispatchEvent(new Event('change', { bubbles: true }));
  }
  await wait(50);
  check(!droneView.requiredElectronicsActive, 'required sequence stays finished after non-frame changes');
  requiredNames.forEach((name, index) => {
    const object = droneView.scene.getObjectByName(name);
    object.updateMatrixWorld(true);
    check(object.matrixWorld.elements.every((value, element) =>
      Math.abs(value - matrixBefore[index].elements[element]) < 1e-6),
      `${name} is not replayed by mission, payload, optional electronics or selectable components`);
  });
  check(droneView.scene.getObjectsByProperty('name', 'SmallQuad_FlightController').length === 1,
    'no duplicate FC after component changes');
  check(configuration.electronics.filter((item) => item.required).length === 3,
    'required electronics remain present exactly once in configuration');

  stage('frame switch cancels pending required electronics');
  select('frame', 'frame-aster-450');
  await droneView.modelReady;
  droneView.seekSelectionAnimation(droneView.frameSelectionDuration);
  select('frame', 'frame-aster-680');
  await droneView.modelReady;
  await wait(100);
  for (const name of requiredNames) {
    check(!droneView.scene.getObjectByName(name), `${name} removed on frame switch`);
  }
  check(!droneView.requiredElectronicsActive, 'required sequence cancelled on frame switch');

  stage('re-select Aster once, no duplicates');
  select('frame', 'frame-aster-450');
  await droneView.modelReady;
  droneView.seekSelectionAnimation(droneView.frameSelectionDuration);
  await droneView.requiredElectronicsReady;
  await wait(0);
  for (const name of requiredNames) {
    check(droneView.scene.getObjectsByProperty('name', name).length === 1,
      `${name} has one instance after re-selection`);
  }
  await droneView.setDroneFrame(4, 'frame-aster-450');
  await droneView.requiredElectronicsReady;
  for (const name of requiredNames) {
    check(droneView.scene.getObjectsByProperty('name', name).length === 1,
      `${name} has no duplicate after repeated frame request`);
  }

  stage('preselected components wait for required electronics');
  select('frame', '');
  await droneView.modelReady;
  select('battery', 'battery-b4-4000');
  await droneView.batteryReady;
  select('esc', 'esc-v25');
  await droneView.escReady;
  select('motor', 'motor-m2216');
  await droneView.motorReady;
  select('propeller', 'propeller-p9045');
  await droneView.propellerReady;
  select('frame', 'frame-aster-450');
  const orderedFrame = await droneView.modelReady;
  check(droneView.selectionAnimationPhase === 'frame', 'Aster starts frame assembly with preselected components');
  for (const name of ['SmallQuad_ESC_4in1', 'SmallQuad_Battery',
    'SmallQuad_Motor_01', 'SmallQuad_Propeller_01']) {
    check(!droneView.scene.getObjectByName(name), `${name} stays absent during frame assembly`);
  }
  droneView.seekSelectionAnimation(droneView.frameSelectionDuration);
  await poll(() => droneView.requiredElectronicsStage === 'electronics-flight-controller');
  check(!droneView.scene.getObjectByName('SmallQuad_ESC_4in1')
    && !droneView.scene.getObjectByName('SmallQuad_Battery'),
    'ESC and battery wait until required electronics finish');
  await droneView.requiredElectronicsReady;
  await poll(() => droneView.selectionAnimationPhase === 'esc');
  for (const name of requiredNames) {
    check(droneView.scene.getObjectByName(name), `${name} installed before ESC`);
  }
  check(!droneView.scene.getObjectByName('SmallQuad_Battery')
    && !droneView.scene.getObjectByName('SmallQuad_Motor_01')
    && !droneView.scene.getObjectByName('SmallQuad_Propeller_01'),
    'battery, motors and propellers wait for the ESC stage');
  droneView.seekSelectionAnimation(droneView.escSelectionDuration);
  await poll(() => droneView.selectionAnimationPhase === 'battery');
  check(droneView.scene.getObjectByName('SmallQuad_ESC_4in1')
    && !droneView.scene.getObjectByName('SmallQuad_Motor_01')
    && !droneView.scene.getObjectByName('SmallQuad_Propeller_01'),
    'battery installs after the ESC and before motors');
  droneView.seekSelectionAnimation(droneView.batterySelectionDuration);
  await poll(() => droneView.selectionAnimationPhase === 'motor');
  check(droneView.scene.getObjectByName('SmallQuad_Motor_01')
    && !droneView.scene.getObjectByName('SmallQuad_Propeller_01'),
    'motors install after the battery and before propellers');
  droneView.seekSelectionAnimation(droneView.motorSelectionDuration);
  await poll(() => droneView.selectionAnimationPhase === 'propeller');
  check(droneView.scene.getObjectByName('SmallQuad_Propeller_01'),
    'propellers install last');
  check(orderedFrame.parent === droneView.scene, 'preselected frame remains displayed');

  check(errors.length === 0, `browser errors: ${errors.join('; ')}`);
  document.querySelector('#smoke-result').textContent =
    'PASS: frame → FC → GNSS → RC receiver → new rear-right antenna automatic; new rear battery mount, front ESC mount and rear XT60 connector verified; preselected ESC → battery → motors → propellers wait their turn; one instance each; optional/ESC/battery/motor/propeller not automatic; mission, payload, optional and selectable changes do not replay; frame switch cancels; no duplicates';
} catch (error) {
  document.querySelector('#smoke-result').textContent =
    `FAIL: ${error.stack ?? error}; browser errors: ${errors.join('; ')}`;
} finally {
  console.warn = originalWarn;
  console.error = originalError;
}
