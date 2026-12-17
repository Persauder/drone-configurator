import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const bundle = await build({
  stdin: {
    contents: "export * from './src/three/cameraModels'; export * from './src/data/electronics';",
    resolveDir: root,
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const { CAMERA_CATALOG_ID, CAMERA_MODEL_PATH, CAMERA_MOTION_PATH, electronics } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`
);

function parseGlb(bytes) {
  assert.equal(bytes.readUInt32LE(0), 0x46546c67);
  const length = bytes.readUInt32LE(12);
  return JSON.parse(bytes.subarray(20, 20 + length).toString('utf8'));
}

function meshBounds(glb) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  let triangles = 0;
  for (const mesh of glb.meshes ?? []) {
    for (const primitive of mesh.primitives) {
      const accessor = glb.accessors[primitive.attributes.POSITION];
      for (let axis = 0; axis < 3; axis++) {
        min[axis] = Math.min(min[axis], accessor.min[axis]);
        max[axis] = Math.max(max[axis], accessor.max[axis]);
      }
      if (primitive.indices !== undefined) {
        triangles += glb.accessors[primitive.indices].count / 3;
      }
    }
  }
  return { min, max, dimensions: [0, 1, 2].map((axis) => max[axis] - min[axis]), triangles };
}

test('optional RGB camera keeps the existing catalog ID and standalone asset paths', () => {
  assert.equal(CAMERA_CATALOG_ID, 'electronics-camera');
  const camera = electronics.find((component) => component.id === CAMERA_CATALOG_ID);
  assert.ok(camera);
  assert.equal(camera.name, 'Camera');
  assert.equal(camera.required, false);
  assert.equal(CAMERA_MODEL_PATH, '/models/electronics/camera/small_rgb_camera.glb');
  assert.equal(CAMERA_MOTION_PATH, '/models/animations/aster-450/aster450_camera_assembly.glb');
});

test('RGB camera GLB is one rounded pod with a dominant lens and side pivots', async () => {
  const glb = parseGlb(await readFile(new URL('../public/models/electronics/camera/small_rgb_camera.glb', import.meta.url)));
  const names = new Set(glb.nodes.map((node) => node.name));
  for (const name of ['SmallCamera_Assembly', 'SmallCamera_Body', 'SmallCamera_LensHousing',
    'SmallCamera_LensGlass', 'SmallCamera_LeftPivot', 'SmallCamera_RightPivot',
    'SmallCamera_RearCap', 'SmallCamera_Mount', 'SmallCamera_GimbalMount']) {
    assert.ok(names.has(name), name);
  }
  assert.equal(glb.animations?.length ?? 0, 0);
  assert.ok(!names.has('SmallQuad_Arm_01'), 'camera must not contain frame geometry');
  const bounds = meshBounds(glb);
  assert.ok(Math.abs(bounds.dimensions[0] - 0.0388) < 0.002);
  assert.ok(Math.abs(bounds.dimensions[1] - 0.0242) < 0.002);
  assert.ok(Math.abs(bounds.dimensions[2] - 0.02405) < 0.002);
  assert.ok(bounds.triangles > 1500 && bounds.triangles < 6000);
  assert.ok(bounds.max[2] > bounds.max[1], 'lens is forward of the main body on glTF +Z');
  assert.ok(bounds.max[0] > 0.018 && bounds.min[0] < -0.018, 'side pivots extend into both brackets');
});

test('camera installation motion is a standalone 32-frame clip on SmallQuad_Camera', async () => {
  const glb = parseGlb(await readFile(new URL('../public/models/animations/aster-450/aster450_camera_assembly.glb', import.meta.url)));
  assert.deepEqual((glb.animations ?? []).map((clip) => clip.name), ['SmallQuad_Camera']);
  const names = new Set(glb.nodes.map((node) => node.name));
  assert.ok(names.has('SmallQuad_Camera'));
  assert.ok(names.has('SmallCamera_Assembly'));
  assert.ok(!names.has('SmallQuad_Arm_01'), 'motion asset must contain only the camera');
  const clip = glb.animations[0];
  const timeAccessor = glb.accessors[glb.animations[0].samplers[0].input];
  assert.ok(Math.abs(timeAccessor.min[0] - (1 / 30)) < 0.002);
  assert.ok(Math.abs(timeAccessor.max[0] - (32 / 30)) < 0.002);
  assert.equal(clip.channels.length, 2);
});
