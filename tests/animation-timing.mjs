import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: "export * from './src/three/animationTimings';",
    resolveDir: fileURLToPath(new URL('../', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const api = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

test('normal selection timings are centralized in the target ranges', () => {
  const timing = api.SELECTION_TIMING;
  assert.equal(timing.frame.speed, 4.8);
  assert.equal(timing.motor.speed, 2.0);
  assert.equal(timing.motor.stagger, 0.08);
  assert.equal(timing.propeller.speed, 2.2);
  assert.equal(timing.propeller.stagger, 0.06);
  assert.equal(timing.esc.speed, 1.9);
  assert.equal(timing.battery.speed, 2.6);
  assert.equal(timing.camera.speed, 2.2);
  assert.equal(timing.gimbal.speed, 2.0);
  assert.equal(timing.gimbalCamera.speed, 2.0);

  for (const key of ['frame', 'motor', 'propeller', 'esc', 'battery', 'camera',
    'gimbal', 'gimbalCamera']) {
    assert.ok(timing[key].speed >= 1, `${key}: speed must compress, not slow`);
  }
  for (const key of ['motor', 'propeller']) {
    assert.ok(timing[key].stagger >= 0.05 && timing[key].stagger <= 0.1,
      `${key}: 50-100 ms stagger`);
  }
});

test('guard and required-electronics timings are compact but staggered', () => {
  assert.ok(api.PROP_GUARD_TIMING.duration > 0 && api.PROP_GUARD_TIMING.duration <= 0.2);
  assert.ok(api.PROP_GUARD_TIMING.stagger >= 0.03 && api.PROP_GUARD_TIMING.stagger <= 0.1);
  assert.ok(Math.abs(api.PROP_GUARD_TIMING.total - 0.25) < 1e-9);
  assert.ok(api.BATTERY_EXIT_DURATION > 0 && api.BATTERY_EXIT_DURATION <= 0.3);
  for (const [id, duration] of Object.entries(api.ELECTRONICS_TIMING)) {
    assert.ok(duration >= 0.25 && duration <= 0.5, `${id}: ${duration}`);
  }
});
