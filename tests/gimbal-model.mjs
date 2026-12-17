import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const bundle = await build({
  stdin: {
    contents: "export * from './src/three/gimbalModels'; export * from './src/data/electronics';",
    resolveDir: root,
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const {
  GIMBAL_CATALOG_ID, GIMBAL_MODEL_PATH, GIMBAL_ONLY_MODEL_PATH,
  GIMBAL_MOTION_PATH, GIMBAL_CAMERA_MOTION_PATH, electronics,
} = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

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
      if (primitive.indices !== undefined) triangles += glb.accessors[primitive.indices].count / 3;
    }
  }
  return { min, max, dimensions: [0, 1, 2].map((axis) => max[axis] - min[axis]), triangles };
}

test('gimbal keeps the existing optional catalog ID and new standalone paths', () => {
  assert.equal(GIMBAL_CATALOG_ID, 'electronics-gimbal');
  const gimbal = electronics.find((component) => component.id === GIMBAL_CATALOG_ID);
  assert.ok(gimbal);
  assert.equal(gimbal.required, false);
  assert.equal(GIMBAL_MODEL_PATH, '/models/electronics/gimbal/small_gimbal_camera.glb');
  assert.equal(GIMBAL_ONLY_MODEL_PATH, '/models/electronics/gimbal/small_gimbal.glb');
  assert.equal(GIMBAL_MOTION_PATH, '/models/animations/aster-450/aster450_gimbal_assembly.glb');
  assert.equal(GIMBAL_CAMERA_MOTION_PATH, '/models/animations/aster-450/aster450_gimbal_camera_assembly.glb');
});

test('combined gimbal GLB exposes yaw, pitch, mount and camera anchors', async () => {
  const glb = parseGlb(await readFile(new URL('../public/models/electronics/gimbal/small_gimbal_camera.glb', import.meta.url)));
  const names = new Set(glb.nodes.map((node) => node.name));
  for (const name of ['SmallQuad_Gimbal', 'SmallQuad_GimbalMount', 'SmallQuad_GimbalYaw',
    'SmallGimbal_OuterFrame', 'SmallGimbal_InnerCradle', 'SmallGimbal_PitchAxis',
    'SmallGimbal_LeftFlange', 'SmallGimbal_RightFlange',
    'SmallQuad_GimbalCamera', 'SmallGimbal_CameraMount',
    'SmallGimbalCamera_Body', 'SmallGimbalCamera_LensHousing', 'SmallGimbalCamera_LensGlass']) {
    assert.ok(names.has(name), name);
  }
  assert.equal(glb.animations?.length ?? 0, 0);
  assert.ok(!names.has('SmallQuad_Arm_01'), 'gimbal must not contain frame geometry');
  assert.ok(!names.has('SmallQuad_Camera'), 'gimbal asset must not contain the direct camera group');
  const bounds = meshBounds(glb);
  assert.ok(Math.abs(bounds.dimensions[0] - 0.0388) < 0.002);
  assert.ok(Math.abs(bounds.dimensions[1] - 0.0235) < 0.002);
  assert.ok(Math.abs(bounds.dimensions[2] - 0.02265) < 0.002);
  assert.ok(bounds.triangles > 2500 && bounds.triangles < 8000);
  assert.ok(bounds.max[2] > 0.012 && bounds.min[2] < -0.008,
    'gimbal camera lens extends forward on glTF +Z');
});

test('gimbal-only GLB omits camera meshes while keeping the camera anchor', async () => {
  const glb = parseGlb(await readFile(new URL('../public/models/electronics/gimbal/small_gimbal.glb', import.meta.url)));
  const names = new Set(glb.nodes.map((node) => node.name));
  assert.ok(names.has('SmallQuad_Gimbal'));
  assert.ok(names.has('SmallQuad_GimbalCamera'));
  assert.ok(names.has('SmallGimbal_OuterFrame'));
  assert.ok(!names.has('SmallGimbalCamera_Body'));
  assert.ok(!names.has('SmallGimbalCamera_LensGlass'));
  assert.equal(glb.animations?.length ?? 0, 0);
});

test('gimbal and gimbal-camera motion clips are standalone and ordered', async () => {
  const gimbalGlb = parseGlb(await readFile(new URL('../public/models/animations/aster-450/aster450_gimbal_assembly.glb', import.meta.url)));
  assert.deepEqual((gimbalGlb.animations ?? []).map((clip) => clip.name), ['SmallQuad_Gimbal']);
  const gimbalTime = gimbalGlb.accessors[gimbalGlb.animations[0].samplers[0].input];
  const gimbalDuration = gimbalTime.max[0] - gimbalTime.min[0];
  assert.ok(gimbalDuration > 0.6 && gimbalDuration < 1.4);
  assert.ok(gimbalGlb.nodes.some((node) => node.name === 'SmallGimbal_OuterFrame'));

  const cameraGlb = parseGlb(await readFile(new URL('../public/models/animations/aster-450/aster450_gimbal_camera_assembly.glb', import.meta.url)));
  assert.deepEqual((cameraGlb.animations ?? []).map((clip) => clip.name), ['SmallQuad_GimbalCamera']);
  const cameraTime = cameraGlb.accessors[cameraGlb.animations[0].samplers[0].input];
  const cameraDuration = cameraTime.max[0] - cameraTime.min[0];
  assert.ok(cameraDuration > 0.4 && cameraDuration < 1.2);
  assert.ok(cameraGlb.nodes.some((node) => node.name === 'SmallQuad_GimbalCamera'));
  assert.ok(!cameraGlb.nodes.some((node) => node.name === 'SmallQuad_Arm_01'));
});
