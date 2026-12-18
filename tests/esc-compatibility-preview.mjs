import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const bundle = await build({
  stdin: {
    contents: [
      'configurator/escCompatibility',
      'configurator/calculator',
      'configurator/validator',
      'configurator/configurationStatus',
      'configurator/configurationStore',
      'configurator/massBreakdown',
      'configurator/propulsionArchitecture',
      'data/frames',
      'data/motors',
      'data/propellers',
      'data/escs',
      'data/batteries',
      'data/electronics',
      'data/agriculturalModules',
      'ui/contextualCatalogue',
    ].map((module) => `export * from './src/${module}';`).join('\n'),
    resolveDir: root,
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
});
const api = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`
);

const byId = (items, id) => items.find((item) => item.id === id);
const frame = (id) => byId(api.frames, id);
const motor = (id) => byId(api.motors, id);
const propeller = (id) => byId(api.propellers, id);
const esc = (id) => byId(api.escs, id);
const battery = (id) => byId(api.batteries, id);
const required = api.electronics.filter((item) => item.required);
const compactTank = byId(api.agriculturalModules, 'tank-vega-5l');

function config({
  frameId = 'frame-aster-450',
  rotorCount = 4,
  motorId,
  propellerId,
  escId,
  batteryId,
  payloadKg = 0,
  agriculturalModule,
  electronics = [...required],
} = {}) {
  return {
    mission: 'custom',
    frame: frameId ? frame(frameId) : undefined,
    rotorCount,
    motor: motorId ? motor(motorId) : undefined,
    propeller: propellerId ? propeller(propellerId) : undefined,
    esc: escId ? esc(escId) : undefined,
    battery: batteryId ? battery(batteryId) : undefined,
    electronics: [...electronics],
    ...(agriculturalModule ? { agriculturalModule } : {}),
    payloadKg,
  };
}

function electricalValidatorCodes(configuration) {
  return [...api.validateVoltageRequirements(configuration), ...api.validateCurrentRequirements(configuration)]
    .filter((message) => message.level === 'error')
    .map((message) => message.code)
    .sort();
}

test('every Aster 450 ESC candidate resolves with preserved 4-in-1 topology, quantity and mass', () => {
  const base = config({ motorId: 'motor-m2216', batteryId: 'battery-b4-4000' });
  const expected = {
    'esc-v25': { quantity: 1, mass: 0.025, continuous: 25, peak: 35 },
    'esc-v35': { quantity: 1, mass: 0.030, continuous: 35, peak: 45 },
    'esc-v45': { quantity: 1, mass: 0.038, continuous: 45, peak: 60 },
  };
  for (const id of ['esc-v25', 'esc-v35', 'esc-v45']) {
    const candidate = esc(id);
    const evaluation = api.evaluateEscCompatibility(base, candidate);
    assert.equal(evaluation.escId, id);
    assert.equal(evaluation.escName, candidate.name);
    assert.equal(evaluation.state, 'compatible', id);
    assert.equal(evaluation.compatibilityState, 'compatible');
    assert.equal(evaluation.compatible, true);
    assert.equal(evaluation.label, 'Compatible');
    assert.equal(evaluation.icon, api.ESC_COMPATIBILITY_STATE_ICONS.compatible);
    assert.equal(evaluation.topology, '4in1');
    assert.equal(evaluation.quantity, expected[id].quantity);
    assert.equal(evaluation.calculatorQuantity, api.calculateEscQuantity(candidate, 4));
    assert.equal(evaluation.massBreakdownQuantity, 1);
    assert.equal(evaluation.individualMassKg, candidate.weightKg);
    assert.equal(evaluation.totalMassKg, expected[id].mass);
    assert.equal(evaluation.supportedByFrame, true);
    assert.equal(evaluation.conceptual, false);
    assert.equal(evaluation.educationalModelOnly, true);
    assert.equal(evaluation.manufacturerCertified, false);
    assert.deepEqual(evaluation.missingConfiguration, []);
    assert.deepEqual(evaluation.missingSpecifications, []);
    assert.deepEqual(evaluation.validationMessages, []);
    assert.deepEqual(evaluation.validationCodes, []);
    assert.match(evaluation.explanation, /Compatible in the educational catalogue model/i);
    assert.match(evaluation.explanation, /Not manufacturer-certified/i);
    assert.equal(evaluation.provenance.sourceType, 'DERIVED_VALUE');
    assert.equal(evaluation.provenance.verificationStatus, 'derived');
    assert.match(evaluation.provenance.note, /not manufacturer-certified/i);
    assert.equal(evaluation.provenance.escFields.continuousCurrent.sourceType, 'CATALOGUE_DEFAULT');
    assert.equal(candidate.continuousCurrent, expected[id].continuous);
    assert.equal(candidate.peakCurrent, expected[id].peak);
  }
});

test('every VEGA ESC candidate resolves with individual topology and arm-count quantities', () => {
  const base = config({
    frameId: 'frame-aster-680',
    motorId: 'motor-m3508',
    batteryId: 'battery-b6-10000',
  });
  const expected = {
    'esc-v40': { mass: 0.16, continuous: 40, peak: 55 },
    'esc-v55': { mass: 0.22, continuous: 55, peak: 70 },
    'esc-v70': { mass: 0.32, continuous: 70, peak: 90 },
  };
  for (const id of ['esc-v40', 'esc-v55', 'esc-v70']) {
    const candidate = esc(id);
    const evaluation = api.evaluateEscCompatibility(base, candidate);
    assert.equal(evaluation.state, 'compatible', id);
    assert.equal(evaluation.topology, 'individual');
    assert.equal(evaluation.quantity, 4);
    assert.equal(evaluation.calculatorQuantity, 4);
    assert.equal(evaluation.massBreakdownQuantity, 4);
    assert.equal(evaluation.individualMassKg, candidate.weightKg);
    assert.ok(Math.abs(evaluation.totalMassKg - expected[id].mass) < 1e-12);
    assert.equal(candidate.continuousCurrent, expected[id].continuous);
    assert.equal(candidate.peakCurrent, expected[id].peak);
    assert.equal(evaluation.supportedByFrame, true);
    assert.deepEqual(evaluation.validationCodes, []);
    assert.match(evaluation.explanation, /Compatible in the educational catalogue model/i);
  }
});

test('missing motor, battery and arm layout produce incomplete previews while confirmed errors remain visible', () => {
  const missingMotor = api.evaluateEscCompatibility(
    config({ motorId: undefined, batteryId: 'battery-b4-4000' }),
    'esc-v25',
  );
  assert.equal(missingMotor.state, 'incomplete');
  assert.equal(missingMotor.compatible, false);
  assert.deepEqual(missingMotor.missingConfiguration, ['motor']);
  assert.deepEqual(missingMotor.validationCodes, []);
  assert.equal(missingMotor.topology, '4in1');
  assert.match(missingMotor.explanation, /missing|select motor/i);

  const missingBattery = api.evaluateEscCompatibility(
    config({ motorId: 'motor-m2216', batteryId: undefined }),
    'esc-v25',
  );
  assert.equal(missingBattery.state, 'incomplete');
  assert.deepEqual(missingBattery.missingConfiguration, ['battery']);
  assert.deepEqual(missingBattery.validationCodes, []);

  const missingArmLayout = api.evaluateEscCompatibility(
    {
      ...config({
        frameId: 'frame-aster-680',
        motorId: 'motor-m3508',
        batteryId: 'battery-b6-10000',
      }),
      rotorCount: undefined,
    },
    'esc-v40',
  );
  assert.equal(missingArmLayout.state, 'incomplete');
  assert.deepEqual(missingArmLayout.missingConfiguration, ['armLayout']);
  assert.deepEqual(missingArmLayout.validationCodes, []);
  assert.equal(missingArmLayout.quantity, undefined);
  assert.equal(missingArmLayout.calculatorQuantity, 0);
  assert.equal(missingArmLayout.massBreakdownQuantity, undefined);
  assert.equal(missingArmLayout.totalMassKg, undefined);

  const confirmedWithMissingBattery = api.evaluateEscCompatibility(
    config({ motorId: 'motor-m3110', batteryId: undefined }),
    'esc-v25',
  );
  assert.equal(confirmedWithMissingBattery.state, 'incompatible');
  assert.deepEqual(confirmedWithMissingBattery.validationCodes, ['esc-continuous-current-too-low']);
  assert.deepEqual(confirmedWithMissingBattery.missingConfiguration, ['battery']);
  assert.match(confirmedWithMissingBattery.explanation, /ESC continuous current is too low/i);
  assert.match(confirmedWithMissingBattery.explanation, /Incomplete selections: battery/i);
});

test('missing ESC specifications yield unverified without fabricated values', () => {
  const base = config({ motorId: 'motor-m2216', batteryId: 'battery-b4-4000' });
  const withoutCurrent = api.evaluateEscCompatibility(base, {
    ...esc('esc-v25'),
    continuousCurrent: undefined,
  });
  assert.equal(withoutCurrent.state, 'unverified');
  assert.ok(withoutCurrent.missingSpecifications.includes('esc.continuousCurrent'));
  assert.deepEqual(withoutCurrent.validationCodes, []);
  assert.match(withoutCurrent.explanation, /specifications unavailable/i);
  assert.equal(withoutCurrent.totalMassKg, 0.025, 'existing mass remains available when only current rating is missing');

  const withoutMass = api.evaluateEscCompatibility(base, {
    ...esc('esc-v25'),
    weightKg: undefined,
  });
  assert.equal(withoutMass.state, 'unverified');
  assert.ok(withoutMass.missingSpecifications.includes('esc.weightKg'));
  assert.equal(withoutMass.individualMassKg, undefined);
  assert.equal(withoutMass.totalMassKg, undefined);
  assert.equal(api.getEscMassDisplay(withoutMass).individualMass, 'Unavailable');
  assert.equal(api.getEscMassDisplay(withoutMass).totalMass, 'Unavailable');
});

test('incompatibilities match existing validator electrical errors exactly and remain visible/selectable', () => {
  const cases = [
    {
      configuration: config({ motorId: 'motor-m3110', batteryId: 'battery-b4-6000' }),
      expected: ['esc-continuous-current-too-low'],
    },
    {
      configuration: config({ motorId: 'motor-m3110', batteryId: 'battery-b6-5000' }),
      expected: ['battery-voltage-too-high', 'esc-continuous-current-too-low'],
    },
    {
      configuration: config({
        frameId: 'frame-aster-680',
        motorId: 'motor-m5010',
        batteryId: 'battery-b8-12000',
      }),
      expected: ['battery-voltage-too-high', 'esc-continuous-current-too-low'],
    },
  ];
  for (const { configuration, expected } of cases) {
    const candidate = esc(configuration.frame.id === 'frame-aster-450' ? 'esc-v25' : 'esc-v40');
    const candidateConfiguration = { ...configuration, esc: candidate };
    const evaluation = api.evaluateEscCompatibility(configuration, candidate);
    assert.equal(evaluation.state, 'incompatible');
    assert.deepEqual(evaluation.validationCodes, expected);
    assert.deepEqual(
      evaluation.validationMessages.map((message) => message.code),
      [...api.validateVoltageRequirements(candidateConfiguration),
        ...api.validateCurrentRequirements(candidateConfiguration)]
        .filter((message) => message.level === 'error')
        .map((message) => message.code),
    );
    assert.deepEqual(electricalValidatorCodes(candidateConfiguration), expected);
    assert.match(evaluation.explanation, /Incompatible in the educational catalogue model/i);
  }

  const asterConfig = config({ motorId: 'motor-m3110', batteryId: 'battery-b4-6000' });
  const categories = api.buildWorkshopCatalogue(asterConfig, true);
  const escCategory = categories.find((category) => category.id === 'esc');
  const v25 = escCategory.options.find((option) => option.id === 'esc-v25');
  assert.equal(v25.state, 'available');
  assert.equal(v25.selectable, true, 'incompatible ESC catalogue item remains selectable');
  assert.equal(v25.compatibilityPreview.state, 'incompatible');
  const store = api.createConfigurationStore(structuredClone(asterConfig), {
    missionSelected: true,
    confirm: () => true,
  });
  assert.equal(store.setEsc('esc-v25').ok, true);
  assert.equal(store.configuration.esc.id, 'esc-v25');
  assert.ok(api.validateConfiguration(store.configuration)
    .some((message) => message.code === 'esc-continuous-current-too-low'));
  assert.equal(api.getConfigurationStatus(store.configuration).state, 'invalid');
});

test('conceptual coaxial configurations are unverified with no invented ESC quantity, mass or current', () => {
  for (const rotorCount of [4, 6]) {
    for (const id of ['esc-v40', 'esc-v55', 'esc-v70']) {
      const coaxial = config({
        frameId: 'frame-aster-680',
        rotorCount,
        motorId: 'motor-vega-coaxial-reinforced',
        batteryId: 'battery-b6-10000',
      });
      const evaluation = api.evaluateEscCompatibility(coaxial, id);
      assert.equal(evaluation.state, 'unverified', `${rotorCount}/${id}`);
      assert.equal(evaluation.conceptual, true);
      assert.equal(evaluation.topology, 'individual');
      assert.equal(evaluation.quantity, undefined);
      assert.equal(evaluation.totalMassKg, undefined);
      assert.equal(evaluation.calculatorQuantity, rotorCount);
      assert.equal(evaluation.massBreakdownQuantity, rotorCount);
      assert.deepEqual(evaluation.validationCodes, []);
      assert.ok(evaluation.missingSpecifications.includes('motor.maxCurrent'));
      assert.ok(evaluation.missingSpecifications.includes('motor.minVoltage'));
      assert.match(evaluation.explanation, /Conceptual coaxial configuration/i);
      assert.match(evaluation.explanation, /no validated coaxial channel requirement/i);
      assert.equal(api.getEscMassDisplay(evaluation).totalMass, 'Unavailable (conceptual)');
    }
  }
  const coaxial = config({
    frameId: 'frame-aster-680',
    rotorCount: 4,
    motorId: 'motor-vega-coaxial-reinforced',
    batteryId: 'battery-b6-10000',
  });
  const categories = api.buildWorkshopCatalogue(coaxial, true);
  const escCategory = categories.find((category) => category.id === 'esc');
  for (const option of escCategory.options) {
    assert.equal(option.quantity, 'Not calculated (concept)');
    assert.equal(option.compatibilityPreview.state, 'unverified');
    const specs = Object.fromEntries(option.specs.map((row) => [row.label, row.value]));
    assert.equal(specs['Total ESC mass'], 'Unavailable (conceptual)');
  }
});

test('switching Aster/VEGA and Quad/Hexa updates previews while preserving frame pools and ordering', () => {
  const aster = config({ motorId: 'motor-m3110', batteryId: 'battery-b4-6000' });
  const asterCategory = api.buildWorkshopCatalogue(aster, true)
    .find((category) => category.id === 'esc');
  assert.deepEqual(asterCategory.options.map((option) => option.id),
    ['esc-v25', 'esc-v35', 'esc-v45']);
  assert.equal(asterCategory.options.find((option) => option.id === 'esc-v25')
    .compatibilityPreview.state, 'incompatible');
  assert.equal(asterCategory.options.find((option) => option.id === 'esc-v35')
    .compatibilityPreview.state, 'compatible');

  const vegaQuad = config({
    frameId: 'frame-aster-680',
    rotorCount: 4,
    motorId: 'motor-m3508',
    batteryId: 'battery-b6-10000',
  });
  const vegaQuadCategory = api.buildWorkshopCatalogue(vegaQuad, true)
    .find((category) => category.id === 'esc');
  assert.deepEqual(vegaQuadCategory.options.map((option) => option.id),
    ['esc-v40', 'esc-v55', 'esc-v70']);
  assert.equal(vegaQuadCategory.options.every((option) =>
    option.compatibilityPreview.state === 'compatible'), true);
  assert.deepEqual(vegaQuadCategory.options.map((option) =>
    option.compatibilityPreview.quantity), [4, 4, 4]);
  const quadTotals = vegaQuadCategory.options.map((option) =>
    option.compatibilityPreview.totalMassKg);
  assert.ok(Math.abs(quadTotals[0] - 0.16) < 1e-12);
  assert.ok(Math.abs(quadTotals[1] - 0.22) < 1e-12);
  assert.ok(Math.abs(quadTotals[2] - 0.32) < 1e-12);

  const vegaHexa = { ...vegaQuad, rotorCount: 6 };
  const vegaHexaCategory = api.buildWorkshopCatalogue(vegaHexa, true)
    .find((category) => category.id === 'esc');
  assert.deepEqual(vegaHexaCategory.options.map((option) => option.id),
    ['esc-v40', 'esc-v55', 'esc-v70']);
  assert.equal(vegaHexaCategory.options.every((option) =>
    option.compatibilityPreview.state === 'compatible'), true);
  assert.deepEqual(vegaHexaCategory.options.map((option) =>
    option.compatibilityPreview.quantity), [6, 6, 6]);
  assert.deepEqual(vegaHexaCategory.options.map((option) =>
    option.compatibilityPreview.totalMassKg), [0.24, 0.33, 0.48]);

  const wrongFamily = api.evaluateEscCompatibility(aster, 'esc-v40');
  assert.equal(wrongFamily.supportedByFrame, false);
  assert.equal(api.evaluateEscCompatibility(vegaQuad, 'esc-v25').supportedByFrame, false);
  assert.equal(asterCategory.options.some((option) => option.id === 'esc-v40'), false);
  assert.equal(vegaQuadCategory.options.some((option) => option.id === 'esc-v25'), false);
  assert.equal(api.escs.some((item) => item.id === 'esc-v90'), true);
  assert.equal(api.escs.some((item) => item.id === 'esc-v110'), true);
});

test('candidate evaluation and catalogue refresh do not mutate state or unrelated selections', () => {
  const configuration = config({
    frameId: 'frame-aster-680',
    rotorCount: 4,
    motorId: 'motor-m3508',
    propellerId: 'propeller-vega-v280',
    escId: 'esc-v55',
    batteryId: 'battery-b6-10000',
  });
  configuration.payloadKg = 0;
  configuration.agriculturalModule = compactTank;
  configuration.savedPayloadKg = 0;
  const before = structuredClone(configuration);
  const store = api.createConfigurationStore(configuration, {
    missionSelected: true,
    confirm: () => true,
  });
  let mutations = 0;
  store.subscribe(() => { mutations += 1; });
  const beforeStore = structuredClone(store.configuration);

  const evaluation = api.evaluateEscCompatibility(configuration, 'esc-v40');
  assert.equal(evaluation.state, 'compatible');
  assert.equal(Object.isFrozen(evaluation), true);
  assert.equal(Object.isFrozen(evaluation.validationMessages), true);
  assert.equal(Object.isFrozen(evaluation.missingConfiguration), true);
  assert.equal(Object.isFrozen(evaluation.missingSpecifications), true);
  const categories = api.buildWorkshopCatalogue(configuration, true);
  assert.ok(categories.find((category) => category.id === 'esc'));
  assert.deepEqual(configuration, before);
  assert.deepEqual(store.configuration, beforeStore);
  assert.equal(mutations, 0, 'candidate evaluation triggers no store mutation/side effects');
  assert.equal(store.configuration.esc.id, 'esc-v55', 'evaluating a candidate never installs it');
  assert.equal(store.configuration.propeller.id, 'propeller-vega-v280');
  assert.equal(store.configuration.agriculturalModule.id, 'tank-vega-5l');
  assert.equal(store.configuration.payloadKg, 0);
});

test('unrelated payload and tank errors do not mark a compatible ESC as incompatible or imply overall validity', () => {
  const configuration = config({
    frameId: 'frame-aster-680',
    rotorCount: 4,
    motorId: 'motor-m3508',
    propellerId: 'propeller-vega-v280',
    escId: 'esc-v40',
    batteryId: 'battery-b6-10000',
    payloadKg: 9,
    agriculturalModule: compactTank,
  });
  const evaluation = api.evaluateEscCompatibility(configuration, 'esc-v40');
  assert.equal(evaluation.state, 'compatible');
  assert.deepEqual(evaluation.validationCodes, []);
  assert.deepEqual(evaluation.validationMessages, []);

  const status = api.getConfigurationStatus(configuration);
  assert.equal(status.state, 'invalid');
  assert.ok(status.messages.some((message) => message.code === 'frame-payload-exceeded'));
  assert.ok(status.messages.some((message) => message.code === 'tank-capacity-exceeded'));
  assert.ok(status.messages.some((message) => message.code === 'frame-mtow-exceeded'));
  assert.equal(status.messages.some((message) => message.code.startsWith('esc-')), false);
  assert.equal(evaluation.compatible, true,
    'ESC catalogue compatibility does not imply the entire configuration is valid');
  const card = api.buildWorkshopCatalogue(configuration, true)
    .find((category) => category.id === 'esc').options
    .find((option) => option.id === 'esc-v40');
  assert.equal(card.compatibilityPreview.state, 'compatible');
  assert.match(card.compatibilityPreview.explanation, /not a guarantee of overall drone validity/i);
});

test('ESC catalogue cards expose ratings, masses, compatibility state and provenance consistently', () => {
  const quad = config({
    frameId: 'frame-aster-680',
    rotorCount: 4,
    motorId: 'motor-m3508',
    propellerId: 'propeller-vega-v280',
    escId: 'esc-v40',
    batteryId: 'battery-b6-10000',
  });
  const option = api.buildWorkshopCatalogue(quad, true)
    .find((category) => category.id === 'esc').options
    .find((candidate) => candidate.id === 'esc-v40');
  assert.equal(option.quantity, '4 individual units');
  const specs = Object.fromEntries(option.specs.map((row) => [row.label, row.value]));
  assert.equal(specs.Topology, 'Individual');
  assert.equal(specs['Individual mass'], '0.040 kg');
  assert.equal(specs['Total ESC mass'], '0.160 kg');
  assert.equal(specs['Voltage range'], '11.1-25.2 V');
  assert.equal(specs['Continuous current rating'], '40 A');
  assert.equal(specs['Peak current rating'], '55 A');
  assert.equal(specs.Compatibility, 'Compatible');
  assert.match(specs['Compatibility note'], /Compatible in the educational catalogue model/i);
  assert.equal(option.compatibilityPreview.state, 'compatible');
  assert.equal(option.compatibilityPreview.icon, '\u2713');
  assert.equal(option.compatibilityPreview.provenance.escFields.weightKg.unit, 'kg');
  assert.equal(option.compatibilityPreview.provenance.escFields.minVoltage.unit, 'V');
  assert.equal(option.compatibilityPreview.provenance.escFields.continuousCurrent.unit, 'A');

  // Existing calculator, mass-breakdown and catalogue quantities agree for complete standard configs.
  const breakdown = api.calculateMassBreakdown(quad);
  const escCategory = api.getMassBreakdownCategory(breakdown, 'esc');
  assert.equal(escCategory.items[0].quantity, option.compatibilityPreview.quantity);
  assert.equal(escCategory.items[0].quantity, api.calculateEscQuantity(esc('esc-v40'), 4));
  assert.ok(Math.abs(escCategory.items[0].totalMassKg - option.compatibilityPreview.totalMassKg) < 1e-12);
  assert.ok(Math.abs(
    api.calculateTotalMass({ ...quad, esc: undefined })
    - api.calculateTotalMass(quad)
    + option.compatibilityPreview.totalMassKg,
  ) < 1e-12);

  const aster = config({ motorId: 'motor-m2216', batteryId: 'battery-b4-4000' });
  const asterOption = api.buildWorkshopCatalogue(aster, true)
    .find((category) => category.id === 'esc').options
    .find((candidate) => candidate.id === 'esc-v25');
  assert.equal(asterOption.quantity, '1 central module');
  const asterSpecs = Object.fromEntries(asterOption.specs.map((row) => [row.label, row.value]));
  assert.equal(asterSpecs.Topology, '4-in-1 central');
  assert.equal(asterSpecs['Individual mass'], '0.025 kg');
  assert.equal(asterSpecs['Total ESC mass'], '0.025 kg');
  assert.equal(asterSpecs['Continuous current rating'], '25 A');
  assert.equal(asterSpecs['Peak current rating'], '35 A');
  assert.equal(asterSpecs.Compatibility, 'Compatible');
  assert.equal(asterOption.compatibilityPreview.quantity, 1);
  assert.equal(asterOption.compatibilityPreview.totalMassKg, 0.025);
});
