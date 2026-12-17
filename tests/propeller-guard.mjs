import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: [
      'configurator/calculator', 'configurator/validator', 'configurator/propellerCompatibility',
      'data/frames', 'data/motors', 'data/propellers', 'data/escs', 'data/batteries',
      'data/electronics', 'data/propellerGuards', 'three/propellerModels', 'three/propGuardModels',
    ].map((path) => `export * from './src/${path}';`).join('\n'),
    resolveDir: fileURLToPath(new URL('../', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const api = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

const byId = (items, id) => items.find((item) => item.id === id);
const plain9045 = byId(api.propellers, 'propeller-p9045');
const guarded9045 = byId(api.propellers, 'propeller-p9045-guarded');
const guarded8038 = byId(api.propellers, 'propeller-p8038-3-guarded');
const guarded9045_3 = byId(api.propellers, 'propeller-p9045-3-guarded');
const guard9 = byId(api.propellerGuards, 'propguard-compact-9in');
const guard8 = byId(api.propellerGuards, 'propguard-compact-8in');
const base = {
  mission: 'custom',
  frame: byId(api.frames, 'frame-aster-450'),
  rotorCount: 4,
  motor: byId(api.motors, 'motor-m2216'),
  propeller: plain9045,
  esc: byId(api.escs, 'esc-v25'),
  battery: byId(api.batteries, 'battery-b4-4000'),
  electronics: api.electronics.filter((item) => item.required),
  payloadKg: 0,
};

test('guarded propeller variants are complete catalog entries with compact guards', () => {
  assert.equal(api.propellers.length, 14);
  assert.equal(guarded9045.guardId, 'propguard-compact-9in');
  assert.equal(guarded8038.guardId, 'propguard-compact-8in');
  assert.equal(guarded9045_3.guardId, 'propguard-compact-9in');
  assert.equal(guarded9045.name, '9" Two-Blade P9045 + Guards');
  assert.equal(guarded8038.name, '8" Three-Blade Performance + Guards');
  assert.equal(guarded9045_3.name, '9" Three-Blade High Thrust + Guards');
  for (const [guarded, plain] of [
    [guarded9045, plain9045],
    [guarded8038, byId(api.propellers, 'propeller-p8038-3')],
    [guarded9045_3, byId(api.propellers, 'propeller-p9045-3')],
  ]) {
    assert.equal(guarded.weightKg, plain.weightKg, 'blade mass is unchanged');
    assert.equal(guarded.diameterInch, plain.diameterInch);
    assert.equal(guarded.bladeCount, plain.bladeCount);
  }
  assert.equal(api.propellerGuards.length, 2);
  assert.deepEqual(
    { id: guard9.id, inner: guard9.innerDiameterMm, outer: guard9.outerDiameterMm, weight: guard9.weightKg },
    { id: 'propguard-compact-9in', inner: 237, outer: 243, weight: 0.01969 },
  );
  assert.deepEqual(
    { id: guard8.id, inner: guard8.innerDiameterMm, outer: guard8.outerDiameterMm, weight: guard8.weightKg },
    { id: 'propguard-compact-8in', inner: 211, outer: 217, weight: 0.01754 },
  );
});

test('Aster 450 exposes paired plain and guarded small propellers only', () => {
  assert.deepEqual(api.supportedPropellerIdsForFrame('frame-aster-450'), [
    'propeller-p9045',
    'propeller-p9045-guarded',
    'propeller-p8038-3',
    'propeller-p8038-3-guarded',
    'propeller-p9045-3',
    'propeller-p9045-3-guarded',
  ]);
  for (const id of ['propeller-p9045-guarded', 'propeller-p8038-3-guarded',
    'propeller-p9045-3-guarded']) {
    assert.equal(api.isGuardedPropellerId(id), true, id);
    assert.equal(api.isPropellerSupportedByFrame('frame-aster-450', id), true, id);
    assert.equal(api.isPropellerSupportedByFrame('frame-aster-680', id), false, id);
    assert.equal(api.isPropellerSupportedByFrame(undefined, id), false, id);
  }
  for (const id of ['propeller-p9045', 'propeller-p8038-3', 'propeller-p9045-3']) {
    assert.equal(api.isGuardedPropellerId(id), false, id);
    assert.equal(api.isPropellerSupportedByFrame('frame-aster-450', id), true, id);
    assert.equal(api.isPropellerSupportedByFrame('frame-aster-680', id), false, id);
    assert.equal(api.isPropellerSupportedByFrame(undefined, id), true, id);
  }
  assert.equal(api.isPropellerSupportedByFrame('frame-aster-450', 'propeller-p1045'), false);
  const otherFrame = api.filterPropellersForFrame('frame-aster-680', api.propellers);
  assert.equal(otherFrame.some((item) => item.guardId), false,
    'guarded variants never leak to an unsupported frame');
  assert.deepEqual(otherFrame.map((item) => item.id), [
    'propeller-vega-v240',
    'propeller-vega-v280',
    'propeller-vega-v300',
  ], 'VEGA exposes only its dedicated unguarded propeller family');
  const noFrame = api.filterPropellersForFrame(undefined, api.propellers);
  assert.equal(noFrame.some((item) => item.guardId), false);
  assert.equal(noFrame.length, 11);
});

test('guard mass is added once for a guarded propeller and is zero for plain', () => {
  const plainMass = api.calculateTotalMass(base);
  const guardedMass = api.calculateTotalMass({ ...base, propeller: guarded9045 });
  assert.ok(Math.abs(guardedMass - plainMass - 4 * guard9.weightKg) < 1e-12,
    '9-inch guarded variant adds 4 x the compact guard mass');
  assert.ok(Math.abs(guardedMass - plainMass - 0.07876) < 1e-9);
  const plain8038Mass = api.calculateTotalMass({
    ...base, propeller: byId(api.propellers, 'propeller-p8038-3'),
  });
  const eightMass = api.calculateTotalMass({ ...base, propeller: guarded8038 });
  assert.ok(Math.abs(eightMass - plain8038Mass - 4 * guard8.weightKg) < 1e-12,
    '8-inch guarded variant adds its own guard mass');
  assert.ok(Math.abs(eightMass - plain8038Mass - 0.07016) < 1e-9);

  const legacyFlagIgnored = api.calculateTotalMass({ ...base, propellerGuard: guard9 });
  assert.equal(legacyFlagIgnored, plainMass, 'a legacy separate guard flag cannot double-count');

  const noRotorsPlain = api.calculateTotalMass({ ...base, rotorCount: undefined });
  const noRotorsGuarded = api.calculateTotalMass({
    ...base, rotorCount: undefined, propeller: guarded9045,
  });
  assert.equal(noRotorsGuarded, noRotorsPlain, 'without rotors no guard mass is fabricated');
});

test('guarded variants flow through thrust-to-weight and flight time', () => {
  const plain = { ...base };
  const guarded = { ...base, propeller: guarded9045_3 };
  const plainRatio = api.calculateThrustToWeight(plain);
  const guardedRatio = api.calculateThrustToWeight(guarded);
  assert.ok(plainRatio !== undefined && guardedRatio !== undefined);
  assert.ok(guardedRatio < plainRatio, 'guards reduce T/W through added mass only');
  const expected = api.calculateTotalThrustKg(plain) / api.calculateTotalMass(guarded);
  assert.ok(Math.abs(guardedRatio - expected) < 1e-12, 'motor thrust itself is unchanged');

  const plainTime = api.calculateBasicSummary(plain).estimatedFlightTimeMinutes;
  const guardedTime = api.calculateBasicSummary(guarded).estimatedFlightTimeMinutes;
  assert.ok(Number.isFinite(plainTime) && Number.isFinite(guardedTime));
  assert.ok(guardedTime < plainTime, 'flight time responds through the existing mass model');
});

test('validator accepts Aster guarded variants and rejects unsupported frames or guards', () => {
  assert.deepEqual(api.validateGuardedPropeller(base), []);
  assert.deepEqual(api.validateConfiguration(base), []);
  for (const propeller of [guarded9045, guarded8038, guarded9045_3]) {
    assert.deepEqual(api.validateGuardedPropeller({ ...base, propeller }), []);
    assert.equal(api.validateConfiguration({ ...base, propeller })
      .some((item) => item.code.startsWith('prop-guard-')), false);
  }

  const wrongFrame = api.validateGuardedPropeller({
    ...base, frame: byId(api.frames, 'frame-aster-680'), propeller: guarded9045,
  });
  assert.deepEqual(wrongFrame.map(({ code, level }) => ({ code, level })),
    [{ code: 'prop-guard-frame-incompatible', level: 'error' }]);
  assert.deepEqual(api.validateGuardedPropeller({
    ...base, frame: undefined, propeller: guarded9045,
  }).map(({ code }) => code), ['prop-guard-frame-incompatible']);

  const unknownGuard = api.validateGuardedPropeller({
    ...base, propeller: { ...plain9045, guardId: 'missing-guard' },
  });
  assert.deepEqual(unknownGuard.map(({ code }) => code), ['prop-guard-model-invalid']);

  const tooLarge = api.validateGuardedPropeller({
    ...base, propeller: { ...byId(api.propellers, 'propeller-p1240'), guardId: guard9.id },
  });
  assert.deepEqual(tooLarge.map(({ code }) => code), ['prop-guard-propeller-incompatible']);
});

test('guarded and plain IDs resolve to the same approved blade pair', () => {
  assert.deepEqual(api.resolvePropellerModel('propeller-p9045-guarded'),
    api.resolvePropellerModel('propeller-p9045'));
  assert.deepEqual(api.resolvePropellerModel('propeller-p8038-3-guarded'),
    api.resolvePropellerModel('propeller-p8038-3'));
  assert.deepEqual(api.resolvePropellerModel('propeller-p9045-3-guarded'),
    api.resolvePropellerModel('propeller-p9045-3'));
  assert.equal(api.resolvePropellerModel('unknown'), undefined);

  assert.deepEqual(api.resolvePropellerGuardModel('propguard-compact-9in'), {
    id: 'propguard-compact-9in',
    path: '/models/prop-guards/small/compact_prop_guard_9in.glb',
    sourceRoot: 'SmallQuad_PropGuard_Compact_9in',
  });
  assert.deepEqual(api.resolvePropellerGuardModel('propguard-compact-8in'), {
    id: 'propguard-compact-8in',
    path: '/models/prop-guards/small/compact_prop_guard_8in.glb',
    sourceRoot: 'SmallQuad_PropGuard_Compact_8in',
  });
  assert.equal(api.resolvePropellerGuardModel('propguard-circular-9in'), undefined);
});

test('compact web GLBs keep the approved topology at their new diameters', () => {
  for (const [file, diameter, root] of [
    ['compact_prop_guard_9in.glb', 0.243, 'SmallQuad_PropGuard_Compact_9in'],
    ['compact_prop_guard_8in.glb', 0.217, 'SmallQuad_PropGuard_Compact_8in'],
  ]) {
    const path = fileURLToPath(new URL(
      `../public/models/prop-guards/small/${file}`, import.meta.url,
    ));
    const buffer = readFileSync(path);
    assert.equal(buffer.toString('utf8', 0, 4), 'glTF');
    const jsonLength = buffer.readUInt32LE(12);
    const gltf = JSON.parse(buffer.subarray(20, 20 + jsonLength).toString('utf8'));
    const nodeNames = new Set(gltf.nodes.map((node) => node.name));
    for (const name of [root, 'PropGuard_Ring', 'PropGuard_Strut_A',
      'PropGuard_Strut_B', 'PropGuard_Strut_C', 'PropGuard_Strut_D', 'PropGuard_Mount']) {
      assert.ok(nodeNames.has(name), `${file} contains ${name}`);
    }
    let triangles = 0;
    for (const mesh of gltf.meshes) {
      for (const primitive of mesh.primitives) {
        triangles += gltf.accessors[primitive.indices].count / 3;
      }
    }
    assert.equal(triangles, 3296, `${file} keeps the approved topology density`);
    const ring = gltf.meshes.find((mesh) => mesh.name === 'PropGuard_Ring_Mesh');
    const extent = gltf.accessors[ring.primitives[0].attributes.POSITION];
    assert.ok(Math.abs((extent.max[0] - extent.min[0]) - diameter) < 1e-6,
      `${file} outer diameter ${diameter} m`);
    assert.ok(Math.abs((extent.max[1] - extent.min[1]) - 0.004) < 5e-4,
      `${file} thin 4 mm ring section`);
  }
});
