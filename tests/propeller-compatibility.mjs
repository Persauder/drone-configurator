import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: "export * from './src/configurator/propellerCompatibility'; export * from './src/data/propellers';",
    resolveDir: fileURLToPath(new URL('../', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const api = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
const byId = (id) => api.propellers.find((item) => item.id === id);

const VEGA_IDS = [
  'propeller-vega-v240',
  'propeller-vega-v280',
  'propeller-vega-v300',
];
const ASTER_PLAIN_OR_GUARDED = [
  'propeller-p9045', 'propeller-p9045-guarded',
  'propeller-p8038-3', 'propeller-p8038-3-guarded',
  'propeller-p9045-3', 'propeller-p9045-3-guarded',
];

test('Aster 450 exposes paired plain and guarded small propellers', () => {
  assert.deepEqual(api.supportedPropellerIdsForFrame('frame-aster-450'), [
    'propeller-p9045',
    'propeller-p9045-guarded',
    'propeller-p8038-3',
    'propeller-p8038-3-guarded',
    'propeller-p9045-3',
    'propeller-p9045-3-guarded',
  ]);
  for (const id of ['propeller-p1045', 'propeller-p1240', 'propeller-p1555',
    'propeller-p1860', 'propeller-p2480', ...VEGA_IDS]) {
    assert.equal(api.isPropellerSupportedByFrame('frame-aster-450', id), false, id);
  }
  for (const id of ASTER_PLAIN_OR_GUARDED) {
    assert.equal(api.isPropellerSupportedByFrame('frame-aster-450', id), true, id);
  }
});

test('VEGA exposes only its dedicated three-model two-blade propeller family', () => {
  assert.deepEqual(api.supportedPropellerIdsForFrame('frame-aster-680'), VEGA_IDS);
  for (const id of VEGA_IDS) {
    assert.equal(api.isPropellerSupportedByFrame('frame-aster-680', id), true, id);
    assert.equal(api.isPropellerSupportedByFrame('frame-aster-450', id), false, id);
  }
  for (const id of [
    'propeller-p9045', 'propeller-p9045-guarded',
    'propeller-p8038-3', 'propeller-p8038-3-guarded',
    'propeller-p9045-3', 'propeller-p9045-3-guarded',
    'propeller-p1045', 'propeller-p1240', 'propeller-p1555',
    'propeller-p1860', 'propeller-p2480',
  ]) {
    assert.equal(api.isPropellerSupportedByFrame('frame-aster-680', id), false,
      `${id} is Aster/legacy-only and must not leak into VEGA`);
  }
  assert.equal(api.supportedPropellerIdsForFrame('frame-aster-680').length, 3);
  assert.equal(api.filterPropellersForFrame('frame-aster-680', api.propellers).length, 3);
  assert.equal(
    api.filterPropellersForFrame('frame-aster-680', api.propellers).some((item) => item.guardId),
    false, 'VEGA has no guarded propeller variants',
  );
  assert.equal(api.filterPropellersForFrame('frame-aster-680', api.propellers)
    .some((item) => item.bladeCount !== 2), false, 'VEGA keeps only two-blade standard props');
  assert.equal(byId('propeller-vega-v280-tri'), undefined,
    'removed three-blade VEGA option is absent from the active catalogue');
});

test('no-frame context and guarded exclusion remain compatible', () => {
  assert.equal(api.supportedPropellerIdsForFrame(undefined), undefined);
  assert.equal(api.isPropellerSupportedByFrame(undefined, 'propeller-p2480'), true);
  assert.equal(api.isPropellerSupportedByFrame(undefined, 'propeller-vega-v300'), true);
  for (const id of ['propeller-p9045-guarded', 'propeller-p8038-3-guarded',
    'propeller-p9045-3-guarded']) {
    assert.equal(api.isGuardedPropellerId(id), true, id);
    assert.equal(api.isPropellerSupportedByFrame(undefined, id), false, id);
    assert.equal(api.isPropellerSupportedByFrame('frame-aster-680', id), false, id);
    assert.equal(api.isPropellerSupportedByFrame('frame-aster-450', id), true, id);
  }
  const noFrame = api.filterPropellersForFrame(undefined, api.propellers);
  assert.equal(noFrame.length, 11, '8 Aster plain + 3 VEGA plain');
  assert.equal(noFrame.some((item) => item.guardId), false);
  assert.equal(api.filterPropellersForFrame('frame-aster-450', api.propellers).length, 6);
});

test('rotor-count-specific propeller availability is explicit', () => {
  assert.deepEqual(api.supportedPropellerIdsForFrame('frame-aster-680', 4), VEGA_IDS);
  assert.deepEqual(api.supportedPropellerIdsForFrame('frame-aster-680', 6), VEGA_IDS);
  assert.deepEqual(api.supportedPropellerIdsForFrame('frame-aster-680', 8), []);
  for (const id of VEGA_IDS) {
    assert.equal(api.isPropellerSupportedByFrame('frame-aster-680', id, 4), true, id);
    assert.equal(api.isPropellerSupportedByFrame('frame-aster-680', id, 6), true, id);
    assert.equal(api.isPropellerSupportedByFrame('frame-aster-680', id, 8), false, id);
  }
  assert.deepEqual(api.supportedPropellerIdsForFrame('frame-aster-450', 4), ASTER_PLAIN_OR_GUARDED);
  assert.deepEqual(api.supportedPropellerIdsForFrame('frame-aster-450', 6), []);
  assert.deepEqual(api.PROPELLER_ROTOR_COUNTS['propeller-vega-v300'], [4, 6]);
});

test('catalog blade counts, conceptual metadata and guarded data remain explicit', () => {
  assert.equal(byId('propeller-p9045').bladeCount, 2);
  assert.equal(byId('propeller-p1045').bladeCount, 2);
  assert.equal(byId('propeller-p8038-3').bladeCount, 3);
  assert.equal(byId('propeller-p9045-3').bladeCount, 3);
  assert.equal(byId('propeller-p8038-3').weightKg, 0.030);
  assert.equal(byId('propeller-p9045-3').weightKg, 0.036);
  assert.equal(byId('propeller-p8038-3').diameterInch, 8);
  assert.equal(byId('propeller-p9045-3').diameterInch, 9);
  assert.equal(byId('propeller-p9045-guarded').guardId, 'propguard-compact-9in');
  assert.equal(byId('propeller-p8038-3-guarded').guardId, 'propguard-compact-8in');
  assert.equal(byId('propeller-p9045-3-guarded').guardId, 'propguard-compact-9in');
  assert.equal(byId('propeller-p9045').guardId, undefined);

  assert.equal(byId('propeller-vega-v240').diameterInch, 24);
  assert.equal(byId('propeller-vega-v240').bladeCount, 2);
  assert.equal(byId('propeller-vega-v280').diameterInch, 28);
  assert.equal(byId('propeller-vega-v280').bladeCount, 2);
  assert.equal(byId('propeller-vega-v300').diameterInch, 30);
  assert.equal(byId('propeller-vega-v300').bladeCount, 2);
  assert.equal(byId('propeller-vega-v240').name, 'V240 24" Two-Blade');
  assert.equal(byId('propeller-vega-v280').name, 'V280 28" Two-Blade');
  assert.equal(byId('propeller-vega-v300').name, 'V300 30" Two-Blade');
  assert.equal(byId('propeller-vega-v280-tri'), undefined);
  for (const id of VEGA_IDS) {
    const propeller = byId(id);
    assert.equal(propeller.estimated, true, `${id} flags estimates explicitly`);
    assert.equal(propeller.guardId, undefined, `${id} has no VEGA guards`);
    assert.equal(Number.isFinite(propeller.weightKg) && propeller.weightKg > 0, true);
    assert.equal(Number.isFinite(propeller.pitchInch) && propeller.pitchInch > 0, true);
  }

  const filtered = api.filterPropellersForFrame('frame-aster-450', api.propellers);
  assert.deepEqual(filtered.map((item) => item.id), [
    'propeller-p9045', 'propeller-p9045-guarded',
    'propeller-p8038-3', 'propeller-p8038-3-guarded',
    'propeller-p9045-3', 'propeller-p9045-3-guarded',
  ]);
  assert.equal(api.propellers.length, 14, 'global Aster catalog is preserved and VEGA adds three entries');
});
