import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: [
      "export { createConfigurationStore } from './src/configurator/configurationStore';",
      "export { createConfigurationController } from './src/configurator/configurationController';",
      "export * from './src/configurator/calculator';",
      "export * from './src/configurator/validator';",
      "export * from './src/configurator/recommendations';",
      "export * from './src/configurator/configurationStatus';",
      "export * from './src/configurator/propulsionArchitecture';",
      "export * from './src/configurator/propellerCompatibility';",
      "export * from './src/configurator/motorCompatibility';",
      "export * from './src/ui/contextualCatalogue';",
      "export { frames } from './src/data/frames';",
      "export { motors } from './src/data/motors';",
      "export { propellers } from './src/data/propellers';",
      "export { electronics } from './src/data/electronics';",
      "export { escs } from './src/data/escs';",
      "export { batteries } from './src/data/batteries';",
    ].join('\n'),
    resolveDir: fileURLToPath(new URL('../', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const api = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

const required = api.electronics.filter((item) => item.required);
const emptyConfig = (mission = 'custom') => ({
  mission, electronics: [...required], payloadKg: 0,
});
const COAXIAL_IDS = api.VEGA_COAXIAL_MOTOR_IDS;
const STANDARD_VEGA_IDS = ['motor-m3508', 'motor-m4012', 'motor-m5010'];

function makeStore(confirm = () => true, config = emptyConfig()) {
  return api.createConfigurationStore(config, {
    missionSelected: true,
    confirm: (message, removed) => confirm(message, removed),
  });
}

function installStandardVega(store, rotorCount = 4) {
  assert.equal(store.setFrame('frame-aster-680').ok, true);
  assert.equal(store.setRotorCount(rotorCount).ok, true);
  assert.equal(store.setMotor('motor-m4012').ok, true);
  assert.equal(store.setPropeller('propeller-vega-v280').ok, true);
  assert.equal(store.setEsc('esc-v55').ok, true);
  assert.equal(store.setBattery('battery-b6-10000').ok, true);
}

test('coaxial motors are selectable directly in the VEGA Motors selector with no separate modification category', () => {
  const store = makeStore();
  assert.equal(store.setFrame('frame-aster-680').ok, true);
  assert.equal(store.setRotorCount(4).ok, true);
  assert.equal(typeof store.setPropulsionArchitecture, 'undefined',
    'no separate propulsion-architecture modification API');

  const baseConfig = {
    mission: 'custom', frame: store.getContext().frame, rotorCount: 4,
    electronics: required, payloadKg: 0,
  };
  const categories = api.buildWorkshopCatalogue(baseConfig, true);
  assert.equal(categories.some((category) => category.id === 'propulsionArchitecture'), false,
    'separate Coaxial / Dual Motor category removed');
  const motorCategory = categories.find((category) => category.id === 'motor');
  assert.deepEqual(motorCategory.options.map((option) => option.id), [
    ...STANDARD_VEGA_IDS, ...COAXIAL_IDS,
  ]);
  const standard4012 = motorCategory.options.find((option) => option.id === 'motor-m4012');
  assert.deepEqual(standard4012.specs.map((row) => row.label), [
    'KV', 'Mass', 'Voltage range', 'Average current', 'Maximum current',
    'Catalogue thrust rating', 'Performance data status',
  ]);
  const standard4012Specs = Object.fromEntries(standard4012.specs.map((row) => [row.label, row.value]));
  assert.equal(standard4012Specs.KV, '400 KV');
  assert.match(standard4012Specs['Average current'], /17 A \(catalogue rating\)/);
  assert.match(standard4012Specs['Catalogue thrust rating'], /3\.20 kgf \(catalogue rating\)/);
  assert.match(standard4012Specs['Performance data status'], /Catalogue rating/i);
  assert.equal(standard4012.quantity, '4');

  const coaxialOptions = motorCategory.options.filter((option) => option.id.startsWith('motor-vega-coaxial'));
  assert.equal(coaxialOptions.length, 1, 'only one reinforced coaxial motor option is exposed');
  const [coaxialOption] = coaxialOptions;
  assert.equal(coaxialOption.id, 'motor-vega-coaxial-reinforced');
  assert.equal(coaxialOption.name, 'VEGA Coaxial Reinforced (concept)');
  assert.equal(coaxialOption.quantity, '4', 'one motor block per arm for coaxial too');
  assert.equal(coaxialOption.state, 'available');
  assert.equal(coaxialOption.selectable, true);
  const labels = coaxialOption.specs.map((row) => row.label);
  for (const forbidden of ['Mass', 'Voltage range', 'Average current', 'Maximum current', 'Max thrust']) {
    assert.equal(labels.includes(forbidden), false,
      `${coaxialOption.id}: no fabricated ${forbidden} spec`);
  }
  const coaxialSpecs = Object.fromEntries(coaxialOption.specs.map((row) => [row.label, row.value]));
  assert.match(coaxialSpecs.Type, /Reinforced integrated coaxial motor.*dual counter-rotating propellers/i);
  assert.match(coaxialSpecs['Visual mounting'], /top.*bottom/i);
  assert.match(coaxialSpecs['Performance data'], /no validated KV, thrust, current, efficiency or mass/i);
  assert.match(coaxialSpecs.Calculations, /Unavailable/i);
  assert.equal(/\d+(?:\.\d+)?\s*(?:kg|kgf|A|V|W|%)\b/.test(
    coaxialOption.specs.map((row) => row.value).join(' '),
  ), false, 'no numeric performance claims in coaxial catalog specs');

  // Selecting a coaxial motor determines the coaxial arrangement automatically.
  const selectCoaxial = store.setMotor('motor-vega-coaxial-reinforced');
  assert.equal(selectCoaxial.ok, true);
  assert.equal(store.configuration.motor.id, 'motor-vega-coaxial-reinforced');
  assert.equal('propulsionArchitecture' in store.configuration, false,
    'no separate architecture field stored');
  assert.equal(store.configuration.propeller, undefined,
    'propellers must still be selected separately and are never auto-displayed');
  assert.equal(store.configuration.rotorCount, 4);
  assert.equal(api.getPropulsionArchitecture(store.configuration), 'coaxial');
  assert.equal(api.isCoaxialConcept(store.configuration), true);
  assert.equal(api.getArmCount(store.configuration), 4);
  assert.deepEqual(api.getPropulsionQuantities(store.configuration), {
    armCount: 4,
    motorBlockCount: 4,
    motorCount: 4,
    representedRotorCount: 8,
    propellerCount: 8,
  });
  assert.equal(api.getPropulsionConfigurationLabel(store.configuration),
    'Coaxial X8 concept — 4 arms / 4 motor blocks / 8 propellers');

  const coaxialConfig = {
    ...baseConfig, motor: store.getContext().motor,
  };
  const coaxialCategories = api.buildWorkshopCatalogue(coaxialConfig, true);
  assert.equal(coaxialCategories.some((category) => category.id === 'propulsionArchitecture'), false);
  const installedMotor = coaxialCategories.find((category) => category.id === 'motor');
  assert.equal(installedMotor.status, 'installed');
  assert.equal(installedMotor.installedId, 'motor-vega-coaxial-reinforced');
  assert.equal(installedMotor.options.find((option) => option.id === 'motor-m4012').selectable, true,
    'standard motor remains selectable alongside coaxial motors');

  const coaxialRotor = coaxialCategories.find((category) => category.id === 'rotorCount');
  const quadArms = coaxialRotor.options.find((option) => option.id === '4');
  assert.equal(quadArms.name, '4 arms — Coaxial X8 concept');
  assert.equal(quadArms.quantity, '4 arms / 4 motor blocks / 8 propellers (Coaxial X8 concept)');
  const rotorSpecs = Object.fromEntries(quadArms.specs.map((row) => [row.label, row.value]));
  assert.equal(rotorSpecs['Arm positions'], '4');
  assert.equal(rotorSpecs['Motor blocks'], '4 (1 coaxial motor module per arm)');
  assert.equal(rotorSpecs['Propeller quantity'], '8 (2 per arm)');
  assert.equal(rotorSpecs['Represented rotors'], '8');
  assert.match(rotorSpecs['Individual ESC quantity'], /Not specified/);

  const coaxialProps = coaxialCategories.find((category) => category.id === 'propeller');
  assert.deepEqual(coaxialProps.options.map((option) => option.id), [
    'propeller-vega-v240', 'propeller-vega-v280', 'propeller-vega-v300',
  ]);
  const coaxPropOption = coaxialProps.options.find((option) => option.id === 'propeller-vega-v300');
  assert.equal(coaxPropOption.quantity, '8 (2 per arm — coaxial concept)');
  assert.equal(coaxialProps.options.some((option) => option.installed), false,
    'no propeller is installed or displayed automatically before independent selection');
  assert.equal(coaxialProps.options.every((option) => option.state === 'available' && option.selectable), true);
  const coaxPropSpecs = Object.fromEntries(coaxPropOption.specs.map((row) => [row.label, row.value]));
  assert.match(coaxPropSpecs.Architecture, /Coaxial motor module dual-propeller pair per arm/i);
  assert.match(coaxPropSpecs['Pair layout'], /Bottom CCW \+ top CW/);
  assert.match(coaxPropSpecs.Calculations, /Unavailable/);

  const coaxialEsc = coaxialCategories.find((category) => category.id === 'esc');
  assert.equal(coaxialEsc.options.find((option) => option.id === 'esc-v40').quantity,
    'Not calculated (concept)');

  // Propeller selection remains separate and switches to 8 visual propellers.
  assert.equal(store.setPropeller('propeller-vega-v280').ok, true);
  assert.equal(store.getContext().propeller.id, 'propeller-vega-v280');

  // 6 arms remain independent from the coaxial motor type: 6 blocks / 12 props.
  assert.equal(store.setRotorCount(6).ok, true);
  assert.equal(store.configuration.rotorCount, 6);
  assert.equal(store.configuration.motor.id, 'motor-vega-coaxial-reinforced');
  assert.equal(api.getPropulsionQuantities(store.configuration).motorBlockCount, 6);
  assert.equal(api.getRepresentedRotorCount(store.configuration), 12);
  assert.equal(api.getCoaxialConceptLabel(6), 'Coaxial X12');
  assert.equal(api.getPropulsionConfigurationLabel(store.configuration),
    'Coaxial X12 concept — 6 arms / 6 motor blocks / 12 propellers');

  // Switching back to a standard motor restores standard arrangement but keeps
  // the independently selected propeller and arm count.
  assert.equal(store.setMotor('motor-m4012').ok, true);
  assert.equal(api.isCoaxialConcept(store.configuration), false);
  assert.equal(store.configuration.rotorCount, 6);
  assert.equal(store.configuration.propeller.id, 'propeller-vega-v280');
  assert.deepEqual(api.getPropulsionQuantities(store.configuration), {
    armCount: 6,
    motorBlockCount: 6,
    motorCount: 6,
    representedRotorCount: 6,
    propellerCount: 6,
  });
  const standardCategories = api.buildWorkshopCatalogue(store.configuration, true);
  assert.equal(standardCategories.find((category) => category.id === 'rotorCount')
    .options.find((option) => option.id === '6').name, '6 rotors');
  assert.equal(standardCategories.find((category) => category.id === 'propeller')
    .options.find((option) => option.id === 'propeller-vega-v280').quantity, '6');
});

test('coaxial motors stay VEGA-only and preserve standard calculations while marking coaxial estimates unavailable', () => {
  const asterStore = makeStore();
  assert.equal(asterStore.setFrame('frame-aster-450').ok, true);
  assert.equal(asterStore.setRotorCount(4).ok, true);
  const asterCategories = api.buildWorkshopCatalogue(asterStore.configuration, true);
  assert.equal(asterCategories.some((category) => category.id === 'propulsionArchitecture'), false);
  assert.deepEqual(asterCategories.find((category) => category.id === 'motor')
    .options.map((option) => option.id), ['motor-m2216', 'motor-m2814', 'motor-m3110']);
  for (const id of COAXIAL_IDS) {
    assert.equal(asterStore.setMotor(id).ok, false, `${id} rejected on Aster 450`);
  }
  assert.equal(api.supportedMotorIdsForFrame('frame-aster-680').includes(COAXIAL_IDS[0]), true);
  assert.equal(api.supportedMotorIdsForFrame('frame-aster-450').includes(COAXIAL_IDS[0]), false);

  const store = makeStore();
  installStandardVega(store, 4);
  const standardBase = { ...store.configuration, mission: 'agriculture' };
  const standardSummary = api.calculateBasicSummary(standardBase);
  assert.ok(Number.isFinite(standardSummary.totalMassKg) && standardSummary.totalMassKg > 0);
  assert.ok(standardSummary.totalThrustKg > 0);
  assert.ok(standardSummary.thrustToWeight > 0);
  assert.ok(standardSummary.averagePowerW > 0);
  assert.ok(standardSummary.estimatedFlightTimeMinutes > 0);
  assert.ok(standardSummary.averageCurrentA > 0);
  assert.ok(standardSummary.requiredVoltageMin > 0 && standardSummary.requiredVoltageMax > 0);
  assert.deepEqual(api.validateConfiguration(standardBase), []);
  assert.equal(api.getConfigurationStatus(standardBase).state, 'valid');

  const coaxialMotor = api.motors.find((item) => item.id === 'motor-vega-coaxial-reinforced');
  const coaxial = { ...standardBase, motor: coaxialMotor };
  assert.equal(api.isCoaxialConcept(coaxial), true);

  const coaxialSummary = api.calculateBasicSummary(coaxial);
  assert.equal(coaxialSummary.totalMassKg, undefined);
  assert.equal(coaxialSummary.totalThrustKg, undefined);
  assert.equal(coaxialSummary.thrustToWeight, undefined);
  assert.equal(coaxialSummary.averagePowerW, undefined);
  assert.equal(coaxialSummary.averageCurrentA, undefined);
  assert.equal(coaxialSummary.maximumCurrentA, undefined);
  assert.equal(coaxialSummary.requiredVoltageMin, undefined);
  assert.equal(coaxialSummary.requiredVoltageMax, undefined);
  assert.equal(coaxialSummary.estimatedFlightTimeMinutes, undefined);
  assert.equal(api.calculateTotalMass(coaxial), undefined);
  assert.equal(api.calculateTotalThrustKg(coaxial), undefined);
  assert.equal(api.calculateThrustToWeight(coaxial), undefined);
  assert.equal(api.calculateRequiredVoltageRange(coaxial), undefined);
  assert.equal(api.calculateEstimatedHoverPowerW(coaxial), undefined);
  assert.equal(api.calculateEstimatedFlightTimeMinutes(coaxial), undefined);
  const current = api.calculateCurrentAndPower(coaxial);
  assert.equal(current.motorAverageCurrent, undefined);
  assert.equal(current.motorMaxCurrent, undefined);
  assert.equal(current.electronicsPowerW, undefined);
  assert.equal(current.totalAverageCurrent, undefined);
  assert.equal(current.totalMaxCurrent, undefined);
  assert.equal(current.averagePowerW, undefined);
  assert.equal(api.calculateBasicSummary(standardBase).totalThrustKg,
    standardSummary.totalThrustKg,
    'standard motor calculations remain unchanged');

  const coaxialMessages = api.validateConfiguration(coaxial);
  assert.deepEqual(coaxialMessages.map(({ code, level }) => ({ code, level })), [
    { code: 'coaxial-concept-unavailable', level: 'warning' },
  ]);
  assert.match(coaxialMessages[0].message, /conceptual visual configuration/i);
  assert.match(coaxialMessages[0].message, /not calculated/i);
  assert.deepEqual(api.validateVoltageRequirements(coaxial), []);
  assert.deepEqual(api.validateCurrentRequirements(coaxial), []);
  assert.deepEqual(api.validateThrustToWeight(coaxial), []);
  const incompatibleCoaxial = {
    ...coaxial,
    battery: { ...coaxial.battery, voltage: 1 },
    esc: { ...coaxial.esc, continuousCurrent: 1 },
  };
  assert.deepEqual(api.validateConfiguration(incompatibleCoaxial).map((item) => item.code),
    ['coaxial-concept-unavailable'],
    'no fabricated coaxial electrical checks or doubled-thrust claims');
  const coaxialStatus = api.getConfigurationStatus(coaxial);
  assert.equal(coaxialStatus.state, 'warning');
  assert.ok(coaxialStatus.messages.some((item) => item.code === 'coaxial-concept-unavailable'));
  for (const mission of ['agriculture', 'delivery', 'professional']) {
    assert.deepEqual(api.getMissionRecommendations({ ...coaxial, mission }), []);
  }
});

test('motor selection syncs scene and frame changes clear coaxial motors without architecture state', () => {
  const config = emptyConfig();
  const sceneCalls = [];
  const scene = {
    setDroneFrame(rotor, frame) { sceneCalls.push(['frame', rotor, frame]); return Promise.resolve(); },
    setSelectedMotor(id) { sceneCalls.push(['motor', id]); return Promise.resolve(); },
    setSelectedPropeller(id) { sceneCalls.push(['propeller', id]); return Promise.resolve(); },
    setSelectedEsc(id) { sceneCalls.push(['esc', id]); return Promise.resolve(); },
    setSelectedBattery(id) { sceneCalls.push(['battery', id]); return Promise.resolve(); },
    setFrontPayload() { return Promise.resolve(); },
    setSelectedLiDAR() { return Promise.resolve(); },
    setSelectedThermalCamera() { return Promise.resolve(); },
  };
  const controller = api.createConfigurationController({
    configuration: config, scene, missionSelected: true, confirm: () => true,
  });
  assert.equal(typeof controller.setPropulsionArchitecture, 'undefined');
  assert.equal(controller.setFrame('frame-aster-680').ok, true);
  assert.equal(controller.setRotorCount(4).ok, true);
  assert.equal(controller.setMotor('motor-vega-coaxial-reinforced').ok, true);
  assert.deepEqual(sceneCalls.at(-1), ['motor', 'motor-vega-coaxial-reinforced']);
  assert.equal(api.getPropulsionArchitecture(config), 'coaxial');
  assert.equal(config.rotorCount, 4);
  assert.equal(controller.setPropeller('propeller-vega-v280').ok, true);
  assert.equal(controller.setMotor('motor-m4012').ok, true);
  assert.deepEqual(sceneCalls.at(-1), ['motor', 'motor-m4012']);
  assert.equal(api.getPropulsionArchitecture(config), 'standard');
  assert.equal(config.propeller.id, 'propeller-vega-v280');

  // Frame switch removes the VEGA coaxial motor and incompatible propeller.
  assert.equal(controller.setMotor('motor-vega-coaxial-reinforced').ok, true);
  const switchedFrame = controller.setFrame('frame-aster-450');
  assert.equal(switchedFrame.ok, true);
  assert.equal(config.motor, undefined);
  assert.equal(config.propeller, undefined);
  assert.ok(switchedFrame.removed.some((item) => item.field === 'motor'));
  assert.ok(switchedFrame.removed.some((item) => item.field === 'propeller'));
  assert.equal(api.getPropulsionArchitecture(config), 'standard');

  // Removing the coaxial motor clears propulsion dependents and restores
  // standard mode implicitly.
  assert.equal(controller.setFrame('frame-aster-680').ok, true);
  assert.equal(controller.setRotorCount(4).ok, true);
  assert.equal(controller.setMotor('motor-vega-coaxial-reinforced').ok, true);
  assert.equal(controller.setPropeller('propeller-vega-v240').ok, true);
  const removedMotor = controller.setMotor(undefined);
  assert.equal(removedMotor.ok, true);
  assert.equal(config.motor, undefined);
  assert.equal(config.propeller, undefined);
  assert.equal(api.getPropulsionArchitecture(config), 'standard');
  assert.ok(sceneCalls.some((call) => call[0] === 'motor' && call[1] === undefined));
});

test('removed three-blade VEGA catalogue entry is backed up outside active runtime assets', async () => {
  assert.equal(api.propellers.some((item) => item.id === 'propeller-vega-v280-tri'), false);
  assert.equal(api.isPropellerSupportedByFrame('frame-aster-680', 'propeller-vega-v280-tri'), false);
  await assert.rejects(access(new URL('../public/models/propellers/vega/v280_tri_cw.glb', import.meta.url)));
  await assert.rejects(access(new URL('../public/models/propellers/vega/v280_tri_ccw.glb', import.meta.url)));
  const backup = 'E:/Drone project/vega_medium/backups/removed_vega_three_blade_v280_tri';
  assert.equal(existsSync(`${backup}/v280_tri_cw.glb`), true, 'V280 Tri CW backup GLB preserved');
  assert.equal(existsSync(`${backup}/v280_tri_ccw.glb`), true, 'V280 Tri CCW backup GLB preserved');
  assert.equal(existsSync(`${backup}/vega_prop_v280_tri_cw.blend`), true, 'V280 Tri CW blend preserved');
  assert.equal(existsSync(`${backup}/vega_prop_v280_tri_ccw.blend`), true, 'V280 Tri CCW blend preserved');
});
