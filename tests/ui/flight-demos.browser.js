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
const demoButton = (type) => document.querySelector(`[data-flight-demo="${type}"]`);
const count = (scene, name) => scene.getObjectsByProperty('name', name).length;
const matrixKey = (object) => { object.updateMatrixWorld(true); return object.matrixWorld.elements.slice(); };
const sameMatrix = (object, values) => {
  object.updateMatrixWorld(true);
  return object.matrixWorld.elements.every((value, index) => Math.abs(value - values[index]) < 1e-5);
};
const centerOf = (object) => new THREE.Box3().setFromObject(object).getCenter(new THREE.Vector3());
const previewPanel = () => document.querySelector('#camera-preview');
const previewButton = (action) => document.querySelector(`[data-preview-${action}]`);
const previewText = (selector) => previewPanel()?.querySelector(selector)?.textContent?.trim();
const previewStats = (controller) => {
  const sample = controller?.samplePixels();
  if (!sample) return undefined;
  let warm = 0; let cool = 0; let lumaSum = 0; let lumaCount = 0; const colors = new Set();
  for (let index = 0; index < sample.data.length; index += 16) {
    const r = sample.data[index]; const g = sample.data[index + 1]; const b = sample.data[index + 2];
    if (r > 90 && r > b * 1.3) warm++;
    if (b > 20 || r + g + b < 40) cool++;
    lumaSum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
    lumaCount++;
    colors.add(`${r >> 4},${g >> 4},${b >> 4}`);
  }
  return { width: sample.width, height: sample.height, warm, cool,
    luma: lumaSum / Math.max(1, lumaCount), colors: colors.size };
};
const projectToScreen = (point, view) => {
  const ndc = point.clone().project(view.camera);
  const rect = view.renderer.domElement.getBoundingClientRect();
  return { x: rect.left + (ndc.x + 1) / 2 * rect.width, y: rect.top + (1 - ndc.y) / 2 * rect.height, ndc };
};

try {
  stage('configure a flyable Aster 450');
  const { droneView } = await import('/src/main.ts');
  const { configuration } = await import('/src/configurator/configuration.ts');
  await droneView.modelReady;
  select('frame', 'frame-aster-450');
  const frame = await droneView.modelReady;
  droneView.seekSelectionAnimation(droneView.frameSelectionDuration);
  await droneView.requiredElectronicsReady;
  await wait(0);

  for (const type of ['gimbal', 'thermal', 'camera', 'lidar', 'lidar-course']) {
    check(demoButton(type)?.disabled, `${type} Show button starts disabled`);
  }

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

  const cameraToggle = optionalToggle('electronics-camera');
  const gimbalToggle = optionalToggle('electronics-gimbal');
  const thermalToggle = optionalToggle('electronics-thermal-camera');
  const lidarToggle = optionalToggle('electronics-lidar');

  const settlePayload = async () => {
    await droneView.cameraReady;
    for (let index = 0; index < 20; index++) {
      const phase = droneView.selectionAnimationPhase;
      if (phase === 'gimbal') droneView.seekSelectionAnimation(droneView.gimbalSelectionDuration);
      else if (phase === 'gimbal-camera') droneView.seekSelectionAnimation(droneView.gimbalCameraSelectionDuration);
      else if (phase === 'camera') droneView.seekSelectionAnimation(droneView.cameraSelectionDuration);
      else if (phase === 'idle') break;
      await wait(30);
    }
    await wait(120);
  };

  const startWorld = frame.getWorldPosition(new THREE.Vector3());
  const startMatrix = matrixKey(frame);
  const startCameraPosition = droneView.camera.position.clone();
  const startCameraQuaternion = droneView.camera.quaternion.clone();
  const startCameraFov = droneView.camera.fov;
  const startTarget = droneView.controls.target.clone();
  const startControlsEnabled = droneView.controls.enabled;
  const propellers = [1, 2, 3, 4].map((index) =>
    frame.getObjectByName(`SmallQuad_Propeller_0${index}`));
  check(propellers.every(Boolean), 'four propellers are present for flight');
  const propBase = propellers.map((prop) => prop.rotation.z);
  const forward = new THREE.Vector3(0, 0, 1)
    .applyQuaternion(frame.getObjectByName('SmallQuad_CameraMount')
      .getWorldQuaternion(new THREE.Quaternion()));
  forward.y = 0;
  forward.normalize();

  stage('thermal demo without a gimbal uses the fixed optical mount');
  thermalToggle.click();
  await wait(100);
  await poll(() => !demoButton('thermal').disabled);
  check(demoButton('gimbal').disabled && demoButton('camera').disabled,
    'thermal is available without a gimbal or RGB camera');
  demoButton('thermal').click();
  check(droneView.flightDemoActive && droneView.flightDemoType === 'thermal',
    'fixed-mount thermal demo starts');
  check(previewPanel() && previewPanel().hidden === false, 'thermal preview panel opens');
  check(droneView.cameraPreview.mode === 'thermal'
    && previewText('[data-preview-eyebrow]') === 'THERMAL CAMERA'
    && previewText('[data-preview-status-text]') === 'SIMULATED',
    'thermal preview identifies itself as simulated');
  check(droneView.cameraPreview.anchor?.name === 'SmallQuad_CameraMount',
    'fixed thermal demo uses the frame optical mount');
  await poll(() => Boolean(droneView.scene.getObjectByName('ThermalHuman')), 30000);
  check(!droneView.scene.getObjectByName('Thermal_ViewFrustum')
    && !droneView.scene.getObjectByName('Thermal_DetectionFrame')
    && !droneView.scene.getObjectByName('Thermal_BoundingBox'),
    'no bounding box, detection frame or sensor cone debug geometry');
  droneView.seekFlightDemo(4.2);
  await wait(180);
  const fixedThermalStats = previewStats(droneView.cameraPreview);
  check(fixedThermalStats && fixedThermalStats.width > 200 && fixedThermalStats.height > 100,
    'thermal preview renders a live pixel image');
  check(fixedThermalStats.warm > 50 && fixedThermalStats.colors > 12,
    `thermal preview has warm/ironbow pixels (${fixedThermalStats.warm} warm, ${fixedThermalStats.colors} colours)`);
  const externalHuman = droneView.scene.getObjectByName('ThermalHuman');
  const externalMaterials = [];
  externalHuman.traverse((part) => {
    if (part.isMesh) {
      const materials = Array.isArray(part.material) ? part.material : [part.material];
      externalMaterials.push(...materials);
    }
  });
  check(externalMaterials.length >= 6
    && externalMaterials.every((material) => !material.name.startsWith('Thermal_')),
  'external human keeps normal RGB materials while the preview is thermal');
  let skinnedMeshes = 0;
  externalHuman.traverse((part) => { if (part.isSkinnedMesh) skinnedMeshes++; });
  check(skinnedMeshes >= 5, `approved human is a skinned character (${skinnedMeshes} skinned meshes)`);
  droneView.cancelFlightDemo();
  await wait(120);
  check(!droneView.cameraPreview.isOpen && previewPanel().hidden, 'thermal preview closes on cancel');
  check(!droneView.scene.getObjectByName('ThermalHuman')
    && !droneView.scene.getObjectByName('ThermalDemoRoot'), 'fixed thermal demo removes its subject');
  check(sameMatrix(frame, startMatrix), 'fixed thermal demo restores the drone');

  stage('RGB camera demo uses the fixed camera lens');
  cameraToggle.click();
  await settlePayload();
  await poll(() => !demoButton('camera').disabled);
  demoButton('camera').click();
  check(droneView.flightDemoActive && droneView.flightDemoType === 'camera',
    'RGB camera demo starts');
  check(droneView.cameraPreview.mode === 'rgb'
    && previewText('[data-preview-eyebrow]') === 'RGB CAMERA'
    && previewText('[data-preview-status-text]') === 'LIVE',
    'RGB preview identifies itself as a live camera');
  check(droneView.cameraPreview.anchor?.name === 'SmallCamera_LensGlass',
    'RGB demo uses the actual camera lens anchor');
  await poll(() => Boolean(droneView.scene.getObjectByName('ThermalHuman')), 30000);
  droneView.seekFlightDemo(4.2);
  await wait(180);
  const rgbStats = previewStats(droneView.cameraPreview);
  check(rgbStats && rgbStats.width > 200 && rgbStats.colors > 12,
    `RGB preview renders a live, varied image (${JSON.stringify(rgbStats)}, renders ${droneView.cameraPreview.renderCount})`);
  check(droneView.cameraPreview.targetWidth === 640
    && droneView.cameraPreview.targetHeight === 360,
  `RGB picture-in-picture uses a 640x360 render target (${droneView.cameraPreview.targetWidth}x${droneView.cameraPreview.targetHeight})`);
  const rgbPipLuma = rgbStats.luma;
  previewButton('expand').click();
  await wait(80);
  const rgbExpandedStats = previewStats(droneView.cameraPreview);
  check(droneView.cameraPreview.isExpanded
    && droneView.cameraPreview.targetWidth === 1920
    && droneView.cameraPreview.targetHeight === 1080,
  `RGB expanded preview uses a 1920x1080 render target (${droneView.cameraPreview.targetWidth}x${droneView.cameraPreview.targetHeight})`);
  check(rgbExpandedStats && rgbExpandedStats.luma > rgbPipLuma * 0.65,
    `RGB expanded feed is not dark (PiP luma ${rgbPipLuma.toFixed(1)} -> expanded ${rgbExpandedStats?.luma.toFixed(1)})`);
  previewButton('return').click();
  await wait(80);
  previewStats(droneView.cameraPreview);
  check(!droneView.cameraPreview.isExpanded
    && droneView.cameraPreview.targetWidth === 640
    && droneView.cameraPreview.targetHeight === 360,
  'RGB preview restores the 640x360 target after expanding');
  const rgbHuman = droneView.scene.getObjectByName('ThermalHuman');
  let rgbThermalMaterials = 0;
  rgbHuman.traverse((part) => {
    if (!part.isMesh) return;
    const materials = Array.isArray(part.material) ? part.material : [part.material];
    rgbThermalMaterials += materials.filter((material) => material.name.startsWith('Thermal_')).length;
  });
  check(rgbThermalMaterials === 0, 'RGB camera preview does not recolor the external human');
  droneView.cancelFlightDemo();
  await wait(120);
  check(!droneView.cameraPreview.isOpen && previewPanel().hidden, 'RGB preview closes on cancel');
  check(!droneView.scene.getObjectByName('ThermalHuman'), 'RGB camera demo removes its subject');

  stage('select camera, gimbal and LiDAR for the remaining demos');
  gimbalToggle.click();
  lidarToggle.click();
  await settlePayload();
  await poll(() => !demoButton('gimbal').disabled && !demoButton('thermal').disabled
    && !demoButton('camera').disabled && !demoButton('lidar').disabled);
  check(configuration.electronics.some((item) => item.id === 'electronics-camera')
    && configuration.electronics.some((item) => item.id === 'electronics-gimbal')
    && configuration.electronics.some((item) => item.id === 'electronics-thermal-camera')
    && configuration.electronics.some((item) => item.id === 'electronics-lidar'),
    'all demo capabilities are selected');

  stage('LiDAR flight demo: takeoff, approach, scan and detection');
  check(!droneView.cameraPreview.isOpen && previewPanel().hidden, 'LiDAR quick scan does not open the camera preview');
  demoButton('lidar').click();
  check(droneView.flightDemoActive && droneView.flightDemoType === 'lidar', 'LiDAR flight demo starts');
  check(!document.querySelector('#flight-demo-overlay').hidden, 'flight demo overlay appears');
  check(droneView.scene.getObjectByName('FlightDemoRoot'), 'FlightDemoRoot exists');
  check(droneView.scene.getObjectByName('FlightDemoEnvironment'), 'FlightDemoEnvironment exists');
  check(droneView.scene.getObjectByName('LiDAR_DemoColumn'), 'LiDAR column exists');
  check(!droneView.scene.getObjectByName('SmallQuad_LiDAR'), 'no permanent LiDAR body');
  check(!droneView.scene.getObjectByName('SmallQuad_LiDARMount'), 'no permanent LiDAR mount');

  droneView.seekFlightDemo(0.8);
  const takeoffRoot = droneView.flightDemoRoot;
  check(droneView.flightDemoPhase === 'takeoff', 'LiDAR demo is in takeoff');
  check(takeoffRoot.position.y > 0.1, `drone rises during takeoff (${takeoffRoot.position.y.toFixed(3)})`);
  check(propellers.some((prop, index) => Math.abs(prop.rotation.z - propBase[index]) > 0.05),
    'propellers spin during flight');
  const spinSigns = propellers.map((prop, index) => Math.sign(prop.rotation.z - propBase[index]));
  check(spinSigns[0] === spinSigns[2] && spinSigns[1] === spinSigns[3]
    && spinSigns[0] === -spinSigns[1],
    'CW and CCW propellers spin in opposite directions');

  droneView.seekFlightDemo(2.1);
  check(droneView.flightDemoPhase === 'approach', 'LiDAR demo approaches the column');
  check(droneView.flightDemoRoot.position.dot(forward) > 0.2, 'drone moves forward during approach');

  droneView.seekFlightDemo(3.4);
  const scanPlane = droneView.scene.getObjectByName('LiDAR_ScanPlane');
  const pointCloud = droneView.scene.getObjectByName('LiDAR_PointCloud');
  check(scanPlane && pointCloud, 'LiDAR scan plane and point cloud exist');
  const earlyPlaneY = scanPlane.position.y;
  droneView.seekFlightDemo(3.7);
  check(droneView.flightDemoPhase === 'scan', 'LiDAR quick scan is active');
  check(scanPlane.position.y > earlyPlaneY + 0.2, 'fast scan plane sweeps the column');
  const earlyPoints = pointCloud.geometry.drawRange.count;
  check(earlyPoints >= 48, 'point cloud populates in a batch');
  droneView.seekFlightDemo(3.95);
  check(pointCloud.geometry.drawRange.count > earlyPoints, 'point cloud reaches a later batch quickly');
  const quickTelemetry = droneView.lidarTelemetry;
  check(quickTelemetry?.mode === 'quick', 'quick scan telemetry is exposed');
  check(typeof quickTelemetry.detectionDuration === 'number'
    && quickTelemetry.detectionDuration <= 0.8,
    `quick scan detects in ${quickTelemetry.detectionDuration ?? '?'} s`);
  const outline = droneView.scene.getObjectByName('LiDAR_DetectedOutline');
  check(outline && outline.material.opacity > 0.1, 'LiDAR detected outline appears at detection');
  check(!droneView.scene.getObjectByName('LiDAR_ScanRing'), 'no giant scan rings are created');
  check(pointCloud.geometry.drawRange.count >= 100,
    'LiDAR point cloud has 100+ samples');

  droneView.seekFlightDemo(5.8);
  check(droneView.flightDemoPhase === 'result' || droneView.flightDemoPhase === 'scan',
    'LiDAR quick scan reaches result hold');
  check(outline.material.opacity > 0.1, 'detected outline holds after the scan');

  droneView.seekFlightDemo(7.4);
  check(!droneView.flightDemoActive, 'LiDAR flight demo finishes');
  check(!droneView.scene.getObjectByName('FlightDemoRoot')
    && !droneView.scene.getObjectByName('FlightDemoEnvironment'),
    'LiDAR demo environment and root are removed');
  check(!droneView.scene.getObjectByName('LiDAR_DemoColumn'), 'LiDAR column is removed');
  check(sameMatrix(frame, startMatrix), 'drone transform is restored after LiDAR demo');
  check(droneView.camera.position.distanceTo(startCameraPosition) < 1e-5
    && droneView.camera.quaternion.angleTo(startCameraQuaternion) < 1e-6
    && droneView.camera.fov === startCameraFov,
    'camera is restored after LiDAR demo');
  check(droneView.controls.target.distanceTo(startTarget) < 1e-6
    && droneView.controls.enabled === startControlsEnabled,
    'OrbitControls are restored after LiDAR demo');
  check(propellers.every((prop, index) => Math.abs(prop.rotation.z - propBase[index]) < 1e-6),
    'propellers stop and restore after LiDAR demo');
  check(document.querySelector('#flight-demo-overlay').hidden, 'overlay hides after LiDAR demo');

  stage('LiDAR obstacle course: fast perception, avoidance and cleanup');
  check(!droneView.cameraPreview.isOpen && previewPanel().hidden, 'LiDAR course does not open the camera preview');
  demoButton('lidar-course').click();
  check(droneView.flightDemoActive && droneView.flightDemoType === 'lidar-course',
    'LiDAR obstacle course starts');
  check(droneView.scene.getObjectByName('LiDAR_ObstacleCourseRoot'),
    'LiDAR_ObstacleCourseRoot exists');
  check(!droneView.scene.getObjectByName('SmallQuad_LiDAR')
    && !droneView.scene.getObjectByName('SmallQuad_LiDARMount'),
  'no permanent LiDAR body is added for the course');
  const courseTelemetry = droneView.lidarTelemetry;
  check(courseTelemetry?.mode === 'course' && courseTelemetry.course,
    'obstacle course telemetry is exposed');
  const course = courseTelemetry.course;
  check(course.obstacles >= 5 && course.obstacles <= 9,
    `course has ${course.obstacles} logical obstacles`);
  check(course.courseLength >= 8 && course.courseLength <= 15,
    `course length is ${course.courseLength} m`);
  check(course.rayCount >= 7, `course uses ${course.rayCount} detection probes`);
  check(course.detectionRange >= 2 && course.detectionRange <= 4,
    `detection range is ${course.detectionRange} m`);
  check(course.safetyRadius > 0.2, `rotor safety radius is ${course.safetyRadius.toFixed(3)} m`);
  check(course.events.length >= 3, `course records ${course.events.length} avoidance events`);
  check(course.events.every((event) => event.avoidedAt > event.detectedAt),
    'every avoidance event is detected before the drone reacts');
  check(course.events.some((event) => event.axis === 'lateral')
    && course.events.some((event) => event.axis === 'vertical'),
  'course includes lateral and altitude corrections');
  check(course.minClearance >= 0.25 - 1e-6,
    `minimum obstacle clearance is ${course.minClearance.toFixed(3)} m`);
  check(course.reachedFinish && course.finishTime < course.duration,
    'course reaches the finish before cleanup');

  const firstLateral = course.events.find((event) => event.axis === 'lateral'
    && event.direction === 'left');
  const verticalEvent = course.events.find((event) => event.axis === 'vertical');
  check(firstLateral && verticalEvent, 'left and climb events are present');
  droneView.seekFlightDemo(firstLateral.detectedAt + 0.02);
  const beforeLateral = droneView.flightDemoRoot.position.clone();
  droneView.seekFlightDemo(firstLateral.avoidedAt + 0.5);
  const afterLateral = droneView.flightDemoRoot.position.clone();
  check(afterLateral.x - beforeLateral.x < -0.12,
    `drone shifts left around the first obstacle (${beforeLateral.x.toFixed(2)} -> ${afterLateral.x.toFixed(2)})`);
  check(Math.abs(droneView.flightDemoRoot.rotation.z) > 0.02,
    'course body rolls into the lateral avoidance');
  check(propellers.some((prop, index) => Math.abs(prop.rotation.z - propBase[index]) > 0.05),
    'propellers spin during the obstacle course');
  droneView.seekFlightDemo(verticalEvent.detectedAt + 0.02);
  const beforeClimb = droneView.flightDemoRoot.position.clone();
  droneView.seekFlightDemo(verticalEvent.avoidedAt + 0.5);
  const afterClimb = droneView.flightDemoRoot.position.clone();
  check(afterClimb.y > beforeClimb.y + 0.12,
    `drone climbs over the low obstacle (${beforeClimb.y.toFixed(2)} -> ${afterClimb.y.toFixed(2)})`);

  droneView.seekFlightDemo(firstLateral.detectedAt + 0.08);
  const coursePoints = droneView.scene.getObjectByName('LiDAR_CoursePointCloud');
  check(coursePoints && coursePoints.geometry.drawRange.count > 0,
    'course point cloud appears on detection');
  check(coursePoints.geometry.drawRange.count <= 480,
    'course point cloud respects its 480-point budget');
  const scanFan = droneView.scene.getObjectByName('LiDAR_ScanFan');
  check(scanFan && scanFan.material.opacity > 0.05, 'short scan fan appears on detection');
  const detectedOutlines = droneView.scene.getObjectsByProperty('name', 'LiDAR_DetectedOutline_column-a');
  const visibleOutline = detectedOutlines[0];
  check(visibleOutline && visibleOutline.children.some((child) => child.material?.opacity > 0.1),
    'detected obstacle outline appears on detection');
  const predictedPath = droneView.scene.getObjectByName('LiDAR_PredictedPath');
  check(predictedPath && predictedPath.material.opacity > 0.05,
    'predicted path updates during the course');

  droneView.seekFlightDemo(4.5);
  document.querySelector('#flight-demo-exit').click();
  check(!droneView.flightDemoActive, 'Exit demo cancels the obstacle course mid-flight');
  check(!droneView.scene.getObjectByName('LiDAR_ObstacleCourseRoot')
    && !droneView.scene.getObjectByName('FlightDemoRoot')
    && !droneView.scene.getObjectByName('FlightDemoEnvironment'),
  'Exit demo removes the course and its environment immediately');
  check(sameMatrix(frame, startMatrix), 'Exit demo restores the drone after the course');
  check(droneView.camera.position.distanceTo(startCameraPosition) < 1e-5
    && droneView.controls.enabled === startControlsEnabled,
    'Exit demo restores camera and OrbitControls after the course');
  check(propellers.every((prop, index) => Math.abs(prop.rotation.z - propBase[index]) < 1e-6),
    'Exit demo stops and restores propellers after the course');

  demoButton('lidar-course').click();
  droneView.seekFlightDemo(course.duration);
  check(!droneView.flightDemoActive, 'obstacle course completes naturally');
  check(!droneView.scene.getObjectByName('LiDAR_ObstacleCourseRoot')
    && !droneView.scene.getObjectByName('FlightDemoRoot')
    && !droneView.scene.getObjectByName('FlightDemoEnvironment'),
  'completed course removes all course geometry');
  check(sameMatrix(frame, startMatrix), 'completed course restores the drone exactly');
  check(droneView.camera.position.distanceTo(startCameraPosition) < 1e-5
    && droneView.camera.quaternion.angleTo(startCameraQuaternion) < 1e-6,
    'completed course restores the camera');
  check(propellers.every((prop, index) => Math.abs(prop.rotation.z - propBase[index]) < 1e-6),
    'completed course stops the propellers');

  stage('Thermal demo with gimbal: live Ironbow preview, expand, minimize and repeat');
  demoButton('thermal').click();
  check(droneView.flightDemoActive && droneView.flightDemoType === 'thermal', 'thermal flight demo starts');
  check(droneView.scene.getObjectByName('ThermalDemoRoot')
    && droneView.scene.getObjectByName('Thermal_Target'), 'civilian thermal demo root and subject anchor exist');
  check(droneView.cameraPreview.isOpen && droneView.cameraPreview.mode === 'thermal',
    'thermal preview opens in thermal mode');
  check(droneView.cameraPreview.anchor?.name === 'SmallGimbalCamera_LensGlass',
    'thermal preview uses the actual gimbal optical lens');
  await poll(() => Boolean(droneView.scene.getObjectByName('ThermalHuman')), 30000);
  check(droneView.scene.getObjectByName('ThermalHuman'), 'approved Sam human loads');
  check(!droneView.scene.getObjectByName('Thermal_ViewFrustum')
    && !droneView.scene.getObjectByName('Thermal_DetectionFrame')
    && !droneView.scene.getObjectByName('Thermal_BoundingBox'),
    'no thermal bounding box, detection frame or sensor cone exists');
  check(!droneView.scene.getObjectByName('SmallQuad_ThermalCamera'),
    'no permanent thermal camera body is added');

  droneView.seekFlightDemo(1.0);
  check(droneView.flightDemoPhase === 'takeoff', 'thermal demo is in takeoff');
  droneView.seekFlightDemo(2.2);
  check(droneView.flightDemoPhase === 'approach', 'thermal demo approaches the human');
  const human = droneView.scene.getObjectByName('Thermal_Target');
  const humanBox = new THREE.Box3().setFromObject(human);
  const humanSize = humanBox.getSize(new THREE.Vector3());
  check(Math.abs(humanSize.y - 1.78) < 0.06, `human target height is ${humanSize.y.toFixed(3)} m`);
  check(centerOf(human).clone().sub(startWorld).dot(forward) > 0,
    'human target is in the forward inspection area');
  let bodyMeshes = 0;
  human.traverse((part) => { if (part.isSkinnedMesh) bodyMeshes++; });
  check(bodyMeshes >= 5, `thermal human has skinned material regions (${bodyMeshes})`);

  droneView.seekFlightDemo(4.35);
  await wait(150);
  const thermalStats = previewStats(droneView.cameraPreview);
  check(droneView.cameraPreview.camera.position.distanceTo(
    droneView.cameraPreview.anchor.getWorldPosition(new THREE.Vector3())) < 0.05,
  'preview camera stays at the gimbal lens');
  const cameraDirection = droneView.cameraPreview.camera
    .getWorldDirection(new THREE.Vector3());
  const lensDirection = droneView.cameraPreview.anchor
    .getWorldDirection(new THREE.Vector3());
  check(cameraDirection.dot(lensDirection) > 0.99,
    'preview camera looks along the physical optical axis');
  check(thermalStats && thermalStats.width > 200 && thermalStats.height > 100,
    'thermal preview renders a live image');
  check(thermalStats.warm > 80 && thermalStats.colors > 16,
    `thermal preview has warm Ironbow pixels (${thermalStats.warm} warm, ${thermalStats.colors} colours)`);
  check(droneView.cameraPreview.targetWidth === 640
    && droneView.cameraPreview.targetHeight === 360,
  'thermal picture-in-picture uses a 640x360 render target');
  const thermalPipLuma = thermalStats.luma;
  const previewPositionAtScan = droneView.cameraPreview.camera.position.clone();
  check(Number.isFinite(previewPositionAtScan.x) && previewPositionAtScan.length() > 0,
    'preview camera has a finite optical position');

  const pipRect = droneView.cameraPreview.viewport.getBoundingClientRect();
  const renderCountBeforeExpand = droneView.cameraPreview.renderCount;
  previewButton('expand').click();
  await wait(180);
  check(droneView.cameraPreview.isExpanded
    && previewPanel().classList.contains('is-expanded'), 'preview expands to a large view');
  const expandedRect = droneView.cameraPreview.viewport.getBoundingClientRect();
  check(expandedRect.width > pipRect.width * 1.4,
    `expanded preview is larger (${pipRect.width.toFixed(0)} -> ${expandedRect.width.toFixed(0)} px)`);
  check(droneView.cameraPreview.renderCount > renderCountBeforeExpand,
    'expanded preview continues rendering live frames');
  const expandedStats = previewStats(droneView.cameraPreview);
  check(droneView.cameraPreview.targetWidth === 1920
    && droneView.cameraPreview.targetHeight === 1080,
  `expanded thermal preview uses a 1920x1080 render target (${droneView.cameraPreview.targetWidth}x${droneView.cameraPreview.targetHeight})`);
  check(expandedStats && expandedStats.width > 500,
    'expanded thermal preview renders at a useful resolution');
  check(expandedStats.luma > thermalPipLuma * 0.65,
    `expanded thermal feed is not dark (PiP luma ${thermalPipLuma.toFixed(1)} -> expanded ${expandedStats.luma.toFixed(1)})`);
  check(droneView.controls.enabled === false, 'expanded preview preserves the demo controls state');
  previewButton('return').click();
  await wait(100);
  previewStats(droneView.cameraPreview);
  check(!droneView.cameraPreview.isExpanded
    && droneView.cameraPreview.targetWidth === 640
    && droneView.cameraPreview.targetHeight === 360,
  'thermal preview restores the 640x360 target after expanding');

  previewButton('minimize').click();
  await wait(80);
  check(droneView.cameraPreview.isMinimized, 'preview minimizes to its header');
  check(droneView.cameraPreview.samplePixels() === undefined, 'minimized preview stops rendering');
  const renderCountMinimized = droneView.cameraPreview.renderCount;
  await wait(140);
  check(droneView.cameraPreview.renderCount === renderCountMinimized,
    'minimized preview does not keep rendering');
  previewButton('minimize').click();
  await wait(100);
  check(!droneView.cameraPreview.isMinimized, 'preview restores from the minimized state');
  check(previewStats(droneView.cameraPreview), 'restored preview renders again');

  previewButton('close').click();
  await wait(80);
  check(!droneView.cameraPreview.isOpen && previewPanel().hidden, 'close hides the live preview');
  check(droneView.flightDemoActive, 'closing the preview leaves the thermal demo running');

  droneView.seekFlightDemo(7.4);
  check(!droneView.flightDemoActive, 'thermal flight demo finishes');
  check(!droneView.scene.getObjectByName('ThermalDemoRoot')
    && !droneView.scene.getObjectByName('Thermal_Target')
    && !droneView.scene.getObjectByName('ThermalHuman'),
    'thermal environment, subject and anchor are removed');
  check(!droneView.cameraPreview.isOpen && previewPanel().hidden, 'thermal preview closes on completion');
  check(sameMatrix(frame, startMatrix), 'drone transform is restored after thermal demo');
  check(droneView.camera.position.distanceTo(startCameraPosition) < 1e-5
    && droneView.camera.quaternion.angleTo(startCameraQuaternion) < 1e-6
    && droneView.camera.fov === startCameraFov,
    'camera is restored after thermal demo');
  check(droneView.controls.target.distanceTo(startTarget) < 1e-6
    && droneView.controls.enabled === startControlsEnabled,
    'OrbitControls are restored after thermal demo');
  const restoredViewport = droneView.renderer.getViewport(new THREE.Vector4());
  check(restoredViewport.x === 0 && restoredViewport.y === 0
    && Math.abs(restoredViewport.z - droneView.renderer.domElement.clientWidth) < 1
    && Math.abs(restoredViewport.w - droneView.renderer.domElement.clientHeight) < 1,
  `renderer viewport restored (${restoredViewport.z}x${restoredViewport.w})`);
  check(droneView.renderer.getScissorTest() === false, 'renderer scissor state restored');
  check(droneView.renderer.autoClear === true, 'renderer autoClear restored');

  stage('thermal demo repeats without accumulating subjects or preview panels');
  demoButton('thermal').click();
  check(droneView.cameraPreview.isOpen && droneView.cameraPreview.mode === 'thermal',
    'repeated thermal launch reopens the shared preview');
  await poll(() => Boolean(droneView.scene.getObjectByName('ThermalHuman')), 30000);
  check(count(droneView.scene, 'ThermalHuman') === 1
    && count(droneView.scene, 'ThermalDemoRoot') === 1
    && document.querySelectorAll('#camera-preview').length === 1,
    'repeated thermal launch has one human, one demo root and one preview panel');
  droneView.cancelFlightDemo();
  await wait(120);
  check(!droneView.scene.getObjectByName('ThermalHuman')
    && !droneView.scene.getObjectByName('ThermalDemoRoot')
    && !droneView.cameraPreview.isOpen,
    'repeated thermal cancellation cleans up fully');

  stage('Gimbal flight demo: stabilized optical preview and readable airframe');
  demoButton('gimbal').click();
  check(droneView.flightDemoActive && droneView.flightDemoType === 'gimbal', 'gimbal flight demo starts');
  check(droneView.scene.getObjectByName('Gimbal_DemoTarget'), 'gimbal target exists');
  check(droneView.scene.getObjectByName('Gimbal_CalibrationBay')
    && droneView.scene.getObjectByName('Gimbal_BayPad')
    && droneView.scene.getObjectByName('Gimbal_BayWall'),
  'gimbal calibration bay provides a readable airframe backdrop');
  check(droneView.cameraPreview.isOpen && droneView.cameraPreview.mode === 'gimbal',
    'gimbal preview opens in gimbal mode');
  check(previewText('[data-preview-eyebrow]') === 'GIMBAL CAMERA'
    && previewText('[data-preview-status-text]') === 'LIVE',
    'gimbal preview identifies itself as a live optical view');
  check(droneView.cameraPreview.anchor?.name === 'SmallGimbalCamera_LensGlass',
    'gimbal preview uses the actual gimbal lens');
  check(!droneView.scene.getObjectByName('Gimbal_AimLine'),
    'no debug aim line is drawn in the final gimbal demo');

  droneView.seekFlightDemo(1.0);
  droneView.seekFlightDemo(2.3);
  droneView.seekFlightDemo(4.2);
  await wait(150);
  check(droneView.flightDemoPhase === 'scan', 'gimbal demo reaches stabilization phase');
  const demoRoot = droneView.flightDemoRoot;
  check(Math.abs(demoRoot.rotation.z) > 0.02 || Math.abs(demoRoot.rotation.x) > 0.02,
    'drone body visibly tilts during gimbal demo');
  const cameraNode = droneView.scene.getObjectByName('SmallQuad_GimbalCamera');
  const opticalDirection = new THREE.Vector3(0, 0, 1)
    .applyQuaternion(cameraNode.getWorldQuaternion(new THREE.Quaternion())).normalize();
  const targetCenter = droneView.flightDemoTargetCenter;
  const cameraToTarget = targetCenter.clone()
    .sub(cameraNode.getWorldPosition(new THREE.Vector3())).normalize();
  check(opticalDirection.dot(cameraToTarget) > 0.98,
    'gimbal camera keeps aiming at the target while the body tilts');
  check(propellers.some((prop, index) => Math.abs(prop.rotation.z - propBase[index]) > 0.05),
    'propellers spin during gimbal demo');
  await wait(180);
  const gimbalStats = previewStats(droneView.cameraPreview);
  check(droneView.cameraPreview.camera.position.distanceTo(
    cameraNode.getObjectByName('SmallGimbalCamera_LensGlass')
      .getWorldPosition(new THREE.Vector3())) < 0.05,
  'gimbal preview camera follows the lens');
  check(gimbalStats && gimbalStats.width > 200 && gimbalStats.colors > 10,
    'gimbal preview renders a live optical image');

  const droneScreen = projectToScreen(demoRoot.getWorldPosition(new THREE.Vector3()), droneView);
  const viewportRect = droneView.cameraPreview.viewport.getBoundingClientRect();
  check(Math.abs(droneScreen.ndc.x) < 0.98 && Math.abs(droneScreen.ndc.y) < 0.98,
    'drone airframe is inside the external camera framing');
  const coveredByPreview = droneScreen.x >= viewportRect.left
    && droneScreen.x <= viewportRect.right
    && droneScreen.y >= viewportRect.top
    && droneScreen.y <= viewportRect.bottom;
  check(!coveredByPreview, 'bottom-right preview does not cover the drone airframe');

  document.querySelector('#flight-demo-exit').click();
  check(!droneView.flightDemoActive, 'Exit demo cancels the gimbal flight demo');
  check(document.querySelector('#flight-demo-overlay').hidden, 'overlay hides on Exit demo');
  check(!droneView.cameraPreview.isOpen && previewPanel().hidden, 'gimbal preview closes on Exit demo');
  check(sameMatrix(frame, startMatrix), 'drone transform is restored after Exit demo');
  check(droneView.camera.position.distanceTo(startCameraPosition) < 1e-5
    && droneView.controls.enabled === startControlsEnabled,
    'camera and OrbitControls are restored after Exit demo');
  check(propellers.every((prop, index) => Math.abs(prop.rotation.z - propBase[index]) < 1e-6),
    'propellers stop after Exit demo');
  check(!droneView.scene.getObjectByName('Gimbal_DemoTarget')
    && !droneView.scene.getObjectByName('Gimbal_CalibrationBay')
    && !droneView.scene.getObjectByName('Gimbal_BayPad')
    && !droneView.scene.getObjectByName('Gimbal_BayWall')
    && !droneView.scene.getObjectByName('FlightDemoGround'),
    'Exit demo removes the target, calibration bay and demo ground');
  check(configuration.electronics.some((item) => item.id === 'electronics-camera')
    && configuration.electronics.some((item) => item.id === 'electronics-gimbal')
    && configuration.electronics.some((item) => item.id === 'electronics-thermal-camera')
    && configuration.electronics.some((item) => item.id === 'electronics-lidar'),
    'Exit demo leaves capability selections unchanged');

  stage('starting another demo cancels cleanly and unrelated changes do not cancel');
  demoButton('lidar').click();
  droneView.seekFlightDemo(1.0);
  check(droneView.flightDemoActive, 'LiDAR demo active before unrelated change');
  select('mission', 'professional');
  const payload = document.getElementById('payload');
  payload.value = '250';
  payload.dispatchEvent(new Event('input', { bubbles: true }));
  await wait(60);
  check(droneView.flightDemoActive && droneView.flightDemoType === 'lidar',
    'mission/payload changes do not cancel the flight demo');
  demoButton('thermal').click();
  check(droneView.flightDemoActive && droneView.flightDemoType === 'thermal',
    'starting a new demo replaces the current demo');
  check(count(droneView.scene, 'FlightDemoRoot') === 1
    && count(droneView.scene, 'FlightDemoEnvironment') === 1,
    'no duplicate flight demo roots');

  stage('component change and frame switch cancel the obstacle course');
  demoButton('lidar-course').click();
  droneView.seekFlightDemo(4.5);
  check(droneView.flightDemoActive && droneView.flightDemoType === 'lidar-course',
    'course is active before the propeller change');
  select('propeller', 'propeller-p9045');
  await droneView.propellerReady;
  await wait(30);
  check(!droneView.flightDemoActive, 'propeller change cancels the obstacle course');
  check(!droneView.scene.getObjectByName('LiDAR_ObstacleCourseRoot')
    && !droneView.scene.getObjectByName('FlightDemoRoot'),
  'propeller change removes course geometry');
  droneView.seekSelectionAnimation(droneView.propellerSelectionDuration);
  await wait(20);
  check(droneView.selectionAnimationPhase === 'idle', 'propeller remount settles');

  demoButton('lidar-course').click();
  droneView.seekFlightDemo(2.0);
  check(droneView.flightDemoActive && droneView.flightDemoType === 'lidar-course',
    'course is active before the frame switch');
  select('frame', 'frame-aster-680');
  await droneView.modelReady;
  await wait(80);
  check(!droneView.flightDemoActive, 'frame switch cancels the obstacle course');
  check(!droneView.scene.getObjectByName('LiDAR_ObstacleCourseRoot')
    && !droneView.scene.getObjectByName('FlightDemoRoot')
    && !droneView.scene.getObjectByName('FlightDemoEnvironment'),
    'frame switch removes course and demo roots');

  check(errors.length === 0, `browser errors: ${errors.join('; ')}`);
  document.querySelector('#smoke-result').textContent =
    'PASS: thermal demo runs with and without a gimbal; live Ironbow preview renders actual pixels, expands, minimizes and closes while preserving the external RGB human and scene; RGB camera demo uses the fixed camera lens; gimbal demo keeps the airframe visible and the stabilized optical preview follows the gimbal lens; no debug bounding box, detection frame, sensor cone or aim line; repeated thermal launches do not accumulate humans or preview panels; LiDAR quick scan and obstacle course remain unaffected; all demos clean up and restore camera, controls, propellers and scene; no browser errors';
} catch (error) {
  document.querySelector('#smoke-result').textContent =
    `FAIL: ${error.stack ?? error}; browser errors: ${errors.join('; ')}`;
} finally {
  console.warn = originalWarn;
  console.error = originalError;
}
