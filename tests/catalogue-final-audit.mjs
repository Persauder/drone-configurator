import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const modules = [
  'configurator/electronicsAccounting',
  'configurator/calculator',
  'configurator/validator',
  'configurator/configurationStatus',
  'configurator/configurationStore',
  'configurator/configuration',
  'configurator/componentDependencies',
  'configurator/escCompatibility',
  'configurator/batteryCompatibility',
  'configurator/specificationProvenance',
  'configurator/massBreakdown',
  'configurator/frameLayoutProfiles',
  'configurator/frameMass',
  'configurator/agriculturalModules',
  'configurator/missionProfiles',
  'configurator/payloadMode',
  'configurator/propulsionArchitecture',
  'configurator/motorPropellerProfiles',
  'configurator/catalogueQuality',
  'configurator/motorCompatibility',
  'configurator/propellerCompatibility',
  'data/frames',
  'data/frameLayoutProfiles',
  'data/frameMassProfiles',
  'data/motors',
  'data/propellers',
  'data/propellerGuards',
  'data/escs',
  'data/batteries',
  'data/electronics',
  'data/agriculturalModules',
  'data/specificationProvenance',
  'data/massAccountingProvenance',
  'ui/contextualCatalogue',
  'ui/massBreakdownView',
];
const bundle = await build({
  stdin: {
    contents: modules.map((module) => `export * from './src/${module}';`).join('\n'),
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
const required = api.electronics.filter((item) => item.required);
const camera = byId(api.electronics, 'electronics-camera');
const thermal = byId(api.electronics, 'electronics-thermal-camera');
const gimbal = byId(api.electronics, 'electronics-gimbal');
const lidar = byId(api.electronics, 'electronics-lidar');
const multispectral = byId(api.electronics, 'electronics-multispectral-camera');
const frame450 = byId(api.frames, 'frame-aster-450');
const vegaFrame = byId(api.frames, 'frame-aster-680');

const ASTER_MOTORS = ['motor-m2216', 'motor-m2814', 'motor-m3110'];
const ASTER_PROPS = [
  'propeller-p9045', 'propeller-p9045-guarded',
  'propeller-p8038-3', 'propeller-p8038-3-guarded',
  'propeller-p9045-3', 'propeller-p9045-3-guarded',
];
const ASTER_ESCS = ['esc-v25', 'esc-v35', 'esc-v45'];
const ASTER_BATTERIES = ['battery-b4-4000', 'battery-b4-6000', 'battery-b6-5000'];
const VEGA_MOTORS = ['motor-m3508', 'motor-m4012', 'motor-m5010', 'motor-vega-coaxial-reinforced'];
const VEGA_PROPS = ['propeller-vega-v240', 'propeller-vega-v280', 'propeller-vega-v300'];
const VEGA_ESCS = ['esc-v40', 'esc-v55', 'esc-v70'];
const VEGA_BATTERIES = ['battery-b6-10000', 'battery-b8-12000', 'battery-b12-16000'];
const ESC_ELECTRICAL_CODES = new Set([
  'motor-esc-voltage-incompatible',
  'battery-voltage-too-low',
  'battery-voltage-too-high',
  'esc-continuous-current-too-low',
  'battery-continuous-current-too-low',
]);
const BATTERY_ELECTRICAL_CODES = new Set([
  'battery-voltage-too-low',
  'battery-voltage-too-high',
  'battery-continuous-current-too-low',
]);

function assertClose(actual, expected, tolerance = 1e-9, message) {
  if (typeof tolerance === 'string') {
    message = tolerance;
    tolerance = 1e-9;
  }
  assert.equal(typeof actual, 'number', message);
  assert.ok(Math.abs(actual - expected) < tolerance,
    `${message ?? 'value'}: expected ${expected}, received ${actual}`);
}

function makeConfig(overrides = {}) {
  return {
    mission: 'custom',
    frame: frame450,
    rotorCount: 4,
    motor: byId(api.motors, 'motor-m2814'),
    propeller: byId(api.propellers, 'propeller-p9045'),
    esc: byId(api.escs, 'esc-v35'),
    battery: byId(api.batteries, 'battery-b4-4000'),
    electronics: [...required],
    payloadKg: 0,
    ...overrides,
  };
}

const safeAster = (overrides = {}) => makeConfig(overrides);
const safeVega = (overrides = {}) => makeConfig({
  frame: vegaFrame,
  rotorCount: 4,
  motor: byId(api.motors, 'motor-m4012'),
  propeller: byId(api.propellers, 'propeller-vega-v280'),
  esc: byId(api.escs, 'esc-v55'),
  battery: byId(api.batteries, 'battery-b6-10000'),
  electronics: [...required, camera],
  ...overrides,
});
const safeVegaHexa = (overrides = {}) => safeVega({
  rotorCount: 6,
  motor: byId(api.motors, 'motor-m5010'),
  propeller: byId(api.propellers, 'propeller-vega-v300'),
  esc: byId(api.escs, 'esc-v70'),
  battery: byId(api.batteries, 'battery-b8-12000'),
  ...overrides,
});

function snapshot(value) {
  return JSON.stringify(value);
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const nested of Object.values(value)) deepFreeze(nested);
  return value;
}

function actionOk(result) {
  assert.equal(result.ok, true, result.reason ?? 'expected action to succeed');
  return result;
}

function createStore(configuration = structuredClone(api.configuration), confirm = () => true) {
  return api.createConfigurationStore(configuration, { confirm });
}

function frameMargin(configuration) {
  const totalMass = api.calculateTotalMass(configuration);
  const maxTakeoffWeightKg = api.resolveFrameSpecificationForConfiguration(configuration)?.maxTakeoffWeightKg;
  return totalMass !== undefined && maxTakeoffWeightKg !== undefined
    ? maxTakeoffWeightKg - totalMass
    : undefined;
}

function assertHealthyConfiguration(configuration, label, { allowIncomplete = false } = {}) {
  const electronicsIds = configuration.electronics.map((item) => item.id);
  assert.equal(new Set(electronicsIds).size, electronicsIds.length,
    `${label}: duplicate electronics entries`);
  const context = api.contextFromConfiguration(configuration, { missionSelected: true });
  for (const component of required) {
    assert.equal(configuration.electronics.filter((item) => item.id === component.id).length, 1,
      `${label}: required ${component.id} must be present exactly once`);
  }
  for (const component of configuration.electronics.filter((item) => !item.required)) {
    const availability = api.getElectronicsAvailability(component.id, context);
    assert.equal(availability.state, 'installed',
      `${label}: ${component.id} should be installed, got ${availability.state}`);
  }
  if (configuration.frame) {
    if (configuration.motor) {
      assert.equal(api.isMotorSupportedByFrame(configuration.frame.id, configuration.motor.id), true,
        `${label}: incompatible motor remains`);
    }
    if (configuration.propeller) {
      assert.equal(api.isPropellerSupportedByFrame(
        configuration.frame.id, configuration.propeller.id, configuration.rotorCount,
      ), true, `${label}: incompatible propeller remains`);
    }
    if (configuration.esc) {
      assert.equal(api.isEscSupportedByFrame(configuration.frame.id, configuration.esc.id), true,
        `${label}: incompatible ESC remains`);
    }
    if (configuration.battery) {
      assert.equal(api.isBatterySupportedByFrame(configuration.frame.id, configuration.battery.id), true,
        `${label}: incompatible battery remains`);
    }
  }
  const breakdown = api.calculateMassBreakdown(configuration);
  const selected = breakdown.categories.filter((category) => category.selected);
  assert.equal(new Set(selected.map((category) => category.id)).size, selected.length,
    `${label}: duplicate mass-breakdown categories`);
  const totalMass = api.calculateTotalMass(configuration);
  const electronics = api.calculateElectronicsAccounting(configuration);
  const electronicsCategory = api.getMassBreakdownCategory(breakdown, 'electronics');
  if (electronicsCategory?.selected) {
    assert.equal(electronicsCategory.items.length, configuration.electronics.length,
      `${label}: electronics item count mismatch`);
    assertClose(electronics.knownMassSubtotalKg, electronicsCategory.knownSubtotalKg ?? 0,
      1e-7, `${label}: electronics known subtotal mismatch`);
  }
  if (!api.isCoaxialConcept(configuration)) {
    const knownSum = selected.reduce((sum, category) => sum + (category.knownSubtotalKg ?? 0), 0);
    if (totalMass !== undefined) {
      assertClose(knownSum, totalMass, 1e-7, `${label}: mass breakdown sum != calculator mass`);
    }
    if (!allowIncomplete && api.getMassAccountingStatus(configuration).complete) {
      assert.equal(breakdown.total.complete, true, `${label}: expected complete mass breakdown`);
      assertClose(breakdown.total.totalMassKg, totalMass, 1e-7, `${label}: breakdown total mismatch`);
      assert.equal(electronics.massComplete, true, `${label}: expected complete electronics mass`);
    }
  } else {
    assert.equal(totalMass, undefined, `${label}: coaxial total mass must be unavailable`);
    assert.equal(breakdown.total.status, 'unavailable', `${label}: coaxial breakdown must be unavailable`);
    assert.equal(breakdown.total.totalMassKg, undefined);
  }
  const display = api.getDisplayResults(configuration);
  assert.equal(display.massAccounting.complete, api.getMassAccountingStatus(configuration).complete);
  if (display.status.state === 'invalid' || display.status.missing.length > 0
    || !display.massAccounting.complete) {
    assert.equal(display.summary.estimatedFlightTimeMinutes, undefined,
      `${label}: unavailable flight time must be suppressed in displayed results`);
  }
}

test('complete catalogue inventory, references, provenance and frame/mission availability are consistent', () => {
  const arrays = {
    frames: api.frames,
    motors: api.motors,
    propellers: api.propellers,
    propellerGuards: api.propellerGuards,
    escs: api.escs,
    batteries: api.batteries,
    electronics: api.electronics,
    agriculturalModules: api.agriculturalModules,
  };
  const allIds = Object.values(arrays).flatMap((items) => items.map((item) => item.id));
  assert.equal(new Set(allIds).size, allIds.length, 'all catalogue IDs must be globally unique');
  const layoutKeys = api.frameLayoutProfiles.map((profile) => `${profile.frameId}:${profile.armCount}`);
  assert.equal(new Set(layoutKeys).size, layoutKeys.length, 'frame layout profile keys must be unique');

  for (const propeller of api.propellers.filter((item) => item.guardId)) {
    assert.ok(byId(api.propellerGuards, propeller.guardId),
      `${propeller.id} references missing guard ${propeller.guardId}`);
  }
  for (const motor of api.motors.filter((item) => item.baseMotorId)) {
    assert.ok(byId(api.motors, motor.baseMotorId),
      `${motor.id} references missing baseMotorId ${motor.baseMotorId}`);
  }
  for (const module of api.agriculturalModules) {
    const path = join(root, 'public', module.modelPath.replace(/^\//, ''));
    assert.equal(existsSync(path), true, `${module.id} tank model asset missing: ${path}`);
    for (const frameId of module.compatibleFrameIds) {
      assert.ok(byId(api.frames, frameId), `${module.id} references unknown frame ${frameId}`);
    }
    assert.ok(module.compatibleRotorCounts.every((count) => [4, 6].includes(count)));
    assert.ok(module.missionIds.every((mission) => ['agriculture', 'custom'].includes(mission)));
  }
  assert.equal(api.propellers.some((item) => item.id.includes('vega') && item.bladeCount !== 2), false,
    'removed three-blade VEGA propeller must not remain in active catalogue');
  assert.equal(api.electronics.some((item) => item.specificationsUnavailable === true), false);

  const quality = api.inspectCatalogueQuality();
  assert.equal(quality.totalComponents, 52);
  assert.deepEqual(quality.componentsByCategory, {
    frame: 3, motor: 8, propeller: 14, propellerGuard: 2,
    esc: 8, battery: 6, electronics: 8, agriculturalModule: 3,
  });
  assert.equal(quality.specifications.total, 230);
  assert.equal(quality.specifications.populated, 223);
  assert.equal(quality.specifications.missing, 7);
  assert.deepEqual(
    quality.missingSpecifications.map((entry) => `${entry.category}:${entry.componentId}.${entry.field}`).sort(),
    [
      'motor:motor-vega-coaxial-reinforced.averageCurrent',
      'motor:motor-vega-coaxial-reinforced.kv',
      'motor:motor-vega-coaxial-reinforced.maxCurrent',
      'motor:motor-vega-coaxial-reinforced.maxThrustKg',
      'motor:motor-vega-coaxial-reinforced.maxVoltage',
      'motor:motor-vega-coaxial-reinforced.minVoltage',
      'motor:motor-vega-coaxial-reinforced.weightKg',
    ],
  );
  assert.equal(quality.invalidNumericValues.length, 0);
  assert.equal(quality.inconsistentUnits.length, 0);
  assert.equal(quality.duplicateComponentIds.length, 0);
  assert.equal(quality.missingProvenance.length, 0);
  assert.equal(quality.missingSourceReferences.length, 0);
  assert.equal(quality.unsupportedPerformanceClaims.length, 0);
  assert.equal(quality.estimatedValues.length, 21);
  assert.equal(quality.conceptualComponentRecords.length, 14);
  assert.equal(quality.massAccounting.entries.length, 65);
  assert.equal(quality.massAccounting.summary.missingMassDataIds.length, 12);
  assert.equal(quality.massAccounting.summary.potentiallyDuplicatedIds.length, 6);
  assert.deepEqual(
    quality.missingAssetMappings.map((entry) => `${entry.category}:${entry.componentId}`).sort(),
    [
      'electronics:electronics-lidar',
      'electronics:electronics-multispectral-camera',
      'electronics:electronics-thermal-camera',
      'esc:esc-v90',
      'esc:esc-v110',
      'frame:frame-aster-960',
      'motor:motor-m6215',
      'propeller:propeller-p1045',
      'propeller:propeller-p1240',
      'propeller:propeller-p1555',
      'propeller:propeller-p1860',
      'propeller:propeller-p2480',
    ].sort(),
  );

  assert.deepEqual(api.getMissionProfile('agriculture').frameIds, ['frame-aster-680']);
  assert.deepEqual(api.getMissionProfile('professional').frameIds, ['frame-aster-450']);
  assert.deepEqual(api.getMissionProfile('delivery').frameIds, ['frame-aster-680']);
  assert.deepEqual(api.getMissionProfile('custom').frameIds, ['frame-aster-450', 'frame-aster-680']);
  assert.deepEqual(api.getRequiredElectronicsForFrame('frame-aster-450').map((item) => item.id), [
    'electronics-flight-controller', 'electronics-gnss', 'electronics-rc-receiver',
  ]);
  assert.deepEqual(api.getRequiredElectronicsForFrame('frame-aster-680').map((item) => item.id), [
    'electronics-flight-controller', 'electronics-gnss', 'electronics-rc-receiver',
    'electronics-camera',
  ]);
  assert.equal(api.filterMotorsForFrame('frame-aster-450', api.motors).map((item) => item.id).sort().join(','),
    ASTER_MOTORS.slice().sort().join(','));
  assert.equal(api.filterMotorsForFrame('frame-aster-680', api.motors).map((item) => item.id).sort().join(','),
    VEGA_MOTORS.slice().sort().join(','));
  assert.equal(api.filterPropellersForFrame('frame-aster-450', api.propellers, 4).map((item) => item.id).sort().join(','),
    ASTER_PROPS.slice().sort().join(','));
  assert.equal(api.filterPropellersForFrame('frame-aster-680', api.propellers, 4).map((item) => item.id).sort().join(','),
    VEGA_PROPS.slice().sort().join(','));
  assert.equal(api.filterPropellersForFrame('frame-aster-680', api.propellers, 6).map((item) => item.id).sort().join(','),
    VEGA_PROPS.slice().sort().join(','));
  assert.equal(api.filterEscsForFrame('frame-aster-450', api.escs).map((item) => item.id).join(','),
    ASTER_ESCS.join(','));
  assert.equal(api.filterEscsForFrame('frame-aster-680', api.escs).map((item) => item.id).join(','),
    VEGA_ESCS.join(','));
  assert.equal(api.filterBatteriesForFrame('frame-aster-450', api.batteries).map((item) => item.id).join(','),
    ASTER_BATTERIES.join(','));
  assert.equal(api.filterBatteriesForFrame('frame-aster-680', api.batteries).map((item) => item.id).join(','),
    VEGA_BATTERIES.join(','));

  const asterCatalogue = api.buildWorkshopCatalogue(safeAster(), true);
  assert.deepEqual(asterCatalogue.find((category) => category.id === 'motor').options.map((o) => o.id).sort(),
    ASTER_MOTORS.slice().sort());
  assert.deepEqual(asterCatalogue.find((category) => category.id === 'propeller').options.map((o) => o.id).sort(),
    ASTER_PROPS.slice().sort());
  assert.deepEqual(asterCatalogue.find((category) => category.id === 'esc').options.map((o) => o.id).sort(),
    ASTER_ESCS.slice().sort());
  assert.deepEqual(asterCatalogue.find((category) => category.id === 'battery').options.map((o) => o.id).sort(),
    ASTER_BATTERIES.slice().sort());
  assert.equal(asterCatalogue.find((category) => category.id === 'required-electronics').options.length, 3);
  assert.equal(asterCatalogue.find((category) => category.id === 'electronics-camera').status, 'available');
  assert.equal(asterCatalogue.find((category) => category.id === 'electronics-thermal-camera').status, 'available');
  assert.equal(asterCatalogue.find((category) => category.id === 'electronics-lidar').status, 'available');
  assert.equal(asterCatalogue.find((category) => category.id === 'electronics-gimbal').status, 'locked');
  assert.equal(asterCatalogue.find((category) => category.id === 'electronics-multispectral-camera').status, 'unavailable');
  assert.equal(asterCatalogue.find((category) => category.id === 'agricultural-modules').status, 'unavailable');

  const vegaCatalogue = api.buildWorkshopCatalogue(safeVega(), true);
  assert.deepEqual(vegaCatalogue.find((category) => category.id === 'motor').options.map((o) => o.id).sort(),
    VEGA_MOTORS.slice().sort());
  assert.deepEqual(vegaCatalogue.find((category) => category.id === 'propeller').options.map((o) => o.id).sort(),
    VEGA_PROPS.slice().sort());
  assert.deepEqual(vegaCatalogue.find((category) => category.id === 'esc').options.map((o) => o.id).sort(),
    VEGA_ESCS.slice().sort());
  assert.deepEqual(vegaCatalogue.find((category) => category.id === 'battery').options.map((o) => o.id).sort(),
    VEGA_BATTERIES.slice().sort());
  assert.equal(vegaCatalogue.find((category) => category.id === 'required-electronics').options.length, 4);
  assert.equal(vegaCatalogue.some((category) => category.id === 'electronics-camera'), false);
  assert.equal(vegaCatalogue.find((category) => category.id === 'electronics-multispectral-camera').status, 'available');
  assert.equal(vegaCatalogue.find((category) => category.id === 'electronics-thermal-camera').status, 'unavailable');
  assert.equal(vegaCatalogue.find((category) => category.id === 'electronics-gimbal').status, 'unavailable');
  assert.equal(vegaCatalogue.find((category) => category.id === 'electronics-lidar').status, 'unavailable');
  const vegaOptionIds = vegaCatalogue.flatMap((category) => category.options.map((option) => option.id));
  for (const asterOnly of [...ASTER_MOTORS, ...ASTER_ESCS, ...ASTER_BATTERIES, ...ASTER_PROPS]) {
    assert.equal(vegaOptionIds.includes(asterOnly), false, `${asterOnly} leaked into VEGA catalogue`);
  }
});

test('preview predictions match real store selections without mutating source configurations', () => {
  // ESC preview vs actual selection.
  for (const [baseName, base] of [
    ['aster', safeAster()],
    ['vegaQuad', safeVega()],
    ['vegaHexa', safeVegaHexa()],
  ]) {
    const before = snapshot(base);
    const category = api.buildWorkshopCatalogue(base, true).find((item) => item.id === 'esc');
    for (const option of category.options) {
      const preview = option.compatibilityPreview;
      assert.ok(preview && preview.kind === 'esc', `${baseName}/${option.id}: missing ESC preview`);
      const copy = structuredClone(base);
      const store = createStore(copy);
      const result = store.setEsc(option.id);
      assert.equal(result.ok, option.selectable || option.installed, `${baseName}/${option.id}: selection mismatch`);
      assert.equal(snapshot(base), before, `${baseName}/${option.id}: preview/store mutated source`);
      assert.equal(copy.esc.id, option.id);
      const actualCodes = api.validateConfiguration(copy)
        .map((message) => message.code)
        .filter((code) => ESC_ELECTRICAL_CODES.has(code))
        .sort();
      assert.deepEqual([...preview.validationCodes].sort(), actualCodes,
        `${baseName}/${option.id}: predicted validation codes differ`);
      if (actualCodes.length > 0) assert.equal(preview.state, 'incompatible');
      const breakdownCategory = api.getMassBreakdownCategory(api.calculateMassBreakdown(copy), 'esc');
      assert.ok(breakdownCategory?.selected, `${baseName}/${option.id}: ESC category missing after install`);
      const esc = byId(api.escs, option.id);
      const expectedQuantity = esc.topology === '4in1' ? 1 : copy.rotorCount;
      assert.equal(breakdownCategory.items[0].quantity, expectedQuantity);
      assertClose(breakdownCategory.items[0].totalMassKg, esc.weightKg * expectedQuantity);
      if (preview.totalMassKg !== undefined) {
        assertClose(preview.totalMassKg, esc.weightKg * expectedQuantity);
        assertClose(breakdownCategory.totalMassKg, preview.totalMassKg);
      }
      if (preview.quantity !== undefined) assert.equal(preview.quantity, expectedQuantity);
      if (preview.massBreakdownQuantity !== undefined) {
        assert.equal(preview.massBreakdownQuantity, expectedQuantity);
      }
    }
  }

  // Battery preview, comparison deltas and actual selection.
  for (const [baseName, base] of [
    ['aster', safeAster()],
    ['vegaQuad', safeVega()],
    ['vegaHexa', safeVegaHexa()],
  ]) {
    const before = snapshot(base);
    const category = api.buildWorkshopCatalogue(base, true).find((item) => item.id === 'battery');
    for (const option of category.options) {
      const preview = option.compatibilityPreview;
      assert.ok(preview && preview.kind === 'battery');
      const copy = structuredClone(base);
      const store = createStore(copy);
      const result = store.setBattery(option.id);
      assert.equal(result.ok, option.selectable || option.installed, `${baseName}/${option.id}: selection mismatch`);
      assert.equal(snapshot(base), before, `${baseName}/${option.id}: battery preview mutated source`);
      assert.equal(copy.battery.id, option.id);
      const actualCodes = api.validateConfiguration(copy)
        .map((message) => message.code)
        .filter((code) => BATTERY_ELECTRICAL_CODES.has(code))
        .sort();
      assert.deepEqual([...preview.validationCodes].sort(), actualCodes,
        `${baseName}/${option.id}: battery validation codes differ`);
      if (actualCodes.length > 0) assert.equal(preview.state, 'incompatible');
      if (preview.batteryEnergyWh !== undefined) {
        assertClose(preview.batteryEnergyWh, api.calculateBatteryEnergyWh(copy));
      }
      if (preview.usableBatteryEnergyWh !== undefined) {
        assertClose(preview.usableBatteryEnergyWh, api.calculateUsableBatteryEnergyWh(copy));
      }
      if (preview.totalMassKg !== undefined) {
        assertClose(preview.totalMassKg, api.calculateTotalMass(copy), 1e-7);
      }
      if (preview.batteryMassSharePercent !== undefined) {
        const share = (copy.battery.weightKg / api.calculateTotalMass(copy)) * 100;
        assertClose(preview.batteryMassSharePercent, share, 1e-7);
      }
      if (option.id === base.battery?.id) {
        assert.equal(option.batteryComparison, undefined);
        continue;
      }
      const comparison = option.batteryComparison;
      assert.ok(comparison, `${baseName}/${option.id}: expected comparison deltas`);
      const actual = {
        batteryMassChangeKg: copy.battery.weightKg - base.battery.weightKg,
        totalEnergyChangeWh: api.calculateBatteryEnergyWh(copy) - api.calculateBatteryEnergyWh(base),
        usableEnergyChangeWh: api.calculateUsableBatteryEnergyWh(copy)
          - api.calculateUsableBatteryEnergyWh(base),
        totalDroneMassChangeKg: api.calculateTotalMass(copy) - api.calculateTotalMass(base),
        remainingMtowMarginChangeKg: frameMargin(copy) - frameMargin(base),
        estimatedHoverTimeChangeMinutes:
          api.getDisplayResults(copy).summary.estimatedFlightTimeMinutes
          - api.getDisplayResults(base).summary.estimatedFlightTimeMinutes,
      };
      for (const key of Object.keys(actual)) {
        if (comparison[key] !== undefined) {
          assertClose(comparison[key], actual[key], key === 'estimatedHoverTimeChangeMinutes' ? 1e-6 : 1e-7,
            `${baseName}/${option.id}: comparison delta ${key} mismatch`);
        }
      }
    }
  }

  // Optional electronics impact previews vs real store actions.
  const bases = [
    ['asterBase', safeAster()],
    ['asterCamera', safeAster({ electronics: [...required, camera] })],
    ['asterCameraGimbal', safeAster({ electronics: [...required, camera, gimbal] })],
    ['vegaBase', safeVega()],
    ['vegaMultispectral', safeVega({ electronics: [...required, camera, multispectral] })],
  ];
  let closurePrerequisiteChecks = 0;
  for (const [baseName, base] of bases) {
    const before = snapshot(base);
    const catalog = api.buildWorkshopCatalogue(base, true);
    for (const category of catalog.filter((item) => item.kind === 'electronics')) {
      const option = category.options[0];
      const impact = option.electronicsImpact;
      assert.ok(impact, `${baseName}/${category.id}: missing electronics impact preview`);
      if (impact.action === 'unavailable') {
        const copy = structuredClone(base);
        const store = createStore(copy);
        const rejected = store.setElectronicsSelected(option.id, true);
        assert.equal(rejected.ok, false, `${baseName}/${category.id}: unavailable preview but selection succeeded`);
        assert.equal(snapshot(base), before);
        assert.equal(impact.deltas.length, 0);
        continue;
      }
      const baselineAccounting = api.calculateElectronicsAccounting(base);
      const baselineMass = api.calculateTotalMass(base);
      const baselineMargin = frameMargin(base);
      const baselineFlight = api.getDisplayResults(base).summary.estimatedFlightTimeMinutes;
      const copy = structuredClone(base);
      const store = createStore(copy);
      if (impact.action === 'add') {
        if (!option.selectable) {
          const direct = store.setElectronicsSelected(option.id, true);
          assert.equal(direct.ok, false, `${baseName}/${category.id}: locked item should require prerequisite`);
          closurePrerequisiteChecks++;
        } else {
          actionOk(store.setElectronicsSelected(option.id, true));
        }
        // Apply predicted dependency closure in order (for locked prerequisites,
        // e.g. Gimbal requires Camera, preview matches the real multi-step path).
        if (!option.selectable) {
          for (const change of impact.componentChanges.filter((item) => item.action === 'add')) {
            actionOk(store.setElectronicsSelected(change.id, true));
          }
        }
      } else {
        actionOk(store.setElectronicsSelected(option.id, false));
      }
      assert.equal(snapshot(base), before, `${baseName}/${category.id}: electronics preview mutated source`);
      const baseIds = new Set(base.electronics.map((item) => item.id));
      const copyIds = new Set(copy.electronics.map((item) => item.id));
      const actualChanges = [
        ...copy.electronics.filter((item) => !baseIds.has(item.id))
          .map((item) => `add:${item.id}`),
        ...base.electronics.filter((item) => !copyIds.has(item.id))
          .map((item) => `remove:${item.id}`),
      ].sort();
      const predictedChanges = impact.componentChanges
        .map((item) => `${item.action}:${item.id}`)
        .sort();
      assert.deepEqual(actualChanges, predictedChanges,
        `${baseName}/${category.id}: dependency/component change mismatch`);
      assert.equal(new Set(copy.electronics.map((item) => item.id)).size, copy.electronics.length);
      const afterAccounting = api.calculateElectronicsAccounting(copy);
      if (impact.massChangeKg !== undefined) {
        assertClose(impact.massChangeKg, afterAccounting.completeMassKg - baselineAccounting.completeMassKg,
          1e-9, `${baseName}/${category.id}: impact mass delta mismatch`);
      }
      if (impact.electronicsPowerChangeW !== undefined) {
        assertClose(impact.electronicsPowerChangeW,
          afterAccounting.completePowerW - baselineAccounting.completePowerW,
          1e-9, `${baseName}/${category.id}: impact power delta mismatch`);
      }
      if (impact.totalDroneMassChangeKg !== undefined) {
        assertClose(impact.totalDroneMassChangeKg, api.calculateTotalMass(copy) - baselineMass,
          1e-7, `${baseName}/${category.id}: total mass delta mismatch`);
      }
      if (impact.remainingMtowMarginChangeKg !== undefined) {
        assertClose(impact.remainingMtowMarginChangeKg, frameMargin(copy) - baselineMargin,
          1e-7, `${baseName}/${category.id}: MTOW margin delta mismatch`);
      }
      if (impact.estimatedHoverTimeChangeMinutes !== undefined) {
        const afterFlight = api.getDisplayResults(copy).summary.estimatedFlightTimeMinutes;
        assertClose(impact.estimatedHoverTimeChangeMinutes, afterFlight - baselineFlight,
          1e-6, `${baseName}/${category.id}: hover-time delta mismatch`);
      }
      assertHealthyConfiguration(copy, `${baseName}/${category.id}`);
    }
  }
  assert.ok(closurePrerequisiteChecks >= 1,
    'Gimbal dependency closure preview should be exercised when Camera is absent');
});

test('mass accounting is consistent across calculator, frame, breakdown, electronics, payload and status helpers', () => {
  const configs = [
    ['asterBase', safeAster(), {
      total: 1.463, frame: 0.45, escQty: 1, motorsQty: 4, propQty: 4,
    }],
    ['asterGuarded', safeAster({ propeller: byId(api.propellers, 'propeller-p9045-guarded') }), {
      total: 1.463 + byId(api.propellerGuards, 'propguard-compact-9in').weightKg * 4,
      frame: 0.45, escQty: 1, motorsQty: 4, propQty: 4,
    }],
    ['asterAllOptional', safeAster({
      electronics: [...required, camera, gimbal, thermal, lidar],
    }), {
      total: 1.463 + 0.12 + 0.48 + 0.28 + 0.25, frame: 0.45,
      escQty: 1, motorsQty: 4, propQty: 4,
    }],
    ['vegaQuad', safeVega(), {
      total: 5.133, frame: 1.5, escQty: 4, motorsQty: 4, propQty: 4,
    }],
    ['vegaHexaBoundary', makeConfig({
      frame: vegaFrame, rotorCount: 6,
      motor: byId(api.motors, 'motor-m4012'),
      propeller: byId(api.propellers, 'propeller-vega-v280'),
      esc: byId(api.escs, 'esc-v70'),
      battery: byId(api.batteries, 'battery-b8-12000'),
      electronics: [...required, camera],
      agriculturalModule: byId(api.agriculturalModules, 'tank-vega-10l'),
      payloadKg: 0,
    }), {
      total: 7.913, frame: 1.95, escQty: 6, motorsQty: 6, propQty: 6,
    }],
    ['vegaWithMultispectral', safeVega({
      electronics: [...required, camera, multispectral],
    }), {
      total: 5.183, frame: 1.5, escQty: 4, motorsQty: 4, propQty: 4,
    }],
  ];
  for (const [name, config, expected] of configs) {
    const breakdown = api.calculateMassBreakdown(config);
    const totalMass = api.calculateTotalMass(config);
    assertClose(totalMass, expected.total, 1e-9, `${name}: calculator total mass`);
    assertClose(breakdown.frameStructure.totalMassKg, expected.frame, 1e-9, `${name}: frame profile mass`);
    assertClose(
      breakdown.frameStructure.totalMassKg,
      api.resolveFrameStructuralMassBreakdown(config).totalMassKg,
      1e-9,
      `${name}: resolved frame profile mismatch`,
    );
    const selected = breakdown.categories.filter((category) => category.selected);
    const knownSum = selected.reduce((sum, category) => sum + (category.knownSubtotalKg ?? 0), 0);
    assertClose(knownSum, totalMass, 1e-7, `${name}: category subtotal sum`);
    assert.equal(breakdown.total.complete, true, `${name}: complete mass breakdown`);
    assertClose(breakdown.total.totalMassKg, totalMass, 1e-7, `${name}: breakdown total`);
    assert.equal(api.getMassBreakdownCategory(breakdown, 'motors').items[0].quantity, expected.motorsQty);
    assert.equal(api.getMassBreakdownCategory(breakdown, 'propellers').items[0].quantity, expected.propQty);
    assert.equal(api.getMassBreakdownCategory(breakdown, 'esc').items[0].quantity, expected.escQty);
    assertClose(api.getMassBreakdownCategory(breakdown, 'esc').totalMassKg,
      config.esc.weightKg * expected.escQty);
    assert.equal(api.getMassBreakdownCategory(breakdown, 'battery').items[0].quantity, 1);
    assertClose(api.getMassBreakdownCategory(breakdown, 'battery').totalMassKg, config.battery.weightKg);
    const guardCategory = api.getMassBreakdownCategory(breakdown, 'guards');
    if (config.propeller.guardId) {
      const guard = api.resolvePropellerGuard(config.propeller.guardId);
      assert.equal(guardCategory.selected, true);
      assert.equal(guardCategory.items[0].quantity, expected.propQty);
      assertClose(guardCategory.totalMassKg, guard.weightKg * expected.propQty, 1e-9);
    } else {
      assert.equal(guardCategory.selected, false);
    }
    const accounting = api.calculateElectronicsAccounting(config);
    const electronicsCategory = api.getMassBreakdownCategory(breakdown, 'electronics');
    assert.equal(accounting.count, config.electronics.length);
    assertClose(accounting.completeMassKg, electronicsCategory.totalMassKg, 1e-9);
    assertClose(accounting.completePowerW, api.calculateElectronicsPowerW(config), 1e-9);
    assertClose(electronicsCategory.totalMassKg,
      config.electronics.reduce((sum, item) => sum + item.weightKg, 0), 1e-9);
    const requiredIds = required.map((item) => item.id);
    for (const id of requiredIds) {
      assert.equal(config.electronics.filter((item) => item.id === id).length, 1,
        `${name}: required electronics ${id} counted once`);
    }
    const view = api.buildMassBreakdownViewModel(config);
    assertClose(view.breakdown.total.totalMassKg, totalMass, 1e-7);
    assertClose(view.electronicsInfo.completeMassKg, accounting.completeMassKg, 1e-9);
    assert.ok(view.batteryInfo);
    assertClose(view.batteryInfo.batteryEnergyWh, api.calculateBatteryEnergyWh(config));
    assertHealthyConfiguration(config, name);
  }

  // Tank empty mass and liquid payload are each counted exactly once.
  const tankConfig = makeConfig({
    frame: vegaFrame, rotorCount: 6,
    motor: byId(api.motors, 'motor-m4012'),
    propeller: byId(api.propellers, 'propeller-vega-v280'),
    esc: byId(api.escs, 'esc-v70'),
    battery: byId(api.batteries, 'battery-b8-12000'),
    electronics: [...required, camera, multispectral],
    agriculturalModule: byId(api.agriculturalModules, 'tank-vega-10l'),
    payloadKg: 4.25,
  });
  const tankBreakdown = api.calculateMassBreakdown(tankConfig);
  assertClose(api.getMassBreakdownCategory(tankBreakdown, 'agriculturalModule').totalMassKg, 0.45);
  assertClose(api.getMassBreakdownCategory(tankBreakdown, 'liquidPayload').totalMassKg, 4.25);
  assert.equal(api.getMassBreakdownCategory(tankBreakdown, 'agriculturalModule').items[0].quantity, 1);
  assert.equal(api.getMassBreakdownCategory(tankBreakdown, 'liquidPayload').items[0].quantity, 1);
  assertClose(api.calculateTotalMass(tankConfig), 7.963 + 4.25, 1e-9);
  assertClose(tankConfig.payloadKg, 4.25, 1e-12, 'liquid payload mass remains single source');

  // Coaxial concepts keep catalogue electronics accounting but no total mass.
  const coaxial = deepFreeze({
    ...safeVega({ electronics: [...required, camera, multispectral] }),
    motor: byId(api.motors, 'motor-vega-coaxial-reinforced'),
    propeller: byId(api.propellers, 'propeller-vega-v300'),
  });
  const coaxialBreakdown = api.calculateMassBreakdown(coaxial);
  assert.equal(api.calculateTotalMass(coaxial), undefined);
  assert.equal(coaxialBreakdown.total.status, 'unavailable');
  assert.equal(coaxialBreakdown.total.totalMassKg, undefined);
  assert.equal(coaxialBreakdown.total.knownSubtotalKg, undefined);
  assertClose(coaxialBreakdown.frameStructure.totalMassKg, 1.5);
  const coaxialElectronics = api.calculateElectronicsAccounting(coaxial);
  assertClose(coaxialElectronics.completeMassKg, 0.273);
  assertClose(coaxialElectronics.completePowerW, 13.016);
  assert.equal(coaxialElectronics.electronicsMassSharePercent, undefined);
  assert.equal(api.calculateEstimatedFlightTimeMinutes(coaxial), undefined);

  // Unknown/invalid values never become fabricated zeros and estimated provenance persists.
  const missingMass = {
    ...camera, id: 'electronics-synthetic-missing-mass', name: 'Synthetic Missing Mass',
    weightKg: undefined,
  };
  const missingPower = {
    ...camera, id: 'electronics-synthetic-missing-power', name: 'Synthetic Missing Power',
    averagePowerW: undefined,
  };
  for (const [name, component, expectedMissing] of [
    ['mass', missingMass, 'mass'],
    ['power', missingPower, 'power'],
  ]) {
    const config = safeAster({ electronics: [...required, component] });
    const breakdown = api.calculateMassBreakdown(config);
    const accounting = api.calculateElectronicsAccounting(config);
    const unknownItem = api.getMassBreakdownCategory(breakdown, 'electronics')
      .items.find((item) => item.id === `electronics:${component.id}`);
    if (expectedMissing === 'mass') {
      assert.equal(unknownItem.totalMassKg, undefined);
      assert.equal(unknownItem.includedInTotal, false);
      assert.equal(breakdown.total.complete, false);
      assert.equal(breakdown.total.status, 'incomplete');
      assert.equal(accounting.completeMassKg, undefined);
      assertClose(accounting.knownMassSubtotalKg, 0.103);
      assertClose(accounting.knownPowerSubtotalW, 11.3);
      assert.equal(api.getDisplayResults(config).summary.estimatedFlightTimeMinutes, undefined);
    } else {
      assert.equal(breakdown.total.complete, true);
      assert.equal(accounting.powerComplete, false);
      assert.equal(accounting.completePowerW, undefined);
      assertClose(accounting.knownPowerSubtotalW, 5.3);
      assertClose(accounting.completeMassKg, 0.223);
      assert.equal(api.calculateEstimatedHoverPowerW(config), undefined);
      assert.equal(api.getDisplayResults(config).summary.estimatedFlightTimeMinutes, undefined);
    }
    const view = api.buildMassBreakdownViewModel(config);
    assert.equal(view.electronicsInfo.massComplete, expectedMissing !== 'mass');
    assert.equal(view.electronicsInfo.powerComplete, expectedMissing !== 'power');
    assert.match(view.total.valueText, expectedMissing === 'mass' ? /known subtotal/i : /^(?!.*known subtotal).*kg$/);
  }
  const estimatedConfig = safeVega({ electronics: [...required, camera, multispectral] });
  const estimatedAccounting = api.calculateElectronicsAccounting(estimatedConfig);
  const estimatedBreakdown = api.calculateMassBreakdown(estimatedConfig);
  assert.equal(estimatedAccounting.estimatedMass, true);
  assert.equal(estimatedAccounting.estimatedPower, true);
  assert.deepEqual(estimatedAccounting.estimatedComponentIds, [multispectral.id]);
  assert.equal(api.getMassBreakdownCategory(estimatedBreakdown, 'electronics').estimated, true);
  assert.equal(estimatedBreakdown.total.estimated, true);
  assert.equal(estimatedBreakdown.frameStructure.estimated, true);
  assert.equal(api.getMassBreakdownCategory(estimatedBreakdown, 'propellers').estimated, true);

  // Payload control model agrees with tank/payload accounting at all fill levels.
  const tank = byId(api.agriculturalModules, 'tank-vega-10l');
  for (const fraction of [0, 0.25, 0.5, 0.75, 1]) {
    const config = {
      ...safeVegaHexa({
        motor: byId(api.motors, 'motor-m4012'),
        propeller: byId(api.propellers, 'propeller-vega-v280'),
      }),
      agriculturalModule: tank,
      payloadKg: tank.capacityL * fraction,
    };
    const model = api.buildPayloadControlModel(config);
    assert.equal(model.mode, 'liquid');
    assert.equal(model.unit, 'L');
    assert.equal(model.capacityL, 10);
    assertClose(model.value, 10 * fraction);
    assertClose(model.liquidMassKg, 10 * fraction);
    assertClose(model.fillPercent, fraction * 100);
    assertClose(model.frameLoadPercent, (10 * fraction / 15) * 100);
    assert.equal(model.emptyTankMassKg, 0.45);
    assert.equal(model.emptyTankMassEstimated, true);
    assertClose(api.calculateTotalMass(config), 7.913 + 10 * fraction, 1e-9);
  }
  assert.equal(api.parsePayloadInput('liquid', 10.1, { max: 10, unit: 'L', tankName: 'Standard Tank' }).ok, false);
  assert.equal(api.parsePayloadInput('liquid', -1, { max: 10, unit: 'L' }).ok, false);
  assert.equal(api.parsePayloadInput('standard', 1.25, { max: 3, unit: 'kg' }).ok, true);
});

test('Multispectral boundary fixture: VEGA Hexa 23.963 kg warning/MTOW-valid vs 24.013 kg MTOW-invalid and reversible', () => {
  const config = structuredClone(api.configuration);
  const store = createStore(config);
  for (const action of [
    () => store.selectMission('custom'),
    () => store.setFrame('frame-aster-680'),
    () => store.setRotorCount(6),
    () => store.setMotor('motor-m5010'),
    () => store.setPropeller('propeller-vega-v300'),
    () => store.setEsc('esc-v70'),
    () => store.setBattery('battery-b12-16000'),
    () => store.setAgriculturalModule('tank-vega-15l'),
    () => store.setPayloadKg(13.25),
  ]) {
    actionOk(action());
  }
  assert.deepEqual(config.electronics.map((item) => item.id).sort(), [
    'electronics-camera', 'electronics-flight-controller',
    'electronics-gnss', 'electronics-rc-receiver',
  ]);
  assertClose(api.calculateTotalMass(config), 23.963, 1e-12);
  assert.equal(api.getConfigurationStatus(config).state, 'warning');
  assertClose(frameMargin(config), 0.037, 1e-12);
  assert.equal(api.validateConfiguration(config).some((message) => message.code === 'frame-mtow-exceeded'), false);
  const flightBefore = api.getDisplayResults(config).summary.estimatedFlightTimeMinutes;
  assert.ok(typeof flightBefore === 'number' && flightBefore > 0);
  const beforeSnapshot = snapshot(config);

  actionOk(store.setElectronicsSelected('electronics-multispectral-camera', true));
  assertClose(api.calculateTotalMass(config), 24.013, 1e-12);
  assert.equal(api.getConfigurationStatus(config).state, 'invalid');
  assertClose(frameMargin(config), -0.013, 1e-12);
  const mtowMessages = api.validateConfiguration(config)
    .filter((message) => message.code === 'frame-mtow-exceeded');
  assert.equal(mtowMessages.length, 1);
  assert.equal(mtowMessages[0].level, 'error');
  assert.equal(api.getDisplayResults(config).summary.estimatedFlightTimeMinutes, undefined,
    'displayed flight time must be unavailable on invalid MTOW configuration');
  assert.equal(api.calculateElectronicsAccounting(config).completeMassKg, 0.273);

  actionOk(store.setElectronicsSelected('electronics-multispectral-camera', false));
  assert.equal(snapshot(config), beforeSnapshot,
    'removing the sensor restores original configuration and calculated values');
  assert.equal(api.getConfigurationStatus(config).state, 'warning');
  assertClose(api.calculateTotalMass(config), 23.963, 1e-12);
  assertClose(frameMargin(config), 0.037, 1e-12);
  assert.ok(Math.abs(
    api.getDisplayResults(config).summary.estimatedFlightTimeMinutes - flightBefore,
  ) < 1e-9);
  assert.equal(api.validateConfiguration(config).some((message) => message.code === 'frame-mtow-exceeded'), false);
});

test('standard, multispectral and combined 3240 VEGA scenarios preserve expected matrices', () => {
  const layouts = [
    { frameId: 'frame-aster-680', layout: 'Quad', armCount: 4, tankIds: ['tank-vega-5l'] },
    {
      frameId: 'frame-aster-680', layout: 'Hexa', armCount: 6,
      tankIds: ['tank-vega-5l', 'tank-vega-10l', 'tank-vega-15l'],
    },
  ];
  const matrix = (includeMultispectral, payloadFraction = 0) => {
    const rows = [];
    const electronics = includeMultispectral
      ? [...required, camera, multispectral]
      : [...required, camera];
    for (const layout of layouts) {
      for (const motorId of ['motor-m3508', 'motor-m4012', 'motor-m5010']) {
        for (const propellerId of ['propeller-vega-v240', 'propeller-vega-v280', 'propeller-vega-v300']) {
          for (const escId of ['esc-v40', 'esc-v55', 'esc-v70']) {
            for (const batteryId of ['battery-b6-10000', 'battery-b8-12000', 'battery-b12-16000']) {
              for (const tankId of layout.tankIds) {
                const tank = byId(api.agriculturalModules, tankId);
                const payloadKg = tank.capacityL * payloadFraction;
                const config = {
                  mission: 'custom',
                  frame: byId(api.frames, layout.frameId),
                  rotorCount: layout.armCount,
                  motor: byId(api.motors, motorId),
                  propeller: byId(api.propellers, propellerId),
                  esc: byId(api.escs, escId),
                  battery: byId(api.batteries, batteryId),
                  electronics: [...electronics],
                  agriculturalModule: tank,
                  savedPayloadKg: 0,
                  payloadKg,
                };
                const status = api.getConfigurationStatus(config);
                const validation = api.validateConfiguration(config);
                const totalMass = api.calculateTotalMass(config);
                const massAccounting = api.getMassAccountingStatus(config);
                const display = api.getDisplayResults(config);
                const payloadModel = api.buildPayloadControlModel(config);
                const breakdown = api.calculateMassBreakdown(config);
                rows.push({
                  key: `${layout.layout}|${motorId}|${propellerId}|${escId}|${batteryId}|${tankId}`,
                  config,
                  status: status.state,
                  validation,
                  totalMass,
                  massAccounting,
                  display,
                  payloadModel,
                  breakdown,
                  liquidMassKg: payloadKg,
                  tankCapacityL: tank.capacityL,
                  fillFraction: payloadFraction,
                });
              }
            }
          }
        }
      }
    }
    return rows;
  };

  const standardMatrix = matrix(false);
  const msMatrix = matrix(true);
  assert.equal(standardMatrix.length, 324);
  assert.equal(msMatrix.length, 324);
  assert.equal(standardMatrix.filter((row) => row.status === 'valid').length, 111);
  assert.equal(standardMatrix.filter((row) => row.status === 'invalid').length, 213);
  assert.equal(msMatrix.filter((row) => row.status === 'valid').length, 111);
  assert.equal(msMatrix.filter((row) => row.status === 'invalid').length, 213);

  for (let index = 0; index < standardMatrix.length; index++) {
    const base = standardMatrix[index];
    const ms = msMatrix[index];
    assert.equal(base.key, ms.key);
    assert.equal(api.getConfigurationStatus(base.config).state, base.status);
    assertClose(ms.totalMass - base.totalMass, 0.050, 1e-9, `${base.key}: multispectral mass delta`);
    assertClose(
      api.calculateCurrentAndPower(ms.config).electronicsPowerW
        - api.calculateCurrentAndPower(base.config).electronicsPowerW,
      1.716,
      1e-9,
      `${base.key}: multispectral electronics power delta`,
    );
    assert.equal(base.validation.some((message) => message.code === 'calculation-data-missing'), false);
    assert.equal(ms.validation.some((message) => message.code === 'calculation-data-missing'), false);
    assert.equal(base.massAccounting.complete, true);
    assert.equal(ms.massAccounting.complete, true);
    assert.equal(base.breakdown.total.estimated, true);
    assert.equal(ms.breakdown.total.estimated, true);
    assert.equal(base.display.performanceProvenance.estimated, true);
    assert.equal(ms.display.performanceProvenance.estimated, true);
    assertClose(base.payloadModel.fillPercent, 0);
    assertClose(base.payloadModel.liquidMassKg, 0);
    const expectedFlightAvailable = base.status !== 'invalid'
      && base.massAccounting.complete;
    assert.equal(base.display.summary.estimatedFlightTimeMinutes !== undefined,
      expectedFlightAvailable, `${base.key}: standard flight-time availability`);
  }

  for (const matrixRows of [standardMatrix, msMatrix]) {
    const fullCounts = { valid: 0, warning: 0, invalid: 0, incomplete: 0 };
    for (const row of matrixRows) {
      fullCounts[api.getConfigurationStatus({
        ...row.config, payloadKg: row.tankCapacityL,
      }).state]++;
    }
    assert.deepEqual(fullCounts, { valid: 12, warning: 54, invalid: 258, incomplete: 0 });
  }

  let combinedRows = 0;
  const fractions = [0, 0.25, 0.5, 0.75, 1];
  for (const includeMultispectral of [false, true]) {
    const rows = includeMultispectral ? msMatrix : standardMatrix;
    for (const fraction of fractions) {
      for (const baseRow of rows) {
        const { config, tankCapacityL } = baseRow;
        const payloadKg = tankCapacityL * fraction;
        const rowConfig = { ...config, payloadKg };
        const totalMass = api.calculateTotalMass(rowConfig);
        const baseMass = baseRow.totalMass;
        assertClose(totalMass - baseMass, payloadKg, 1e-9,
          `${baseRow.key} @${fraction * 100}%: liquid mass counted once`);
        const model = api.buildPayloadControlModel(rowConfig);
        assert.equal(model.mode, 'liquid');
        assertClose(model.value, payloadKg);
        assertClose(model.liquidMassKg, payloadKg);
        assertClose(model.fillPercent, fraction * 100);
        const maxPayload = api.resolveFrameSpecificationForConfiguration(rowConfig).maxPayloadKg;
        assertClose(model.frameLoadPercent, (payloadKg / maxPayload) * 100);
        const status = api.getConfigurationStatus(rowConfig);
        const validation = api.validateConfiguration(rowConfig);
        assert.equal(validation.some((message) => message.code === 'calculation-data-missing'), false);
        const display = api.getDisplayResults(rowConfig);
        if (status.state === 'invalid') {
          assert.equal(display.summary.estimatedFlightTimeMinutes, undefined);
        } else {
          assert.ok(typeof display.summary.estimatedFlightTimeMinutes === 'number');
        }
        assert.equal(api.calculateMassBreakdown(rowConfig).total.estimated, true);
        combinedRows++;
      }
    }
  }
  assert.equal(combinedRows, 3240);
});

test('Aster 450 combinations, optional electronics and frame-family isolation remain intact', () => {
  const stateCounts = { valid: 0, warning: 0, invalid: 0, incomplete: 0 };
  let combinationCount = 0;
  for (const motorId of ASTER_MOTORS) {
    for (const propellerId of ASTER_PROPS) {
      for (const escId of ASTER_ESCS) {
        for (const batteryId of ASTER_BATTERIES) {
          const motor = byId(api.motors, motorId);
          const propeller = byId(api.propellers, propellerId);
          const esc = byId(api.escs, escId);
          const battery = byId(api.batteries, batteryId);
          const config = structuredClone(api.configuration);
          const store = createStore(config);
          actionOk(store.setFrame('frame-aster-450'));
          actionOk(store.setMotor(motorId));
          actionOk(store.setPropeller(propellerId));
          actionOk(store.setEsc(escId));
          actionOk(store.setBattery(batteryId));
          assert.equal(config.frame.id, 'frame-aster-450');
          assert.equal(config.motor.id, motorId);
          assert.equal(config.propeller.id, propellerId);
          assert.equal(config.esc.id, escId);
          assert.equal(config.battery.id, batteryId);
          assert.equal(config.electronics.length, 3);
          assert.equal(config.rotorCount, 4);
          const guard = propeller.guardId ? api.resolvePropellerGuard(propeller.guardId) : undefined;
          const expectedMass = 0.45 + motor.weightKg * 4 + propeller.weightKg * 4
            + (guard ? guard.weightKg * 4 : 0)
            + esc.weightKg + battery.weightKg + 0.103;
          assertClose(api.calculateTotalMass(config), expectedMass, 1e-9,
            `${motorId}/${propellerId}/${escId}/${batteryId}: total mass`);
          const breakdown = api.calculateMassBreakdown(config);
          assert.equal(api.getMassBreakdownCategory(breakdown, 'esc').items[0].quantity, 1,
            'Aster central 4-in-1 ESC quantity must remain one');
          assertClose(api.getMassBreakdownCategory(breakdown, 'esc').totalMassKg, esc.weightKg);
          assertClose(api.getMassBreakdownCategory(breakdown, 'motors').totalMassKg, motor.weightKg * 4);
          assertClose(api.getMassBreakdownCategory(breakdown, 'propellers').totalMassKg, propeller.weightKg * 4);
          if (guard) {
            assertClose(api.getMassBreakdownCategory(breakdown, 'guards').totalMassKg, guard.weightKg * 4);
          } else {
            assert.equal(api.getMassBreakdownCategory(breakdown, 'guards').selected, false);
          }
          const status = api.getConfigurationStatus(config).state;
          stateCounts[status]++;
          if (status !== 'valid') {
            assert.ok(['warning', 'invalid'].includes(status));
          }
          assertHealthyConfiguration(config, `aster/${motorId}/${propellerId}/${escId}/${batteryId}`);
          combinationCount++;
        }
      }
    }
  }
  assert.equal(combinationCount, 162);
  assert.deepEqual(stateCounts, { valid: 36, warning: 72, invalid: 54, incomplete: 0 });

  // Aster optional electronics dependency closure and totals.
  const optionalConfig = makeConfig();
  const store = createStore(optionalConfig);
  const gimbalWithoutCamera = store.setElectronicsSelected('electronics-gimbal', true);
  assert.equal(gimbalWithoutCamera.ok, false);
  assert.ok(gimbalWithoutCamera.missing.some((item) => item.id === 'electronics-camera'));
  actionOk(store.setElectronicsSelected('electronics-camera', true));
  actionOk(store.setElectronicsSelected('electronics-gimbal', true));
  actionOk(store.setElectronicsSelected('electronics-thermal-camera', true));
  actionOk(store.setElectronicsSelected('electronics-lidar', true));
  assertClose(api.calculateElectronicsMassKg(optionalConfig.electronics), 1.233);
  assertClose(api.calculateElectronicsPowerW(optionalConfig), 69.3);
  const removal = store.setElectronicsSelected('electronics-camera', false);
  assert.equal(removal.ok, true);
  assert.ok(removal.removed.some((item) => item.id === 'electronics-gimbal'));
  assert.equal(optionalConfig.electronics.some((item) => item.id === 'electronics-camera'), false);
  assert.equal(optionalConfig.electronics.some((item) => item.id === 'electronics-gimbal'), false);
  assert.equal(optionalConfig.electronics.some((item) => item.id === 'electronics-thermal-camera'), true);
  assert.equal(optionalConfig.electronics.some((item) => item.id === 'electronics-lidar'), true);

  // No cross-family leakage through store or availability.
  const asterStoreConfig = structuredClone(api.configuration);
  const asterStore = createStore(asterStoreConfig);
  actionOk(asterStore.setFrame('frame-aster-450'));
  for (const [method, id] of [
    ['setMotor', 'motor-m4012'],
    ['setPropeller', 'propeller-vega-v280'],
    ['setEsc', 'esc-v40'],
    ['setBattery', 'battery-b6-10000'],
    ['setElectronicsSelected', 'electronics-multispectral-camera'],
  ]) {
    const result = method === 'setElectronicsSelected'
      ? asterStore[method](id, true)
      : asterStore[method](id);
    assert.equal(result.ok, false, `Aster rejected ${id}`);
  }
  assert.equal(asterStore.setAgriculturalModule('tank-vega-5l').ok, false);
  const vegaStoreConfig = structuredClone(api.configuration);
  const vegaStore = createStore(vegaStoreConfig);
  actionOk(vegaStore.setFrame('frame-aster-680'));
  actionOk(vegaStore.setRotorCount(4));
  for (const [method, id] of [
    ['setMotor', 'motor-m2814'],
    ['setPropeller', 'propeller-p9045'],
    ['setEsc', 'esc-v35'],
    ['setBattery', 'battery-b4-4000'],
    ['setElectronicsSelected', 'electronics-thermal-camera'],
    ['setElectronicsSelected', 'electronics-gimbal'],
    ['setElectronicsSelected', 'electronics-lidar'],
  ]) {
    const result = method === 'setElectronicsSelected'
      ? vegaStore[method](id, true)
      : vegaStore[method](id);
    assert.equal(result.ok, false, `VEGA rejected ${id}`);
  }
});

test('configuration transitions leave no stale, duplicated or incompatible components', () => {
  // Aster -> VEGA -> Aster.
  {
    const config = structuredClone(api.configuration);
    const store = createStore(config);
    actionOk(store.selectMission('custom'));
    actionOk(store.setFrame('frame-aster-450'));
    actionOk(store.setMotor('motor-m2814'));
    actionOk(store.setPropeller('propeller-p9045'));
    actionOk(store.setEsc('esc-v35'));
    actionOk(store.setBattery('battery-b4-4000'));
    actionOk(store.setElectronicsSelected('electronics-camera', true));
    actionOk(store.setElectronicsSelected('electronics-gimbal', true));
    const toVega = store.setFrame('frame-aster-680');
    assert.equal(toVega.ok, true);
    assert.equal(config.frame.id, 'frame-aster-680');
    assert.equal(config.motor, undefined);
    assert.equal(config.propeller, undefined);
    assert.equal(config.esc, undefined);
    assert.equal(config.battery, undefined);
    assert.equal(config.electronics.some((item) => item.id === 'electronics-gimbal'), false);
    assert.equal(config.electronics.filter((item) => item.id === 'electronics-camera').length, 1);
    assertHealthyConfiguration(config, 'Aster->VEGA');
    const backToAster = store.setFrame('frame-aster-450');
    assert.equal(backToAster.ok, true);
    assert.equal(config.frame.id, 'frame-aster-450');
    assert.equal(config.electronics.some((item) => item.id === 'electronics-gimbal'), false);
    assert.equal(config.electronics.filter((item) => item.id === 'electronics-camera').length, 1);
    assertClose(api.calculateTotalMass(config), 0.45 + 0.103 + 0.12, 1e-9);
    assert.equal(api.getConfigurationStatus(config).state, 'incomplete');
    assertHealthyConfiguration(config, 'VEGA->Aster');
  }

  // VEGA Core -> Quad -> Hexa -> Core.
  {
    const config = structuredClone(api.configuration);
    const store = createStore(config);
    actionOk(store.selectMission('agriculture'));
    actionOk(store.setFrame('frame-aster-680'));
    assert.equal(api.getConfigurationStatus(config).state, 'incomplete');
    const coreBreakdown = api.calculateMassBreakdown(config);
    assertClose(coreBreakdown.frameStructure.knownSubtotalKg, 0.58);
    assert.equal(coreBreakdown.frameStructure.complete, false);
    assert.equal(api.getMassAccountingStatus(config).missing.includes('Frame structure layout'), true);
    actionOk(store.setRotorCount(4));
    actionOk(store.setMotor('motor-m3508'));
    actionOk(store.setPropeller('propeller-vega-v240'));
    actionOk(store.setEsc('esc-v40'));
    actionOk(store.setBattery('battery-b6-10000'));
    actionOk(store.setAgriculturalModule('tank-vega-5l'));
    actionOk(store.setElectronicsSelected('electronics-multispectral-camera', true));
    const quadMass = api.calculateTotalMass(config);
    assertClose(api.calculateMassBreakdown(config).frameStructure.totalMassKg, 1.5);
    assert.equal(api.getMassBreakdownCategory(api.calculateMassBreakdown(config), 'esc').items[0].quantity, 4);
    assert.equal(api.getMassBreakdownCategory(api.calculateMassBreakdown(config), 'motors').items[0].quantity, 4);
    actionOk(store.setRotorCount(6));
    assertClose(api.calculateMassBreakdown(config).frameStructure.totalMassKg, 1.95);
    assert.equal(api.getMassBreakdownCategory(api.calculateMassBreakdown(config), 'esc').items[0].quantity, 6);
    assert.equal(api.getMassBreakdownCategory(api.calculateMassBreakdown(config), 'motors').items[0].quantity, 6);
    assert.equal(config.electronics.some((item) => item.id === 'electronics-multispectral-camera'), true);
    assert.equal(config.agriculturalModule.id, 'tank-vega-5l');
    assertHealthyConfiguration(config, 'VEGA Hexa');
    const backToCore = store.setRotorCount(undefined);
    assert.equal(backToCore.ok, true);
    assert.equal(config.rotorCount, undefined);
    assert.equal(config.motor, undefined);
    assert.equal(config.propeller, undefined);
    assert.equal(config.esc, undefined);
    assert.equal(config.battery, undefined);
    assert.equal(config.agriculturalModule, undefined);
    assert.equal(config.electronics.some((item) => item.id === 'electronics-multispectral-camera'), false);
    assert.deepEqual(config.electronics.map((item) => item.id).sort(), [
      'electronics-camera', 'electronics-flight-controller',
      'electronics-gnss', 'electronics-rc-receiver',
    ]);
    assert.equal(api.validateConfiguration(config).some((message) => message.code === 'calculation-data-missing'), true);
    assert.equal(api.getConfigurationStatus(config).state, 'incomplete');
    assert.ok(quadMass > 0);
    assertHealthyConfiguration(config, 'VEGA Core');
  }

  // Standard -> Coaxial -> Standard.
  {
    const config = structuredClone(api.configuration);
    const store = createStore(config);
    actionOk(store.selectMission('agriculture'));
    actionOk(store.setFrame('frame-aster-680'));
    actionOk(store.setRotorCount(4));
    actionOk(store.setMotor('motor-m4012'));
    actionOk(store.setPropeller('propeller-vega-v280'));
    actionOk(store.setEsc('esc-v55'));
    actionOk(store.setBattery('battery-b6-10000'));
    actionOk(store.setElectronicsSelected('electronics-multispectral-camera', true));
    const standardMass = api.calculateTotalMass(config);
    const standardFlight = api.getDisplayResults(config).summary.estimatedFlightTimeMinutes;
    assert.equal(api.getConfigurationStatus(config).state, 'valid');
    assertClose(standardMass, 5.183, 1e-9);
    actionOk(store.setMotor('motor-vega-coaxial-reinforced'));
    assert.equal(config.motor.coaxial, true);
    assert.equal(api.calculateTotalMass(config), undefined);
    assert.equal(api.calculateEstimatedHoverPowerW(config), undefined);
    assert.equal(api.calculateEstimatedFlightTimeMinutes(config), undefined);
    assert.equal(api.getDisplayResults(config).summary.estimatedFlightTimeMinutes, undefined);
    assert.equal(api.calculateMassBreakdown(config).total.status, 'unavailable');
    assert.ok(api.validateConfiguration(config).some((message) => message.code === 'coaxial-concept-unavailable'));
    assert.equal(api.evaluateBatteryCompatibility(config, config.battery).state, 'unverified');
    assertClose(api.calculateElectronicsAccounting(config).completeMassKg, 0.273);
    assert.equal(config.electronics.filter((item) => item.id === 'electronics-multispectral-camera').length, 1);
    assert.equal(config.electronics.filter((item) => item.id === 'electronics-camera').length, 1);
    actionOk(store.setMotor('motor-m4012'));
    assert.equal(config.motor.coaxial, undefined);
    assertClose(api.calculateTotalMass(config), standardMass, 1e-9);
    assertClose(api.getDisplayResults(config).summary.estimatedFlightTimeMinutes, standardFlight, 1e-9);
    assert.equal(api.getConfigurationStatus(config).state, 'valid');
    assert.equal(api.validateConfiguration(config).some((message) => message.code === 'coaxial-concept-unavailable'), false);
    assertHealthyConfiguration(config, 'coaxial restart');
  }

  // Agriculture -> Custom -> Agriculture.
  {
    const config = structuredClone(api.configuration);
    const store = createStore(config);
    actionOk(store.selectMission('agriculture'));
    actionOk(store.setFrame('frame-aster-680'));
    actionOk(store.setRotorCount(6));
    actionOk(store.setMotor('motor-m4012'));
    actionOk(store.setPropeller('propeller-vega-v280'));
    actionOk(store.setEsc('esc-v70'));
    actionOk(store.setBattery('battery-b8-12000'));
    actionOk(store.setAgriculturalModule('tank-vega-10l'));
    actionOk(store.setPayloadKg(2.5));
    actionOk(store.setElectronicsSelected('electronics-multispectral-camera', true));
    const selectionsSnapshot = () => snapshot({ ...config, mission: undefined });
    const before = selectionsSnapshot();
    const mass = api.calculateTotalMass(config);
    const state = api.getConfigurationStatus(config).state;
    const toCustom = store.selectMission('custom');
    assert.equal(toCustom.ok, true);
    assert.equal(config.mission, 'custom');
    assert.equal(selectionsSnapshot(), before);
    const backToAgriculture = store.selectMission('agriculture');
    assert.equal(backToAgriculture.ok, true);
    assert.equal(config.mission, 'agriculture');
    assert.equal(selectionsSnapshot(), before);
    assert.equal(api.getConfigurationStatus(config).state, state);
    assertClose(api.calculateTotalMass(config), mass, 1e-9);
    assert.equal(config.agriculturalModule.id, 'tank-vega-10l');
    assert.equal(config.payloadKg, 2.5);
    assertHealthyConfiguration(config, 'mission round-trip');
  }

  // Battery, ESC, motor and propeller replacements.
  {
    const config = structuredClone(api.configuration);
    const store = createStore(config);
    actionOk(store.selectMission('custom'));
    actionOk(store.setFrame('frame-aster-450'));
    actionOk(store.setMotor('motor-m2814'));
    actionOk(store.setPropeller('propeller-p9045'));
    actionOk(store.setEsc('esc-v35'));
    actionOk(store.setBattery('battery-b4-4000'));
    const baseMass = api.calculateTotalMass(config);
    actionOk(store.setBattery('battery-b4-6000'));
    assertClose(api.calculateTotalMass(config) - baseMass, 0.18, 1e-9);
    assertClose(api.calculateBatteryEnergyWh(config), 88.8);
    actionOk(store.setBattery('battery-b4-4000'));
    assertClose(api.calculateTotalMass(config), baseMass, 1e-9);
    actionOk(store.setEsc('esc-v45'));
    assertClose(api.calculateTotalMass(config) - baseMass, byId(api.escs, 'esc-v45').weightKg - 0.03);
    assert.equal(api.getMassBreakdownCategory(api.calculateMassBreakdown(config), 'esc').items[0].quantity, 1);
    actionOk(store.setEsc('esc-v35'));
    actionOk(store.setMotor('motor-m3110'));
    assertClose(api.calculateTotalMass(config) - baseMass,
      (byId(api.motors, 'motor-m3110').weightKg - byId(api.motors, 'motor-m2814').weightKg) * 4);
    actionOk(store.setMotor('motor-m2814'));
    actionOk(store.setPropeller('propeller-p9045-guarded'));
    const guard = api.resolvePropellerGuard('propguard-compact-9in');
    assertClose(api.calculateTotalMass(config) - baseMass, guard.weightKg * 4, 1e-9);
    assert.equal(api.getMassBreakdownCategory(api.calculateMassBreakdown(config), 'guards').selected, true);
    actionOk(store.setPropeller('propeller-p8038-3-guarded'));
    const guard8 = api.resolvePropellerGuard('propguard-compact-8in');
    const threeBlade = byId(api.propellers, 'propeller-p8038-3-guarded');
    const twoBlade = byId(api.propellers, 'propeller-p9045');
    assertClose(api.calculateTotalMass(config) - baseMass,
      (threeBlade.weightKg - twoBlade.weightKg) * 4 + guard8.weightKg * 4, 1e-9);
    actionOk(store.setPropeller('propeller-p9045'));
    assertClose(api.calculateTotalMass(config), baseMass, 1e-9);
    assert.equal(api.getMassBreakdownCategory(api.calculateMassBreakdown(config), 'guards').selected, false);
    assertHealthyConfiguration(config, 'component replacements');
  }

  // Tank installation, clamping, replacement and removal.
  {
    const config = structuredClone(api.configuration);
    const store = createStore(config);
    actionOk(store.selectMission('agriculture'));
    actionOk(store.setFrame('frame-aster-680'));
    actionOk(store.setRotorCount(6));
    actionOk(store.setMotor('motor-m4012'));
    actionOk(store.setPropeller('propeller-vega-v280'));
    actionOk(store.setEsc('esc-v70'));
    actionOk(store.setBattery('battery-b8-12000'));
    actionOk(store.setPayloadKg(1.2));
    actionOk(store.setAgriculturalModule('tank-vega-10l'));
    assert.equal(config.payloadKg, 0);
    assert.equal(config.savedPayloadKg, 1.2);
    const baseWithoutTank = 7.463;
    actionOk(store.setPayloadKg(7));
    assertClose(api.calculateTotalMass(config), baseWithoutTank + 0.45 + 7, 1e-9);
    const replacement = store.setAgriculturalModule('tank-vega-5l');
    assert.equal(replacement.ok, true);
    assert.match(replacement.notice ?? '', /limited from 7\.0 L to 5\.0 L/i);
    assert.equal(config.agriculturalModule.id, 'tank-vega-5l');
    assert.equal(config.payloadKg, 5);
    assertClose(api.calculateTotalMass(config), baseWithoutTank + 0.28 + 5, 1e-9);
    actionOk(store.setAgriculturalModule(undefined));
    assert.equal(config.agriculturalModule, undefined);
    assert.equal(config.savedPayloadKg, undefined);
    assert.equal(config.payloadKg, 1.2);
    assertClose(api.calculateTotalMass(config), baseWithoutTank + 1.2, 1e-9);
    assert.equal(api.validateConfiguration(config).some((message) => message.code === 'tank-capacity-exceeded'), false);
    assertHealthyConfiguration(config, 'tank install/remove');
  }

  // Multispectral installation/removal and VEGA Quad/Hexa ESC quantities.
  {
    const config = structuredClone(api.configuration);
    const store = createStore(config);
    actionOk(store.selectMission('custom'));
    actionOk(store.setFrame('frame-aster-680'));
    actionOk(store.setRotorCount(4));
    actionOk(store.setMotor('motor-m4012'));
    actionOk(store.setPropeller('propeller-vega-v280'));
    actionOk(store.setEsc('esc-v55'));
    actionOk(store.setBattery('battery-b6-10000'));
    const withoutMs = api.calculateTotalMass(config);
    actionOk(store.setElectronicsSelected('electronics-multispectral-camera', true));
    assertClose(api.calculateTotalMass(config) - withoutMs, 0.05, 1e-9);
    assertClose(api.calculateElectronicsPowerW(config), 13.016);
    actionOk(store.setElectronicsSelected('electronics-multispectral-camera', false));
    assertClose(api.calculateTotalMass(config), withoutMs, 1e-9);
    assertClose(api.calculateElectronicsPowerW(config), 11.3);
    assert.equal(config.electronics.filter((item) => item.id === 'electronics-camera').length, 1);
    assert.equal(api.getMassBreakdownCategory(api.calculateMassBreakdown(config), 'esc').items[0].quantity, 4);
    assert.equal(api.getMassBreakdownCategory(api.calculateMassBreakdown(config), 'esc').items[0].totalMassKg,
      byId(api.escs, 'esc-v55').weightKg * 4);
    actionOk(store.setRotorCount(6));
    assert.equal(api.getMassBreakdownCategory(api.calculateMassBreakdown(config), 'esc').items[0].quantity, 6);
    assert.equal(api.getMassBreakdownCategory(api.calculateMassBreakdown(config), 'esc').items[0].totalMassKg,
      byId(api.escs, 'esc-v55').weightKg * 6);
    assertHealthyConfiguration(config, 'multispectral/ESC transition');
  }
});
