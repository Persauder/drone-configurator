import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: "export * from './src/three/demos/opticalAnchor'; export * as THREE from 'three';",
    resolveDir: fileURLToPath(new URL('../', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const { resolveOpticalAnchor, previewModeForDemo, THREE } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputs?.[0]?.text ?? bundle.outputFiles[0].text).toString('base64')}`
);

function lens(parentName, lensName) {
  const group = new THREE.Group();
  group.name = parentName;
  const lensObject = new THREE.Object3D();
  lensObject.name = lensName;
  group.add(lensObject);
  return { group, lensObject };
}

test('demo types map to the shared RGB/thermal/gimbal preview modes', () => {
  assert.equal(previewModeForDemo('gimbal'), 'gimbal');
  assert.equal(previewModeForDemo('thermal'), 'thermal');
  assert.equal(previewModeForDemo('camera'), 'rgb');
  assert.equal(previewModeForDemo('lidar'), undefined);
  assert.equal(previewModeForDemo('lidar-course'), undefined);
});

test('optical anchor resolves the actual camera or gimbal lens', () => {
  const frame = new THREE.Group();
  const mount = new THREE.Object3D();
  mount.name = 'SmallQuad_CameraMount';
  frame.add(mount);
  const camera = lens('SmallQuad_Camera', 'SmallCamera_LensGlass');
  const gimbal = lens('SmallQuad_GimbalCamera', 'SmallGimbalCamera_LensGlass');

  assert.equal(resolveOpticalAnchor(frame, camera.group, gimbal.group, 'gimbal'), gimbal.lensObject);
  assert.equal(resolveOpticalAnchor(frame, camera.group, gimbal.group, 'rgb'), camera.lensObject);
  assert.equal(resolveOpticalAnchor(frame, camera.group, gimbal.group, 'thermal'), gimbal.lensObject);
  assert.equal(resolveOpticalAnchor(frame, camera.group, undefined, 'thermal'), camera.lensObject);
  assert.equal(resolveOpticalAnchor(frame, undefined, undefined, 'thermal'), mount);
  assert.equal(resolveOpticalAnchor(frame, undefined, undefined, 'rgb'), mount);
});

test('optical anchor resolves the VEGA integrated front RGB camera lens anchor without altering Aster', () => {
  const frame = new THREE.Group();
  frame.name = 'Vega_Root';
  const mount = new THREE.Group();
  mount.name = 'VegaFrontCameraMount';
  const camera = new THREE.Group();
  camera.name = 'VegaFrontCamera';
  const visual = lens('VegaRGB_Camera', 'VegaRGB_Camera_LensGlass');
  const lensAnchor = new THREE.Object3D();
  lensAnchor.name = 'VegaRGB_Camera_LensAnchor';
  lensAnchor.position.set(0, 0, 0.036);
  visual.group.add(lensAnchor);
  camera.add(visual.group);
  mount.add(camera);
  frame.add(mount);

  assert.equal(
    resolveOpticalAnchor(frame, camera, undefined, 'rgb'),
    lensAnchor,
    'VEGA RGB preview uses VegaRGB_Camera_LensAnchor, not the generic camera group',
  );
  assert.equal(resolveOpticalAnchor(frame, undefined, undefined, 'rgb'), lensAnchor,
    'VEGA lens anchor resolves through the shared chassis hierarchy');
  assert.equal(resolveOpticalAnchor(frame, camera, undefined, 'thermal'), lensAnchor);

  const asterCamera = lens('SmallQuad_Camera', 'SmallCamera_LensGlass');
  const asterGimbal = lens('SmallQuad_GimbalCamera', 'SmallGimbalCamera_LensGlass');
  assert.equal(resolveOpticalAnchor(frame, asterCamera.group, asterGimbal.group, 'rgb'),
    asterCamera.lensObject, 'Aster-style mounted camera lens still wins when present');
});
