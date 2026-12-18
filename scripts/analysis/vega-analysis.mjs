/**
 * Phase 2.4.3 isolated VEGA engineering-analysis utilities.
 *
 * These helpers operate only on temporary configuration objects and
 * request-local evaluation options. They are not imported by the production
 * application and never mutate the production catalogue, configuration store,
 * frame profiles, validator thresholds or calculator formulas.
 */

export const VEGA_FRAME_ID = 'frame-aster-680';
export const VEGA_TOLERANCE = 1e-9;
export const DEFAULT_ELECTRONICS_VARIANTS = Object.freeze([
  Object.freeze({ id: 'STANDARD_RGB', includeMultispectral: false }),
  Object.freeze({ id: 'RGB+MULTISPECTRAL', includeMultispectral: true }),
]);
export const DEFAULT_MATRIX_FRACTIONS = Object.freeze([0, 0.25, 0.5, 0.75, 1]);
export const VEGA_STANDARD_MOTOR_IDS = Object.freeze([
  'motor-m3508',
  'motor-m4012',
  'motor-m5010',
]);
export const VEGA_PROPELLER_IDS = Object.freeze([
  'propeller-vega-v240',
  'propeller-vega-v280',
  'propeller-vega-v300',
]);
export const VEGA_ESC_IDS = Object.freeze(['esc-v40', 'esc-v55', 'esc-v70']);
export const VEGA_BATTERY_IDS = Object.freeze([
  'battery-b6-10000',
  'battery-b8-12000',
  'battery-b12-16000',
]);

const ELECTRICAL_VOLTAGE_CODES = new Set([
  'battery-voltage-too-low',
  'battery-voltage-too-high',
  'motor-esc-voltage-incompatible',
]);
const ELECTRICAL_CURRENT_CODES = new Set([
  'esc-continuous-current-too-low',
  'battery-continuous-current-too-low',
]);

export function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const nested of Object.values(value)) deepFreeze(nested);
  return value;
}

export function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function roundNumber(value, digits = 9) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return value;
  return Number(value.toFixed(digits));
}

/**
 * Creates request-local frame layout profile options for a scenario without
 * touching production `FRAME_LAYOUT_OVERRIDES` or `frameLayoutProfiles`.
 */
export function buildScenarioFrameProfileOptions(api, scenario) {
  if (!scenario?.frameProfiles) return undefined;
  const overrides = [];
  for (const armCount of [4, 6]) {
    const override = scenario.frameProfiles[armCount] ?? scenario.frameProfiles[String(armCount)];
    if (!override) continue;
    const base = api.frameLayoutProfiles.find(
      (profile) => profile.frameId === VEGA_FRAME_ID && profile.armCount === armCount,
    );
    if (!base) throw new Error(`Missing production frame profile ${VEGA_FRAME_ID}:${armCount}`);
    overrides.push(Object.freeze({
      ...base,
      ...override,
      frameId: VEGA_FRAME_ID,
      armCount,
      specificationSource: `Phase 2.4.3 scenario ${scenario.id}: ${override.specificationSource ?? 'request-local simulation profile'}`,
      estimated: override.estimated ?? true,
    }));
  }
  return overrides.length > 0 ? Object.freeze({ profiles: Object.freeze(overrides) }) : undefined;
}

function findComponentOverride(scenario, category, id) {
  const overrides = scenario?.componentOverrides?.[category];
  if (!overrides || !id) return undefined;
  return overrides[id];
}

function withOverride(component, override) {
  if (!component || !override) return component;
  return Object.freeze({ ...component, ...override });
}

/**
 * Applies scenario component overrides (mass/thrust/electrical fields) to a
 * temporary shallow copy of the configuration. Catalogue records and the
 * original configuration are never mutated.
 */
export function applyScenarioToConfiguration(configuration, scenario) {
  if (!scenario?.componentOverrides) return Object.freeze({ ...configuration });
  const overrides = scenario.componentOverrides;
  const motorAddition = configuration.motor
    ? scenario?.motorAdditions?.find((motor) => motor.id === configuration.motor.id)
    : undefined;
  const motor = motorAddition
    ? Object.freeze({ ...motorAddition, scenarioOnly: true })
    : withOverride(configuration.motor, findComponentOverride(scenario, 'motor', configuration.motor?.id));
  return Object.freeze({
    ...configuration,
    ...(configuration.motor ? { motor } : {}),
    ...(configuration.propeller
      ? { propeller: withOverride(configuration.propeller, findComponentOverride(scenario, 'propeller', configuration.propeller.id)) }
      : {}),
    ...(configuration.esc
      ? { esc: withOverride(configuration.esc, findComponentOverride(scenario, 'esc', configuration.esc.id)) }
      : {}),
    ...(configuration.battery
      ? { battery: withOverride(configuration.battery, findComponentOverride(scenario, 'battery', configuration.battery.id)) }
      : {}),
    ...(configuration.agriculturalModule
      ? { agriculturalModule: withOverride(configuration.agriculturalModule, findComponentOverride(scenario, 'tank', configuration.agriculturalModule.id)) }
      : {}),
  });
}

export function prepareScenarioConfiguration(api, configuration, scenario) {
  const options = buildScenarioFrameProfileOptions(api, scenario);
  return {
    configuration: applyScenarioToConfiguration(configuration, scenario),
    options,
  };
}

function validationState(api, configuration, options) {
  const status = api.getConfigurationStatus(configuration, options);
  const mapped = status.state === 'incomplete' ? 'unknown' : status.state;
  const messages = api.validateConfiguration(configuration, options);
  const errorCodes = [...new Set(messages.filter((m) => m.level === 'error').map((m) => m.code))];
  const warningCodes = [...new Set(messages.filter((m) => m.level === 'warning').map((m) => m.code))];
  const allCodes = [...new Set(messages.map((m) => m.code))];
  return {
    state: mapped,
    rawState: status.state,
    missingSelections: status.missing.map((item) => item.key),
    errorCodes,
    warningCodes,
    allCodes,
    messages,
  };
}

function thrustReserveClassification(api, configuration, options, validation) {
  if (api.isCoaxialConcept(configuration)) return 'unavailable';
  if (validation.errorCodes.includes('thrust-to-weight-insufficient')) return 'insufficient';
  if (validation.warningCodes.includes('thrust-reserve-very-low')) return 'very-low';
  if (validation.warningCodes.includes('thrust-reserve-moderate')) return 'moderate';
  const ratio = api.calculateThrustToWeight(configuration, options);
  return ratio === undefined ? 'unavailable' : 'adequate';
}

/**
 * Pure structured evaluation of one temporary configuration using the existing
 * production calculator, validator, payload accounting, display and
 * motor-propeller fallback helpers. No formulas are duplicated for mass,
 * thrust, current, voltage, MTOW or frame limits.
 */
export function evaluateVegaConfiguration(api, configuration, options) {
  const propulsion = api.resolvePropulsionProfile(configuration, options);
  const armCount = propulsion.armCount;
  const layout = armCount === 4 ? 'Quad' : armCount === 6 ? 'Hexa' : 'Unknown';
  const coaxial = api.isCoaxialConcept(configuration);
  const validation = validationState(api, configuration, options);
  const accounting = api.calculatePayloadAccounting(configuration, options);
  const massStatus = api.getMassAccountingStatus(configuration, options);
  const frameSpecification = api.resolveFrameSpecificationForConfiguration(configuration, options);
  const tank = configuration.agriculturalModule;
  const fillPercent = tank?.capacityL
    ? (accounting.currentPayloadKg / tank.capacityL) * 100
    : undefined;
  const totalThrustKg = api.calculateTotalThrustKg(configuration, options);
  const thrustToWeight = api.calculateThrustToWeight(configuration, options);
  const requiredVoltageRange = api.calculateRequiredVoltageRange(configuration, options);
  const display = api.getDisplayResults(configuration, options);
  const rawFlightTime = api.calculateEstimatedFlightTimeMinutes(configuration, options);
  const electricalErrorCodes = validation.errorCodes.filter((code) =>
    ELECTRICAL_VOLTAGE_CODES.has(code) || ELECTRICAL_CURRENT_CODES.has(code));
  const voltageErrorCodes = validation.errorCodes.filter((code) => ELECTRICAL_VOLTAGE_CODES.has(code));
  const currentErrorCodes = validation.errorCodes.filter((code) => ELECTRICAL_CURRENT_CODES.has(code));
  const electricalCompatible = !coaxial && validation.state !== 'unknown'
    ? electricalErrorCodes.length === 0
    : undefined;
  const displayedFlightTimeMinutes = display.summary.estimatedFlightTimeMinutes;
  return {
    layout,
    armCount,
    architecture: coaxial ? 'coaxial' : 'standard',
    coaxial,
    componentIds: {
      frame: configuration.frame?.id ?? null,
      motor: configuration.motor?.id ?? null,
      propeller: configuration.propeller?.id ?? null,
      esc: configuration.esc?.id ?? null,
      battery: configuration.battery?.id ?? null,
      agriculturalModule: configuration.agriculturalModule?.id ?? null,
      electronics: configuration.electronics.map((item) => item.id),
    },
    payloadKg: configuration.payloadKg,
    fillPercent: fillPercent === undefined ? undefined : roundNumber(fillPercent, 6),
    dryMassKg: accounting.dryMassKg,
    currentTotalMassKg: accounting.currentTotalMassKg,
    framePayloadLimitKg: frameSpecification?.maxPayloadKg,
    maximumTakeoffMassKg: frameSpecification?.maxTakeoffWeightKg,
    frameMassKg: frameSpecification?.frameMassKg,
    mtowMarginKg: accounting.mtowMarginKg,
    framePayloadUsagePercent: accounting.framePayloadUsagePercent,
    availablePayloadKg: accounting.availablePayloadKg,
    remainingPayloadKg: accounting.remainingPayloadKg,
    payloadExcessKg: accounting.payloadExcessKg,
    tankCapacityL: tank?.capacityL,
    currentLiquidVolumeL: accounting.currentLiquidVolumeL,
    maximumFillByMassL: accounting.maximumFillByMassL,
    maximumFillByMassPercent: accounting.maximumFillByMassPercent,
    liquidMassKg: accounting.liquidMassKg,
    limitingFactors: [...accounting.limitingFactors],
    limitingFactorDetails: accounting.limitingFactorDetails.map((detail) => ({
      code: detail.code,
      label: detail.label,
      explanation: detail.explanation,
    })),
    massComplete: massStatus.complete,
    massMissing: [...massStatus.missing],
    massEstimated: [...massStatus.estimated],
    estimated: accounting.estimated,
    validationState: validation.state,
    rawValidationState: validation.rawState,
    validationCodes: validation.allCodes,
    errorCodes: validation.errorCodes,
    warningCodes: validation.warningCodes,
    validationMessages: validation.messages.map((message) => ({
      level: message.level,
      code: message.code,
      message: message.message,
    })),
    totalThrustKg,
    thrustToWeight,
    thrustReserveClassification: thrustReserveClassification(api, configuration, options, validation),
    requiredVoltageRange,
    electricalCompatible: electricalCompatible ?? false,
    electricalErrorCodes,
    voltageCompatible: voltageErrorCodes.length === 0,
    currentCompatible: currentErrorCodes.length === 0,
    voltageErrorCodes,
    currentErrorCodes,
    batteryEnergyWh: api.calculateBatteryEnergyWh(configuration),
    usableBatteryEnergyWh: api.calculateUsableBatteryEnergyWh(configuration),
    rawEstimatedFlightTimeMinutes: rawFlightTime,
    displayedEstimatedFlightTimeMinutes: displayedFlightTimeMinutes,
    overloaded: accounting.overloaded,
    accountingStatus: accounting.status,
  };
}

/**
 * Reconstructs the exact 3,240-scenario VEGA matrix used by Phases 2.3.7,
 * 2.4.1 and 2.4.2: 2 electronics variants x (Quad 1 tank + Hexa 3 tanks) x
 * 3 motors x 3 propellers x 3 ESCs x 3 batteries x 5 fill fractions.
 */
export function buildVegaMatrixCases(api) {
  const byId = (items, id) => items.find((item) => item.id === id);
  const required = api.electronics.filter((item) => item.required);
  const camera = byId(api.electronics, 'electronics-camera');
  const multispectral = byId(api.electronics, 'electronics-multispectral-camera');
  const layouts = [
    { frameId: 'frame-aster-680', layout: 'Quad', armCount: 4, tankIds: ['tank-vega-5l'] },
    {
      frameId: 'frame-aster-680',
      layout: 'Hexa',
      armCount: 6,
      tankIds: ['tank-vega-5l', 'tank-vega-10l', 'tank-vega-15l'],
    },
  ];
  const cases = [];
  for (const variant of DEFAULT_ELECTRONICS_VARIANTS) {
    const electronics = variant.includeMultispectral
      ? [...required, camera, multispectral]
      : [...required, camera];
    for (const layout of layouts) {
      for (const motorId of VEGA_STANDARD_MOTOR_IDS) {
        for (const propellerId of VEGA_PROPELLER_IDS) {
          for (const escId of VEGA_ESC_IDS) {
            for (const batteryId of VEGA_BATTERY_IDS) {
              for (const tankId of layout.tankIds) {
                const tank = byId(api.agriculturalModules, tankId);
                for (const fraction of DEFAULT_MATRIX_FRACTIONS) {
                  const key = [
                    layout.layout, motorId, propellerId, escId, batteryId, tankId,
                    variant.id, `${Math.round(fraction * 100)}%`,
                  ].join('|');
                  cases.push({
                    key,
                    electronicsVariant: variant.id,
                    layout: layout.layout,
                    armCount: layout.armCount,
                    motorId,
                    propellerId,
                    escId,
                    batteryId,
                    tankId,
                    fillFraction: fraction,
                    fillPercent: fraction * 100,
                    payloadKg: tank.capacityL * fraction,
                    configuration: {
                      mission: 'custom',
                      frame: byId(api.frames, layout.frameId),
                      rotorCount: layout.armCount,
                      motor: byId(api.motors, motorId),
                      propeller: byId(api.propellers, propellerId),
                      esc: byId(api.escs, escId),
                      battery: byId(api.batteries, batteryId),
                      electronics,
                      agriculturalModule: tank,
                      savedPayloadKg: 0,
                      payloadKg: tank.capacityL * fraction,
                    },
                  });
                }
              }
            }
          }
        }
      }
    }
  }
  if (cases.length !== 3240) {
    throw new Error(`Expected 3240 VEGA matrix scenarios, received ${cases.length}`);
  }
  return cases;
}

/**
 * Runs the complete 3,240-scenario matrix for one isolated scenario model.
 */
export function evaluateVegaMatrix(api, scenario) {
  const options = buildScenarioFrameProfileOptions(api, scenario);
  const cases = buildVegaMatrixCases(api);
  const rows = cases.map((testCase) => {
    const configuration = applyScenarioToConfiguration(testCase.configuration, scenario);
    const result = evaluateVegaConfiguration(api, configuration, options);
    return {
      key: testCase.key,
      electronicsVariant: testCase.electronicsVariant,
      layout: testCase.layout,
      armCount: testCase.armCount,
      motorId: testCase.motorId,
      propellerId: testCase.propellerId,
      escId: testCase.escId,
      batteryId: testCase.batteryId,
      tankId: testCase.tankId,
      fillFraction: testCase.fillFraction,
      fillPercent: testCase.fillPercent,
      payloadKg: testCase.payloadKg,
      ...result,
    };
  });
  return { scenarioId: scenario.id, rows, summary: summarizeMatrixRows(rows) };
}

export function summarizeMatrixRows(rows) {
  const countBy = (predicate) => rows.filter(predicate).length;
  const stateCounts = {
    valid: countBy((row) => row.validationState === 'valid'),
    warning: countBy((row) => row.validationState === 'warning'),
    invalid: countBy((row) => row.validationState === 'invalid'),
    unknown: countBy((row) => row.validationState === 'unknown'),
  };
  const limitingFactorCounts = {};
  for (const row of rows) {
    for (const factor of row.limitingFactors) {
      limitingFactorCounts[factor] = (limitingFactorCounts[factor] ?? 0) + 1;
    }
  }
  const errorCodeCounts = {};
  const warningCodeCounts = {};
  for (const row of rows) {
    for (const code of row.errorCodes) errorCodeCounts[code] = (errorCodeCounts[code] ?? 0) + 1;
    for (const code of row.warningCodes) warningCodeCounts[code] = (warningCodeCounts[code] ?? 0) + 1;
  }
  const flightTimes = rows
    .map((row) => row.displayedEstimatedFlightTimeMinutes)
    .filter((value) => typeof value === 'number' && Number.isFinite(value));
  const rawFlightTimes = rows
    .map((row) => row.rawEstimatedFlightTimeMinutes)
    .filter((value) => typeof value === 'number' && Number.isFinite(value));
  const groupSummary = (groupRows) => ({
    rows: groupRows.length,
    states: {
      valid: groupRows.filter((row) => row.validationState === 'valid').length,
      warning: groupRows.filter((row) => row.validationState === 'warning').length,
      invalid: groupRows.filter((row) => row.validationState === 'invalid').length,
      unknown: groupRows.filter((row) => row.validationState === 'unknown').length,
    },
    emptyTankStates: {
      valid: groupRows.filter((row) => row.fillPercent === 0 && row.validationState === 'valid').length,
      warning: groupRows.filter((row) => row.fillPercent === 0 && row.validationState === 'warning').length,
      invalid: groupRows.filter((row) => row.fillPercent === 0 && row.validationState === 'invalid').length,
    },
    fullTankStates: {
      valid: groupRows.filter((row) => row.fillPercent === 100 && row.validationState === 'valid').length,
      warning: groupRows.filter((row) => row.fillPercent === 100 && row.validationState === 'warning').length,
      invalid: groupRows.filter((row) => row.fillPercent === 100 && row.validationState === 'invalid').length,
    },
    electricalCompatible: groupRows.filter((row) => row.electricalCompatible).length,
    zeroUsefulPayload: groupRows.filter((row) =>
      typeof row.availablePayloadKg === 'number' && row.availablePayloadKg <= VEGA_TOLERANCE).length,
  });
  const byLayout = {
    Quad: groupSummary(rows.filter((row) => row.layout === 'Quad')),
    Hexa: groupSummary(rows.filter((row) => row.layout === 'Hexa')),
  };
  const byElectronics = {
    'STANDARD_RGB': groupSummary(rows.filter((row) => row.electronicsVariant === 'STANDARD_RGB')),
    'RGB+MULTISPECTRAL': groupSummary(rows.filter((row) => row.electronicsVariant === 'RGB+MULTISPECTRAL')),
  };
  const byTank = {};
  for (const tankId of ['tank-vega-5l', 'tank-vega-10l', 'tank-vega-15l']) {
    const tankRows = rows.filter((row) => row.tankId === tankId);
    if (tankRows.length === 0) continue;
    byTank[tankId] = {
      rows: tankRows.length,
      states: {
        valid: tankRows.filter((row) => row.validationState === 'valid').length,
        warning: tankRows.filter((row) => row.validationState === 'warning').length,
        invalid: tankRows.filter((row) => row.validationState === 'invalid').length,
        unknown: tankRows.filter((row) => row.validationState === 'unknown').length,
      },
      fullTankStates: {
        valid: tankRows.filter((row) => row.fillPercent === 100 && row.validationState === 'valid').length,
        warning: tankRows.filter((row) => row.fillPercent === 100 && row.validationState === 'warning').length,
        invalid: tankRows.filter((row) => row.fillPercent === 100 && row.validationState === 'invalid').length,
      },
      emptyTankStates: {
        valid: tankRows.filter((row) => row.fillPercent === 0 && row.validationState === 'valid').length,
        warning: tankRows.filter((row) => row.fillPercent === 0 && row.validationState === 'warning').length,
        invalid: tankRows.filter((row) => row.fillPercent === 0 && row.validationState === 'invalid').length,
      },
    };
  }
  const byFill = {};
  for (const fillPercent of [0, 25, 50, 75, 100]) {
    const fillRows = rows.filter((row) => row.fillPercent === fillPercent);
    byFill[`${fillPercent}%`] = {
      rows: fillRows.length,
      states: {
        valid: fillRows.filter((row) => row.validationState === 'valid').length,
        warning: fillRows.filter((row) => row.validationState === 'warning').length,
        invalid: fillRows.filter((row) => row.validationState === 'invalid').length,
        unknown: fillRows.filter((row) => row.validationState === 'unknown').length,
      },
    };
  }
  const byBattery = {};
  for (const batteryId of VEGA_BATTERY_IDS) {
    const batteryRows = rows.filter((row) => row.batteryId === batteryId);
    byBattery[batteryId] = {
      rows: batteryRows.length,
      states: {
        valid: batteryRows.filter((row) => row.validationState === 'valid').length,
        warning: batteryRows.filter((row) => row.validationState === 'warning').length,
        invalid: batteryRows.filter((row) => row.validationState === 'invalid').length,
        unknown: batteryRows.filter((row) => row.validationState === 'unknown').length,
      },
    };
  }
  const byMotor = {};
  for (const motorId of VEGA_STANDARD_MOTOR_IDS) {
    const motorRows = rows.filter((row) => row.motorId === motorId);
    byMotor[motorId] = {
      rows: motorRows.length,
      states: {
        valid: motorRows.filter((row) => row.validationState === 'valid').length,
        warning: motorRows.filter((row) => row.validationState === 'warning').length,
        invalid: motorRows.filter((row) => row.validationState === 'invalid').length,
        unknown: motorRows.filter((row) => row.validationState === 'unknown').length,
      },
    };
  }
  const distributionStats = (values) => values.length === 0 ? null : {
    count: values.length,
    min: roundNumber(Math.min(...values), 4),
    max: roundNumber(Math.max(...values), 4),
    mean: roundNumber(values.reduce((sum, value) => sum + value, 0) / values.length, 4),
  };
  return {
    rows: rows.length,
    states: stateCounts,
    byLayout,
    byTank,
    byFill,
    byElectronics,
    byBattery,
    byMotor,
    limitingFactorCounts,
    errorCodeCounts,
    warningCodeCounts,
    displayedFlightTimeDistributionMinutes: distributionStats(flightTimes),
    rawFlightTimeDistributionMinutes: distributionStats(rawFlightTimes),
    maximumAchievableSimulatedPayloadKg: (() => {
      const values = rows
        .filter((row) => row.validationState !== 'invalid' && row.validationState !== 'unknown')
        .map((row) => row.payloadKg);
      return values.length === 0 ? null : roundNumber(Math.max(...values), 6);
    })(),
    maximumPassingNoErrorPayloadKg: (() => {
      const values = rows
        .filter((row) => row.validationState === 'valid' || row.validationState === 'warning')
        .map((row) => row.payloadKg);
      return values.length === 0 ? null : roundNumber(Math.max(...values), 6);
    })(),
  };
}

/**
 * Educational hypothetical parallel-pack transform. Doubles (or multiplies)
 * battery mass, capacity and continuous-current rating while keeping the
 * nominal voltage unchanged. It is a temporary analysis object only and does
 * not imply physical packaging or electrical hardware compatibility.
 */
export function applyHypotheticalParallelBattery(configuration, multiplier = 2) {
  if (!configuration.battery) return configuration;
  if (!Number.isFinite(multiplier) || multiplier <= 1) {
    throw new Error('Parallel battery multiplier must be greater than 1.');
  }
  const battery = configuration.battery;
  const hypothetical = Object.freeze({
    ...battery,
    id: `${battery.id}-hypothetical-parallel-x${multiplier}`,
    name: `${battery.name} (hypothetical x${multiplier} parallel educational case)`,
    weightKg: battery.weightKg * multiplier,
    capacityAh: battery.capacityAh * multiplier,
    maxContinuousCurrent: battery.maxContinuousCurrent * multiplier,
  });
  return Object.freeze({ ...configuration, battery: hypothetical });
}

/**
 * Evaluates the complete selectable payload range for a representative
 * configuration using the existing payloadZones zone map and accounting.
 * Never assumes monotonic validation.
 */
export function evaluatePayloadRange(api, configuration, options) {
  const zones = api.calculatePayloadZones(configuration, options);
  const liquid = zones.mode === 'liquid';
  const massPerDisplayUnit = liquid ? api.WATER_KG_PER_LITRE : 1;
  const span = zones.sliderMax - zones.sliderMin;
  const step = zones.sliderStep;
  const values = [];
  if (!(span > 0) || !(step > 0)) {
    values.push(zones.sliderMin);
  } else {
    const count = Math.floor(span / step + 1e-9);
    for (let index = 0; index <= count; index++) {
      values.push(Number((zones.sliderMin + index * step).toFixed(9)));
    }
    if (Math.abs(values[values.length - 1] - zones.sliderMax) > VEGA_TOLERANCE) {
      values.push(zones.sliderMax);
    } else {
      values[values.length - 1] = zones.sliderMax;
    }
  }
  const samples = values.map((value) => {
    const payloadKg = value * massPerDisplayUnit;
    const candidate = { ...configuration, payloadKg };
    const messages = api.validateConfiguration(candidate, options);
    const errors = messages.filter((message) => message.level === 'error');
    const warnings = messages.filter((message) => message.level === 'warning');
    const missing = api.getMissingRequiredSelections(candidate, options);
    const massStatus = api.getMassAccountingStatus(candidate, options);
    const state = errors.length > 0
      ? 'invalid'
      : missing.length > 0 || !massStatus.complete
        ? 'unknown'
        : warnings.length > 0
          ? 'warning'
          : 'valid';
    return { value, payloadKg, state, errorCodes: [...new Set(errors.map((e) => e.code))] };
  });
  const passingNoErrors = samples.filter((sample) => sample.state === 'valid' || sample.state === 'warning');
  const passingNoWarnings = samples.filter((sample) => sample.state === 'valid');
  const firstInvalid = samples.find((sample) => sample.state === 'invalid');
  const firstErrorFree = samples.find((sample) => sample.state !== 'invalid' && sample.state !== 'unknown');
  const lastPassingNoErrors = passingNoErrors.at(-1);
  const lastPassingNoWarnings = passingNoWarnings.at(-1);
  return {
    mode: zones.mode,
    unit: zones.unit,
    sliderMin: zones.sliderMin,
    sliderMax: zones.sliderMax,
    sliderStep: zones.sliderStep,
    evaluatedPointCount: samples.length,
    currentSelection: zones.currentSelection,
    currentState: zones.currentState,
    availableMassBasedPayloadLimit: zones.availableMassBasedPayloadLimit,
    maximumMassLimitedFill: liquid ? zones.maximumFillByMassL : zones.availablePayloadKg,
    maximumFillPassingNoErrors: lastPassingNoErrors ? lastPassingNoErrors.value : null,
    maximumFillPassingNoWarnings: lastPassingNoWarnings ? lastPassingNoWarnings.value : null,
    firstInvalidValue: firstInvalid ? firstInvalid.value : null,
    firstErrorFreeValue: firstErrorFree ? firstErrorFree.value : null,
    nonMonotonic: (() => {
      let seenNonPassing = false;
      for (const sample of samples) {
        const errorFree = sample.state === 'valid' || sample.state === 'warning';
        if (!errorFree) seenNonPassing = true;
        else if (seenNonPassing) return true;
      }
      return false;
    })(),
    stateCounts: {
      valid: samples.filter((sample) => sample.state === 'valid').length,
      warning: samples.filter((sample) => sample.state === 'warning').length,
      invalid: samples.filter((sample) => sample.state === 'invalid').length,
      unknown: samples.filter((sample) => sample.state === 'unknown').length,
    },
    segments: zones.segments.map((segment) => ({
      start: segment.start,
      end: segment.end,
      state: segment.state,
      validationCodes: [...segment.validationCodes],
    })),
    errorsByCode: samples.reduce((counts, sample) => {
      for (const code of sample.errorCodes) counts[code] = (counts[code] ?? 0) + 1;
      return counts;
    }, {}),
    currentAccounting: api.calculatePayloadAccounting(configuration, options),
  };
}
