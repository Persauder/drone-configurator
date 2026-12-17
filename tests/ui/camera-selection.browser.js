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
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const cameraRoots = (scene) => scene.getObjectsByProperty('name', 'SmallQuad_Camera');
const matrixKey = (object) => { object.updateMatrix(); return object.matrix.elements.slice(); };
const sameMatrix = (object, values) => {
  object.updateMatrix();
  return object.matrix.elements.every((value, index) => Math.abs(value - values[index]) < 1e-6);
};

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
  check(mount, 'SmallQuad_CameraMount exists');
  check(cameraRoots(droneView.scene).length === 0, 'camera is absent while unchecked');
  check(!mount.children.some((child) => child.name === 'SmallQuad_Camera'),
    'front camera mount is empty while unchecked');
  check(!configuration.electronics.some((item) => item.id === 'electronics-camera'),
    'camera is not selected in the configuration');

  stage('finish the unrelated optional components');
  select('esc', 'esc-v25');
  await droneView.escReady;
  droneView.seekSelectionAnimation(droneView.escSelectionDuration);
  select('battery', 'battery-b4-4000');
  await droneView.batteryReady;
  droneView.seekSelectionAnimation(droneView.batterySelectionDuration);
  select('motor', 'motor-m2216');
  await droneView.motorReady;
  droneView.seekSelectionAnimation(droneView.motorSelectionDuration);
  select('propeller', 'propeller-p9045');
  await droneView.propellerReady;
  droneView.seekSelectionAnimation(droneView.propellerSelectionDuration);
  for (let settle = 0; settle < 8; settle++) {
    const phase = droneView.selectionAnimationPhase;
    if (phase === 'esc') droneView.seekSelectionAnimation(droneView.escSelectionDuration);
    else if (phase === 'battery') droneView.seekSelectionAnimation(droneView.batterySelectionDuration);
    else if (phase === 'motor') droneView.seekSelectionAnimation(droneView.motorSelectionDuration);
    else if (phase === 'propeller') droneView.seekSelectionAnimation(droneView.propellerSelectionDuration);
    else break;
    await wait(0);
  }
  check(droneView.selectionAnimationPhase === 'idle',
    'all non-camera components settle before the camera test');

  const stableNames = [
    'SmallQuad_FlightController', 'SmallQuad_GNSS', 'SmallQuad_RCReceiver', 'SmallQuad_RCAntenna',
    'SmallQuad_ESC_4in1', 'SmallQuad_Battery', 'SmallQuad_Motor_01', 'SmallQuad_Propeller_01',
  ];
  const stable = stableNames.map((name) => {
    const object = droneView.scene.getObjectByName(name);
    check(object, `${name} exists before the camera test`);
    return [name, object, matrixKey(object)];
  });
  const frameMatrix = matrixKey(frame);

  stage('enable the optional camera');
  const cameraToggle = document.querySelector('input[name="optional-electronics"][value="electronics-camera"]');
  check(cameraToggle && !cameraToggle.checked, 'camera checkbox exists and starts unchecked');
  cameraToggle.click();
  check(configuration.electronics.some((item) => item.id === 'electronics-camera'),
    'checking the camera updates the configuration');
  await droneView.cameraReady;
  check(droneView.selectionAnimationPhase === 'camera', 'only the camera animation is playing');
  const cameras = cameraRoots(droneView.scene);
  check(cameras.length === 1, 'exactly one camera is installed');
  const camera = cameras[0];
  check(camera.parent === mount, 'camera is attached through SmallQuad_CameraMount');
  check(camera.getObjectByName('SelectedCameraVisual'), 'camera visual is present');
  check(droneView.cameraSelectionDuration > 0.4 && droneView.cameraSelectionDuration < 0.6,
    `camera installation lasts ${droneView.cameraSelectionDuration.toFixed(2)} s`);
  check(mount.children.filter((child) => child.name === 'SmallQuad_Camera').length === 1,
    'the front mount holds one camera root');

  for (const [name, object, values] of stable) {
    check(sameMatrix(object, values), `${name} is not replayed by selecting the camera`);
  }
  check(sameMatrix(frame, frameMatrix), 'frame transform is not replayed by selecting the camera');

  stage('camera approaches from the front and seats');
  droneView.seekSelectionAnimation(0);
  const start = camera.position.clone();
  check(start.z > 0.03 && start.z < 0.10,
    `camera starts in front of the drone at local z ${start.z.toFixed(4)}`);
  check(Math.abs(start.x) < 1e-6 && start.y < 0.012,
    'camera starts centred and near the mount height');
  droneView.seekSelectionAnimation(droneView.cameraSelectionDuration * 0.5);
  const middle = camera.position.clone();
  check(middle.z < start.z - 0.01 && middle.z > 0,
    `camera moves rearward toward the bracket (${start.z.toFixed(4)} -> ${middle.z.toFixed(4)})`);
  droneView.seekSelectionAnimation(droneView.cameraSelectionDuration);
  check(droneView.selectionAnimationPhase === 'idle', 'camera installation completes');
  check(camera.position.length() < 1e-5, 'camera finishes at the approved mount transform');

  stage('the installed camera is rounded, side-mounted and forward-facing');
  camera.updateMatrixWorld(true);
  const body = camera.getObjectByName('SmallCamera_Body');
  const lens = camera.getObjectByName('SmallCamera_LensGlass');
  const leftPivot = camera.getObjectByName('SmallCamera_LeftPivot');
  const rightPivot = camera.getObjectByName('SmallCamera_RightPivot');
  check(body && lens && leftPivot && rightPivot,
    'camera body, lens and both pivots exist in the runtime hierarchy');
  const bodyWorld = new THREE.Box3().setFromObject(body).getCenter(new THREE.Vector3());
  const lensWorld = new THREE.Box3().setFromObject(lens).getCenter(new THREE.Vector3());
  const leftWorld = new THREE.Box3().setFromObject(leftPivot).getCenter(new THREE.Vector3());
  const rightWorld = new THREE.Box3().setFromObject(rightPivot).getCenter(new THREE.Vector3());
  const rootWorld = camera.getWorldPosition(new THREE.Vector3());
  check(lensWorld.z > bodyWorld.z + 0.008,
    `lens is the dominant forward feature (+Z ${lensWorld.z.toFixed(4)} vs ${bodyWorld.z.toFixed(4)})`);
  check(Math.abs(lensWorld.x - rootWorld.x) < 1e-4
    && Math.abs(lensWorld.y - rootWorld.y) < 1e-4,
    'lens is centred on the camera axis');

  const bracketLeft = frame.getObjectByName('SmallQuad_CameraBracket_Left');
  const bracketRight = frame.getObjectByName('SmallQuad_CameraBracket_Right');
  check(bracketLeft && bracketRight, 'both red camera side brackets exist');
  const bracketLeftWorld = new THREE.Box3().setFromObject(bracketLeft).getCenter(new THREE.Vector3());
  const bracketRightWorld = new THREE.Box3().setFromObject(bracketRight).getCenter(new THREE.Vector3());
  check(leftWorld.x > bracketLeftWorld.x && leftWorld.x < 0,
    `left pivot seats inside the left bracket (${leftWorld.x.toFixed(4)} vs ${bracketLeftWorld.x.toFixed(4)})`);
  check(rightWorld.x < bracketRightWorld.x && rightWorld.x > 0,
    `right pivot seats inside the right bracket (${rightWorld.x.toFixed(4)} vs ${bracketRightWorld.x.toFixed(4)})`);
  check(Math.abs(leftWorld.y - rootWorld.y) < 0.002
    && Math.abs(rightWorld.y - rootWorld.y) < 0.002,
    'both side pivots align with the bracket opening');
  check(Math.abs(leftWorld.z - rightWorld.z) < 1e-5, 'side pivots are symmetrical');

  const box = new THREE.Box3().setFromObject(camera);
  const size = box.getSize(new THREE.Vector3());
  check(Math.abs(size.x - 0.0388) < 0.004
    && Math.abs(size.y - 0.0242) < 0.004
    && Math.abs(size.z - 0.02405) < 0.004,
    `camera dimensions are ${size.x.toFixed(4)} x ${size.y.toFixed(4)} x ${size.z.toFixed(4)} m`);

  stage('uncheck removes the camera');
  cameraToggle.click();
  check(!configuration.electronics.some((item) => item.id === 'electronics-camera'),
    'unchecking removes the camera from the configuration');
  await droneView.cameraReady;
  check(cameraRoots(droneView.scene).length === 0, 'no camera geometry remains');
  check(!mount.children.some((child) => child.name === 'SmallQuad_Camera'),
    'front camera mount is empty after removal');
  for (const [name, object, values] of stable) {
    check(sameMatrix(object, values), `${name} is untouched by camera removal`);
  }

  stage('recheck replays only the camera installation');
  cameraToggle.click();
  await droneView.cameraReady;
  check(cameraRoots(droneView.scene).length === 1, 'exactly one camera is reinstalled');
  const reinstalled = cameraRoots(droneView.scene)[0];
  check(reinstalled.parent === mount, 'reinstalled camera uses the same mount');
  check(droneView.selectionAnimationPhase === 'camera', 'only the camera installation replays');
  droneView.seekSelectionAnimation(0);
  check(reinstalled.position.z > 0.03, 'reinstall starts from the front again');
  droneView.seekSelectionAnimation(droneView.cameraSelectionDuration);
  check(reinstalled.position.length() < 1e-5, 'reinstall seats at the mount origin');
  for (const [name, object, values] of stable) {
    check(sameMatrix(object, values), `${name} is untouched by the camera reinstall`);
  }
  check(sameMatrix(frame, frameMatrix), 'frame transform is untouched by the camera reinstall');

  stage('LiDAR toggle does not replay the camera payload');
  const lidarToggle = document.querySelector('input[name="optional-electronics"][value="electronics-lidar"]');
  lidarToggle.click();
  await wait(0);
  check(droneView.selectionAnimationPhase === 'idle', 'LiDAR selection does not replay camera/gimbal');
  lidarToggle.click();
  await wait(0);
  check(cameraRoots(droneView.scene).length === 1, 'camera remains after LiDAR toggle');

  stage('camera-only presentation includes the camera install');
  const entered = await droneView.enterAssembly();
  check(entered, 'camera-only presentation loads');
  check(droneView.assemblyPayloadActive && droneView.assemblyPayloadMode === 'camera',
    'presentation includes the direct camera payload');
  check(droneView.assemblyDuration > droneView.assemblyBaseDuration,
    `presentation extends past the approved ${droneView.assemblyBaseDuration.toFixed(2)} s timeline`);
  droneView.seekAssembly(droneView.assemblyBaseDuration);
  check(droneView.assemblyPayloadStage === 'idle', 'camera stays hidden during approved presentation stages');
  droneView.seekAssembly(droneView.assemblyPayloadStart + 0.05);
  check(droneView.assemblyPayloadStage === 'camera', 'presentation camera install starts after the approved stages');
  const presentationCamera = droneView.scene.getObjectByName('SmallQuad_Camera');
  check(presentationCamera?.visible, 'presentation camera becomes visible for its install');
  droneView.seekAssembly(droneView.assemblyDuration);
  check(droneView.assemblyStatus === 'complete', 'camera-only presentation completes');
  check(presentationCamera.position.length() < 1e-5, 'presentation camera finishes seated');
  const presentationCenter = new THREE.Box3().setFromObject(presentationCamera)
    .getCenter(new THREE.Vector3());
  check(droneView.controls.target.distanceTo(presentationCenter) < 0.03,
    'final presentation view focuses on the camera payload');
  droneView.exitAssembly();
  check(droneView.assemblyStatus === 'idle', 'camera-only presentation exits cleanly');
  check(cameraRoots(droneView.scene).length === 1, 'live camera remains after presentation exit');

  check(errors.length === 0, `browser errors: ${errors.join('; ')}`);
  document.querySelector('#smoke-result').textContent =
    `PASS: camera absent while unchecked; one rounded pod installs through SmallQuad_CameraMount in ${droneView.cameraSelectionDuration.toFixed(2)} s; lens faces forward; left/right pivots seat inside both red brackets; no frame/required/ESC/battery/motor/propeller replay; uncheck removes all camera geometry; recheck replays only the camera; camera-only presentation appends and focuses the camera; no browser errors`;
} catch (error) {
  document.querySelector('#smoke-result').textContent =
    `FAIL: ${error.stack ?? error}; browser errors: ${errors.join('; ')}`;
} finally {
  console.warn = originalWarn;
  console.error = originalError;
}
