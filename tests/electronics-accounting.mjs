import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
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
  'data/frames',
  'data/motors',
  'data/propellers',
  'data/escs',
  'data/batteries',
  'data/electronics',
  'data/agriculturalModules',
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
const gimbal = byId(api.electronics, 'electronics-gimbal');
const lidar = byId(api.electronics, 'electronics-lidar');
const multispectral = byId(api.electronics, 'electronics-multispectral-camera');
const frame450 = byId(api.frames, 'frame-aster-450');
const vegaFrame = byId(api.frames, 'frame-aster-680');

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

const safeAster = () => makeConfig();

const safeVega = (electronics = [...required, camera]) => makeConfig({
  frame: vegaFrame,
  rotorCount: 4,
  motor: byId(api.motors, 'motor-m4012'),
  propeller: byId(api.propellers, 'propeller-vega-v280'),
  esc: byId(api.escs, 'esc-v55'),
  battery: byId(api.batteries, 'battery-b6-10000'),
  electronics,
});

const safeVegaWithMultispectral = () =>
  safeVega([...required, camera, multispectral]);

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const nested of Object.values(value)) deepFreeze(nested);
  return value;
}

function actionOk(result) {
  assert.equal(result.ok, true, result.reason);
  return result;
}

test('electronics inventory preserves all eight existing records and provenance', () => {
  assert.deepEqual(api.electronics.map((item) => item.id), [
    'electronics-flight-controller',
    'electronics-gnss',
    'electronics-rc-receiver',
    'electronics-camera',
    'electronics-thermal-camera',
    'electronics-gimbal',
    'electronics-lidar',
    'electronics-multispectral-camera',
  ]);
  const expected = {
    'electronics-flight-controller': ['Flight Controller', 0.05, 3, 5, true],
    'electronics-gnss': ['GNSS Module', 0.035, 1.5, 5, true],
    'electronics-rc-receiver': ['RC Receiver', 0.018, 0.8, 5, true],
    'electronics-camera': ['Camera', 0.12, 6, 12, false],
    'electronics-thermal-camera': ['Thermal Camera', 0.28, 12, 12, false],
    'electronics-gimbal': ['Gimbal', 0.48, 18, 12, false],
    'electronics-lidar': ['LiDAR', 0.25, 28, 24, false],
    'electronics-multispectral-camera': ['Multispectral Camera', 0.050, 1.716, 5.2, false],
  };
  for (const item of api.electronics) {
    const [name, mass, power, voltage, isRequired] = expected[item.id];
    assert.equal(item.name, name);
    assert.equal(item.weightKg, mass);
    assert.equal(item.averagePowerW, power);
    assert.equal(item.operatingVoltage, voltage);
    assert.equal(item.required, isRequired);
    assert.equal(item.specificationsUnavailable, undefined);
  }
  assert.equal(multispectral.integratedSensorExtension, true);
  const standard = api.resolveSpecificationMetadata(
    'electronics', 'electronics-camera', 'weightKg',
  );
  assert.equal(standard.sourceType, 'CATALOGUE_DEFAULT');
  assert.equal(standard.estimated, false);
  for (const [field, unit] of [['weightKg', 'kg'], ['averagePowerW', 'W'], ['operatingVoltage', 'V']]) {
    const metadata = api.resolveSpecificationMetadata('electronics', multispectral.id, field);
    assert.equal(metadata.sourceType, 'PROJECT_ESTIMATE');
    assert.equal(metadata.verificationStatus, 'estimated');
    assert.equal(metadata.estimated, true);
    assert.equal(metadata.unit, unit);
    assert.match(metadata.sourceReference, /https:\/\/www\.mapir\.camera\/products\/survey3w-camera-red-green-nir-rgn-ndvi/);
    assert.match(metadata.note, /50 g without internal battery/i);
    assert.match(metadata.note, /0\.33 A at 5\.2 V/i);
    assert.match(metadata.note, /continuous active capture and external power/i);
    assert.match(metadata.note, /not an exact MAPIR product/i);
    assert.match(metadata.note, /manufacturer verification.*not claimed/i);
  }
});

test('required electronics baseline mass and power match 0.103 kg and 5.3 W', () => {
  const config = makeConfig();
  const accounting = api.calculateElectronicsAccounting(config);
  assert.equal(accounting.count, 3);
  assert.deepEqual(accounting.installedComponents.map((item) => item.id), [
    'electronics-flight-controller', 'electronics-gnss', 'electronics-rc-receiver',
  ]);
  assertClose(accounting.knownMassSubtotalKg, 0.103);
  assertClose(accounting.completeMassKg, 0.103);
  assert.equal(accounting.massComplete, true);
  assertClose(accounting.knownPowerSubtotalW, 5.3);
  assertClose(accounting.completePowerW, 5.3);
  assert.equal(accounting.powerComplete, true);
  assert.deepEqual(accounting.missingMass, []);
  assert.deepEqual(accounting.missingPower, []);
  assert.deepEqual(accounting.missingVoltage, []);
  assert.equal(accounting.estimatedMass, false);
  assert.equal(accounting.estimatedPower, false);
  assertClose(accounting.electronicsMassSharePercent,
    (0.103 / api.calculateTotalMass(config)) * 100);
  assertClose(api.calculateElectronicsMassKg(config.electronics), 0.103);
  assertClose(api.calculateElectronicsPowerW(config), 5.3);
  assertClose(api.calculateKnownElectronicsPowerW(config.electronics), 5.3);
});

test('optional Aster selections add and remove exactly once with the RGB camera baseline', () => {
  const config = structuredClone(api.configuration);
  const store = api.createConfigurationStore(config, { confirm: () => true });
  actionOk(store.setFrame('frame-aster-450'));
  for (const [id, mass, power] of [
    ['electronics-camera', 0.223, 11.3],
    ['electronics-thermal-camera', 0.383, 17.3],
    ['electronics-lidar', 0.353, 33.3],
  ]) {
    actionOk(store.setElectronicsSelected(id, true));
    assert.equal(config.electronics.filter((item) => item.id === id).length, 1);
    const accounting = api.calculateElectronicsAccounting(config);
    assertClose(accounting.completeMassKg, mass);
    assertClose(accounting.completePowerW, power);
    assert.equal(new Set(config.electronics.map((item) => item.id)).size, config.electronics.length,
      'no duplicate electronics entries after selecting an optional item');
    actionOk(store.setElectronicsSelected(id, false));
    assert.equal(config.electronics.some((item) => item.id === id), false);
  }
  const emptyAccounting = api.calculateElectronicsAccounting(config);
  assertClose(emptyAccounting.completeMassKg, 0.103);
  assertClose(emptyAccounting.completePowerW, 5.3);
});

test('gimbal requires Camera, and removing Camera removes Gimbal through reconciliation', () => {
  const config = makeConfig();
  const store = api.createConfigurationStore(config, { confirm: () => true });
  const blocked = store.setElectronicsSelected('electronics-gimbal', true);
  assert.equal(blocked.ok, false);
  assert.equal(config.electronics.some((item) => item.id === 'electronics-gimbal'), false);

  actionOk(store.setElectronicsSelected('electronics-camera', true));
  actionOk(store.setElectronicsSelected('electronics-gimbal', true));
  assert.equal(config.electronics.filter((item) => item.id === 'electronics-camera').length, 1);
  assert.equal(config.electronics.filter((item) => item.id === 'electronics-gimbal').length, 1);
  assertClose(api.calculateElectronicsMassKg(config.electronics), 0.703);
  assertClose(api.calculateElectronicsPowerW(config), 29.3);

  const removal = store.setElectronicsSelected('electronics-camera', false);
  assert.equal(removal.ok, true);
  assert.ok(removal.removed.some((item) => item.id === 'electronics-gimbal'));
  assert.equal(config.electronics.some((item) => item.id === 'electronics-camera'), false);
  assert.equal(config.electronics.some((item) => item.id === 'electronics-gimbal'), false);
  assertClose(api.calculateElectronicsMassKg(config.electronics), 0.103);
  assertClose(api.calculateElectronicsPowerW(config), 5.3);
});

test('VEGA auto-installs required RGB camera once and never duplicates required electronics', () => {
  const config = structuredClone(api.configuration);
  const store = api.createConfigurationStore(config, { confirm: () => true });
  actionOk(store.selectMission('custom'));
  actionOk(store.setFrame('frame-aster-680'));
  assert.deepEqual(config.electronics.map((item) => item.id).sort(), [
    'electronics-camera', 'electronics-flight-controller',
    'electronics-gnss', 'electronics-rc-receiver',
  ]);
  assert.equal(config.electronics.filter((item) => item.id === 'electronics-camera').length, 1);
  assertClose(api.calculateElectronicsMassKg(config.electronics), 0.223);
  assertClose(api.calculateElectronicsPowerW(config), 11.3);

  const repeatedFrame = store.setFrame('frame-aster-680');
  assert.equal(repeatedFrame.ok, true);
  assert.equal(config.electronics.length, 4);
  actionOk(store.setRotorCount(6));
  actionOk(store.setMotor('motor-m5010'));
  actionOk(store.setPropeller('propeller-vega-v280'));
  actionOk(store.setEsc('esc-v70'));
  actionOk(store.setBattery('battery-b6-10000'));
  actionOk(store.setMotor('motor-vega-coaxial-reinforced'));
  actionOk(store.setMotor('motor-m5010'));
  actionOk(store.setRotorCount(4));
  actionOk(store.setFrame('frame-aster-450'));
  actionOk(store.setFrame('frame-aster-680'));
  for (const component of required) {
    assert.equal(config.electronics.filter((item) => item.id === component.id).length, 1,
      `${component.id} is counted exactly once`);
  }
  assert.equal(config.electronics.filter((item) => item.id === 'electronics-camera').length, 1);
  assert.equal(new Set(config.electronics.map((item) => item.id)).size, config.electronics.length);

  const removal = store.setElectronicsSelected('electronics-camera', false);
  assert.equal(removal.ok, false);
  assert.match(removal.reason, /required/i);
  assert.equal(config.electronics.some((item) => item.id === 'electronics-camera'), true);
});

test('Multispectral Camera uses reference-estimate specs, totals 0.273 kg / 13.016 W, and does not suppress estimates', () => {
  const config = safeVegaWithMultispectral();
  const accounting = api.calculateElectronicsAccounting(config);
  assert.equal(accounting.count, 5);
  assertClose(accounting.knownMassSubtotalKg, 0.273);
  assertClose(accounting.completeMassKg, 0.273);
  assert.equal(accounting.massComplete, true);
  assertClose(accounting.knownPowerSubtotalW, 13.016);
  assertClose(accounting.completePowerW, 13.016);
  assert.equal(accounting.powerComplete, true);
  assert.equal(accounting.estimatedMass, true);
  assert.equal(accounting.estimatedPower, true);
  assert.deepEqual(accounting.estimatedComponentIds, [multispectral.id]);
  assert.deepEqual(accounting.estimatedSpecificationFields, [
    `electronics.${multispectral.id}.weightKg`,
    `electronics.${multispectral.id}.averagePowerW`,
    `electronics.${multispectral.id}.operatingVoltage`,
  ]);
  assert.equal(accounting.missingMass.length, 0);
  assert.equal(accounting.missingPower.length, 0);
  assert.equal(accounting.missingVoltage.length, 0);
  assert.ok(accounting.electronicsMassSharePercent > 0);
  const multispectralRow = accounting.installedComponents.find((item) => item.id === multispectral.id);
  assert.equal(multispectralRow.massEstimated, true);
  assert.equal(multispectralRow.powerEstimated, true);
  assert.equal(multispectralRow.voltageEstimated, true);
  assert.equal(multispectralRow.massStatus, 'estimated');
  assert.match(multispectralRow.note, /MAPIR Survey3W RGN/i);
  assert.equal(api.getConfigurationStatus(config).state, 'valid');
  assert.equal(api.validateConfiguration(config).some((message) => message.code === 'calculation-data-missing'), false);
  assert.ok(api.calculateEstimatedHoverPowerW(config) > 0);
  assert.ok(api.calculateEstimatedFlightTimeMinutes(config) > 0);

  const withoutMultispectral = safeVega();
  assertClose(
    api.calculateTotalMass(config) - api.calculateTotalMass(withoutMultispectral),
    0.050,
  );
  assertClose(
    api.calculateCurrentAndPower(config).electronicsPowerW
      - api.calculateCurrentAndPower(withoutMultispectral).electronicsPowerW,
    1.716,
  );
  const removed = api.calculateElectronicsAccounting(withoutMultispectral);
  assertClose(removed.completeMassKg, 0.223);
  assertClose(removed.completePowerW, 11.3);
  assert.equal(removed.estimatedMass, false);
  assert.equal(removed.estimatedPower, false);
});

test('synthetic missing mass keeps known subtotals, suppresses mass-dependent estimates and is never zero', () => {
  const missingMass = {
    ...camera, id: 'electronics-synthetic-missing-mass', name: 'Synthetic Missing Mass',
    weightKg: undefined,
  };
  const config = makeConfig({ electronics: [...required, missingMass] });
  const accounting = api.calculateElectronicsAccounting(config);
  assert.equal(accounting.count, 4);
  assertClose(accounting.knownMassSubtotalKg, 0.103);
  assert.equal(accounting.massComplete, false);
  assert.equal(accounting.completeMassKg, undefined);
  assert.deepEqual(accounting.missingMass, ['Synthetic Missing Mass']);
  assertClose(accounting.knownPowerSubtotalW, 11.3);
  assertClose(accounting.completePowerW, 11.3);
  assert.equal(accounting.powerComplete, true);
  assert.equal(accounting.electronicsMassSharePercent, undefined);
  assert.equal(accounting.totalMassKg, undefined);
  const row = accounting.installedComponents.find((item) => item.id === missingMass.id);
  assert.equal(row.missingMass, true);
  assert.equal(row.massStatus, 'unknown');
  assert.equal(row.massKg, undefined);
  assert.equal(Object.hasOwn(row, 'massKg'), false, 'missing mass is omitted rather than set to zero');

  const massStatus = api.getMassAccountingStatus(config);
  assert.equal(massStatus.complete, false);
  assert.ok(massStatus.missing.includes('Synthetic Missing Mass'));
  assert.equal(api.calculateEstimatedHoverPowerW(config), undefined);
  assert.equal(api.calculateEstimatedFlightTimeMinutes(config), undefined);
  const display = api.getDisplayResults(config);
  assert.equal(display.summary.estimatedFlightTimeMinutes, undefined);
  assert.ok(api.calculateBatteryEnergyWh(config) > 0);

  const view = api.buildMassBreakdownViewModel(config);
  const info = view.electronicsInfo;
  assert.equal(info.massComplete, false);
  assert.equal(info.completeMassKg, undefined);
  assertClose(info.knownMassSubtotalKg, 0.103);
  assertClose(info.completePowerW, 11.3);
  const componentRow = info.rows.find((item) => item.id === `electronics:${missingMass.id}`);
  assert.equal(componentRow.valueText, 'Unavailable');
  assert.equal(componentRow.status, 'unavailable');
  assert.equal(componentRow.valueText.includes('0 kg'), false);
  const massRow = info.rows.find((item) => item.id === 'electronics:summary-mass');
  assert.equal(massRow.status, 'incomplete');
  assert.match(massRow.valueText, /known subtotal \(incomplete\)/i);
  assert.equal(info.rows.find((item) => item.id === 'electronics:summary-share').valueText, 'Unavailable');
  assert.match(view.total.valueText, /known subtotal/i);
  assert.ok(view.batteryInfo);
  assert.equal(view.batteryInfo.rows.find((item) => item.label === 'Battery mass share').valueText, 'Unavailable');
  assertClose(view.batteryInfo.batteryEnergyWh, 59.2);
});

test('synthetic missing power and voltage preserve known values without fabricated zero', () => {
  const missingPower = {
    ...camera, id: 'electronics-synthetic-missing-power', name: 'Synthetic Missing Power',
    averagePowerW: undefined,
  };
  const powerConfig = makeConfig({ electronics: [...required, missingPower] });
  const powerAccounting = api.calculateElectronicsAccounting(powerConfig);
  assert.equal(powerAccounting.massComplete, true);
  assertClose(powerAccounting.completeMassKg, 0.223);
  assert.equal(powerAccounting.powerComplete, false);
  assertClose(powerAccounting.knownPowerSubtotalW, 5.3);
  assert.equal(powerAccounting.completePowerW, undefined);
  assert.deepEqual(powerAccounting.missingPower, ['Synthetic Missing Power']);
  assert.equal(powerAccounting.missingMass.length, 0);
  assert.ok(powerAccounting.electronicsMassSharePercent > 0);
  const row = powerAccounting.installedComponents.find((item) => item.id === missingPower.id);
  assert.equal(row.missingPower, true);
  assert.equal(row.powerStatus, 'unknown');
  assert.equal(Object.hasOwn(row, 'averagePowerW'), false);
  const currentPower = api.calculateCurrentAndPower(powerConfig);
  assert.equal(currentPower.electronicsPowerW, undefined);
  assert.equal(currentPower.electronicsCurrent, undefined);
  assert.equal(currentPower.totalAverageCurrent, undefined);
  assert.equal(currentPower.averagePowerW, undefined);
  assert.equal(api.calculateEstimatedHoverPowerW(powerConfig), undefined);
  assert.equal(api.calculateEstimatedFlightTimeMinutes(powerConfig), undefined);
  assert.ok(api.calculateBatteryEnergyWh(powerConfig) > 0);
  const view = api.buildMassBreakdownViewModel(powerConfig);
  const powerRow = view.electronicsInfo.rows.find((item) => item.id === `electronics:${missingPower.id}`);
  assert.equal(powerRow.valueText, '0.12 kg');
  assert.equal(powerRow.powerText, 'Unavailable');
  assert.equal(powerRow.status, 'incomplete');
  const summaryPower = view.electronicsInfo.rows.find((item) => item.id === 'electronics:summary-power');
  assert.match(summaryPower.valueText, /known subtotal \(incomplete\)/i);
  assert.equal(view.electronicsInfo.rows.find((item) => item.id === 'electronics:summary-mass').valueText, '0.223 kg');

  const missingVoltage = {
    ...camera, id: 'electronics-synthetic-missing-voltage', name: 'Synthetic Missing Voltage',
    operatingVoltage: undefined,
  };
  const voltageConfig = makeConfig({ electronics: [...required, missingVoltage] });
  const voltageAccounting = api.calculateElectronicsAccounting(voltageConfig);
  assert.equal(voltageAccounting.massComplete, true);
  assertClose(voltageAccounting.completeMassKg, 0.223);
  assert.equal(voltageAccounting.powerComplete, true);
  assertClose(voltageAccounting.completePowerW, 11.3);
  assert.deepEqual(voltageAccounting.missingVoltage, ['Synthetic Missing Voltage']);
  const voltageRow = voltageAccounting.installedComponents.find((item) => item.id === missingVoltage.id);
  assert.equal(voltageRow.missingVoltage, true);
  assert.equal(voltageRow.voltageStatus, 'unknown');
  assert.equal(Object.hasOwn(voltageRow, 'operatingVoltage'), false);
});

test('invalid numeric electronics values are treated as missing and excluded from subtotals', () => {
  for (const invalid of [
    { weightKg: Number.NaN, averagePowerW: 6, operatingVoltage: 12 },
    { weightKg: -0.1, averagePowerW: 6, operatingVoltage: 12 },
    { weightKg: Number.POSITIVE_INFINITY, averagePowerW: 6, operatingVoltage: 12 },
    { weightKg: 0.12, averagePowerW: Number.NaN, operatingVoltage: 12 },
    { weightKg: 0.12, averagePowerW: -5, operatingVoltage: 12 },
    { weightKg: 0.12, averagePowerW: Number.POSITIVE_INFINITY, operatingVoltage: 12 },
  ]) {
    const component = {
      ...camera, id: 'electronics-synthetic-invalid', name: 'Synthetic Invalid',
      ...invalid,
    };
    const config = makeConfig({ electronics: [...required, component] });
    const accounting = api.calculateElectronicsAccounting(config);
    const row = accounting.installedComponents.find((item) => item.id === component.id);
    const expectedMassMissing = invalid.weightKg === undefined
      || !Number.isFinite(invalid.weightKg) || invalid.weightKg < 0;
    const expectedPowerMissing = invalid.averagePowerW === undefined
      || !Number.isFinite(invalid.averagePowerW) || invalid.averagePowerW < 0;
    assert.equal(row.missingMass, expectedMassMissing);
    assert.equal(row.missingPower, expectedPowerMissing);
    assert.equal(row.massKg, expectedMassMissing ? undefined : 0.12);
    assert.equal(row.averagePowerW, expectedPowerMissing ? undefined : 6);
    assert.equal(accounting.massComplete, !expectedMassMissing);
    assert.equal(accounting.powerComplete, !expectedPowerMissing);
    assertClose(accounting.knownMassSubtotalKg, expectedMassMissing ? 0.103 : 0.223);
    assertClose(accounting.knownPowerSubtotalW, expectedPowerMissing ? 5.3 : 11.3);
    assert.equal(accounting.completeMassKg, expectedMassMissing ? undefined : 0.223);
    assert.equal(accounting.completePowerW, expectedPowerMissing ? undefined : 11.3);
    assert.ok(Number.isFinite(api.calculateElectronicsMassKg(config.electronics)));
    assert.ok(Number.isFinite(api.calculateKnownElectronicsPowerW(config.electronics)));
    assert.equal(api.calculateCurrentAndPower(config).averagePowerW === undefined, expectedPowerMissing);
  }
  for (const invalidVoltage of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
    const component = {
      ...camera, id: 'electronics-synthetic-invalid-voltage', name: 'Synthetic Invalid Voltage',
      operatingVoltage: invalidVoltage,
    };
    const accounting = api.calculateElectronicsAccounting(
      makeConfig({ electronics: [...required, component] }),
    );
    assert.equal(accounting.missingVoltage.includes('Synthetic Invalid Voltage'), true);
    assert.equal(accounting.installedComponents.find((item) => item.id === component.id).operatingVoltage, undefined);
  }
});

test('component impact previews compute mass, power, MTOW margin and hover-time deltas without mutation', () => {
  const base = deepFreeze(safeAster());
  const snapshot = JSON.stringify(base);
  const addCamera = api.evaluateElectronicsImpact(base, 'electronics-camera');
  assert.equal(addCamera.action, 'add');
  assert.equal(addCamera.available, true);
  assert.equal(addCamera.installed, false);
  assert.deepEqual(addCamera.componentChanges.map((item) => [item.id, item.action, item.dependency]), [
    ['electronics-camera', 'add', false],
  ]);
  assertClose(addCamera.massChangeKg, 0.120);
  assertClose(addCamera.electronicsPowerChangeW, 6);
  assertClose(addCamera.totalDroneMassChangeKg, 0.120);
  assertClose(addCamera.remainingMtowMarginChangeKg, -0.120);
  assert.ok(addCamera.estimatedHoverTimeChangeMinutes < 0);
  assert.equal(addCamera.estimatedHoverTimeAvailable, true);
  assert.deepEqual(addCamera.deltas.map((delta) => delta.key), [
    'massChangeKg',
    'electronicsPowerChangeW',
    'remainingMtowMarginChangeKg',
    'estimatedHoverTimeChangeMinutes',
  ]);
  assert.equal(addCamera.deltas.find((delta) => delta.key === 'massChangeKg').tone, 'negative');
  assert.equal(addCamera.deltas.find((delta) => delta.key === 'electronicsPowerChangeW').formatted, '+6 W');
  assert.equal(JSON.stringify(base), snapshot, 'candidate evaluation does not mutate the configuration');

  const withCamera = deepFreeze(makeConfig({ electronics: [...required, camera] }));
  const withCameraSnapshot = JSON.stringify(withCamera);
  const removeCamera = api.evaluateElectronicsImpact(withCamera, 'electronics-camera');
  assert.equal(removeCamera.action, 'remove');
  assert.equal(removeCamera.installed, true);
  assertClose(removeCamera.massChangeKg, -0.120);
  assertClose(removeCamera.electronicsPowerChangeW, -6);
  assertClose(removeCamera.remainingMtowMarginChangeKg, 0.120);
  assert.ok(removeCamera.estimatedHoverTimeChangeMinutes > 0);
  const removeMassDelta = removeCamera.deltas.find((delta) => delta.key === 'massChangeKg');
  assert.equal(removeMassDelta.tone, 'positive');
  assert.equal(removeMassDelta.formatted, '-0.120 kg');
  assert.equal(JSON.stringify(withCamera), withCameraSnapshot);

  for (const [id, mass, power] of [
    ['electronics-thermal-camera', 0.28, 12],
    ['electronics-lidar', 0.25, 28],
  ]) {
    const impact = api.evaluateElectronicsImpact(base, id);
    assert.equal(impact.action, 'add');
    assertClose(impact.massChangeKg, mass);
    assertClose(impact.electronicsPowerChangeW, power);
    assertClose(impact.remainingMtowMarginChangeKg, -mass);
    assert.ok(impact.estimatedHoverTimeChangeMinutes < 0);
  }

  const vegaImpact = api.evaluateElectronicsImpact(safeVega(), 'electronics-multispectral-camera');
  assert.equal(vegaImpact.action, 'add');
  assertClose(vegaImpact.massChangeKg, 0.050);
  assertClose(vegaImpact.electronicsPowerChangeW, 1.716);
  assertClose(vegaImpact.remainingMtowMarginChangeKg, -0.050);
  assert.ok(vegaImpact.estimatedHoverTimeChangeMinutes < 0);
});

test('component impact previews include full dependency changes and respect unavailable/conceptual limits', () => {
  const base = deepFreeze(safeAster());
  const addGimbal = api.evaluateElectronicsImpact(base, 'electronics-gimbal');
  assert.equal(addGimbal.action, 'add');
  assert.equal(addGimbal.available, true);
  assert.deepEqual(addGimbal.dependencyChangeIds, ['electronics-camera']);
  assert.deepEqual(addGimbal.componentChanges.map((item) => [item.id, item.action, item.dependency]), [
    ['electronics-camera', 'add', true],
    ['electronics-gimbal', 'add', false],
  ]);
  assertClose(addGimbal.massChangeKg, 0.600);
  assertClose(addGimbal.electronicsPowerChangeW, 24);
  assertClose(addGimbal.remainingMtowMarginChangeKg, -0.600);
  assert.ok(addGimbal.estimatedHoverTimeChangeMinutes < 0);
  assert.match(addGimbal.explanation, /Complete dependency change included: Camera/i);

  const withBoth = deepFreeze(makeConfig({ electronics: [...required, camera, gimbal] }));
  const removeCamera = api.evaluateElectronicsImpact(withBoth, 'electronics-camera');
  assert.equal(removeCamera.action, 'remove');
  assert.deepEqual(removeCamera.dependencyChangeIds, ['electronics-gimbal']);
  assert.deepEqual(removeCamera.componentChanges.map((item) => [item.id, item.action, item.dependency]), [
    ['electronics-camera', 'remove', false],
    ['electronics-gimbal', 'remove', true],
  ]);
  assertClose(removeCamera.massChangeKg, -0.600);
  assertClose(removeCamera.electronicsPowerChangeW, -24);
  assertClose(removeCamera.remainingMtowMarginChangeKg, 0.600);

  const vegaGimbal = api.evaluateElectronicsImpact(safeVega(), 'electronics-gimbal');
  assert.equal(vegaGimbal.action, 'unavailable');
  assert.equal(vegaGimbal.available, false);
  assert.equal(vegaGimbal.deltas.length, 0);
  assert.equal(vegaGimbal.massChangeKg, undefined);
  assert.equal(vegaGimbal.remainingMtowMarginChangeKg, undefined);
  assert.equal(vegaGimbal.estimatedHoverTimeChangeMinutes, undefined);

  const missingMass = {
    ...camera, id: 'electronics-synthetic-missing-mass', name: 'Synthetic Missing Mass',
    weightKg: undefined,
  };
  const incompleteBase = deepFreeze(makeConfig({ electronics: [...required, missingMass] }));
  const incompleteImpact = api.evaluateElectronicsImpact(incompleteBase, 'electronics-camera');
  assert.equal(incompleteImpact.action, 'add');
  assert.equal(incompleteImpact.massChangeKg, undefined);
  assert.equal(incompleteImpact.remainingMtowMarginChangeKg, undefined);
  assert.equal(incompleteImpact.estimatedHoverTimeChangeMinutes, undefined);
  assert.equal(incompleteImpact.deltas.some((delta) => delta.key === 'massChangeKg'), false);
  assert.equal(incompleteImpact.deltas.some((delta) => delta.key === 'remainingMtowMarginChangeKg'), false);
  assert.equal(incompleteImpact.deltas.some((delta) => delta.key === 'estimatedHoverTimeChangeMinutes'), false);

  const coaxial = deepFreeze(safeVegaWithMultispectral());
  const coaxialConfig = deepFreeze({
    ...coaxial,
    rotorCount: 6,
    motor: byId(api.motors, 'motor-vega-coaxial-reinforced'),
    propeller: byId(api.propellers, 'propeller-vega-v300'),
  });
  const coaxialImpact = api.evaluateElectronicsImpact(coaxialConfig, 'electronics-multispectral-camera');
  assert.equal(coaxialImpact.action, 'remove');
  assertClose(coaxialImpact.massChangeKg, -0.050);
  assertClose(coaxialImpact.electronicsPowerChangeW, -1.716);
  assert.equal(coaxialImpact.totalDroneMassChangeKg, undefined);
  assert.equal(coaxialImpact.remainingMtowMarginChangeKg, undefined);
  assert.equal(coaxialImpact.estimatedHoverTimeChangeMinutes, undefined);
  assert.equal(coaxialImpact.estimatedHoverTimeAvailable, false);
});

test('electronics power is counted exactly once in current, average power, hover power and flight time', () => {
  const config = safeAster();
  const accounting = api.calculateElectronicsAccounting(config);
  const power = api.calculateCurrentAndPower(config);
  assertClose(power.electronicsPowerW, accounting.completePowerW);
  const motorAverage = config.motor.averageCurrent * config.rotorCount;
  const motorMax = config.motor.maxCurrent * config.rotorCount;
  assertClose(power.motorAverageCurrent, motorAverage);
  assertClose(power.motorMaxCurrent, motorMax);
  assertClose(power.electronicsCurrent, power.electronicsPowerW / config.battery.voltage);
  assertClose(power.totalAverageCurrent, motorAverage + power.electronicsCurrent);
  assertClose(power.totalMaxCurrent, motorMax + power.electronicsCurrent);
  assertClose(power.averagePowerW, config.battery.voltage * power.totalAverageCurrent);
  assertClose(power.averagePowerW, config.battery.voltage * motorAverage + power.electronicsPowerW);

  const hoverPower = api.calculateEstimatedHoverPowerW(config);
  const totalMass = api.calculateTotalMass(config);
  const totalThrust = api.calculateTotalThrustKg(config);
  const maxPropulsionPower = config.battery.voltage * config.motor.maxCurrent * config.rotorCount;
  const expectedPropulsion = maxPropulsionPower * Math.pow(totalMass / totalThrust, 1.5);
  assertClose(hoverPower, expectedPropulsion + power.electronicsPowerW);
  const flightTime = api.calculateEstimatedFlightTimeMinutes(config);
  const usableEnergy = api.calculateUsableBatteryEnergyWh(config);
  assertClose(flightTime, (usableEnergy / hoverPower) * 60);

  const vega = safeVegaWithMultispectral();
  const vegaAccounting = api.calculateElectronicsAccounting(vega);
  const vegaPower = api.calculateCurrentAndPower(vega);
  assertClose(vegaPower.electronicsPowerW, 13.016);
  assertClose(vegaPower.averagePowerW - (vega.battery.voltage * vegaPower.motorAverageCurrent), 13.016,
    'electronics power appears once in total average power');
  assertClose(
    api.calculateEstimatedHoverPowerW(vega)
      - api.calculateEstimatedHoverPowerW(safeVega()),
    (() => {
      const mass = api.calculateTotalMass(vega);
      const thrust = api.calculateTotalThrustKg(vega);
      const baseMass = api.calculateTotalMass(safeVega());
      const maxPower = vega.battery.voltage * vega.motor.maxCurrent * vega.rotorCount;
      return maxPower * Math.pow(mass / thrust, 1.5)
        + vegaAccounting.completePowerW
        - maxPower * Math.pow(baseMass / thrust, 1.5)
        - api.calculateElectronicsAccounting(safeVega()).completePowerW;
    })(),
  );
  assert.equal(api.validateConfiguration(vega).some((message) => /electronics.*voltage/i.test(message.code)), false);
});

test('accessory operating voltage is not a standalone battery compatibility or validation rule', () => {
  const config = makeConfig({ electronics: [...required, lidar] });
  assert.equal(lidar.operatingVoltage, 24);
  assert.equal(config.battery.voltage, 14.8);
  assert.equal(config.battery.voltage < lidar.operatingVoltage, true);
  const battery = api.evaluateBatteryCompatibility(config, config.battery);
  assert.equal(battery.state, 'compatible');
  assert.deepEqual(battery.validationCodes, []);
  const withDifferentAccessoryVoltage = {
    ...config,
    electronics: [...required, { ...lidar, operatingVoltage: 48 }],
  };
  assert.equal(api.validateConfiguration(withDifferentAccessoryVoltage).length, 0);
  assert.equal(api.evaluateBatteryCompatibility(withDifferentAccessoryVoltage, config.battery).state, 'compatible');
  const catalogue = api.buildWorkshopCatalogue(config, true);
  const lidarOption = catalogue.find((category) => category.id === 'electronics-lidar').options[0];
  assert.equal(lidarOption.specs.find((row) => row.label === 'Operating voltage').value, '24 V');
  assert.equal(lidarOption.specs.some((row) => /compatible.*battery|battery.*voltage/i.test(row.value)), false);
});

test('electronics catalogue cards show specifications, provenance status, dependencies and impact previews', () => {
  const asterCatalogue = api.buildWorkshopCatalogue(safeAster(), true);
  const requiredCategory = asterCatalogue.find((category) => category.id === 'required-electronics');
  const fc = requiredCategory.options.find((option) => option.id === 'electronics-flight-controller');
  const fcSpecs = Object.fromEntries(fc.specs.map((row) => [row.label, row.value]));
  assert.equal(fcSpecs.Mass, '0.050 kg');
  assert.equal(fcSpecs['Average power'], '3 W');
  assert.equal(fcSpecs['Operating voltage'], '5 V');
  assert.equal(fcSpecs.Installation, 'Required, single-instance');
  assert.match(fcSpecs['Specification status'], /Documented.*not manufacturer-verified/i);
  const rc = requiredCategory.options.find((option) => option.id === 'electronics-rc-receiver');
  assert.match(Object.fromEntries(rc.specs.map((row) => [row.label, row.value])).Dependencies,
    /RC antenna.*no separate mass\/power record.*inclusion unresolved/i);

  const gimbalOption = asterCatalogue.find((category) => category.id === 'electronics-gimbal').options[0];
  assert.equal(gimbalOption.electronicsImpact.action, 'add');
  assert.deepEqual(gimbalOption.electronicsImpact.componentChanges.map((item) => item.id), [
    'electronics-camera', 'electronics-gimbal',
  ]);
  assert.match(gimbalOption.specs.find((row) => row.label === 'Dependencies').value, /Requires Camera/i);
  const thermalOption = asterCatalogue.find((category) => category.id === 'electronics-thermal-camera').options[0];
  assert.equal(thermalOption.electronicsImpact.action, 'add');
  assert.equal(thermalOption.electronicsImpact.deltas.find((delta) => delta.key === 'massChangeKg').formatted, '+0.280 kg');
  const lidarOption = asterCatalogue.find((category) => category.id === 'electronics-lidar').options[0];
  assert.equal(lidarOption.electronicsImpact.action, 'add');
  assert.equal(lidarOption.electronicsImpact.deltas.find((delta) => delta.key === 'electronicsPowerChangeW').formatted, '+28 W');
  const blockedMultispectral = asterCatalogue.find((category) => category.id === 'electronics-multispectral-camera');
  assert.equal(blockedMultispectral.status, 'unavailable');
  assert.equal(blockedMultispectral.options[0].electronicsImpact.action, 'unavailable');

  const vegaCatalogue = api.buildWorkshopCatalogue(safeVegaWithMultispectral(), true);
  const msOption = vegaCatalogue.find((category) => category.id === 'electronics-multispectral-camera').options[0];
  const msSpecs = Object.fromEntries(msOption.specs.map((row) => [row.label, row.value]));
  assert.equal(msSpecs.Mass, '0.050 kg');
  assert.equal(msSpecs['Average power'], '1.716 W');
  assert.equal(msSpecs['Operating voltage'], '5.2 V');
  assert.equal(msSpecs.Installation, 'Optional, integrated sensor extension');
  assert.match(msSpecs['Specification status'], /Estimated.*project estimate \/ reference-based simulation.*not manufacturer-verified/i);
  assert.match(msSpecs.Dependencies, /Requires Camera/i);
  assert.match(msSpecs.Dependencies, /VEGA Quad\/Hexa integrated sensor extension only/i);
  assert.equal(msSpecs.Integration, 'VEGA front camera extension');
  assert.equal(msOption.electronicsImpact.action, 'remove');
  assert.equal(msOption.electronicsImpact.deltas.find((delta) => delta.key === 'massChangeKg').formatted, '-0.050 kg');
  assert.equal(msOption.electronicsImpact.deltas.find((delta) => delta.key === 'electronicsPowerChangeW').formatted, '-1.716 W');
});

test('mass breakdown exposes installed electronics, known subtotals, totals and mass share', () => {
  const config = safeVegaWithMultispectral();
  const accounting = api.calculateElectronicsAccounting(config);
  const view = api.buildMassBreakdownViewModel(config);
  assert.ok(view.electronicsInfo);
  assert.equal(view.electronicsInfo.count, 5);
  assertClose(view.electronicsInfo.knownMassSubtotalKg, 0.273);
  assertClose(view.electronicsInfo.completeMassKg, 0.273);
  assertClose(view.electronicsInfo.completePowerW, 13.016);
  assertClose(view.electronicsInfo.electronicsMassSharePercent, accounting.electronicsMassSharePercent);
  const rows = new Map(view.electronicsInfo.rows.map((row) => [row.id, row]));
  assert.equal(rows.get('electronics:electronics-flight-controller').valueText, '0.05 kg');
  assert.equal(rows.get('electronics:electronics-flight-controller').powerText, '3 W');
  assert.equal(rows.get('electronics:electronics-gnss').valueText, '0.035 kg');
  assert.equal(rows.get('electronics:electronics-gnss').powerText, '1.5 W');
  assert.equal(rows.get('electronics:electronics-rc-receiver').valueText, '0.018 kg');
  assert.equal(rows.get('electronics:electronics-rc-receiver').powerText, '0.8 W');
  assert.equal(rows.get('electronics:electronics-camera').valueText, '0.12 kg');
  assert.equal(rows.get('electronics:electronics-camera').powerText, '6 W');
  const msRow = rows.get('electronics:electronics-multispectral-camera');
  assert.equal(msRow.valueText, '~0.05 kg');
  assert.equal(msRow.powerText, '~1.716 W');
  assert.equal(msRow.estimated, true);
  assert.equal(msRow.status, 'estimated');
  assert.equal(rows.get('electronics:summary-mass').valueText, '~0.273 kg');
  assert.equal(rows.get('electronics:summary-power').valueText, '~13.016 W');
  assert.equal(rows.get('electronics:summary-share').valueText, `${accounting.electronicsMassSharePercent.toFixed(1)}%`);
  assert.equal(view.rows.some((row) => row.id === 'category:electronics'), true);
  assert.ok(view.batteryInfo);
  assert.match(rows.get('electronics:summary-share').valueText, /^\d+\.\d%$/);
});

test('frame, Quad/Hexa, coaxial, battery comparison and ESC preview features remain intact', () => {
  const coaxial = deepFreeze({
    ...safeVegaWithMultispectral(),
    rotorCount: 6,
    motor: byId(api.motors, 'motor-vega-coaxial-reinforced'),
    propeller: byId(api.propellers, 'propeller-vega-v300'),
  });
  const accounting = api.calculateElectronicsAccounting(coaxial);
  assertClose(accounting.completeMassKg, 0.273);
  assertClose(accounting.completePowerW, 13.016);
  assert.equal(accounting.massAccountingComplete, false);
  assert.equal(accounting.electronicsMassSharePercent, undefined);
  assert.equal(accounting.totalMassKg, undefined);
  assert.equal(api.calculateTotalMass(coaxial), undefined);
  assert.equal(api.calculateEstimatedHoverPowerW(coaxial), undefined);
  assert.equal(api.calculateEstimatedFlightTimeMinutes(coaxial), undefined);
  const battery = api.evaluateBatteryCompatibility(coaxial, coaxial.battery);
  assert.equal(battery.state, 'unverified');
  assert.equal(battery.conceptual, true);
  assert.equal(battery.batteryMassSharePercent, undefined);

  const vega = safeVegaWithMultispectral();
  const batteryComparison = api.evaluateBatteryCompatibility(vega, 'battery-b8-12000');
  assert.equal(batteryComparison.state, 'compatible');
  assert.equal(batteryComparison.missingSpecifications.length, 0);
  assert.ok(batteryComparison.batteryMassSharePercent > 0);
  assert.ok(batteryComparison.comparison);
  assertClose(batteryComparison.comparison.totalDroneMassChangeKg, 0.700);
  assert.ok(batteryComparison.comparison.estimatedHoverTimeChangeMinutes < 0);
  assert.equal(batteryComparison.comparison.deltas.some((delta) => delta.key === 'estimatedHoverTimeChangeMinutes'), true);

  const catalogue = api.buildWorkshopCatalogue(vega, true);
  const escCategory = catalogue.find((category) => category.id === 'esc');
  assert.ok(escCategory);
  assert.equal(escCategory.options.some((option) => option.compatibilityPreview?.kind === 'esc'), true);
  const batteryCategory = catalogue.find((category) => category.id === 'battery');
  const alternative = batteryCategory.options.find((option) => option.id === 'battery-b8-12000');
  assert.ok(alternative.batteryComparison);
  assert.equal(alternative.batteryComparison, alternative.compatibilityPreview.comparison);
  const msCategory = catalogue.find((category) => category.id === 'electronics-multispectral-camera');
  assert.equal(msCategory.status, 'installed');
  assert.equal(msCategory.options[0].electronicsImpact.action, 'remove');

  const view = api.buildMassBreakdownViewModel(vega);
  assert.ok(view.batteryInfo);
  assertClose(view.batteryInfo.batteryEnergyWh, 222);
  assertClose(view.batteryInfo.batteryMassContributionKg, 1.35);
  assert.ok(view.batteryInfo.batteryMassSharePercent > 0);
  assert.equal(view.electronicsInfo.completePowerW, 13.016);
});
