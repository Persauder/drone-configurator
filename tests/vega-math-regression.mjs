import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const modules = ['configurator/calculator', 'configurator/validator',
  'configurator/configurationStore', 'configurator/configurationStatus',
  'configurator/payloadMode', 'configurator/configuration', 'configurator/propellerCompatibility',
  'configurator/escCompatibility', 'configurator/batteryCompatibility', 'configurator/frameLayoutProfiles',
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
test('Quad standard configuration keeps unchanged baseline numerical results',()=>{
  const c = make({ms:false});
  const model = api.buildPayloadControlModel(c);
  assert.equal(model.frameLoadPercent.toFixed(1),'100.0');
  assert.equal(model.fillPercent,100);
  assert.equal(api.calculateTotalMass(c).toFixed(3),'11.553');
  const {status,summary,massAccounting} = api.getDisplayResults(c);
  assert.deepEqual(massAccounting.missing,[]);
  assert.ok(massAccounting.estimated.includes('Propeller'));
  assert.ok(summary.thrustToWeight > 1.55 && summary.thrustToWeight < 1.56);
  assert.equal(summary.estimatedFlightTimeMinutes,undefined);
  assert.deepEqual(status.messages.filter(m=>m.level==='error').map(m=>m.code).sort(),
    ['battery-voltage-too-high','esc-continuous-current-too-low'].sort());
  assert.ok(status.messages.some(m=>m.code==='thrust-reserve-moderate'));
  assert.equal(codes(c).includes('calculation-data-missing'),false);
});
test('Quad with reference-estimate Multispectral Camera adds mass and power once without missing-data suppression',()=>{
  const standard=make({ms:false});
  const multispectral=make({ms:true});
  const standardMass=api.calculateTotalMass(standard);
  const multispectralMass=api.calculateTotalMass(multispectral);
  assert.ok(Math.abs(multispectralMass-standardMass-0.050)<1e-9,
    'Multispectral Camera reference-estimate mass is counted exactly once');
  assert.equal(multispectralMass.toFixed(3),'11.603');
  const standardPower=api.calculateCurrentAndPower(standard);
  const multispectralPower=api.calculateCurrentAndPower(multispectral);
  assert.ok(Math.abs(standardPower.electronicsPowerW-11.3)<1e-9);
  assert.ok(Math.abs(multispectralPower.electronicsPowerW-13.016)<1e-9);
  assert.ok(Math.abs(multispectralPower.averagePowerW-standardPower.averagePowerW-1.716)<1e-9,
    'Multispectral average power is counted exactly once in total hover power');
  const {massAccounting,status}=api.getDisplayResults(multispectral);
  assert.deepEqual(massAccounting.missing,[]);
  assert.equal(codes(multispectral).includes('calculation-data-missing'),false);
  assert.ok(status.messages.some(m=>m.code==='thrust-reserve-moderate'));
});
test('Synthetic sensor with no power specification does not silently consume zero',()=>{
  const base=make({motor:'motor-m3508',battery:'battery-b6-10000',payload:0,ms:false});
  const camera=base.electronics.find(e=>e.id==='electronics-camera');
  const c={...base,electronics:[...base.electronics,{
    ...camera,id:'electronics-synthetic-no-power',name:'Synthetic No-Power Sensor',averagePowerW:undefined,
  }]};
  assert.equal(api.getConfigurationStatus(c).state,'warning');
  const power=api.calculateCurrentAndPower(c);
  for(const key of ['electronicsPowerW','electronicsCurrent','totalAverageCurrent','totalMaxCurrent','averagePowerW']) {
    assert.equal(power[key],undefined,key);
  }
  assert.ok(api.calculateBatteryEnergyWh(c)>0);
  assert.equal(api.getConfigurationStatus(base).state,'valid');
  assert.ok(api.getDisplayResults(base).summary.estimatedFlightTimeMinutes>0);
  assert.equal(api.validateConfiguration(base).some(m=>m.code==='calculation-data-missing'),false);
});
test('Known lower bound on motor current retains a definite battery error',()=>{
  const c=make({arms:6,esc:'esc-v70',battery:'battery-b6-10000',payload:0});
  assert.ok(codes(c).includes('battery-continuous-current-too-low'));
});
test('Coaxial overload is invalid, concept warning remains, no invented performance',()=>{
  for(const arms of [4,6]){
    const tank=arms===6?'tank-vega-15l':'tank-vega-5l';
    const capacity=arms===6?15:5;
    const c=make({arms,motor:coax,tank,payload:capacity,ms:false});
    assert.equal(api.getConfigurationStatus(c).state,'warning',
      'full tank at the recalibrated frame limit is a concept warning, not a frame overload');
    assert.ok(!codes(c).includes('frame-payload-exceeded'));
    assert.ok(codes(c).includes('coaxial-concept-unavailable'));
    const over={...c,payloadKg:capacity+0.1};
    assert.ok(codes(over).includes('tank-capacity-exceeded'));
    assert.ok(codes(over).includes('frame-payload-exceeded'));
    assert.equal(api.getConfigurationStatus(over).state,'invalid');
    assert.equal(api.getConfigurationStatus({...c,payloadKg:3}).state,'warning');
    assert.equal(api.calculateTotalMass(c),undefined);
    assert.equal(api.calculateEstimatedFlightTimeMinutes(c),undefined);
  }
});
test('Payload within frame rating can still exceed MTOW, invalid estimate hidden in both views',()=>{
  const c=make({payload:1.3,ms:false});
  assert.equal(api.buildPayloadControlModel(c).frameLoadPercent.toFixed(1),'26.0');
  assert.ok(!codes(c).includes('frame-payload-exceeded'));
  assert.ok(!codes(c).includes('frame-mtow-exceeded'));

  // 12S B12 pairing: M5010/V300/V70/B12 dry mass 8.563 kg leaves 3.437 kg of the 12 kg MTOW.
  const heavy=make({ms:false,motor:'motor-m5010',prop:'propeller-vega-v300',esc:'esc-v70',
    battery:'battery-b12-16000',payload:3.437});
  assert.equal(api.calculateTotalMass(heavy).toFixed(3),'12.000');
  assert.ok(!codes(heavy).includes('frame-mtow-exceeded'),'payload equality at MTOW accepted');
  assert.ok(!codes(heavy).includes('frame-payload-exceeded'));
  assert.equal(typeof api.getDisplayResults(heavy).summary.estimatedFlightTimeMinutes,'number');
  const over={...heavy,payloadKg:3.438};
  assert.ok(codes(over).includes('frame-mtow-exceeded'));
  assert.ok(!codes(over).includes('frame-payload-exceeded'),'overload is MTOW-only, inside the 5 kg frame payload rating');
  assert.equal(api.getDisplayResults(over).summary.estimatedFlightTimeMinutes,undefined);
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
    const validation=api.validateConfiguration(c);
    const {status,summary}=api.getDisplayResults(c);
    const expectedState=validation.some(m=>m.level==='error')?'invalid'
      :validation.some(m=>m.level==='warning')?'warning':'valid';
    assert.equal(status.state,expectedState);
    assert.ok(!validation.some(m=>m.code==='frame-payload-exceeded'),
      'full tank capacity never exceeds the recalibrated frame payload rating');
    if(expectedState==='invalid'){
      assert.equal(summary.estimatedFlightTimeMinutes,undefined);
    } else if(!c.motor.coaxial){
      assert.equal(typeof summary.estimatedFlightTimeMinutes,'number');
    }
    const empty={...c,payloadKg:0};
    if(!c.motor.coaxial){
      const fullMass=api.calculateTotalMass(c);
      const emptyMass=api.calculateTotalMass(empty);
      assert.ok(Math.abs(fullMass-emptyMass-tank.capacityL)<1e-8);
      const frameSpec=api.resolveFrameSpecificationForConfiguration(c);
      assert.ok(frameSpec);
      assert.equal(validation.some(m=>m.code==='frame-mtow-exceeded'),
        fullMass>frameSpec.maxTakeoffWeightKg+1e-9,
        'MTOW status follows the recalibrated hexa/quad limit');
      if(ms) assert.equal(validation.some(m=>m.code==='calculation-data-missing'),false);
    }
    if(ms){
      const standard=make({arms,motor,prop,esc,battery,tank:tank.id,ms:false,payload:0});
      const msPower=api.calculateCurrentAndPower(empty);
      const standardPower=api.calculateCurrentAndPower(standard);
      if(!c.motor.coaxial){
        assert.ok(Math.abs(api.calculateTotalMass(empty)-api.calculateTotalMass(standard)-0.050)<1e-8,
          'multispectral configurations include the 0.050 kg reference-estimate mass once');
        assert.ok(Math.abs(msPower.electronicsPowerW-standardPower.electronicsPowerW-1.716)<1e-8,
          'multispectral configurations include the 1.716 W reference-estimate power once');
      } else {
        assert.equal(api.calculateTotalMass(empty),undefined,
          'coaxial mass remains unavailable with multispectral camera selected');
        assert.equal(msPower.electronicsPowerW,undefined,
          'coaxial power remains unavailable with multispectral camera selected');
      }
    }
    count++;
  }
  assert.equal(count,864);
});
