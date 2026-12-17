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
const optionalToggle = (id) =>
  document.querySelector(`input[name="optional-electronics"][value="${id}"]`);
const count = (scene, name) => scene.getObjectsByProperty('name', name).length;
const boxCenter = (object) => new THREE.Box3().setFromObject(object).getCenter(new THREE.Vector3());
const boxSize = (object) => new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3());
const matrixKey = (object) => { object.updateMatrixWorld(true); return object.matrixWorld.elements.slice(); };
const sameMatrix = (object, values) => object.matrixWorld.elements.every((value, index) =>
  Math.abs(value - values[index]) < 1e-6);

try {
  stage('load configurator and select Aster 450');
  const { droneView } = await import('/src/main.ts');
  const { configuration } = await import('/src/configurator/configuration.ts');
  await droneView.modelReady;
  select('frame', 'frame-aster-450');
  const frame = await droneView.modelReady;
  droneView.seekSelectionAnimation(droneView.frameSelectionDuration);
  await droneView.requiredElectronicsReady;
  await wait(0);

  const mount = frame.getObjectByName('SmallQuad_CameraMount');
  const cameraToggle = optionalToggle('electronics-camera');
  const gimbalToggle = optionalToggle('electronics-gimbal');
  check(mount && cameraToggle && gimbalToggle, 'camera mount and optional camera/gimbal checkboxes exist');
  check(!cameraToggle.checked && !gimbalToggle.checked, 'camera and gimbal start unchecked');
  check(count(droneView.scene, 'SmallQuad_Gimbal') === 0
    && count(droneView.scene, 'SmallQuad_Camera') === 0,
    'no front payload is installed initially');

  stage('select gimbal without camera auto-enables camera');
  gimbalToggle.click();
  check(gimbalToggle.checked && cameraToggle.checked,
    'checking Gimbal auto-checks Camera');
  check(configuration.electronics.some((item) => item.id === 'electronics-camera')
    && configuration.electronics.some((item) => item.id === 'electronics-gimbal'),
    'both camera and gimbal are in the configuration');
  await droneView.cameraReady;
  check(droneView.frontPayloadMode === 'gimbal', 'gimbal variant is active');
  check(droneView.selectionAnimationPhase === 'gimbal', 'gimbal installs first');
  check(count(droneView.scene, 'SmallQuad_Gimbal') === 1,
    `exactly one gimbal root exists (${count(droneView.scene, 'SmallQuad_Gimbal')})`);
  check(count(droneView.scene, 'SmallQuad_Camera') === 0,
    'the direct camera group is not created in gimbal mode');
  check(count(droneView.scene, 'SmallQuad_GimbalCamera') === 1,
    'exactly one gimbal camera node exists');
  const gimbal = droneView.scene.getObjectByName('SmallQuad_Gimbal');
  const gimbalCamera = droneView.scene.getObjectByName('SmallQuad_GimbalCamera');
  check(gimbal.parent === mount, 'gimbal is attached through SmallQuad_CameraMount');
  check(gimbal.getObjectByName('SmallQuad_GimbalMount'), 'SmallQuad_GimbalMount anchor exists');
  check(gimbalCamera && gimbalCamera.parent, 'SmallQuad_GimbalCamera is inside the gimbal hierarchy');
  check(!gimbalCamera.visible, 'camera is hidden while the gimbal installs');
  check(droneView.gimbalSelectionDuration > 0.3 && droneView.gimbalSelectionDuration < 0.55,
    `gimbal install lasts ${droneView.gimbalSelectionDuration.toFixed(2)} s`);
  check(droneView.gimbalCameraSelectionDuration > 0.2 && droneView.gimbalCameraSelectionDuration < 0.45,
    `gimbal camera seating lasts ${droneView.gimbalCameraSelectionDuration.toFixed(2)} s`);

  stage('gimbal approaches and seats, then camera seats');
  droneView.seekSelectionAnimation(0);
  check(gimbal.position.z > 0.03 && gimbal.position.z < 0.10,
    `gimbal starts in front at local z ${gimbal.position.z.toFixed(4)}`);
  droneView.seekSelectionAnimation(droneView.gimbalSelectionDuration);
  check(droneView.selectionAnimationPhase === 'gimbal-camera', 'camera stage follows gimbal seating');
  check(gimbal.position.length() < 1e-5, 'gimbal finishes at the mount origin');
  check(gimbalCamera.visible, 'camera becomes visible for its seating stage');
  droneView.seekSelectionAnimation(droneView.gimbalCameraSelectionDuration);
  check(droneView.selectionAnimationPhase === 'idle', 'gimbal camera installation completes');
  check(droneView.cameraAssembled && droneView.gimbalAssembled, 'gimbal and camera are assembled');
  check(gimbalCamera.position.length() < 1e-5, 'camera finishes at its cradle origin');

  stage('gimbal sits inside both red brackets and lens faces forward');
  gimbal.updateMatrixWorld(true);
  const leftFlange = gimbal.getObjectByName('SmallGimbal_LeftFlange');
  const rightFlange = gimbal.getObjectByName('SmallGimbal_RightFlange');
  const bracketLeft = frame.getObjectByName('SmallQuad_CameraBracket_Left');
  const bracketRight = frame.getObjectByName('SmallQuad_CameraBracket_Right');
  check(leftFlange && rightFlange && bracketLeft && bracketRight, 'gimbal flanges and red brackets exist');
  const leftFlangeWorld = boxCenter(leftFlange);
  const rightFlangeWorld = boxCenter(rightFlange);
  const bracketLeftWorld = boxCenter(bracketLeft);
  const bracketRightWorld = boxCenter(bracketRight);
  check(leftFlangeWorld.x > bracketLeftWorld.x && leftFlangeWorld.x < 0,
    `left gimbal flange sits inside the left bracket (${leftFlangeWorld.x.toFixed(4)} vs ${bracketLeftWorld.x.toFixed(4)})`);
  check(rightFlangeWorld.x < bracketRightWorld.x && rightFlangeWorld.x > 0,
    `right gimbal flange sits inside the right bracket (${rightFlangeWorld.x.toFixed(4)} vs ${bracketRightWorld.x.toFixed(4)})`);
  const lens = gimbalCamera.getObjectByName('SmallGimbalCamera_LensGlass');
  const body = gimbalCamera.getObjectByName('SmallGimbalCamera_Body');
  const lensWorld = boxCenter(lens);
  const bodyWorld = boxCenter(body);
  const gimbalCameraWorld = gimbalCamera.getWorldPosition(new THREE.Vector3());
  check(lensWorld.z > bodyWorld.z + 0.006,
    `gimbal lens faces forward (+Z ${lensWorld.z.toFixed(4)} vs ${bodyWorld.z.toFixed(4)})`);
  check(Math.abs(lensWorld.x - gimbalCameraWorld.x) < 1e-4
    && Math.abs(lensWorld.y - gimbalCameraWorld.y) < 1e-4,
    'gimbal lens is centred on the camera axis');
  const gimbalSize = boxSize(gimbal);
  check(Math.abs(gimbalSize.x - 0.0388) < 0.006
    && Math.abs(gimbalSize.y - 0.0235) < 0.006
    && Math.abs(gimbalSize.z - 0.02265) < 0.006,
    `gimbal dimensions are ${gimbalSize.x.toFixed(4)} x ${gimbalSize.y.toFixed(4)} x ${gimbalSize.z.toFixed(4)} m`);

  stage('camera-only fallback after unchecking gimbal');
  const beforeMission = gimbal.matrixWorld.clone();
  gimbalToggle.click();
  await droneView.cameraReady;
  check(droneView.frontPayloadMode === 'camera', 'camera-only mode is restored');
  check(count(droneView.scene, 'SmallQuad_Gimbal') === 0, 'gimbal is removed');
  check(count(droneView.scene, 'SmallQuad_Camera') === 1, 'exactly one direct camera is installed');
  check(count(droneView.scene, 'SmallQuad_GimbalCamera') === 0, 'gimbal camera node is removed');
  check(cameraToggle.checked, 'camera remains selected');
  droneView.seekSelectionAnimation(droneView.cameraSelectionDuration);
  check(droneView.cameraAssembled, 'direct camera installation completes');

  stage('mission and payload changes do not replay payloads');
  const directCamera = droneView.scene.getObjectByName('SmallQuad_Camera');
  const directMatrix = matrixKey(directCamera);
  select('mission', 'professional');
  const payload = document.getElementById('payload');
  payload.value = '400';
  payload.dispatchEvent(new Event('input', { bubbles: true }));
  await wait(50);
  check(droneView.selectionAnimationPhase === 'idle', 'mission/payload changes do not replay the camera');
  check(sameMatrix(directCamera, directMatrix), 'direct camera transform is untouched by mission/payload changes');
  check(count(droneView.scene, 'SmallQuad_Camera') === 1, 'no duplicate direct camera');

  stage('re-select gimbal replays only the front payload');
  gimbalToggle.click();
  check(cameraToggle.checked && gimbalToggle.checked, 'camera stays checked with gimbal');
  await droneView.cameraReady;
  check(droneView.frontPayloadMode === 'gimbal', 'gimbal mode is active again');
  check(count(droneView.scene, 'SmallQuad_Gimbal') === 1, 'one gimbal after re-selection');
  check(count(droneView.scene, 'SmallQuad_Camera') === 0, 'direct camera is not present in gimbal mode');
  droneView.seekSelectionAnimation(droneView.gimbalSelectionDuration);
  droneView.seekSelectionAnimation(droneView.gimbalCameraSelectionDuration);
  check(droneView.selectionAnimationPhase === 'idle', 'gimbal payload settles');
  check(!droneView.flightDemoActive,
    'gimbal selection does not auto-start a flight demo');
  const gimbalAvailability = droneView.getFlightDemoAvailability().gimbal;
  check(gimbalAvailability.available === false && /motor/i.test(gimbalAvailability.reason ?? ''),
    'gimbal flight demo stays disabled until the drone is flyable');

  stage('unrelated ESC selection does not replay the gimbal');
  const replayGimbal = droneView.scene.getObjectByName('SmallQuad_Gimbal');
  const replayMatrix = matrixKey(replayGimbal);
  select('esc', 'esc-v25');
  await droneView.escReady;
  check(droneView.selectionAnimationPhase === 'esc', 'ESC starts its own installation stage');
  check(sameMatrix(replayGimbal, replayMatrix), 'gimbal transform is untouched by ESC selection');
  droneView.seekSelectionAnimation(droneView.escSelectionDuration);
  check(count(droneView.scene, 'SmallQuad_Gimbal') === 1, 'ESC stage leaves one gimbal root');

  stage('unchecking camera also unchecks gimbal');
  cameraToggle.click();
  await droneView.cameraReady;
  check(!cameraToggle.checked && !gimbalToggle.checked, 'camera and gimbal checkboxes are cleared together');
  check(!configuration.electronics.some((item) => item.id === 'electronics-camera')
    && !configuration.electronics.some((item) => item.id === 'electronics-gimbal'),
    'camera and gimbal are removed from the configuration');
  check(count(droneView.scene, 'SmallQuad_Gimbal') === 0
    && count(droneView.scene, 'SmallQuad_Camera') === 0
    && count(droneView.scene, 'SmallQuad_GimbalCamera') === 0,
    'all front payload geometry is removed');

  stage('frame switch clears the gimbal and re-selection restores it');
  gimbalToggle.click();
  await droneView.cameraReady;
  check(count(droneView.scene, 'SmallQuad_Gimbal') === 1, 'gimbal installed before frame switch');
  select('frame', 'frame-aster-680');
  await droneView.modelReady;
  await wait(50);
  check(count(droneView.scene, 'SmallQuad_Gimbal') === 0
    && count(droneView.scene, 'SmallQuad_Camera') === 0,
    'frame switch removes the front payload');
  check(droneView.gimbalSelectionDuration > 0, 'gimbal duration is retained for replay');
  select('frame', 'frame-aster-450');
  const restoredFrame = await droneView.modelReady;
  check(droneView.selectionAnimationPhase === 'frame', 'Aster restarts its frame assembly');
  droneView.seekSelectionAnimation(droneView.frameSelectionDuration);
  await droneView.requiredElectronicsReady;
  await poll(() => count(droneView.scene, 'SmallQuad_Gimbal') === 1);
  const restored = droneView.scene.getObjectByName('SmallQuad_Gimbal');
  check(restored.parent === restoredFrame.getObjectByName('SmallQuad_CameraMount'),
    'restored gimbal uses the new frame camera mount');
  droneView.seekSelectionAnimation(droneView.gimbalSelectionDuration);
  droneView.seekSelectionAnimation(droneView.gimbalCameraSelectionDuration);
  check(droneView.selectionAnimationPhase === 'idle', 'restored gimbal payload settles');

  stage('presentation appends gimbal then camera after approved stages');
  const entered = await droneView.enterAssembly();
  check(entered, 'presentation loads');
  check(droneView.assemblyPayloadActive && droneView.assemblyPayloadMode === 'gimbal',
    'presentation includes the gimbal payload');
  check(droneView.assemblyDuration > droneView.assemblyBaseDuration + 1,
    `presentation duration extends from ${droneView.assemblyBaseDuration.toFixed(2)} to ${droneView.assemblyDuration.toFixed(2)} s`);
  droneView.seekAssembly(droneView.assemblyBaseDuration);
  check(droneView.assemblyPayloadStage === 'idle', 'payload stays hidden during the approved presentation');
  droneView.seekAssembly(droneView.assemblyPayloadStart + 0.05);
  check(droneView.assemblyPayloadStage === 'gimbal', 'presentation installs the gimbal first');
  const presentationGimbal = droneView.scene.getObjectByName('SmallQuad_Gimbal');
  const presentationCamera = droneView.scene.getObjectByName('SmallQuad_GimbalCamera');
  check(presentationGimbal && presentationCamera && !presentationCamera.visible,
    'presentation camera stays hidden during gimbal install');
  droneView.seekAssembly(droneView.assemblyPayloadStart + droneView.gimbalSelectionDuration + 0.05);
  check(droneView.assemblyPayloadStage === 'camera', 'presentation installs the camera second');
  check(presentationCamera.visible, 'presentation camera becomes visible for seating');
  droneView.seekAssembly(droneView.assemblyDuration);
  check(droneView.assemblyStatus === 'complete', 'presentation completes with the front payload');
  check(presentationCamera.position.length() < 1e-5, 'presentation camera finishes seated');
  const presentationCenter = boxCenter(presentationGimbal);
  check(droneView.controls.target.distanceTo(presentationCenter) < 0.08,
    'final presentation view focuses on the front gimbal/camera');
  check(count(droneView.scene, 'SmallQuad_Gimbal') === 1, 'presentation has one gimbal');
  droneView.exitAssembly();
  check(droneView.assemblyStatus === 'idle', 'presentation exits cleanly');
  check(count(droneView.scene, 'SmallQuad_Gimbal') === 1, 'live gimbal remains after exit');

  stage('payload installs before ESC in the preselected chain');
  select('frame', 'frame-aster-680');
  await droneView.modelReady;
  select('esc', 'esc-v25');
  await droneView.escReady;
  select('battery', 'battery-b4-4000');
  await droneView.batteryReady;
  select('motor', 'motor-m2216');
  await droneView.motorReady;
  select('propeller', 'propeller-p9045');
  await droneView.propellerReady;
  // Camera and Gimbal are still checked from the previous section.
  select('frame', 'frame-aster-450');
  const orderedFrame = await droneView.modelReady;
  check(droneView.selectionAnimationPhase === 'frame', 'Aster chain starts with frame assembly');
  for (const name of ['SmallQuad_ESC_4in1', 'SmallQuad_Battery', 'SmallQuad_Motor_01',
    'SmallQuad_Gimbal', 'SmallQuad_Camera']) {
    check(!droneView.scene.getObjectByName(name), `${name} waits for frame/required/front payload`);
  }
  droneView.seekSelectionAnimation(droneView.frameSelectionDuration);
  await droneView.requiredElectronicsReady;
  await poll(() => droneView.selectionAnimationPhase === 'gimbal');
  check(!droneView.scene.getObjectByName('SmallQuad_ESC_4in1'),
    'ESC waits while the gimbal is installed');
  check(!droneView.scene.getObjectByName('SmallQuad_Camera'),
    'direct camera is not shown while the gimbal installs');
  droneView.seekSelectionAnimation(droneView.gimbalSelectionDuration);
  check(droneView.selectionAnimationPhase === 'gimbal-camera'
    && !droneView.scene.getObjectByName('SmallQuad_ESC_4in1'),
  'ESC still waits while the camera seats into the gimbal');
  droneView.seekSelectionAnimation(droneView.gimbalCameraSelectionDuration);
  await poll(() => Boolean(droneView.scene.getObjectByName('SmallQuad_ESC_4in1')));
  check(droneView.scene.getObjectByName('SmallQuad_ESC_4in1'),
    'ESC starts right after the front payload, without a flight demo');
  check(droneView.selectionAnimationPhase === 'esc' || droneView.selectionAnimationPhase === 'battery',
    'ESC stage follows the front payload directly');
  check(orderedFrame.parent === droneView.scene, 'ordered Aster frame remains visible');

  check(errors.length === 0, `browser errors: ${errors.join('; ')}`);
  document.querySelector('#smoke-result').textContent =
    `PASS: Gimbal auto-selects Camera; one compact 2-axis gimbal installs through SmallQuad_CameraMount in ${droneView.gimbalSelectionDuration.toFixed(2)} s, then the camera seats into the cradle in ${droneView.gimbalCameraSelectionDuration.toFixed(2)} s; no direct camera in gimbal mode; flanges seat inside both red brackets; lens faces forward; camera-only fallback, uncheck coupling, frame-switch clearing, no duplicate roots, preselected payload -> ESC order without an automatic flight demo, and presentation gimbal->camera append all verified; no browser errors`;
} catch (error) {
  document.querySelector('#smoke-result').textContent =
    `FAIL: ${error.stack ?? error}; browser errors: ${errors.join('; ')}`;
} finally {
  console.warn = originalWarn;
  console.error = originalError;
}
