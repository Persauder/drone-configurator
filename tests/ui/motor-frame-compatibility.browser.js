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
const motorSelectLabel = 'motor';
let motorSelect;
let motorTrigger;
const visibleMotorIds = () => [...motorSelect.options]
  .filter((option) => option.value && !option.hidden)
  .map((option) => option.value);
const menuMotorIds = async () => {
  if (!document.querySelector('.custom-select-menu')) motorTrigger.click();
  await wait(0);
  const ids = [...document.querySelectorAll('.custom-select-menu .custom-select-option')]
    .map((item) => item.dataset.value)
    .filter(Boolean);
  motorTrigger.click();
  await wait(0);
  return ids;
};
const optionHidden = (id) => {
  const option = [...motorSelect.options].find((item) => item.value === id);
  return option ? option.hidden : undefined;
};
const sameIds = (actual, expected, message) => {
  check(JSON.stringify(actual) === JSON.stringify(expected),
    `${message}: got ${JSON.stringify(actual)}`);
};

const frames = {
  small: 'frame-aster-450',
  medium: 'frame-aster-680',
  large: 'frame-aster-960',
};
const expected = {
  [frames.small]: ['motor-m2216', 'motor-m2814', 'motor-m3110'],
  [frames.medium]: ['motor-m3508', 'motor-m4012'],
  [frames.large]: ['motor-m5010', 'motor-m6215'],
};
const excluded = {
  [frames.small]: ['motor-m3508', 'motor-m4012', 'motor-m5010', 'motor-m6215'],
  [frames.medium]: ['motor-m2216', 'motor-m2814', 'motor-m3110', 'motor-m5010', 'motor-m6215'],
  [frames.large]: ['motor-m2216', 'motor-m2814', 'motor-m3110', 'motor-m3508', 'motor-m4012'],
};

const settleFrame = async () => {
  droneView.seekSelectionAnimation(droneView.frameSelectionDuration);
  await droneView.requiredElectronicsReady;
  await wait(0);
};
const selectMotorAndSettle = async (id) => {
  select('motor', id);
  await droneView.motorReady;
  droneView.seekSelectionAnimation(droneView.motorSelectionDuration);
  await wait(0);
};

let droneView;
try {
  stage('load configurator');
  ({ droneView } = await import('/src/main.ts'));
  const { configuration } = await import('/src/configurator/configuration.ts');
  await droneView.modelReady;
  motorSelect = document.getElementById(motorSelectLabel);
  motorTrigger = document.getElementById('motor-trigger');
  check(motorSelect && motorTrigger, 'motor select and custom trigger exist');

  stage('no frame keeps the full catalog');
  sameIds(visibleMotorIds(), Object.values(expected).flat(),
    'all catalog motors are visible before a frame is selected');

  for (const [className, frameId] of Object.entries(frames)) {
    stage(`${className} frame exposes only its class motors`);
    select('frame', frameId);
    await droneView.modelReady;
    check(configuration.frame?.id === frameId, `${className}: frame selected`);
    sameIds(visibleMotorIds(), expected[frameId], `${className}: native visible motors`);
    sameIds(await menuMotorIds(), expected[frameId], `${className}: custom menu motors`);
    for (const id of expected[frameId]) {
      check(optionHidden(id) === false, `${className}: ${id} is visible`);
    }
    for (const id of excluded[frameId]) {
      check(optionHidden(id) === true, `${className}: ${id} is hidden`);
      check(!(await menuMotorIds()).includes(id), `${className}: ${id} is absent from the custom menu`);
    }
  }

  stage('Aster 450 selects all three approved motor models');
  select('frame', frames.small);
  await droneView.modelReady;
  await settleFrame();
  const motorChecks = [
    ['motor-m2216', 'SmallMotorOpen_Base', 0.027, 0.034],
    ['motor-m2814', 'SmallMotor_M2814_Base', 0.029, 0.038],
    ['motor-m3110', 'SmallMotor_M3110_Base', 0.0295, 0.040],
  ];
  const measuredDiameters = [];
  for (const [motorId, meshName, anchorY, expectedDiameter] of motorChecks) {
    await selectMotorAndSettle(motorId);
    check(configuration.motor?.id === motorId, `Aster 450 accepts ${motorId}`);
    const motor = droneView.scene.getObjectByName('SmallQuad_Motor_01');
    check(motor, `${motorId}: runtime motor exists`);
    check(motor.getObjectByName(meshName), `${motorId}: approved mesh present`);
    const anchor = motor.getObjectByName('SmallQuad_Motor01_PropellerMount');
    check(anchor, `${motorId}: runtime propeller anchor exists`);
    check(Math.abs(anchor.position.y - anchorY) < 1e-6,
      `${motorId}: anchor height ${anchor.position.y.toFixed(6)}`);
    const visual = motor.getObjectByName('SelectedMotorVisual_01');
    check(visual, `${motorId}: selected visual exists`);
    const size = new THREE.Box3().setFromObject(visual).getSize(new THREE.Vector3());
    const diameter = Math.max(size.x, size.z);
    check(Math.abs(diameter - expectedDiameter) < 0.003,
      `${motorId}: true diameter ${diameter.toFixed(4)} m`);
    measuredDiameters.push(diameter);
  }
  check(measuredDiameters[0] < measuredDiameters[1]
    && measuredDiameters[1] < measuredDiameters[2],
  'M2216 < M2814 < M3110 at true scale');
  check(visibleMotorIds().includes('motor-m3508') === false,
    'medium motor is not visible on Aster 450');

  stage('switching to Medium clears the incompatible motor');
  select('frame', frames.medium);
  await droneView.modelReady;
  check(configuration.motor === undefined, 'incompatible motor is cleared from state');
  check(motorSelect.value === '', 'motor select resets to the placeholder');
  check(!document.getElementById('motor-trigger').textContent?.includes('M2216'),
    'custom trigger no longer shows the incompatible motor');
  check(!droneView.scene.getObjectByName('SmallQuad_Motor_01'),
    'invalid motor geometry is removed');
  sameIds(visibleMotorIds(), expected[frames.medium], 'medium motor options after clearing');

  stage('Medium and Large motors use the graceful 3D fallback');
  await settleFrame();
  await selectMotorAndSettle('motor-m3508');
  check(configuration.motor?.id === 'motor-m3508', 'Medium accepts M3508');
  check(!droneView.scene.getObjectByName('SmallQuad_Motor_01'),
    'no small GLB is shown for M3508');

  select('frame', frames.large);
  await droneView.modelReady;
  await settleFrame();
  await selectMotorAndSettle('motor-m6215');
  check(configuration.motor?.id === 'motor-m6215', 'Large accepts M6215');
  check(!droneView.scene.getObjectByName('SmallQuad_Motor_01'),
    'no small GLB is shown for M6215');

  stage('hidden incompatible values cannot remain in configuration state');
  select('frame', frames.small);
  await droneView.modelReady;
  await settleFrame();
  select('motor', 'motor-m3508');
  await wait(0);
  check(configuration.motor === undefined, 'programmatic incompatible selection is cleared');
  check(motorSelect.value === '', 'programmatic incompatible value is reset');
  check(!droneView.scene.getObjectByName('SmallQuad_Motor_01'),
    'programmatic incompatible selection leaves no motor geometry');

  stage('clearing the frame restores the full catalog without silently restoring a motor');
  select('frame', '');
  await droneView.modelReady;
  sameIds(visibleMotorIds(), Object.values(expected).flat(),
    'full catalog returns when the frame is cleared');
  check(configuration.motor === undefined, 'clearing the frame does not revive a motor');

  check(errors.length === 0, `browser errors: ${errors.join('; ')}`);
  document.querySelector('#smoke-result').textContent =
    'PASS: stable frame IDs map to small/medium/large motor classes; Aster 450 exposes only M2216/M2814/M3110 and hides all four larger motors; all three small motors resolve to their own approved true-scale GLBs and preserve 27.0/29.0/29.5 mm propeller anchor heights; Medium exposes M3508/M4012 and Large exposes M5010/M6215 with graceful 3D fallback; the custom menu indexes only visible options; frame switches clear invalid motor state and geometry; no browser errors';
} catch (error) {
  document.querySelector('#smoke-result').textContent =
    `FAIL: ${error.stack ?? error}; browser errors: ${errors.join('; ')}`;
} finally {
  console.warn = originalWarn;
  console.error = originalError;
}
