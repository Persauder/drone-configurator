import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const assetUrl = new URL('../public/models/demos/thermal/human.glb', import.meta.url);
const licenseUrl = new URL('../public/models/demos/thermal/LICENSE.txt', import.meta.url);
const docUrl = new URL('../THIRD_PARTY_ASSETS.md', import.meta.url);

function parseGlb(bytes) {
  assert.equal(bytes.readUInt32LE(0), 0x46546c67);
  const length = bytes.readUInt32LE(12);
  return JSON.parse(bytes.subarray(20, 20 + length).toString('utf8'));
}

test('approved Sam GLB keeps the 56-bone rig, 6 s idle, eyes and fingers', async () => {
  const bytes = await readFile(assetUrl);
  const glb = parseGlb(bytes);
  const names = new Set(glb.nodes.map((node) => node.name));
  for (const required of ['Sam character', 'Sam | anatomical body.rig', 'Sam | anatomical body',
    'male_casualsuit02', 'low-poly', 'shoes01', 'short01', 'Hairline | fine scalp roots',
    'Original skinned ankle lining l', 'teeth_base']) {
    assert.ok(names.has(required), required);
  }
  assert.ok(!names.has('Phone'), 'phone accessory removed');
  assert.ok(!names.has('Icosphere'), 'illustrative sphere removed');

  assert.equal(glb.skins.length, 1);
  assert.equal(glb.skins[0].joints.length, 56);
  assert.equal(glb.animations.length, 1);
  assert.equal(glb.animations[0].name, 'Idle_Standing');
  const duration = Math.max(...glb.animations[0].samplers
    .map((sampler) => glb.accessors[sampler.input].max?.[0] ?? 0));
  assert.ok(Math.abs(duration - 6) < 1e-4, `${duration} s idle`);

  let triangles = 0;
  for (const mesh of glb.meshes) {
    for (const primitive of mesh.primitives) {
      triangles += (glb.accessors[primitive.indices]?.count ?? 0) / 3;
    }
  }
  assert.ok(triangles >= 60_000 && triangles <= 80_000, `${triangles} triangles`);
  assert.ok(bytes.length > 3_000_000 && bytes.length < 6_000_000, `${bytes.length} byte GLB`);
  assert.ok(glb.images.length <= 12);
  assert.ok(glb.images.every((image) => image.mimeType === 'image/webp'));

  const materials = new Set(glb.materials.map((material) => material.name));
  for (const required of ['Sam | anatomical body.body', 'Sam | original top',
    'Sam | original bottom', 'Sam | anatomical body.shoes01', 'Sam | anatomical body.short01',
    'Sam | anatomical body.low-poly']) {
    assert.ok(materials.has(required), required);
  }

  const license = await readFile(licenseUrl, 'utf8');
  const doc = await readFile(docUrl, 'utf8');
  for (const text of [license, doc]) {
    assert.match(text, /CC0 1\.0/);
    assert.match(text, /Innerscene/);
    assert.match(text, /MakeHuman/);
    assert.match(text, /Sam/);
    assert.match(text, /innerscene\.com/);
  }
  assert.match(doc, /af81b3300e133df7acc932cf37c43335d8441137ad13adda27ed71d450d4af56/);
});
