import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const modules = ['configurator/calculator', 'configurator/validator',
  'configurator/configurationStore', 'configurator/configurationStatus',
  'configurator/payloadMode', 'configurator/configuration', 'configurator/propellerCompatibility',
  'configurator/escCompatibility', 'configurator/batteryCompatibility',
  'data/motors', 'data/agriculturalModules'];
const bundle = await build({
  stdin: { contents: modules.map(s => "export * from './src/" + s + "';").join('\n'),
    resolveDir: fileURLToPath(new URL('../', import.meta.url)) },
  bundle: true, format: 'esm', platform: 'node', write: false,
});
const api = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));

function make({arms=4, motor='motor-m5010', prop='propeller-vega-v300', esc='esc-v40',
  battery='battery-b8-12000', tank='tank-vega-5l', ms=true, payload=5}={}) {
  const c = structuredClone(api.configuration);
  const s = api.createConfigurationStore(c,{confirm:()=>true});
  for (const result of [s.selectMission('agriculture'), s.setFrame('frame-aster-680'),
    s.setRotorCount(arms), s.setMotor(motor), s.setPropeller(prop), s.setEsc(esc),
    s.setBattery(battery), s.setAgriculturalModule(tank),
    s.setElectronicsSelected('electronics-multispectral-camera',ms), s.setPayloadKg(payload)]) {
    assert.ok(result.ok,result.reason);
  }
  return c;
}
const codes = c => api.validateConfiguration(c).map(item=>item.code);
const coax = api.VEGA_COAXIAL_MOTOR_ID;
test('Quad: separate percentages and known subtotal with four independent errors',()=>{
  const c = make();
  const model = api.buildPayloadControlModel(c);
  assert.equal(model.frameLoadPercent.toFixed(1),'166.7');
  assert.equal(model.fillPercent,100);
  assert.equal(api.calculateTotalMass(c).toFixed(3),'11.253');
  const {status,summary,massAccounting} = api.getDisplayResults(c);
  assert.deepEqual(massAccounting.missing,['Multispectral Camera']);
  assert.ok(massAccounting.estimated.includes('Propeller'));
  assert.equal(summary.thrustToWeight,undefined);
  assert.equal(summary.estimatedFlightTimeMinutes,undefined);
  assert.deepEqual(status.messages.filter(m=>m.level==='error').map(m=>m.code).sort(),
    ['frame-payload-exceeded','frame-mtow-exceeded','battery-voltage-too-high','esc-continuous-current-too-low'].sort());
  assert.ok(codes(c).includes('calculation-data-missing'));
});
test('Standard sensor with no power specification does not silently consume zero',()=>{
  const c=make({motor:'motor-m3508',battery:'battery-b6-10000',payload:0});
  assert.equal(api.getConfigurationStatus(c).state,'warning');
  const power=api.calculateCurrentAndPower(c);
  for(const key of ['electronicsPowerW','electronicsCurrent','totalAverageCurrent','totalMaxCurrent','averagePowerW']) {
    assert.equal(power[key],undefined,key);
  }
  assert.ok(api.calculateBatteryEnergyWh(c)>0);
  const plain={...c,electronics:c.electronics.filter(e=>!e.specificationsUnavailable)};
  assert.equal(api.getConfigurationStatus(plain).state,'valid');
  assert.ok(api.getDisplayResults(plain).summary.estimatedFlightTimeMinutes>0);
});
test('Known lower bound on motor current retains a definite battery error',()=>{
  const c=make({arms:6,esc:'esc-v70',battery:'battery-b6-10000',payload:0});
  assert.ok(codes(c).includes('battery-continuous-current-too-low'));
});
test('Coaxial overload is invalid, concept warning remains, no invented performance',()=>{
  for(const arms of [4,6]){
    const c=make({arms,motor:coax});
    assert.equal(api.getConfigurationStatus(c).state,'invalid');
    assert.ok(codes(c).includes('frame-payload-exceeded'));
    assert.ok(codes(c).includes('coaxial-concept-unavailable'));
    assert.ok(codes({...c,payloadKg:5.1}).includes('tank-capacity-exceeded'));
    assert.equal(api.getConfigurationStatus({...c,payloadKg:3}).state,'warning');
    assert.equal(api.calculateTotalMass(c),undefined);
    assert.equal(api.calculateEstimatedFlightTimeMinutes(c),undefined);
  }
});
test('Payload within 3 kg can still exceed MTOW, invalid estimate hidden in both views',()=>{
  const c=make({payload:1.3,ms:false});
  assert.equal(api.buildPayloadControlModel(c).frameLoadPercent.toFixed(1),'43.3');
  assert.ok(codes(c).includes('frame-mtow-exceeded'));
  assert.ok(!codes(c).includes('frame-payload-exceeded'));
  assert.equal(api.getDisplayResults(c).summary.estimatedFlightTimeMinutes,undefined);
  assert.ok(!codes({...c,payloadKg:1.247}).includes('frame-mtow-exceeded'));
  assert.ok(codes({...c,payloadKg:1.248}).includes('frame-mtow-exceeded'));
});
test('Unknown empty mass blocks mass-dependent estimates, preserves the known subtotal',()=>{
  const c=make({ms:false,payload:0});
  c.agriculturalModule={...c.agriculturalModule,emptyMassKg:undefined};
  assert.ok(codes(c).includes('calculation-data-missing'));
  assert.ok(api.calculateTotalMass(c)>0);
  assert.equal(api.calculateEstimatedHoverPowerW(c),undefined);
  assert.equal(api.calculateThrustToWeight(c),undefined);
});
test('Full tanks across the supplied VEGA catalogue: no lost frame error or false valid status',()=>{
  let count=0;
  for(const arms of [4,6])
  for(const tank of api.agriculturalModules.filter(t=>t.compatibleRotorCounts.includes(arms)))
  for(const motor of [...api.VEGA_STANDARD_MOTOR_IDS,...api.VEGA_COAXIAL_MOTOR_IDS])
  for(const prop of api.VEGA_PROPELLER_IDS)
  for(const esc of api.VEGA_ESC_FAMILY_IDS)
  for(const battery of api.VEGA_BATTERY_FAMILY_IDS)
  for(const ms of [false,true]){
    const c=make({arms,motor,prop,esc,battery,tank:tank.id,ms,payload:tank.capacityL});
    const {status,summary}=api.getDisplayResults(c);
    assert.equal(status.state,'invalid');
    assert.ok(codes(c).includes('frame-payload-exceeded'));
    assert.equal(summary.estimatedFlightTimeMinutes,undefined);
    const empty={...c,payloadKg:0};
    if(ms) assert.notEqual(api.getConfigurationStatus(empty).state,'valid');
    if(!c.motor.coaxial){
      assert.ok(codes(c).includes('frame-mtow-exceeded'));
      assert.ok(Math.abs(api.calculateTotalMass(c)-api.calculateTotalMass(empty)-tank.capacityL)<1e-8);
    }
    count++;
  }
  assert.equal(count,864);
});
