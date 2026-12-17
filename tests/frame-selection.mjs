import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: [
      "export * from './src/configurator/frameSelection';",
      "export * from './src/three/frameModels';",
      "export * from './src/data/frames';",
    ].join('\n'),
    resolveDir: fileURLToPath(new URL('../', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const { resolveRotorCount, resolveFrameModel, frames } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`
);
const aster450 = frames.find((frame) => frame.id === 'frame-aster-450');
const vega = frames.find((frame) => frame.id === 'frame-aster-680');
const aster960 = frames.find((frame) => frame.id === 'frame-aster-960');

test('Aster 450 auto-resolves its only allowed layout and rejects incompatible inputs', () => {
  assert.deepEqual(aster450.allowedRotorCounts, [4]);
  for (const requested of [undefined, 4, 6, 8, 0, NaN, Infinity]) {
    assert.equal(resolveRotorCount(aster450, requested), 4);
  }
  assert.equal(resolveRotorCount(undefined, 4), undefined);
});

test('VEGA is one modular Medium entry with exactly Quad and Hexa layouts', () => {
  assert.equal(vega.name, 'VEGA');
  assert.deepEqual(vega.allowedRotorCounts, [4, 6]);
  assert.equal(frames.filter((frame) => frame.name === 'VEGA').length, 1);
  assert.equal(frames.some((frame) => frame.name === 'Aster 680'), false);
  assert.equal(resolveRotorCount(vega, undefined), undefined);
  assert.equal(resolveRotorCount(vega, 4), 4);
  assert.equal(resolveRotorCount(vega, 6), 6);
  for (const invalid of [8, 0, 3, -4, NaN, Infinity]) {
    assert.equal(resolveRotorCount(vega, invalid), undefined);
  }
});

test('frame switches resolve compatibility from allowedRotorCounts, including future single-layout frames', () => {
  assert.equal(resolveRotorCount(vega, 8), undefined);
  assert.equal(resolveRotorCount(vega, 6), 6);
  assert.equal(resolveRotorCount(aster960, 8), 8);
  assert.equal(resolveRotorCount(aster960, undefined), undefined);
  assert.equal(resolveRotorCount({ ...aster450, allowedRotorCounts: [6] }, 4), 6);
  assert.equal(resolveRotorCount({ ...aster450, allowedRotorCounts: [8] }, undefined), 8);
});

test('frame identity and layout independently resolve base and layout assets', () => {
  const base = '/models/frames/aster-450/aster_450_base.glb';
  const quad = '/models/frames/aster-450/aster_450_quad.glb';
  assert.equal(resolveFrameModel(aster450.id, undefined).path, base);
  assert.equal(resolveFrameModel(aster450.id, 4).path, quad);
  for (const invalid of [6, 8, NaN]) {
    const selection = resolveFrameModel(aster450.id, invalid);
    assert.equal(selection.path, base);
    assert.equal(selection.rotorCount, undefined);
  }
  assert.equal(resolveFrameModel(aster450.id, 4).anchors.length, 10);
  for (const anchor of ['SmallQuad_BatteryMount', 'SmallQuad_FlightControllerMount',
    'SmallQuad_GNSSMount', 'SmallQuad_RCReceiverMount', 'SmallQuad_AntennaMount']) {
    assert.ok(resolveFrameModel(aster450.id, 4).anchors.includes(anchor));
  }
  assert.equal(resolveFrameModel(aster960.id, 8).path, '/models/octo_frame.glb');
  assert.equal(resolveFrameModel(aster960.id, 4).path, '/models/quad_frame.glb');
  assert.equal(resolveFrameModel(undefined, 6).path, '/models/hexa_frame.glb');
});

test('VEGA previews core, loads Quad/Hexa for 4/6 rotors, and never maps to generic placeholders', () => {
  const vegaCore = '/models/frames/vega/vega_core.glb';
  const vegaQuad = '/models/frames/vega/vega_quad.glb';
  const vegaHexa = '/models/frames/vega/vega_hexa.glb';
  const preview = resolveFrameModel(vega.id, undefined);
  assert.equal(preview.path, vegaCore);
  assert.equal(preview.rotorCount, undefined);

  const quad = resolveFrameModel(vega.id, 4);
  assert.equal(quad.path, vegaQuad);
  assert.equal(quad.rotorCount, 4);

  const hexa = resolveFrameModel(vega.id, 6);
  assert.equal(hexa.path, vegaHexa);
  assert.equal(hexa.rotorCount, 6);

  for (const invalid of [8, 0, 3, -4, NaN, Infinity]) {
    const selection = resolveFrameModel(vega.id, invalid);
    assert.equal(selection.path, vegaCore);
    assert.equal(selection.rotorCount, undefined);
  }
  for (const [frameId, rotorCount] of [[vega.id, undefined], [vega.id, 4], [vega.id, 6], [vega.id, 8]]) {
    const { path } = resolveFrameModel(frameId, rotorCount);
    assert.equal(path.startsWith('/models/frames/vega/'), true);
    assert.equal(/quad_frame|hexa_frame|octo_frame/.test(path), false);
    if (rotorCount === 4) assert.equal(path, vegaQuad);
    if (rotorCount === 6) assert.equal(path, vegaHexa);
    if (rotorCount === undefined || rotorCount === 8) assert.equal(path, vegaCore);
  }
});
