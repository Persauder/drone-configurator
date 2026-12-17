import assert from 'node:assert/strict';
import test from 'node:test';
import { access, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import * as THREE from 'three';

const root = fileURLToPath(new URL('../', import.meta.url));
const bundle = await build({
  stdin: {
    contents: [
      "export * from './src/three/demos/vegaFieldDemoData';",
      "export * from './src/three/demos/vegaFieldOverlays';",
      "export * from './src/three/vegaAgriculturalEnvironment';",
      "export * from './src/three/demos/vegaFieldPresentationAnimation';",
      "export * from './src/three/demos/vegaFieldCinematicCamera';",
      "export * from './src/three/demos/vegaPropellerVisualEffects';",
      "export * from './src/three/demos/vegaFieldRecognitionDemo';",
      "export * from 'three';",
    ].join('\n'),
    resolveDir: root,
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  plugins: [{
    name: 'vega-vegetation-loader-mock',
    setup(buildApi) {
      buildApi.onResolve({ filter: /modelLoader$/ }, () => ({
        path: 'modelLoader',
        namespace: 'vega-mock',
      }));
      buildApi.onLoad({ filter: /.*/, namespace: 'vega-mock' }, () => ({
        contents: `
          import * as THREE from 'three';
          globalThis.__vegaModelLoaderCalls = globalThis.__vegaModelLoaderCalls || [];
          export async function loadGltfAsset(path) {
            globalThis.__vegaModelLoaderCalls.push(path);
            await Promise.resolve();
            const group = new THREE.Group();
            const mesh = new THREE.Mesh(
              new THREE.BoxGeometry(0.42, 0.5, 0.42),
              new THREE.MeshStandardMaterial({ color: 0x557744 }),
            );
            mesh.name = 'MockVegetationMesh';
            group.add(mesh);
            return { scene: group };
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
  VEGA_FIELD_AERIAL_TEXTURE, VEGA_FIELD_CROP_ROW_TEXTURE, VEGA_FIELD_NEIGHBOR_CROP_TEXTURE,
  VEGA_FIELD_BOUNDARY, VEGA_FIELD_COVERAGE_ROUTE,
  VEGA_FIELD_ROUTE_LENGTH, VEGA_FIELD_STAGES, VEGA_FIELD_DEMO_DURATION,
  VEGA_FIELD_CAMERA_TILT_DEGREES, VEGA_FIELD_OBSERVATION_POINT,
  VEGA_FIELD_ENVIRONMENT_LAYOUT, VEGA_FIELD_NEIGHBOR_FIELDS, VEGA_FIELD_FLIGHT_SEGMENTS,
  VEGA_FIELD_SEGMENT_TRANSITION_SECONDS, VEGA_FIELD_OVERVIEW_ENTRY_SECONDS,
  VEGA_FIELD_LANDING_POINT, VEGA_FIELD_LANDING_TOUCHDOWN_TIME,
  getVegaFieldStage, sampleVegaFieldRoute, sampleVegaFieldCameraPose,
  sampleVegaFieldCameraRig, getVegaFieldRouteSamples,
  isPointInsideVegaField,
  createVegaAgriculturalEnvironment, createVegaFieldOverlays, createVegaFieldDemoController,
  createVegaFieldPresentationAnimation, createVegaFieldCinematicCamera,
  createVegaPropellerVisualEffects,
  Scene, Group, Object3D, Mesh, BoxGeometry, MeshStandardMaterial,
  PerspectiveCamera, Vector3, DirectionalLight, GridHelper, Color, Fog,
  Box3, InstancedMesh, LOD,
} = api;

function createFakePreview() {
  const state = {
    open: false,
    mode: 'thermal',
    anchor: undefined,
    expanded: false,
    minimized: false,
    calls: [],
  };
  const preview = {
    state,
    open(mode, anchor) {
      state.open = true;
      state.mode = mode;
      state.anchor = anchor;
      state.expanded = false;
      state.minimized = false;
      state.calls.push(['open', mode, anchor?.name]);
    },
    close() {
      if (state.open) state.calls.push(['close']);
      state.open = false;
      state.anchor = undefined;
      state.expanded = false;
      state.minimized = false;
    },
    setAnchor(anchor) { state.anchor = anchor; },
    setExpanded(expanded) { state.expanded = expanded; if (expanded) state.minimized = false; },
    toggleExpanded() {
      if (!state.open) return false;
      state.expanded = !state.expanded;
      if (state.expanded) state.minimized = false;
      return state.expanded;
    },
    setMinimized(minimized) { state.minimized = minimized; if (minimized) state.expanded = false; },
    setThermalGain() {},
    setSmoothMotion() {},
    render() {},
    warmup() { return Promise.resolve(); },
    resize() {},
    samplePixels() { return undefined; },
    get isOpen() { return state.open; },
    get mode() { return state.mode; },
    get anchor() { return state.anchor; },
    get isExpanded() { return state.expanded; },
    get isMinimized() { return state.minimized; },
    get root() { return undefined; },
    get viewport() { return undefined; },
    get renderCount() { return 0; },
    get camera() { return new PerspectiveCamera(); },
    get targetWidth() { return 640; },
    get targetHeight() { return 360; },
    get lastRenderMs() { return 0; },
    get averageRenderMs() { return 0; },
    get lastTargetMs() { return 0; },
    get averageTargetMs() { return 0; },
    get state() {
      return {
        open: state.open, mode: state.mode, expanded: state.expanded,
        minimized: state.minimized, renderCount: 0, thermalActive: false,
        cameraPosition: [0, 0, 0], targetWidth: 640, targetHeight: 360,
        lastRenderMs: 0, averageRenderMs: 0, lastTargetMs: 0, averageTargetMs: 0,
      };
    },
  };
  return preview;
}

function createFrame(variant = 'standard') {
  const frame = new Group();
  frame.name = 'Vega_Root';
  frame.position.set(0, -0.25, 0);
  const mesh = new Mesh(new BoxGeometry(1.2, 0.55, 1.4), new MeshStandardMaterial());
  mesh.name = 'VegaCore_LowerChassis';
  frame.add(mesh);
  const anchor = new Object3D();
  anchor.name = 'VegaRGB_Camera_LensAnchor';
  anchor.position.set(0, 0.25, 0.85);
  frame.add(anchor);
  const addProp = (name, rotationY, handedness) => {
    const prop = new Object3D();
    prop.name = name;
    prop.rotation.y = rotationY;
    prop.userData.handedness = handedness;
    const blade = new Mesh(new BoxGeometry(0.62, 0.02, 0.07), new MeshStandardMaterial());
    blade.name = `${name}_Blade`;
    prop.add(blade);
    frame.add(prop);
  };
  if (variant === 'standard') {
    for (let index = 1; index <= 4; index++) {
      addProp(`VegaPropeller_Quad_0${index}`, index * 0.11, index % 2 === 1 ? 'cw' : 'ccw');
    }
  } else {
    for (let index = 1; index <= 4; index++) {
      addProp(`VegaCoaxialPropeller_Quad_0${index}_Bottom`, index * 0.07, 'ccw');
      addProp(`VegaCoaxialPropeller_Quad_0${index}_Top`, index * 0.07 + 0.2, 'cw');
    }
  }
  frame.updateMatrixWorld(true);
  return { frame, anchor };
}

function createHarness(options = {}) {
  const scene = new Scene();
  const savedBackground = new Color(0x0b1018);
  const savedFog = new Fog(0x0b1018, 10, 24);
  scene.background = savedBackground;
  scene.fog = savedFog;
  const baseLight = new DirectionalLight(0xffffff, 2.4);
  baseLight.castShadow = true;
  scene.add(baseLight);
  const camera = new PerspectiveCamera(45, 1.6, 0.03, 100);
  camera.position.set(2.4, 1.9, 2.8);
  camera.quaternion.setFromEuler(new THREE.Euler(0.2, 0.3, -0.1));
  const controls = {
    target: new Vector3(0, 0.35, 0),
    enabled: true,
    minDistance: 0.4,
    maxDistance: 3.15,
    updates: 0,
    update() { this.updates += 1; },
  };
  const grid = new GridHelper(12, 24);
  scene.add(grid);
  const preview = createFakePreview();
  const { frame, anchor } = createFrame(options.variant ?? 'standard');
  scene.add(frame);
  let currentFrameId = options.frameId ?? 'frame-aster-680';
  let loadedFrameId = options.loadedFrameId ?? currentFrameId;
  let rotorCount = options.rotorCount === undefined ? 4 : options.rotorCount;
  let assembled = options.assembled ?? true;
  let fallback = options.fallback ?? false;
  let selectionMotion = options.selectionMotion ?? false;
  let assemblyActive = options.assemblyActive ?? false;
  let tilt = options.tilt ?? 0;
  let tiltSweep = options.tiltSweep ?? false;
  const tiltCalls = [];
  const tiltSweepCalls = [];
  const deps = {
    scene, camera, controls, groundY: -0.51, grid, preview,
    getFrame: () => frame,
    getCurrentFrameId: () => currentFrameId,
    getLoadedFrameId: () => loadedFrameId,
    getCurrentRotorCount: () => rotorCount,
    isFrameAssembled: () => assembled,
    isFallback: () => fallback,
    isAssemblyActive: () => assemblyActive,
    isSelectionMotionActive: () => selectionMotion,
    getCameraAnchor: () => (options.noAnchor ? undefined : anchor),
    getCameraTilt: () => tilt,
    setCameraTilt: (degrees, opts) => {
      tilt = degrees;
      tiltCalls.push([degrees, Boolean(opts?.immediate)]);
      return true;
    },
    getCameraTiltSweep: () => tiltSweep,
    setCameraTiltSweep: (enabled) => {
      tiltSweep = enabled;
      tiltSweepCalls.push(enabled);
      return enabled;
    },
  };
  const controller = createVegaFieldDemoController(deps);
  return {
    controller, scene, camera, controls, grid, preview, frame, anchor,
    savedBackground, savedFog, baseLight, tiltCalls, tiltSweepCalls,
    setFrameId: (value) => { currentFrameId = value; },
    setLoadedFrameId: (value) => { loadedFrameId = value; },
    setRotorCount: (value) => { rotorCount = value; },
    setAssembled: (value) => { assembled = value; },
    setFallback: (value) => { fallback = value; },
    setSelectionMotion: (value) => { selectionMotion = value; },
    setAssemblyActive: (value) => { assemblyActive = value; },
    setTilt: (value) => { tilt = value; },
    setTiltSweep: (value) => { tiltSweep = value; },
    getTilt: () => tilt,
    getTiltSweep: () => tiltSweep,
  };
}

function countNamed(scene, name) {
  let count = 0;
  scene.traverse((part) => {
    if (part.name === name) count += 1;
  });
  return count;
}

function countNamePrefix(scene, prefix) {
  let count = 0;
  scene.traverse((part) => {
    if (part.name.startsWith(prefix)) count += 1;
  });
  return count;
}

function countBladeMeshes(frame, variant) {
  const prefix = variant === 'coaxial' ? 'VegaCoaxialPropeller_' : 'VegaPropeller_';
  let count = 0;
  frame.traverse((part) => {
    if (part.isMesh && part.name.startsWith(prefix) && part.name.endsWith('_Blade')) count += 1;
  });
  return count;
}

function frameNdcExtent(camera, frame) {
  frame.updateWorldMatrix(true, true);
  const box = new Box3().setFromObject(frame);
  let maxExtent = 0;
  for (const x of [box.min.x, box.max.x]) {
    for (const y of [box.min.y, box.max.y]) {
      for (const z of [box.min.z, box.max.z]) {
        const projected = new Vector3(x, y, z).project(camera);
        maxExtent = Math.max(maxExtent, Math.abs(projected.x), Math.abs(projected.y));
      }
    }
  }
  return maxExtent;
}

function fieldNdcExtent(camera, groundY) {
  let maxExtent = 0;
  for (const [x, z] of VEGA_FIELD_BOUNDARY) {
    const projected = new Vector3(x, groundY, z).project(camera);
    maxExtent = Math.max(maxExtent, Math.abs(projected.x), Math.abs(projected.y));
  }
  return maxExtent;
}

test('VEGA agricultural field demo uses openly licensed assets, enlarged square data and cinematic passes', async () => {
  assert.equal(VEGA_FIELD_AERIAL_TEXTURE, '/models/demos/agriculture/vega_field_aerial.jpg');
  assert.equal(VEGA_FIELD_CROP_ROW_TEXTURE, '/models/demos/agriculture/textures/vega_field_crop_rows_4k.jpg');
  assert.equal(VEGA_FIELD_NEIGHBOR_CROP_TEXTURE, '/models/demos/agriculture/textures/vega_neighbor_crop_rows_1k.jpg');
  const photo = await readFile(new URL(
    '../public/models/demos/agriculture/vega_field_aerial.jpg', import.meta.url));
  assert.equal(photo[0], 0xff);
  assert.equal(photo[1], 0xd8);
  assert.ok(photo.length > 300_000, `processed aerial photo size ${photo.length}`);

  const attribution = await readFile(new URL(
    '../public/models/demos/agriculture/ATTRIBUTION.md', import.meta.url), 'utf8');
  assert.match(attribution, /Dawid Zawi/);
  assert.match(attribution, /Pexels License/);
  assert.match(attribution, /34677185/);
  assert.match(attribution, /vega_field_crop_rows_4k/);
  assert.match(attribution, /vega_neighbor_crop_rows_1k/);
  assert.match(attribution, /Poly Haven/);
  assert.match(attribution, /CC0/);
  assert.match(attribution, /tree_small_02/);
  assert.match(attribution, /shrub_02/);
  assert.match(attribution, /grass_medium_01/);
  assert.match(attribution, /aerial_grass_rock/);
  assert.match(attribution, /dirt_aerial_02/);
  assert.match(attribution, /Modifications/);
  const thirdParty = await readFile(new URL('../THIRD_PARTY_ASSETS.md', import.meta.url), 'utf8');
  assert.match(thirdParty, /VEGA Agricultural Field Demo/i);
  assert.match(thirdParty, /Poly Haven/);
  assert.match(thirdParty, /CC0/);
  assert.match(thirdParty, /vega_field_crop_rows_4k/);

  // Realistic licensed vegetation/texture files are local, compact and valid.
  const vegetationFiles = [
    ['vegetation/tree_small_02_billboard.png', 200_000],
    ['vegetation/shrub_02.glb', 200_000],
    ['vegetation/shrub_02_a_billboard.png', 5_000],
    ['vegetation/grass_medium_large.glb', 200_000],
    ['vegetation/grass_medium_mid.glb', 200_000],
    ['vegetation/grass_medium_tall.glb', 200_000],
    ['textures/aerial_grass_rock_diff_2k.jpg', 300_000],
    ['textures/dirt_aerial_02_diff_2k.jpg', 300_000],
    ['textures/vega_field_crop_rows_4k.jpg', 3_000_000],
    ['textures/vega_neighbor_crop_rows_1k.jpg', 200_000],
  ];
  for (const [relative, minBytes] of vegetationFiles) {
    const bytes = await readFile(new URL(
      `../public/models/demos/agriculture/${relative}`, import.meta.url));
    assert.ok(bytes.length > minBytes, `${relative} size ${bytes.length}`);
    if (relative.endsWith('.glb')) {
      assert.equal(bytes.subarray(0, 4).toString('ascii'), 'glTF', `${relative} GLB header`);
    } else if (relative.endsWith('.jpg')) {
      assert.equal(bytes[0], 0xff, `${relative} JPEG header`);
      assert.equal(bytes[1], 0xd8);
    } else {
      assert.equal(bytes[0], 0x89, `${relative} PNG header`);
    }
  }

  const qaDirectory = 'E:/Drone project/vega_medium/renders/';
  for (const filename of [
    'vega_agri_overhaul_environment_overview.png',
    'vega_agri_overhaul_vegetation_closeup.png',
    'vega_agri_overhaul_takeoff.png',
    'vega_agri_overhaul_forward_inclined_flight.png',
    'vega_agri_overhaul_turning.png',
    'vega_agri_overhaul_propeller_motion_blur.png',
    'vega_agri_overhaul_rgb_camera_preview.png',
    'vega_agri_overhaul_wide_field_recognition.png',
    'vega_agri_overhaul_final_cinematic_overview.png',
  ]) {
    await access(`${qaDirectory}${filename}`);
  }

  // Enlarged square field: 85 x 85 m / about 6x the previous 14.2 m bbox longest side.
  assert.equal(VEGA_FIELD_BOUNDARY.length, 4, 'square selected field polygon');
  const fieldXs = VEGA_FIELD_BOUNDARY.map((point) => point[0]);
  const fieldZs = VEGA_FIELD_BOUNDARY.map((point) => point[1]);
  const fieldWidth = Math.max(...fieldXs) - Math.min(...fieldXs);
  const fieldDepth = Math.max(...fieldZs) - Math.min(...fieldZs);
  assert.equal(fieldWidth, 85);
  assert.equal(fieldDepth, 85);
  assert.equal(fieldWidth, fieldDepth, 'main field is square 1:1');
  assert.equal(VEGA_FIELD_ENVIRONMENT_LAYOUT.fieldSide, 85);
  assert.equal(VEGA_FIELD_ENVIRONMENT_LAYOUT.width, 1900, 'expanded surrounding terrain');
  const lineRatio = fieldWidth / 14.2;
  assert.ok(lineRatio > 5.7 && lineRatio < 6.3, `linear increase ${lineRatio.toFixed(2)}x vs previous longest side`);
  const newArea = fieldWidth * fieldDepth;
  const previousBoundingArea = 14.2 * 9.4;
  const areaRatio = newArea / previousBoundingArea;
  assert.equal(newArea, 7225);
  assert.ok(areaRatio > 50, `field area ratio ${areaRatio.toFixed(1)}x`);

  assert.ok(VEGA_FIELD_COVERAGE_ROUTE.length > 30, 'pre-authored serpentine coverage route');
  assert.ok(VEGA_FIELD_ROUTE_LENGTH > 650, `route length ${VEGA_FIELD_ROUTE_LENGTH}`);
  for (const point of VEGA_FIELD_COVERAGE_ROUTE) {
    assert.equal(isPointInsideVegaField(point[0], point[1]), true,
      `route waypoint [${point[0]}, ${point[1]}] inside field boundary`);
  }
  const smoothRoute = getVegaFieldRouteSamples();
  assert.ok(smoothRoute.length >= 700, 'smooth spline route samples across the enlarged field');
  for (const point of smoothRoute) {
    assert.equal(isPointInsideVegaField(point[0], point[1]), true,
      'smoothed coverage route stays inside field boundary');
  }
  let previousHeading = sampleVegaFieldRoute(0).heading;
  for (let index = 1; index <= 500; index += 1) {
    const heading = sampleVegaFieldRoute(index / 500).heading;
    let delta = Math.abs(heading - previousHeading);
    if (delta > Math.PI) delta = Math.PI * 2 - delta;
    assert.ok(delta < 0.5, 'route heading changes smoothly without abrupt jumps');
    previousHeading = heading;
  }
  for (const time of [0, 4, 8, 12, 16, 20, 24, 28, 33, 36]) {
    const rig = sampleVegaFieldCameraRig(time);
    assert.ok(rig.offset.every(Number.isFinite));
    assert.ok(rig.targetBlend >= 0 && rig.targetBlend <= 1);
  }
  const routeStart = sampleVegaFieldRoute(0);
  const routeEnd = sampleVegaFieldRoute(1);
  assert.ok(Math.hypot(routeStart.x - routeEnd.x, routeStart.z - routeEnd.z) > 5);
  assert.ok(VEGA_FIELD_OBSERVATION_POINT.altitude >= 4);

  // Three low-speed representative passes + short transitions avoid 6x flight speed.
  assert.equal(VEGA_FIELD_FLIGHT_SEGMENTS.length, 3);
  let overviewDuration = VEGA_FIELD_OVERVIEW_ENTRY_SECONDS;
  for (const segment of VEGA_FIELD_FLIGHT_SEGMENTS) {
    assert.ok(segment.duration > 4 && segment.duration < 6, 'pass duration stays cinematic');
    for (const [x, z] of segment.waypoints) {
      assert.equal(isPointInsideVegaField(x, z), true, `flight waypoint [${x}, ${z}] inside field`);
    }
    overviewDuration += segment.duration;
  }
  overviewDuration += (VEGA_FIELD_FLIGHT_SEGMENTS.length - 1) * VEGA_FIELD_SEGMENT_TRANSITION_SECONDS;
  const overviewStage = VEGA_FIELD_STAGES.find((stage) => stage.id === 'overview');
  assert.ok(overviewStage);
  assert.ok(Math.abs(overviewDuration - (overviewStage.end - overviewStage.start)) < 1e-6,
    'overview stage matches segmented cinematic timeline');

  assert.equal(VEGA_FIELD_DEMO_DURATION, 36);
  assert.equal(VEGA_FIELD_LANDING_TOUCHDOWN_TIME, 34.8);
  assert.deepEqual(VEGA_FIELD_STAGES.map((stage) => stage.index), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(VEGA_FIELD_STAGES.map((stage) => stage.id), [
    'takeoff', 'observation', 'recognition', 'route', 'overview', 'completion',
  ]);
  for (let index = 1; index < VEGA_FIELD_STAGES.length; index++) {
    assert.equal(VEGA_FIELD_STAGES[index].start, VEGA_FIELD_STAGES[index - 1].end,
      'stages are contiguous');
  }
  assert.equal(VEGA_FIELD_STAGES[0].start, 0);
  assert.equal(VEGA_FIELD_STAGES.at(-1).end, VEGA_FIELD_DEMO_DURATION);
  assert.deepEqual(VEGA_FIELD_STAGES.map((stage) => [stage.start, stage.end]), [
    [0, 4.2], [4.2, 6.5], [6.5, 10.5], [10.5, 13.5], [13.5, 30], [30, 36],
  ]);
  assert.equal(getVegaFieldStage(0).stage.id, 'takeoff');
  assert.equal(getVegaFieldStage(4.5).stage.id, 'observation');
  assert.equal(getVegaFieldStage(7).stage.id, 'recognition');
  assert.equal(getVegaFieldStage(11).stage.id, 'route');
  assert.equal(getVegaFieldStage(20).stage.id, 'overview');
  assert.equal(getVegaFieldStage(31).stage.id, 'completion');
  assert.equal(getVegaFieldStage(99).stage.id, 'completion');
  assert.ok(VEGA_FIELD_LANDING_POINT.z > VEGA_FIELD_ENVIRONMENT_LAYOUT.fieldMaxZ,
    'landing point lies beyond the north field edge');

  assert.ok(VEGA_FIELD_NEIGHBOR_FIELDS.length >= 12, 'neighboring agricultural areas');
  for (const field of VEGA_FIELD_NEIGHBOR_FIELDS) {
    const [x0, x1, z0, z1] = field.bounds;
    assert.ok(x1 > x0 && z1 > z0);
    assert.ok(x1 <= x0 ? false : x0 > VEGA_FIELD_ENVIRONMENT_LAYOUT.fieldMaxX || x1 < VEGA_FIELD_ENVIRONMENT_LAYOUT.fieldMinX
      || z0 > VEGA_FIELD_ENVIRONMENT_LAYOUT.fieldMaxZ || z1 < VEGA_FIELD_ENVIRONMENT_LAYOUT.fieldMinZ,
    `neighbor ${field.id} does not overlap the selected field`);
  }

  for (const time of [0, 3.5, 8, 12, 20, 28, 36]) {
    const pose = sampleVegaFieldCameraPose(time);
    assert.ok(pose.position.every(Number.isFinite));
    assert.ok(pose.target.every(Number.isFinite));
  }
  assert.ok(VEGA_FIELD_CAMERA_TILT_DEGREES < 0, 'VEGA camera tilts down toward field');
});

test('cinematic presentation animation blends takeoff, hover, passes, transitions and landing', () => {
  const groundY = -0.51;
  const startCenter = new Vector3(0, -0.25, 0);
  const animation = createVegaFieldPresentationAnimation({ groundY, startCenter });
  const atStart = animation.sample(0);
  assert.ok(atStart.position.distanceTo(startCenter) < 1e-6);
  assert.equal(atStart.landed, false);

  const takeoff = animation.sample(2.0);
  assert.ok(takeoff.position.y > startCenter.y + 2.5, 'smooth scripted climb');
  assert.ok(Math.abs(takeoff.pitch) > 0.005, 'takeoff body inclination');
  const hover = animation.sample(5.0);
  assert.ok(Math.abs(hover.position.x - VEGA_FIELD_OBSERVATION_POINT.x) < 0.15);
  assert.ok(Math.abs(hover.position.z - (startCenter.z + VEGA_FIELD_OBSERVATION_POINT.z)) < 0.15);
  assert.ok(Math.abs(hover.position.y - (groundY + VEGA_FIELD_OBSERVATION_POINT.altitude)) < 0.2);
  assert.ok(hover.speed < 0.15, 'hover is settled, not linear motion');
  assert.ok(Math.abs(hover.pitch) < 0.03 && Math.abs(hover.roll) < 0.03);

  const forward = animation.sample(16.3);
  assert.equal(forward.inTransition, false);
  assert.equal(forward.segmentIndex, 0);
  assert.ok(forward.speed > 2 && forward.speed < 6,
    'forward flight stays near the original presentation speed, not 6x');
  assert.ok(forward.pitch > 0.02, 'forward flight body inclines');
  assert.ok(forward.coverageProgress > 0 && forward.coverageProgress < 1);
  assert.equal(isPointInsideVegaField(forward.position.x, forward.position.z), true);

  let previous = animation.sample(0);
  let maxNormalStep = 0;
  let maxPitch = 0;
  let maxRoll = 0;
  let maxYawStep = 0;
  let sawNonZeroYaw = false;
  let sawTransition = false;
  let maxFlash = 0;
  let normalSamples = 0;
  for (let index = 1; index <= 720; index += 1) {
    const time = index * 0.05;
    const sample = animation.sample(time);
    assert.ok(Number.isFinite(sample.yaw) && Number.isFinite(sample.pitch) && Number.isFinite(sample.roll));
    assert.ok(Math.abs(sample.pitch) <= 0.35, `pitch bounded at ${time}`);
    assert.ok(Math.abs(sample.roll) <= 0.35, `roll bounded at ${time}`);
    assert.ok(sample.coverageProgress >= -1e-6 && sample.coverageProgress <= 1 + 1e-6,
      `coverage bounded at ${time}`);
    assert.ok(sample.transitionFlash >= 0 && sample.transitionFlash <= 1);
    if (sample.inTransition) {
      sawTransition = true;
      maxFlash = Math.max(maxFlash, sample.transitionFlash);
    } else {
      normalSamples += 1;
      maxNormalStep = Math.max(maxNormalStep, sample.position.distanceTo(previous.position));
      maxPitch = Math.max(maxPitch, Math.abs(sample.pitch));
      maxRoll = Math.max(maxRoll, Math.abs(sample.roll));
      if (sample.transitionFlash > 0.001) assert.fail('flash only occurs during transitions');
    }
    let yawStep = Math.abs(sample.yaw - previous.yaw);
    if (yawStep > Math.PI) yawStep = Math.PI * 2 - yawStep;
    maxYawStep = Math.max(maxYawStep, yawStep);
    if (Math.abs(sample.yaw) > 0.2) sawNonZeroYaw = true;
    previous = sample;
  }
  assert.ok(maxNormalStep < 0.32,
    `normal flight has no speed multiplication or abrupt jumps (max ${maxNormalStep.toFixed(3)}/0.05s)`);
  assert.ok(normalSamples > 500);
  assert.ok(sawTransition && maxFlash > 0.95, 'cinematic fade transitions connect field passes');
  assert.ok(maxYawStep < 0.25, `no instantaneous yaw changes (max ${maxYawStep.toFixed(3)})`);
  assert.ok(maxPitch > 0.05, 'pitch animation is visible');
  assert.ok(maxRoll > 0.08, 'banking roll animation is visible');
  assert.ok(sawNonZeroYaw, 'yaw turns with the scripted passes');

  const cruiseSpeed = animation.sample(16.3).speed;
  const segmentEndSpeed = animation.sample(19.15).speed;
  assert.ok(segmentEndSpeed < cruiseSpeed * 0.5, 'pass decelerates smoothly before transition');
  const approach = animation.sample(32.0);
  const flare = animation.sample(34.2);
  assert.ok(approach.position.y > flare.position.y, 'landing descends progressively');
  assert.ok(flare.pitch < -0.02, 'landing flare pitches nose up during deceleration');
  const touchdown = animation.sample(VEGA_FIELD_LANDING_TOUCHDOWN_TIME + 0.05);
  assert.equal(touchdown.landed, true);
  assert.ok(Math.abs(touchdown.position.x - VEGA_FIELD_LANDING_POINT.x) < 1e-4);
  assert.ok(Math.abs(touchdown.position.z - VEGA_FIELD_LANDING_POINT.z) < 1e-4);
  assert.ok(Math.abs(touchdown.position.y - startCenter.y) < 1e-4);
  assert.equal(touchdown.coverageProgress, 1);
  const final = animation.sample(36);
  assert.equal(final.landed, true);
  assert.ok(Math.abs(final.pitch) < 0.01 && Math.abs(final.roll) < 0.01);
});

test('cinematic camera adapts framing, stays rear three-quarter, supports orbit/zoom and disposes listeners', () => {
  const makeCamera = (halfX, halfY, halfZ, domElement) => {
    const camera = new PerspectiveCamera(48, 1.6, 0.03, 220);
    const bounds = new Box3(
      new Vector3(-halfX, -halfY, -halfZ),
      new Vector3(halfX, halfY, halfZ),
    );
    const rig = createVegaFieldCinematicCamera({
      camera,
      groundY: -0.51,
      fieldCenter: new Vector3(0.5, -0.51, 48.9),
      droneBounds: bounds,
      domElement,
      savedCameraPosition: new Vector3(2.4, 1.9, 2.8),
    });
    return { camera, rig };
  };
  const added = [];
  const removed = [];
  const fakeDom = {
    style: { touchAction: 'auto' },
    addEventListener(type) { added.push(type); },
    removeEventListener(type) { removed.push(type); },
    setPointerCapture() {},
    releasePointerCapture() {},
  };
  const small = makeCamera(0.6, 0.28, 0.7, fakeDom);
  const large = makeCamera(1.25, 0.9, 1.9);
  assert.equal(small.camera.fov, 48, 'FOV preserved');
  assert.equal(small.camera.near, 0.1);
  assert.equal(small.camera.far, 1200, 'far plane extended for distant horizon without changing FOV');
  assert.deepEqual(added.sort(), ['pointercancel', 'pointerdown', 'pointermove', 'pointerup', 'wheel']);
  const frame = (time, yaw = 0) => ({
    elapsed: time,
    dronePosition: new Vector3(0, 4.5, 1.2),
    droneYaw: yaw,
    stage: 'observation',
    stageProgress: 0.5,
    completed: false,
    delta: 0.016,
    snap: true,
  });
  small.rig.update(frame(4.5));
  large.rig.update(frame(4.5));
  const smallState = small.rig.getState();
  const largeState = large.rig.getState();
  assert.ok(largeState.fitDistance > smallState.fitDistance * 1.4, 'larger Hexa/coaxial frame fits farther');
  assert.ok(largeState.distance > smallState.distance, 'adaptive framing distance scales with frame bounds');
  assert.ok(smallState.distance >= smallState.fitDistance, 'camera never clips inside fitted drone volume');
  const forward = new Vector3(Math.sin(0), 0, Math.cos(0));
  const toCamera = smallState.position.clone().sub(new Vector3(0, 4.5, 1.2));
  assert.ok(toCamera.x * forward.x + toCamera.z * forward.z < 0, 'default camera is behind drone');
  assert.ok(Math.abs(toCamera.x * forward.z - toCamera.z * forward.x) > 0.2, 'default camera is three-quarter, not straight rear');
  assert.ok(toCamera.y > 0, 'default camera is elevated above drone');

  // User orbit and zoom are preserved and clamped away from the drone volume.
  small.rig.orbitBy(0.6, 0.2);
  small.rig.zoomBy(1.4);
  small.rig.update({ ...frame(4.5), snap: false });
  const orbited = small.rig.getState();
  assert.ok(Math.abs(orbited.userAzimuth - 0.6) < 1e-6);
  assert.ok(Math.abs(orbited.userElevation - 0.2) < 1e-6);
  assert.ok(orbited.distance > smallState.distance);
  assert.notDeepEqual(orbited.position.toArray(), smallState.position.toArray());
  small.rig.zoomBy(0.01);
  small.rig.update({ ...frame(4.5), snap: false });
  assert.ok(small.rig.getState().distance >= small.rig.getState().fitDistance * 1.0,
    'extreme zoom-in still keeps the whole drone inside the safe framing volume');
  small.rig.resetUserView();
  small.rig.update({ ...frame(4.5), snap: true });
  assert.equal(small.rig.getState().userAzimuth, 0);
  assert.equal(small.rig.getState().userZoom, 1);

  // Establishing and completion shots widen, while normal flight keeps the
  // original object-scale follow distance and does not fit the whole field.
  const wide = makeCamera(0.6, 0.28, 0.7);
  wide.rig.update({
    ...frame(0),
    dronePosition: new Vector3(0, 0.25, 0.4),
    stage: 'takeoff',
  });
  const establishing = wide.rig.getState();
  assert.ok(establishing.distance > 90, 'initial establishing shot opens wide');
  assert.ok(fieldNdcExtent(wide.camera, -0.51) <= 0.95,
    'initial establishing shot reveals the complete square field');
  wide.rig.update(frame(4.5));
  const follow = wide.rig.getState();
  assert.ok(follow.distance < 5, 'normal flight follow distance is not scaled with the field');
  assert.ok(fieldNdcExtent(wide.camera, -0.51) > 2,
    'normal flight view does not fit the entire field');
  wide.rig.update({
    ...frame(36),
    dronePosition: new Vector3(12.3, 0.25, 95.8),
    stage: 'completion',
    completed: true,
  });
  const overview = wide.rig.getState();
  assert.ok(overview.distance > 120, 'final overview opens wide for the complete field');
  assert.ok(fieldNdcExtent(wide.camera, -0.51) <= 0.95,
    'final overview reveals the complete square field');
  wide.rig.dispose();

  // Smooth profile changes are damped rather than snapped.
  const smooth = makeCamera(0.6, 0.28, 0.7);
  smooth.rig.update(frame(13.4));
  const before = smooth.rig.getState();
  smooth.rig.update({ ...frame(30.6), delta: 0.016, snap: false, stage: 'completion' });
  const after = smooth.rig.getState();
  const distanceChange = Math.abs(after.distance - before.distance);
  assert.ok(distanceChange > 0 && distanceChange < 2.0, 'wide completion zoom changes gradually');
  smooth.rig.dispose();
  small.rig.dispose();
  large.rig.dispose();
  assert.deepEqual(removed.sort(), ['pointercancel', 'pointerdown', 'pointermove', 'pointerup', 'wheel']);
  assert.equal(fakeDom.style.touchAction, 'auto', 'pointer/touch style restored on dispose');
});

test('reusable agricultural environment scales the field and landscape with realistic CC0 assets, instancing, LOD and lighting', async () => {
  const scene = new Scene();
  const oldBackground = new Color(0x111111);
  const oldFog = new Fog(0x111111, 5, 20);
  scene.background = oldBackground;
  scene.fog = oldFog;
  const baseLight = new DirectionalLight(0xffffff, 2.4);
  baseLight.castShadow = true;
  scene.add(baseLight);
  const grid = new GridHelper(12, 24);
  scene.add(grid);
  const env = createVegaAgriculturalEnvironment({ groundY: -0.51 });
  scene.add(env.root);
  await env.ready;

  assert.equal(env.root.name, 'VegaAgriculturalEnvironment');
  assert.equal(env.root.position.y, -0.51);
  assert.equal(env.root.userData.reusableForFutureDemos, true);
  assert.equal(env.texturePath, VEGA_FIELD_CROP_ROW_TEXTURE);
  const names = [];
  env.root.traverse((part) => names.push(part.name));
  for (const name of [
    'VegaFieldCropField_Selected', 'VegaFieldBaseTerrain', 'VegaFieldSkyDome',
    'VegaFieldNaturalSun', 'VegaFieldNaturalHemisphere', 'VegaFieldNaturalFill',
    'VegaFieldFarmRoad_1', 'VegaFieldFarmRoad_8', 'VegaFieldBorder_Selected',
    'VegaFieldBorder_Neighbor_1', 'VegaFieldVegetation',
    'VegaFieldTreesNearCross_1', 'VegaFieldTreesNearCross_2', 'VegaFieldTreesNearCross_3',
    'VegaFieldTreesFarCross_1', 'VegaFieldTreesFarCross_2', 'VegaFieldTreesFarCross_3',
    'VegaFieldShrub_01', 'VegaFieldGrassLargeNear', 'VegaFieldGrassBorder',
    'VegaFieldCropTuftsNear', 'VegaFieldGrassTall', 'VegaFieldGrassRoadside',
    'VegaFieldCropTufts_1', 'VegaFieldCropTufts_2', 'VegaFieldCropTufts_3', 'VegaFieldCropTufts_4',
  ]) {
    assert.ok(names.includes(name), `environment part ${name}`);
  }
  for (const removedPrimitive of [
    'VegaFieldAerialTexturedGround', 'VegaFieldCropRows_Selected',
    'VegaFieldTreesTrunks', 'VegaFieldTreesCanopies', 'VegaFieldHedgerowBushes',
    'VegaFieldRoadFencePosts',
  ]) {
    assert.equal(names.includes(removedPrimitive), false, `legacy part removed: ${removedPrimitive}`);
  }

  const cropField = env.root.getObjectByName('VegaFieldCropField_Selected');
  assert.ok(cropField.material.map, 'selected field uses unique 4k crop-row texture');
  cropField.geometry.computeBoundingBox();
  const fieldSize = cropField.geometry.boundingBox.getSize(new Vector3());
  assert.ok(Math.abs(fieldSize.x - 85) < 0.01 && Math.abs(fieldSize.z - 85) < 0.01,
    'selected field geometry is 85 x 85 m');
  const neighborMeshes = names.filter((name) => name.startsWith('VegaFieldNeighbor_'));
  assert.ok(neighborMeshes.length >= 12, 'neighboring agricultural parcels');
  const neighborCrop = env.root.getObjectByName('VegaFieldNeighbor_west-crop');
  assert.ok(neighborCrop.material.map, 'neighbor crop field has repeatable crop-row texture');
  const neighborMeadow = env.root.getObjectByName('VegaFieldNeighbor_west-meadow');
  assert.ok(neighborMeadow.material.map, 'neighbor meadow uses shared CC0 ground texture');
  const neighborStubble = env.root.getObjectByName('VegaFieldNeighbor_west-stubble');
  assert.ok(neighborStubble.material.map, 'neighbor stubble uses shared CC0 dirt/ground texture');

  const terrain = env.root.getObjectByName('VegaFieldBaseTerrain');
  assert.ok(terrain.material.map, 'base terrain receives CC0 aerial grass/rock texture');
  assert.equal(terrain.material.vertexColors, true, 'terrain has natural color variation');
  terrain.geometry.computeBoundingBox();
  const terrainSize = terrain.geometry.boundingBox.getSize(new Vector3());
  assert.ok(terrainSize.x >= 1800 && terrainSize.z >= 1800, 'surrounding terrain expanded beyond the field');
  assert.ok(terrain.geometry.boundingBox.max.y > 5, 'outer terrain rises into distant rolling hills');
  const road = env.root.getObjectByName('VegaFieldFarmRoad_1');
  assert.ok(road.material.map, 'farm roads receive CC0 dirt texture');
  const sky = env.root.getObjectByName('VegaFieldSkyDome');
  assert.equal(sky.material.type, 'ShaderMaterial');
  assert.ok(sky.geometry.parameters.radius >= 700, 'sky dome scaled for distant horizon');
  const sun = env.root.getObjectByName('VegaFieldNaturalSun');
  assert.equal(sun.castShadow, true, 'soft daylight shadows enabled');
  assert.ok(sun.shadow.mapSize.x >= 1024);
  assert.ok(sun.shadow.radius > 0, 'soft shadow filtering');
  assert.ok(sun.shadow.camera.right >= 55, 'shadow frustum covers the enlarged field');
  const hemi = env.root.getObjectByName('VegaFieldNaturalHemisphere');
  assert.ok(hemi.isHemisphereLight, 'ambient sky/ground lighting');

  const treeMeshes = [];
  env.root.traverse((part) => {
    if (part.isInstancedMesh && /^VegaFieldTrees(?:Near|Far)Cross_\d$/.test(part.name)) treeMeshes.push(part);
  });
  assert.equal(treeMeshes.length, 6, 'near and distant tree billboard batches');
  const nearTrees = env.root.getObjectByName('VegaFieldTreesNearCross_1');
  const farTrees = env.root.getObjectByName('VegaFieldTreesFarCross_1');
  assert.equal(nearTrees.isInstancedMesh, true);
  assert.equal(farTrees.isInstancedMesh, true);
  assert.ok(nearTrees.count >= 60, `near boundary tree count ${nearTrees.count}`);
  assert.ok(farTrees.count >= 100, `distant tree count ${farTrees.count}`);
  assert.equal(nearTrees.geometry, env.root.getObjectByName('VegaFieldTreesNearCross_2').geometry);
  assert.equal(nearTrees.material, env.root.getObjectByName('VegaFieldTreesFarCross_2').material,
    'tree billboard material shared across batches');
  assert.ok(nearTrees.material.map && nearTrees.material.alphaTest > 0.2);
  assert.equal(nearTrees.castShadow, true);
  assert.equal(farTrees.castShadow, false, 'distant trees skip shadow casting for performance');

  const treePositions = [];
  const treeMatrix = new THREE.Matrix4();
  for (const part of [nearTrees, farTrees]) {
    for (let index = 0; index < part.count; index++) {
      part.getMatrixAt(index, treeMatrix);
      treePositions.push(new Vector3().setFromMatrixPosition(treeMatrix));
    }
  }
  const FIELD_MIN_X = Math.min(...VEGA_FIELD_BOUNDARY.map((point) => point[0]));
  const FIELD_MAX_X = Math.max(...VEGA_FIELD_BOUNDARY.map((point) => point[0]));
  const FIELD_MIN_Z = Math.min(...VEGA_FIELD_BOUNDARY.map((point) => point[1]));
  const FIELD_MAX_Z = Math.max(...VEGA_FIELD_BOUNDARY.map((point) => point[1]));
  let boundaryTreeCount = 0;
  for (const position of treePositions) {
    assert.equal(isPointInsideVegaField(position.x, position.z), false,
      `tree at (${position.x.toFixed(1)}, ${position.z.toFixed(1)}) must stay outside the field`);
    const blocksPreviewCorridor = Math.abs(position.x) < 16
      && position.z > -24 && position.z < 19;
    assert.equal(blocksPreviewCorridor, false,
      `tree at (${position.x.toFixed(1)}, ${position.z.toFixed(1)}) blocks the preview corridor`);
    const dx = position.x < FIELD_MIN_X ? FIELD_MIN_X - position.x
      : (position.x > FIELD_MAX_X ? position.x - FIELD_MAX_X : 0);
    const dz = position.z < FIELD_MIN_Z ? FIELD_MIN_Z - position.z
      : (position.z > FIELD_MAX_Z ? position.z - FIELD_MAX_Z : 0);
    if (Math.hypot(dx, dz) < 9) boundaryTreeCount += 1;
  }
  assert.ok(boundaryTreeCount >= 30, 'trees are placed primarily around field boundaries');

  const shrubs = [];
  env.root.traverse((part) => {
    if (part.isLOD && part.name.startsWith('VegaFieldShrub_')) shrubs.push(part);
  });
  assert.ok(shrubs.length >= 25, `shrub LOD count ${shrubs.length}`);
  assert.equal(shrubs[0].isLOD, true);
  assert.ok(shrubs[0].levels.length >= 2, 'shrubs have high model and billboard LOD levels');
  assert.ok(shrubs[0].levels[1].distance > shrubs[0].levels[0].distance);

  for (const name of [
    'VegaFieldGrassLargeNear', 'VegaFieldGrassBorder', 'VegaFieldCropTuftsNear',
    'VegaFieldGrassTall', 'VegaFieldGrassRoadside',
    'VegaFieldCropTufts_1', 'VegaFieldCropTufts_2', 'VegaFieldCropTufts_3', 'VegaFieldCropTufts_4',
  ]) {
    const grass = env.root.getObjectByName(name);
    assert.equal(grass.isInstancedMesh, true, `${name} is instanced`);
    assert.ok(grass.count > 10, `${name} has distance-appropriate clump density`);
    assert.equal(grass.frustumCulled, true, `${name} keeps frustum culling enabled`);
  }
  const cropChunks = [1, 2, 3, 4].map((index) => env.root.getObjectByName(`VegaFieldCropTufts_${index}`));
  assert.equal(cropChunks[0].geometry, cropChunks[1].geometry, 'crop chunks share geometry');
  assert.equal(cropChunks[0].material, cropChunks[1].material, 'crop chunks share material');
  const cropTotal = cropChunks.reduce((sum, mesh) => sum + mesh.count, 0)
    + env.root.getObjectByName('VegaFieldCropTuftsNear').count;
  assert.ok(cropTotal >= 300, `crop-row tufts distributed across enlarged field (${cropTotal})`);
  assert.ok(env.root.getObjectByName('VegaFieldCropTuftsNear').count
    > env.root.getObjectByName('VegaFieldCropTufts_1').count * 0.8,
  'near-corridor crop density is higher than distant quadrants');

  const neighbors = names.filter((name) => name.startsWith('VegaFieldBorder_Neighbor_'));
  assert.ok(neighbors.length >= 12, 'neighboring field borders');
  const roads = names.filter((name) => name.startsWith('VegaFieldFarmRoad_'));
  assert.ok(roads.length >= 8, 'extended dirt farm road network');

  // Asset loader caches templates and textures across environment instances.
  const loadCount = globalThis.__vegaModelLoaderCalls.length;
  assert.ok(loadCount >= 4, 'vegetation GLB templates loaded through shared cache');
  const secondEnv = createVegaAgriculturalEnvironment({ groundY: -0.51 });
  scene.add(secondEnv.root);
  await secondEnv.ready;
  assert.equal(globalThis.__vegaModelLoaderCalls.length, loadCount,
    'second environment reuses cached vegetation templates');
  secondEnv.dispose();

  const restore = env.applySceneAtmosphere(scene, grid);
  assert.notEqual(scene.background, oldBackground);
  assert.notEqual(scene.fog, oldFog);
  assert.ok(scene.fog && scene.fog.near >= 90 && scene.fog.far >= 500,
    'atmospheric perspective fog covers the enlarged landscape');
  assert.equal(grid.visible, false);
  assert.ok(baseLight.intensity < 2.4, 'base studio key light dimmed');
  assert.equal(baseLight.castShadow, false);
  restore();
  assert.equal(scene.background, oldBackground);
  assert.equal(scene.fog, oldFog);
  assert.equal(grid.visible, true);
  assert.equal(baseLight.intensity, 2.4);
  assert.equal(baseLight.castShadow, true);
  restore();

  env.dispose();
  env.dispose();
  assert.equal(env.root.parent, null);
  assert.equal(scene.getObjectByName('VegaAgriculturalEnvironment'), undefined);
});

test('field overlays stay thin and subtle while progressively revealing boundary, route, coverage and indicators', () => {
  const overlays = createVegaFieldOverlays();
  assert.equal(overlays.root.name, 'VegaFieldOverlays');
  assert.equal(overlays.root.userData.simulatedFieldOverlay, true);
  assert.equal(overlays.boundaryOutline.visible, false);
  assert.equal(overlays.boundaryFill.visible, false);
  assert.equal(overlays.routePattern.visible, false);
  assert.equal(overlays.coverageHighlight.visible, false);
  assert.equal(overlays.recognitionIndicators.visible, false);
  assert.equal(overlays.recognitionIndicators.children.length, VEGA_FIELD_BOUNDARY.length);

  overlays.setState({ boundaryReveal: 0.5, routeReveal: 0, coverageProgress: 0, elapsed: 1 });
  assert.equal(overlays.boundaryOutline.visible, true);
  assert.equal(overlays.boundaryFill.visible, true);
  assert.ok(overlays.boundaryFill.material.opacity > 0 && overlays.boundaryFill.material.opacity <= 0.07,
    'subtle transparent field highlight');
  assert.ok(overlays.boundaryOutline.material.opacity > 0.1 && overlays.boundaryOutline.material.opacity <= 0.7,
    'restrained green boundary outline');
  assert.ok(overlays.recognitionIndicators.visible);
  assert.ok(overlays.recognitionIndicators.children.some((indicator) => indicator.visible),
    'small recognition indicators appear during recognition');
  const halfBoundary = overlays.boundaryOutline.geometry.drawRange.count;
  const fullBoundary = overlays.boundaryOutline.geometry.index.count;
  assert.ok(halfBoundary > 0 && halfBoundary < fullBoundary,
    'green boundary gradually reveals along polygon');
  const opacityAt1 = overlays.boundaryOutline.material.opacity;
  overlays.setState({ boundaryReveal: 1, routeReveal: 0.5, coverageProgress: 0.4, elapsed: 1.8 });
  const opacityAt2 = overlays.boundaryOutline.material.opacity;
  assert.notEqual(opacityAt1, opacityAt2, 'boundary outline pulses subtly over time');
  assert.equal(overlays.boundaryOutline.geometry.drawRange.count, fullBoundary);
  assert.equal(overlays.routePattern.visible, true);
  assert.ok(overlays.routePattern.material.opacity <= 0.6, 'thin illustrative route is not overly bright');
  const halfRoute = overlays.routePattern.geometry.drawRange.count;
  const fullRoute = overlays.routePattern.geometry.index.count;
  assert.ok(halfRoute > 0 && halfRoute < fullRoute, 'illustrative route gradually revealed');
  assert.equal(overlays.coverageHighlight.visible, true);
  assert.ok(overlays.coverageHighlight.material.opacity <= 0.14,
    'gradual coverage visualization keeps terrain visible');
  const partialCoverage = overlays.coverageHighlight.geometry.drawRange.count;
  const fullCoverage = overlays.coverageHighlight.geometry.index.count;
  assert.ok(partialCoverage > 0 && partialCoverage < fullCoverage,
    'visited coverage highlights progressively');

  overlays.setState({ boundaryReveal: 1, routeReveal: 1, coverageProgress: 1, elapsed: 5 });
  assert.equal(overlays.routePattern.geometry.drawRange.count, fullRoute);
  assert.equal(overlays.coverageHighlight.geometry.drawRange.count, fullCoverage);
  overlays.dispose();
  assert.equal(overlays.root.parent, null);
});

test('availability requires a ready configured VEGA frame with integrated RGB camera', () => {
  const harness = createHarness();
  assert.equal(harness.controller.getAvailability().available, true);

  harness.setFrameId('frame-aster-450');
  assert.equal(harness.controller.getAvailability().available, false);
  assert.match(harness.controller.getAvailability().reason, /VEGA/);
  harness.setFrameId('frame-aster-680');

  harness.setRotorCount(undefined);
  assert.equal(harness.controller.getAvailability().available, false);
  assert.match(harness.controller.getAvailability().reason, /Quad or Hexa/);
  harness.setRotorCount(6);
  assert.equal(harness.controller.getAvailability().available, true);
  harness.setRotorCount(4);

  harness.setSelectionMotion(true);
  assert.equal(harness.controller.getAvailability().available, false);
  harness.setSelectionMotion(false);
  harness.setAssemblyActive(true);
  assert.equal(harness.controller.getAvailability().available, false);
  harness.setAssemblyActive(false);
  harness.setAssembled(false);
  assert.equal(harness.controller.getAvailability().available, false);
  harness.setAssembled(true);
  harness.setFallback(true);
  assert.equal(harness.controller.getAvailability().available, false);
  harness.setFallback(false);

  const noAnchor = createHarness({ noAnchor: true });
  assert.equal(noAnchor.controller.getAvailability().available, false);
  assert.match(noAnchor.controller.getAvailability().reason, /camera/i);
});

test('VEGA field demo runs the 36s enlarged-field sequence, cinematic passes and exact restoration', async () => {
  const harness = createHarness();
  const {
    controller, scene, camera, controls, grid, preview, frame, anchor,
  } = harness;
  const originalParent = frame.parent;
  const originalFramePosition = frame.position.clone();
  const originalFrameQuaternion = frame.quaternion.clone();
  const originalFrameScale = frame.scale.clone();
  const originalCameraPosition = camera.position.clone();
  const originalCameraQuaternion = camera.quaternion.clone();
  const originalCameraFov = camera.fov;
  const originalCameraNear = camera.near;
  const originalCameraFar = camera.far;
  const originalTarget = controls.target.clone();
  const propRotations = [];
  frame.traverse((part) => {
    if (/^VegaPropeller_(?:Quad|Hexa)_\d+$/.test(part.name)) propRotations.push([part, part.rotation.y]);
  });
  assert.equal(propRotations.length, 4);
  const bladeCount = countBladeMeshes(frame, 'standard');
  assert.equal(bladeCount, 4);

  const states = [];
  const unsubscribe = controller.onStateChange((state) => states.push(state));
  assert.equal(controller.active, false);
  assert.equal(controller.state.active, false);
  assert.ok(states.length >= 1);

  assert.equal(controller.start(), true);
  assert.equal(controller.active, true);
  await controller.environment.ready;
  const envRoot = controller.root;
  assert.ok(envRoot);
  assert.equal(envRoot.name, 'VegaAgriculturalEnvironment');
  assert.equal(envRoot.parent, scene);
  assert.equal(countNamed(scene, 'VegaAgriculturalEnvironment'), 1);
  assert.equal(countNamed(scene, 'VegaFieldDemoRoot'), 1);
  assert.equal(countNamed(scene, 'VegaFieldOverlays'), 1);
  assert.equal(frame.parent?.name, 'VegaFieldDemoRoot', 'configured VEGA frame attached to demo root');
  assert.equal(controls.enabled, false);
  assert.ok(controls.minDistance <= 0.1 && controls.maxDistance >= 100,
    'dormant OrbitControls cannot clamp cinematic camera distance');
  assert.equal(preview.isOpen, false, 'preview remains closed during takeoff');
  assert.notEqual(scene.background, harness.savedBackground);
  assert.notEqual(scene.fog, harness.savedFog);
  assert.ok(harness.baseLight.intensity < 2.4, 'studio lights dimmed for natural field lighting');
  assert.equal(grid.visible, false);
  assert.equal(camera.fov, 48, 'camera FOV preserved');
  assert.equal(camera.near, 0.1);
  assert.equal(camera.far, 1200, 'far plane extended for the distant horizon');

  // Initial establishing shot reveals the complete enlarged square field + drone.
  assert.ok(controller.cinematicCamera.getState().distance > 90, 'wide establishing shot');
  assert.ok(fieldNdcExtent(camera, -0.51) <= 0.95,
    'initial establishing shot reveals the complete square field');
  assert.ok(frameNdcExtent(camera, frame) <= 1, 'complete drone visible in establishing shot');

  // Dedicated propeller visual effects add helper blur discs only; selected geometry is preserved.
  const propEffects = controller.propellerEffects;
  assert.ok(propEffects);
  assert.equal(propEffects.propellers.length, 4);
  assert.equal(propEffects.blurDiscs.length, 4);
  assert.equal(countNamePrefix(scene, 'VegaPropellerBlurDisc_'), 4);
  assert.equal(countBladeMeshes(frame, 'standard'), bladeCount, 'no duplicated propeller geometry');
  for (const disc of propEffects.blurDiscs) {
    assert.equal(disc.userData.visualEffectOnly, true);
    assert.equal(disc.material.transparent, true);
    assert.equal(disc.material.depthWrite, false);
  }

  const startCenter = frame.getWorldPosition(new Vector3());
  controller.seek(0.8);
  let propState = propEffects.getState();
  assert.ok(propState.speedNormalized > 0.1 && propState.speedNormalized < 0.95,
    'propellers spool up smoothly during takeoff');
  assert.ok(propState.blurOpacity > 0 && propState.blurOpacity < 0.34);
  controller.seek(1.75);
  let state = controller.state;
  assert.equal(state.active, true);
  assert.equal(state.stage, 'takeoff');
  assert.equal(state.stageIndex, 1);
  const liftCenter = frame.getWorldPosition(new Vector3());
  assert.ok(liftCenter.y > startCenter.y + 0.8, 'Stage 1 configured VEGA rises above field');
  assert.equal(preview.isOpen, false);
  assert.ok(frameNdcExtent(camera, frame) <= 1, 'entire drone and propellers visible during takeoff');
  assert.ok(controller.cinematicCamera.getState().distance >= controller.cinematicCamera.getState().fitDistance);

  controller.seek(4.5);
  state = controller.state;
  assert.equal(state.stage, 'observation');
  assert.equal(state.stageIndex, 2);
  assert.equal(preview.isOpen, true);
  assert.equal(preview.mode, 'rgb');
  assert.equal(preview.anchor, anchor);
  assert.equal(harness.tiltCalls.at(-1)[0], VEGA_FIELD_CAMERA_TILT_DEGREES,
    'VEGA front camera tilts down toward field');
  // Normal flight keeps the original object-scale follow distance and does
  // not fit the whole enlarged field in view.
  assert.ok(controller.cinematicCamera.getState().distance < 5,
    'follow distance is not scaled with the enlarged field');
  assert.ok(fieldNdcExtent(camera, -0.51) > 2,
    'normal flight does not reveal the entire field');
  controller.seek(4.8);
  assert.equal(controller.togglePreviewExpanded(), true);
  assert.equal(preview.isExpanded, true);
  assert.equal(controller.state.previewExpanded, true);
  assert.equal(controller.togglePreviewExpanded(), false);
  assert.equal(preview.isExpanded, false);

  controller.seek(7.5);
  state = controller.state;
  assert.equal(state.stage, 'recognition');
  assert.equal(state.stageIndex, 3);
  assert.ok(state.boundaryReveal > 0 && state.boundaryReveal < 1,
    'field boundary gradually reveals over camera image');
  assert.equal(state.routeReveal, 0);
  assert.equal(state.coverageProgress, 0);
  const overlays = envRoot.getObjectByName('VegaFieldOverlays');
  assert.ok(overlays);
  assert.equal(overlays.getObjectByName('VegaFieldBoundaryOutline').visible, true);
  assert.ok(overlays.getObjectByName('VegaFieldBoundaryHighlightFill').material.opacity > 0);
  assert.ok(overlays.getObjectByName('VegaFieldBoundaryHighlightFill').material.opacity <= 0.07);
  assert.equal(overlays.getObjectByName('VegaFieldRecognitionIndicators').visible, true);

  controller.seek(11);
  state = controller.state;
  assert.equal(state.stage, 'route');
  assert.equal(state.stageIndex, 4);
  assert.equal(state.boundaryReveal, 1);
  assert.ok(state.routeReveal > 0 && state.routeReveal < 1,
    'pre-authored coverage pattern gradually revealed');
  assert.equal(state.coverageProgress, 0);
  assert.equal(overlays.getObjectByName('VegaFieldRoutePattern').visible, true);

  // Overview stage: representative low-speed cinematic passes + transitions.
  controller.seek(16.3);
  state = controller.state;
  assert.equal(state.stage, 'overview');
  assert.equal(state.stageIndex, 5);
  assert.equal(state.routeReveal, 1);
  assert.equal(state.inTransition, false);
  assert.equal(state.segmentIndex, 0, 'first cinematic field pass active');
  assert.ok(state.coverageProgress > 0 && state.coverageProgress < 1,
    'visited coverage progress gradually increases');
  assert.equal(overlays.getObjectByName('VegaFieldCoverageHighlight').visible, true);
  assert.equal(isPointInsideVegaField(state.droneFieldPosition[0], state.droneFieldPosition[2]), true,
    'drone flies a representative pass inside the enlarged field');
  const presentationSample = controller.presentation.sample(state.elapsed);
  assert.ok(presentationSample.speed > 2 && presentationSample.speed < 6,
    'visual flight speed is not multiplied by six');
  const movedProps = propRotations.filter(([prop, base]) => Math.abs(prop.rotation.y - base) > 0.1);
  assert.equal(movedProps.length, 4, 'mounted propellers spin during scripted demo');
  propState = propEffects.getState();
  assert.ok(propState.speedNormalized > 0.99, 'high-speed rotation appearance in flight');
  assert.ok(propState.blurOpacity >= 0.3, 'radial motion blur visible in flight');
  assert.ok(propEffects.blurDiscs.every((disc) => disc.visible));
  assert.ok(Math.abs(state.dronePitch) > 0.02, 'forward flight includes blended pitch inclination');
  assert.ok(state.cameraDistance >= controller.cinematicCamera.getState().fitDistance);
  assert.ok(state.cameraDistance < 10, 'normal overview camera preserves follow distance scale');
  assert.ok(frameNdcExtent(camera, frame) <= 1, 'whole drone remains framed during overview');
  assert.ok(fieldNdcExtent(camera, -0.51) > 1.5,
    'entire enlarged field does not fit during normal flight');
  const overviewCamera = controller.cinematicCamera.getState();
  const droneForward = new Vector3(Math.sin(state.droneHeading), 0, Math.cos(state.droneHeading));
  const droneToCamera = camera.position.clone().sub(
    new Vector3(state.droneFieldPosition[0], state.droneFieldPosition[1] - 0.51, state.droneFieldPosition[2]),
  );
  assert.ok(droneToCamera.x * droneForward.x + droneToCamera.z * droneForward.z < 0,
    'third-person camera stays behind the drone');
  assert.ok(Math.abs(droneToCamera.x * droneForward.z - droneToCamera.z * droneForward.x) > 0.15,
    'third-person camera stays in a three-quarter perspective');
  assert.ok(camera.position.y > -0.51 + 0.3, 'camera stays above the terrain');
  assert.ok(overviewCamera.fitDistance > 0);

  // Cinematic transition flash between passes; drone stays visible/framed.
  controller.seek(19.5);
  state = controller.state;
  assert.equal(state.inTransition, true);
  assert.ok(state.transitionFlash > 0.9, 'cinematic fade covers the pass transition');
  assert.ok(frameNdcExtent(camera, frame) <= 1, 'drone remains framed during transition');
  assert.ok(fieldNdcExtent(camera, -0.51) > 1.5);

  // Turning yaw/roll check across the segmented passes (excluding fade transitions).
  let maxRoll = 0;
  let maxPitch = 0;
  let previousYaw = null;
  let maxYawChange = 0;
  for (const time of [14.6, 15.2, 15.8, 16.4, 17.0, 17.6, 18.2, 20.2, 20.8, 21.4,
    22.0, 22.6, 23.2, 23.8, 25.8, 26.4, 27.0, 27.6, 28.2, 28.8, 29.4]) {
    controller.seek(time);
    const passState = controller.state;
    assert.equal(passState.inTransition, false);
    maxRoll = Math.max(maxRoll, Math.abs(passState.droneRoll));
    maxPitch = Math.max(maxPitch, Math.abs(passState.dronePitch));
    if (previousYaw !== null) {
      let deltaYaw = Math.abs(passState.droneHeading - previousYaw);
      if (deltaYaw > Math.PI) deltaYaw = Math.PI * 2 - deltaYaw;
      maxYawChange = Math.max(maxYawChange, deltaYaw);
    }
    previousYaw = passState.droneHeading;
    assert.ok(frameNdcExtent(camera, frame) <= 1, `drone framed at overview t=${time}`);
    assert.ok(fieldNdcExtent(camera, -0.51) > 1.5, `field does not fully fit at overview t=${time}`);
  }
  assert.ok(maxRoll > 0.05, 'pass banks the drone body');
  assert.ok(maxPitch > 0.03, 'forward flight body inclination');
  assert.ok(maxYawChange > 0.15, 'scripted passes turn smoothly');

  // Smooth camera during normal flight and completion pullback: no abrupt jumps.
  controller.seek(4.2);
  let previousCameraPosition = camera.position.clone();
  let previousDistance = controller.cinematicCamera.getState().distance;
  let maxNormalCameraStep = 0;
  let maxCompletionDistanceStep = 0;
  let maxEarlyCompletionZoomRatio = 0;
  let sawWideCompletion = false;
  let sawWideFieldRecognition = false;
  for (let index = 0; index < 1100; index += 1) {
    controller.update(0.033);
    const current = controller.state;
    const distance = controller.cinematicCamera.getState().distance;
    const step = camera.position.distanceTo(previousCameraPosition);
    if (!current.inTransition && current.stage !== 'completion' && current.elapsed > 4.2) {
      maxNormalCameraStep = Math.max(maxNormalCameraStep, step);
      if (current.elapsed > 14 && current.elapsed < 30) {
        assert.ok(frameNdcExtent(camera, frame) <= 1, 'drone visible during normal overview flight');
        assert.ok(fieldNdcExtent(camera, -0.51) > 1.2,
          'field stays larger than the normal-flight view');
      }
    }
    if (current.stage === 'completion') {
      maxCompletionDistanceStep = Math.max(maxCompletionDistanceStep, Math.abs(distance - previousDistance));
      if (current.elapsed < 33) {
        maxEarlyCompletionZoomRatio = Math.max(
          maxEarlyCompletionZoomRatio,
          Math.abs(distance - previousDistance) / Math.max(previousDistance, 1e-4),
        );
      }
      if (current.landingComplete) {
        assert.ok(frameNdcExtent(camera, frame) <= 1, 'drone visible throughout completion hold');
        assert.ok(distance > 100, 'completion holds a wide overview lens distance');
        sawWideCompletion = true;
        if (current.elapsed >= 35.5) {
          assert.ok(fieldNdcExtent(camera, -0.51) <= 0.95,
            'final overview reveals the complete enlarged field');
          sawWideFieldRecognition = true;
        }
      }
    }
    previousCameraPosition = camera.position.clone();
    previousDistance = distance;
    if (current.completed) break;
  }
  assert.equal(controller.state.completed, true);
  assert.ok(maxNormalCameraStep < 0.55,
    `no abrupt camera jumps in normal flight (max ${maxNormalCameraStep.toFixed(3)}/0.033s)`);
  assert.ok(maxCompletionDistanceStep < 2.2,
    `completion pullback is continuous (max ${maxCompletionDistanceStep.toFixed(2)}m/frame)`);
  assert.ok(maxEarlyCompletionZoomRatio < 0.12,
    `completion zoom changes smoothly (max ${(maxEarlyCompletionZoomRatio * 100).toFixed(2)}%/frame)`);
  assert.ok(sawWideCompletion, 'completion holds a wide cinematic view');
  assert.ok(sawWideFieldRecognition, 'final overview reveals the whole square field');

  // Pause/resume freezes timeline; user orbit/zoom still works on the presentation camera.
  controller.seek(16.3);
  controller.pause();
  assert.equal(controller.state.paused, true);
  const pausedElapsed = controller.state.elapsed;
  const pausedCameraBase = controller.cinematicCamera.getState();
  controller.update(1.0);
  assert.equal(controller.state.elapsed, pausedElapsed);
  controller.cinematicCamera.orbitBy(0.35, 0.1);
  controller.cinematicCamera.zoomBy(1.15);
  controller.update(0.033);
  const orbitedState = controller.cinematicCamera.getState();
  assert.ok(Math.abs(orbitedState.userAzimuth - 0.35) < 1e-6);
  assert.ok(Math.abs(orbitedState.userZoom - 1.15) < 1e-6);
  assert.ok(orbitedState.distance > pausedCameraBase.distance);
  assert.ok(orbitedState.distance >= orbitedState.fitDistance);
  assert.ok(camera.position.distanceTo(pausedCameraBase.position) > 0.1,
    'user orbit/zoom moves the presentation camera');
  controller.cinematicCamera.resetUserView();
  controller.update(0.033);
  controller.resume();
  assert.equal(controller.state.paused, false);
  controller.update(0.5);
  assert.ok(controller.state.elapsed > pausedElapsed);

  // Completion final overview: drone lands, stays visible with the complete field map.
  controller.seek(36);
  state = controller.state;
  assert.equal(state.completed, true);
  assert.equal(state.stage, 'completion');
  assert.equal(state.stageIndex, 6);
  assert.equal(state.boundaryReveal, 1);
  assert.equal(state.routeReveal, 1);
  assert.equal(state.coverageProgress, 1);
  assert.equal(state.landingComplete, true);
  assert.ok(Math.abs(state.droneFieldPosition[0] - VEGA_FIELD_LANDING_POINT.x) < 0.05);
  assert.ok(Math.abs(state.droneFieldPosition[2] - VEGA_FIELD_LANDING_POINT.z) < 0.05);
  assert.ok(Math.abs(state.dronePitch) < 0.01 && Math.abs(state.droneRoll) < 0.01);
  assert.ok(controller.cinematicCamera.getState().distance > 120, 'wide final overview camera');
  assert.ok(frameNdcExtent(camera, frame) <= 0.95, 'drone remains clearly visible in final overview');
  assert.ok(fieldNdcExtent(camera, -0.51) <= 0.95, 'completed illustrative enlarged field map is framed');
  assert.equal(preview.isOpen, true, 'live preview remains visible at completion');
  propState = propEffects.getState();
  assert.equal(propState.speedNormalized, 0, 'propellers spin down smoothly');
  assert.equal(propState.blurOpacity, 0);
  assert.ok(propEffects.blurDiscs.every((disc) => !disc.visible));
  assert.equal(countBladeMeshes(frame, 'standard'), bladeCount);

  // Restart reuses environment/overlay objects, resets timeline, props and camera user view.
  const rootBeforeRestart = controller.root;
  controller.restart();
  state = controller.state;
  assert.equal(state.elapsed, 0);
  assert.equal(state.stage, 'takeoff');
  assert.equal(state.stageIndex, 1);
  assert.equal(state.paused, false);
  assert.equal(state.completed, false);
  assert.equal(state.coverageProgress, 0);
  assert.equal(state.transitionFlash, 0);
  assert.equal(preview.isOpen, false);
  assert.equal(controller.root, rootBeforeRestart);
  assert.equal(countNamed(scene, 'VegaAgriculturalEnvironment'), 1);
  assert.equal(countNamed(scene, 'VegaFieldDemoRoot'), 1);
  assert.equal(countNamed(scene, 'VegaFieldOverlays'), 1);
  assert.equal(harness.getTilt(), 0, 'restart resets saved camera tilt before Stage 2');
  assert.equal(controller.cinematicCamera.getState().userZoom, 1);
  assert.ok(controller.cinematicCamera.getState().distance > 90,
    'restart returns to the wide establishing shot');
  assert.ok(fieldNdcExtent(camera, -0.51) <= 0.95);
  assert.equal(propEffects.getState().blurOpacity, 0);
  for (const [prop, base] of propRotations) {
    assert.ok(Math.abs(prop.rotation.y - base) < 1e-6, 'restart resets propeller spin');
  }

  // Cancel restores exact frame, viewer, lights, preview, props and tilt state.
  controller.cancel();
  assert.equal(controller.active, false);
  assert.equal(controller.state.active, false);
  assert.equal(countNamed(scene, 'VegaAgriculturalEnvironment'), 0);
  assert.equal(countNamed(scene, 'VegaFieldOverlays'), 0);
  assert.equal(countNamed(scene, 'VegaFieldDemoRoot'), 0);
  assert.equal(countNamePrefix(scene, 'VegaPropellerBlurDisc_'), 0);
  assert.equal(countBladeMeshes(frame, 'standard'), bladeCount, 'selected propeller geometry preserved');
  assert.equal(frame.parent, originalParent);
  assert.deepEqual(frame.position.toArray(), originalFramePosition.toArray());
  assert.deepEqual(frame.quaternion.toArray(), originalFrameQuaternion.toArray());
  assert.deepEqual(frame.scale.toArray(), originalFrameScale.toArray());
  assert.deepEqual(camera.position.toArray(), originalCameraPosition.toArray());
  assert.ok(camera.quaternion.angleTo(originalCameraQuaternion) < 1e-6);
  assert.equal(camera.fov, originalCameraFov);
  assert.equal(camera.near, originalCameraNear);
  assert.equal(camera.far, originalCameraFar);
  assert.deepEqual(controls.target.toArray(), originalTarget.toArray());
  assert.equal(controls.enabled, true);
  assert.equal(controls.minDistance, 0.4);
  assert.equal(controls.maxDistance, 3.15);
  assert.equal(preview.isOpen, false);
  assert.equal(harness.getTilt(), 0);
  assert.equal(harness.tiltSweepCalls.at(-1), undefined);
  for (const [prop, base] of propRotations) {
    assert.ok(Math.abs(prop.rotation.y - base) < 1e-6, 'propeller rotations restored');
  }
  assert.equal(scene.background, harness.savedBackground);
  assert.equal(scene.fog, harness.savedFog);
  assert.equal(grid.visible, true);
  assert.equal(harness.baseLight.intensity, 2.4);
  assert.equal(harness.baseLight.castShadow, true);
  // Cleanup is idempotent.
  controller.cancel();
  assert.equal(countNamed(scene, 'VegaAgriculturalEnvironment'), 0);
  unsubscribe();
});

test('VEGA field demo preserves coaxial configuration and restores a pre-existing RGB preview state', async () => {
  const harness = createHarness({ variant: 'coaxial', tilt: -8, tiltSweep: true });
  const {
    controller, scene, preview, frame, anchor, camera, controls, grid,
  } = harness;
  const propRotations = [];
  frame.traverse((part) => {
    if (/^VegaCoaxialPropeller_(?:Quad|Hexa)_\d+_(?:Bottom|Top)$/.test(part.name)) {
      propRotations.push([part, part.rotation.y]);
    }
  });
  assert.equal(propRotations.length, 8, 'current coaxial configuration has 8 propellers');
  const bladeCount = countBladeMeshes(frame, 'coaxial');
  assert.equal(bladeCount, 8);
  preview.open('rgb', anchor);
  preview.setExpanded(true);
  const originalCameraPosition = camera.position.clone();
  const originalCameraNear = camera.near;
  const originalCameraFar = camera.far;
  const originalTarget = controls.target.clone();
  assert.equal(controller.start(), true);
  await controller.environment.ready;
  assert.equal(preview.isOpen, false, 'demo temporarily closes previous preview');
  controller.seek(16.3);
  const propEffects = controller.propellerEffects;
  assert.ok(propEffects);
  assert.equal(propEffects.propellers.length, 8, 'upper and lower coaxial propellers both represented');
  assert.equal(propEffects.blurDiscs.length, 8, 'one blur helper per coaxial propeller without duplicated meshes');
  assert.equal(propEffects.getState().coaxial, true);
  const top = propEffects.propellers.filter((entry) => entry.role === 'top');
  const bottom = propEffects.propellers.filter((entry) => entry.role === 'bottom');
  assert.equal(top.length, 4);
  assert.equal(bottom.length, 4);
  assert.ok(top.every((entry) => entry.direction === -bottom[0].direction),
    'coaxial upper and lower propellers counter-rotate in the presentation');
  assert.equal(countBladeMeshes(frame, 'coaxial'), bladeCount, 'no duplicated coaxial propeller meshes');
  assert.equal(countNamePrefix(scene, 'VegaPropellerBlurDisc_'), 8);
  const spun = propRotations.filter(([prop, base]) => Math.abs(prop.rotation.y - base) > 0.1);
  assert.equal(spun.length, 8, 'all coaxial top/bottom propellers spin');
  assert.equal(isPointInsideVegaField(
    controller.state.droneFieldPosition[0],
    controller.state.droneFieldPosition[2],
  ), true, 'coaxial drone flies inside the enlarged field');
  assert.ok(frameNdcExtent(camera, frame) <= 1, 'coaxial propellers remain framed');
  controller.cancel();
  assert.equal(preview.isOpen, true, 'previous manual RGB preview restored');
  assert.equal(preview.mode, 'rgb');
  assert.equal(preview.anchor, anchor);
  assert.equal(preview.isExpanded, true);
  assert.equal(harness.getTilt(), -8, 'previous camera tilt restored');
  assert.equal(harness.getTiltSweep(), true, 'previous auto tilt sweep restored');
  assert.deepEqual(camera.position.toArray(), originalCameraPosition.toArray());
  assert.equal(camera.near, originalCameraNear);
  assert.equal(camera.far, originalCameraFar);
  assert.deepEqual(controls.target.toArray(), originalTarget.toArray());
  assert.equal(controls.enabled, true);
  assert.equal(controls.minDistance, 0.4);
  assert.equal(controls.maxDistance, 3.15);
  assert.equal(scene.background, harness.savedBackground);
  assert.equal(scene.fog, harness.savedFog);
  assert.equal(grid.visible, true);
  assert.equal(countNamePrefix(scene, 'VegaPropellerBlurDisc_'), 0);
  for (const [prop, base] of propRotations) {
    assert.ok(Math.abs(prop.rotation.y - base) < 1e-6);
  }
  assert.equal(countNamed(scene, 'VegaAgriculturalEnvironment'), 0);
});

test('propeller visual effects support smooth spool up/down and standalone testing', () => {
  const { frame } = createFrame('standard');
  const effects = createVegaPropellerVisualEffects(frame, { fallbackRotorRadius: 0.25 });
  assert.equal(effects.propellers.length, 4);
  assert.equal(effects.getState().speedNormalized, 0);
  effects.update(0.5);
  const spooling = effects.getState();
  effects.update(2.0);
  const cruise = effects.getState();
  assert.ok(spooling.speedNormalized > 0 && spooling.speedNormalized < cruise.speedNormalized);
  assert.ok(cruise.speedNormalized > 0.99);
  assert.ok(cruise.blurOpacity > 0.3 && cruise.blurOpacity < 0.4);
  effects.update(31.4);
  assert.ok(effects.getState().speedNormalized > 0, 'props still spinning at touchdown approach');
  effects.update(32.5);
  const stopped = effects.getState();
  assert.equal(stopped.speedNormalized, 0);
  assert.equal(stopped.blurOpacity, 0);
  assert.ok(effects.blurDiscs.every((disc) => !disc.visible));
  effects.dispose();
  assert.equal(countNamePrefix(frame, 'VegaPropellerBlurDisc_'), 0);
});
