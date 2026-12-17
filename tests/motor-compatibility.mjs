import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const bundle = await build({
  stdin: {
    contents: `export { frames } from './src/data/frames';
      export { motors } from './src/data/motors';
      export { propellers } from './src/data/propellers';
      export { escs } from './src/data/escs';
      export { batteries } from './src/data/batteries';
      export { electronics } from './src/data/electronics';
      export { FRAME_MOTOR_IDS, VEGA_COAXIAL_MOTOR_IDS, isCoaxialMotorId, supportedMotorIdsForFrame, isMotorSupportedByFrame, filterMotorsForFrame } from './src/configurator/motorCompatibility';
      export { validateConfiguration } from './src/configurator/validator';`,
    resolveDir: root,
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const {
  frames, motors, propellers, escs, batteries, electronics,
  FRAME_MOTOR_IDS, VEGA_COAXIAL_MOTOR_IDS, isCoaxialMotorId,
  supportedMotorIdsForFrame, isMotorSupportedByFrame, filterMotorsForFrame,
  validateConfiguration,
} = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

const byId = (items, id) => items.find((item) => item.id === id);

test('actual frame IDs and frame-class motor allocation', () => {
  assert.deepEqual(frames.map((frame) => frame.id), [
    'frame-aster-450', 'frame-aster-680', 'frame-aster-960',
  ]);
  assert.deepEqual(FRAME_MOTOR_IDS['frame-aster-450'], [
    'motor-m2216', 'motor-m2814', 'motor-m3110',
  ]);
  assert.deepEqual(FRAME_MOTOR_IDS['frame-aster-680'], [
    'motor-m3508', 'motor-m4012', 'motor-m5010',
    'motor-vega-coaxial-reinforced',
  ]);
  assert.deepEqual(FRAME_MOTOR_IDS['frame-aster-960'], [
    'motor-m5010', 'motor-m6215',
  ]);
});

test('the global motor catalog is not reduced by frame filtering', () => {
  assert.deepEqual(motors.map((motor) => motor.id), [
    'motor-m2216', 'motor-m2814', 'motor-m3110', 'motor-m3508',
    'motor-m4012', 'motor-m5010', 'motor-m6215',
    'motor-vega-coaxial-reinforced',
  ]);
  const before = motors.map((motor) => motor.id);
  filterMotorsForFrame('frame-aster-450', motors);
  assert.deepEqual(motors.map((motor) => motor.id), before);
});

test('Aster 450 exposes exactly the small-frame motors', () => {
  assert.deepEqual(
    filterMotorsForFrame('frame-aster-450', motors).map((motor) => motor.id),
    ['motor-m2216', 'motor-m2814', 'motor-m3110'],
  );
  for (const id of ['motor-m2216', 'motor-m2814', 'motor-m3110']) {
    assert.equal(isMotorSupportedByFrame('frame-aster-450', id), true, id);
  }
  for (const id of [
    'motor-m3508', 'motor-m4012', 'motor-m5010', 'motor-m6215',
    ...VEGA_COAXIAL_MOTOR_IDS,
  ]) {
    assert.equal(isMotorSupportedByFrame('frame-aster-450', id), false, id);
  }
});

test('VEGA exposes standard and one directly selectable reinforced coaxial motor; Large frame stays reserved', () => {
  const vegaIds = ['motor-m3508', 'motor-m4012', 'motor-m5010'];
  assert.deepEqual(VEGA_COAXIAL_MOTOR_IDS, ['motor-vega-coaxial-reinforced']);
  assert.deepEqual(
    filterMotorsForFrame('frame-aster-680', motors).map((motor) => motor.id),
    [...vegaIds, ...VEGA_COAXIAL_MOTOR_IDS],
  );
  const vegaMotors = filterMotorsForFrame('frame-aster-680', motors);
  assert.deepEqual(
    vegaMotors.slice(0, 3).map((motor) => motor.name),
    ['M3508 580KV', 'M4012 400KV', 'M5010 320KV'],
  );
  const coaxial = vegaMotors[3];
  assert.equal(coaxial.id, 'motor-vega-coaxial-reinforced');
  assert.equal(coaxial.name, 'VEGA Coaxial Reinforced (concept)');
  assert.equal(coaxial.coaxial, true);
  assert.equal(coaxial.conceptual, true);
  assert.equal(coaxial.baseMotorId, 'motor-m5010');
  assert.equal(isCoaxialMotorId(coaxial.id), true);
  for (const field of ['weightKg', 'minVoltage', 'maxVoltage', 'averageCurrent', 'maxCurrent', 'maxThrustKg']) {
    assert.equal(coaxial[field], undefined,
      `${coaxial.id}: no invented ${field} specification`);
  }
  for (const removed of [
    'motor-vega-coaxial-m3508', 'motor-vega-coaxial-m4012', 'motor-vega-coaxial-m5010',
  ]) {
    assert.equal(isCoaxialMotorId(removed), false, `${removed} removed`);
    assert.equal(byId(motors, removed), undefined, `${removed} absent from catalog`);
  }
  assert.equal(isCoaxialMotorId('motor-m4012'), false);
  assert.equal(isCoaxialMotorId(undefined), false);
  assert.deepEqual(
    filterMotorsForFrame('frame-aster-960', motors).map((motor) => motor.id),
    ['motor-m5010', 'motor-m6215'],
  );
  for (const id of ['motor-m2216', 'motor-m2814', 'motor-m3110', 'motor-m6215']) {
    assert.equal(isMotorSupportedByFrame('frame-aster-680', id), false, id);
  }
  for (const id of ['motor-m3508', 'motor-m4012', ...VEGA_COAXIAL_MOTOR_IDS]) {
    assert.equal(isMotorSupportedByFrame('frame-aster-960', id), false, id);
  }
});

test('no frame keeps the full catalog; unknown frames expose no motors', () => {
  assert.equal(supportedMotorIdsForFrame(undefined), undefined);
  assert.equal(filterMotorsForFrame(undefined, motors).length, motors.length);
  assert.deepEqual(supportedMotorIdsForFrame('frame-unknown'), []);
  assert.equal(isMotorSupportedByFrame('frame-unknown', 'motor-m2216'), false);
});

test('technical validation remains active despite UI filtering', () => {
  const base = {
    mission: 'custom',
    frame: byId(frames, 'frame-aster-450'),
    rotorCount: 4,
    motor: byId(motors, 'motor-m2216'),
    propeller: byId(propellers, 'propeller-p9045'),
    esc: byId(escs, 'esc-v40'),
    battery: byId(batteries, 'battery-b6-10000'),
    electronics: electronics.filter((component) => component.required),
    payloadKg: 0,
  };
  const voltageMessages = validateConfiguration(base);
  assert.ok(voltageMessages.some((message) => message.code === 'battery-voltage-too-high'),
    'allowed motor plus incompatible battery still produces a voltage error');

  const oversizedPropeller = {
    ...base,
    battery: byId(batteries, 'battery-b4-4000'),
    propeller: byId(propellers, 'propeller-p1555'),
  };
  const propellerMessages = validateConfiguration(oversizedPropeller);
  assert.ok(propellerMessages.some((message) => message.code === 'frame-propeller-diameter-exceeded'),
    'frame/propeller physical limits are still validated');
});
