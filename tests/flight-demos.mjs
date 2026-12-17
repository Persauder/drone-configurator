import assert from 'node:assert/strict';
import test from 'node:test';
import { access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const bundle = await build({
  stdin: {
    contents: "export * from './src/three/flightDemos'; export { Scene, PerspectiveCamera, Vector3 } from 'three'; export * from './src/data/electronics';",
    resolveDir: root,
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const {
  LIDAR_CATALOG_ID, THERMAL_CAMERA_CATALOG_ID, FlightDemoController,
  Scene, PerspectiveCamera, Vector3, electronics,
} = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

test('flight demo IDs use the existing optional electronics entries', () => {
  assert.equal(LIDAR_CATALOG_ID, 'electronics-lidar');
  assert.equal(THERMAL_CAMERA_CATALOG_ID, 'electronics-thermal-camera');
  assert.ok(electronics.some((component) => component.id === LIDAR_CATALOG_ID && !component.required));
  assert.ok(electronics.some((component) => component.id === THERMAL_CAMERA_CATALOG_ID && !component.required));
  assert.equal(electronics.filter((component) => component.name.toLowerCase().includes('lidar')).length, 1);
  assert.equal(electronics.filter((component) => component.name.toLowerCase().includes('thermal')).length, 1);
});

test('permanent LiDAR and thermal hardware assets are not shipped', async () => {
  await assert.rejects(access(new URL('../public/models/electronics/lidar/small_lidar.glb', import.meta.url)));
  await assert.rejects(access(new URL('../public/models/electronics/thermal-camera/small_thermal_camera.glb', import.meta.url)));
});

test('flight demo controller exposes the shared flight demo contract', () => {
  const scene = new Scene();
  const camera = new PerspectiveCamera(45, 1.3, 0.1, 100);
  const controls = {
    target: new Vector3(),
    enabled: true,
    minDistance: 0.1,
    maxDistance: 14,
    update: () => undefined,
  };
  const states = [];
  const controller = new FlightDemoController(scene, -0.51, (state) => states.push(state));
  for (const method of ['startGimbalFlightDemo', 'startThermalFlightDemo', 'startLiDARFlightDemo',
    'startLiDARObstacleCourseDemo', 'cancelFlightDemo', 'pauseFlightDemo', 'resumeFlightDemo',
    'seekFlightDemo', 'update']) {
    assert.equal(typeof controller[method], 'function', method);
  }
  assert.equal(controller.isFlightDemoActive, false);
  assert.equal(controller.state.active, false);
  assert.equal(controller.state.phase, 'idle');
  assert.equal(controller.lidarTelemetry, undefined);
  assert.equal(scene.getObjectByName('FlightDemoRoot'), undefined);
  controller.cancelFlightDemo();
  assert.equal(states.length, 0);
  assert.equal(camera.fov, 45);
  assert.equal(controls.enabled, true);
});
