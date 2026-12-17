import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: "export * from './src/three/thermalField'; export * as THREE from 'three';",
    resolveDir: fileURLToPath(new URL('../', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const {
  thermalRegionForMesh, thermalHeatForVertex, attachThermalField,
  ensureThermalSceneAttributes, thermalBaseForObject, THREE,
} = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`
);

test('thermal regions distinguish skin, clothing, hair, eyes and shoes', () => {
  assert.equal(thermalRegionForMesh('Sam | anatomical body', ['Sam | anatomical body.body']), 'body');
  assert.equal(thermalRegionForMesh('male_casualsuit02', ['Sam | original top']), 'clothing');
  assert.equal(thermalRegionForMesh('short01', ['Sam | anatomical body.short01']), 'hair');
  assert.equal(thermalRegionForMesh('Hairline | fine scalp roots', []), 'hair');
  assert.equal(thermalRegionForMesh('shoes01', []), 'shoes');
  assert.equal(thermalRegionForMesh('low-poly', ['Sam | anatomical body.low-poly']), 'eyes');
  assert.equal(thermalRegionForMesh('teeth_base', []), 'teeth');
  assert.equal(thermalRegionForMesh('eyebrow001', []), 'brow');
  assert.equal(thermalRegionForMesh('Original skinned ankle lining l', []), 'lining');
});

test('thermal heat is smooth, bounded and warmer on skin than clothing/hair/shoes', () => {
  const point = (x, y, z = 0) => new THREE.Vector3(x, y, z);
  const head = thermalHeatForVertex('body', point(0, 1.6));
  const torso = thermalHeatForVertex('body', point(0, 1.15));
  const hand = thermalHeatForVertex('body', point(0.28, 0.94));
  const collar = thermalHeatForVertex('clothing', point(0, 1.42));
  const trouser = thermalHeatForVertex('clothing', point(0, 0.3));
  const hair = thermalHeatForVertex('hair', point(0, 1.65));
  const shoe = thermalHeatForVertex('shoes', point(0, 0.05));
  const eye = thermalHeatForVertex('eyes', point(0, 1.6));

  for (const value of [head, torso, hand, collar, trouser, hair, shoe, eye]) {
    assert.ok(Number.isFinite(value) && value >= 0 && value <= 1, String(value));
  }
  assert.ok(head > torso, 'head is warmer than the covered torso');
  assert.ok(hand > torso, 'exposed hand is warmer than the torso');
  assert.ok(collar > trouser, 'collar is warmer than trouser legs');
  assert.ok(head > collar && collar > hair && hair > shoe,
    `heat ordering skin ${head.toFixed(3)} > collar ${collar.toFixed(3)} > hair ${hair.toFixed(3)} > shoe ${shoe.toFixed(3)}`);
  assert.ok(eye > 0.9, 'eyes remain a hot region');
});

test('attachThermalField adds per-vertex attributes and fallback meshes get constants', () => {
  const group = new THREE.Group();
  const bodyGeometry = new THREE.BoxGeometry(0.2, 1.78, 0.2);
  const body = new THREE.Mesh(bodyGeometry, new THREE.MeshStandardMaterial());
  body.name = 'Sam | anatomical body';
  group.add(body);
  attachThermalField(group);
  const heat = bodyGeometry.getAttribute('thermalHeat');
  assert.ok(heat && heat.count === bodyGeometry.getAttribute('position').count);
  assert.ok(body.userData.thermalVertexHeat === true);

  const floorGeometry = new THREE.PlaneGeometry(2, 2);
  const floor = new THREE.Mesh(floorGeometry, new THREE.MeshStandardMaterial());
  floor.name = 'Civilian_Ground';
  group.add(floor);
  ensureThermalSceneAttributes(group);
  const floorHeat = floorGeometry.getAttribute('thermalHeat');
  assert.ok(floorHeat && floorHeat.count === floorGeometry.getAttribute('position').count);
  assert.ok(floorHeat.getX(0) < 0.2, 'ground is a cool thermal region');
  assert.equal(thermalBaseForObject(floor), 0.075);
});
