import { batteries } from '../data/batteries';
import {
  calculateBatteryEnergyWh,
  calculateTotalMass,
  calculateUsableBatteryEnergyWh,
  getMassAccountingStatus,
} from './calculator';
import { getDisplayResults } from './configurationStatus';
import {
  ESC_COMPATIBILITY_STATE_ICONS,
  ESC_COMPATIBILITY_STATE_LABELS,
  type EscCompatibilityState,
} from './escCompatibility';
import type { FrameLayoutProfileOptions } from './frameLayoutProfiles';
import { resolveFrameSpecificationForConfiguration } from './frameLayoutProfiles';
import { isCoaxialConcept, resolvePropulsionProfile } from './propulsionArchitecture';
import { resolveSpecificationMetadata } from './specificationProvenance';
import type { SpecificationMetadata } from './specificationProvenance';
import type { DroneConfiguration, Battery } from './types';
import {
  validateCurrentRequirements,
  validateFrameLimits,
  validateVoltageRequirements,
} from './validator';
import type { ValidationMessage } from './validator';

/**
 * Physical battery availability per frame class. Aster 450 uses the approved
 * small top-tray family (Light B4 4000 / Balanced B4 6000 / Endurance B6 5000).
 * VEGA uses the three larger packs (B6 10000 / B8 12000 / B12 16000) and
 * excludes the Aster-specific small packs. Remaining catalog entries stay
 * available when no frame compatibility context is selected.
 */
export const FRAME_BATTERY_IDS: Readonly<Record<string, readonly string[]>> = {
  'frame-aster-450': ['battery-b4-4000', 'battery-b4-6000', 'battery-b6-5000'],
  'frame-aster-680': ['battery-b6-10000', 'battery-b8-12000', 'battery-b12-16000'],
};

export const ASTER_BATTERY_FAMILY_IDS = FRAME_BATTERY_IDS['frame-aster-450'];
export const VEGA_BATTERY_FAMILY_IDS = FRAME_BATTERY_IDS['frame-aster-680'];

export function supportedBatteryIdsForFrame(frameId?: string): readonly string[] | undefined {
  if (!frameId) return undefined;
  return FRAME_BATTERY_IDS[frameId];
}

export function isBatterySupportedByFrame(
  frameId: string | undefined,
  batteryId: string | undefined,
): boolean {
  if (!frameId || !batteryId) return true;
  const ids = supportedBatteryIdsForFrame(frameId);
  return ids ? ids.includes(batteryId) : true;
}

/** Filter without mutating the catalog; Aster 450 returns Light/Balanced/Endurance. */
export function filterBatteriesForFrame<T extends Pick<Battery, 'id'>>(
  frameId: string | undefined,
  batteryList: readonly T[],
): T[] {
  const ids = supportedBatteryIdsForFrame(frameId);
  if (!ids) return [...batteryList];
  const byId = new Map(batteryList.map((battery) => [battery.id, battery]));
  return ids.map((id) => byId.get(id)).filter((battery): battery is T => battery !== undefined);
}

/** Put the Aster 450 family first, then the VEGA family, in the unfiltered catalog list. */
export function orderBatteriesForCatalog<T extends Pick<Battery, 'id'>>(
  batteryList: readonly T[],
): T[] {
  const byId = new Map(batteryList.map((battery) => [battery.id, battery]));
  const orderedIds = [...ASTER_BATTERY_FAMILY_IDS, ...VEGA_BATTERY_FAMILY_IDS];
  const family = orderedIds
    .map((id) => byId.get(id))
    .filter((battery): battery is T => battery !== undefined);
  const familyIds = new Set(orderedIds);
  return [...family, ...batteryList.filter((battery) => !familyIds.has(battery.id))];
}

/** Current supported battery quantity is intentionally exactly one. */
export const BATTERY_SUPPORTED_QUANTITY = 1 as const;

export const BATTERY_COMPATIBILITY_STATES = [
  'compatible',
  'incompatible',
  'incomplete',
  'unverified',
] as const;

export type BatteryCompatibilityState = EscCompatibilityState;

export const BATTERY_COMPATIBILITY_STATE_LABELS = ESC_COMPATIBILITY_STATE_LABELS;
export const BATTERY_COMPATIBILITY_STATE_ICONS = ESC_COMPATIBILITY_STATE_ICONS;

export type BatteryCompatibilityCandidate =
  | Battery
  | (Readonly<Partial<Battery>> & { readonly id: string });

export interface BatteryCompatibilityProvenance extends SpecificationMetadata {
  /** Existing Phase 2.3.1 battery field metadata; no new metadata registry is created. */
  readonly batteryFields: Readonly<Record<string, SpecificationMetadata | undefined>>;
  readonly motorFields?: Readonly<Record<string, SpecificationMetadata | undefined>>;
  readonly escFields?: Readonly<Record<string, SpecificationMetadata | undefined>>;
  readonly electronicsFields?: Readonly<Record<string, Readonly<{
    weightKg: SpecificationMetadata | undefined;
    averagePowerW: SpecificationMetadata | undefined;
  }>>>;
}

export type BatteryDeltaTone = 'positive' | 'negative' | 'neutral';

export interface BatteryComparisonDelta {
  readonly key:
    | 'batteryMassChangeKg'
    | 'totalEnergyChangeWh'
    | 'usableEnergyChangeWh'
    | 'totalDroneMassChangeKg'
    | 'remainingMtowMarginChangeKg'
    | 'estimatedHoverTimeChangeMinutes';
  readonly label: string;
  readonly value: number;
  readonly unit: 'kg' | 'Wh' | 'min';
  readonly formatted: string;
  readonly direction: 'increase' | 'decrease' | 'unchanged';
  readonly tone: BatteryDeltaTone;
}

export interface BatteryComparison {
  readonly installedBatteryId: string;
  readonly candidateBatteryId: string;
  readonly batteryMassChangeKg?: number;
  readonly totalEnergyChangeWh?: number;
  readonly usableEnergyChangeWh?: number;
  readonly totalDroneMassChangeKg?: number;
  readonly remainingMtowMarginChangeKg?: number;
  readonly estimatedHoverTimeChangeMinutes?: number;
  readonly estimatedFlightTimeChangeMinutes?: number;
  readonly estimatedHoverTimeAvailable: boolean;
  readonly deltas: readonly BatteryComparisonDelta[];
}

export interface BatteryCompatibilityEvaluation {
  readonly kind: 'battery';
  readonly batteryId?: string;
  readonly batteryName?: string;
  readonly state: BatteryCompatibilityState;
  readonly compatibilityState: BatteryCompatibilityState;
  readonly compatible: boolean;
  readonly label: string;
  readonly icon: string;
  /** Applicable existing battery-related electrical validation errors only. */
  readonly validationMessages: readonly ValidationMessage[];
  readonly validationCodes: readonly string[];
  readonly missingConfiguration: readonly string[];
  readonly missingSpecifications: readonly string[];
  readonly quantity: 1;
  readonly nominalVoltage?: number;
  readonly voltage?: number;
  readonly capacityAh?: number;
  readonly capacityMah?: number;
  readonly batteryEnergyWh?: number;
  readonly usableBatteryEnergyWh?: number;
  readonly individualMassKg?: number;
  readonly batteryMassKg?: number;
  readonly batteryMassContributionKg?: number;
  readonly specificEnergyWhPerKg?: number;
  readonly maxContinuousCurrent?: number;
  readonly batteryMassSharePercent?: number;
  readonly totalMassKg?: number;
  readonly massAccountingComplete: boolean;
  /** Frame MTOW finding is separate from battery electrical compatibility. */
  readonly frameMassLimitations: readonly ValidationMessage[];
  readonly mtowExceeded: boolean;
  readonly comparison?: BatteryComparison;
  readonly supportedByFrame: boolean;
  readonly conceptual: boolean;
  readonly educationalModelOnly: true;
  readonly manufacturerCertified: false;
  readonly explanation: string;
  readonly provenance: BatteryCompatibilityProvenance;
}

const BATTERY_ELECTRICAL_VALIDATION_CODES: ReadonlySet<string> = new Set([
  'battery-voltage-too-low',
  'battery-voltage-too-high',
  'battery-continuous-current-too-low',
]);

const BATTERY_REQUIRED_FIELDS = [
  'weightKg', 'voltage', 'capacityAh', 'maxContinuousCurrent',
] as const;
const MOTOR_REQUIRED_BATTERY_FIELDS = ['minVoltage', 'maxVoltage', 'maxCurrent'] as const;
const ESC_REQUIRED_BATTERY_FIELDS = ['minVoltage', 'maxVoltage'] as const;

function validPositiveNumber(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value > 0;
}

function validNonNegativeNumber(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value >= 0;
}

function batteryFieldMetadata(
  category: 'battery' | 'motor' | 'esc' | 'electronics',
  componentId: string | undefined,
  fields: readonly string[],
): Readonly<Record<string, SpecificationMetadata | undefined>> {
  const result: Record<string, SpecificationMetadata | undefined> = {};
  for (const field of fields) {
    result[field] = resolveSpecificationMetadata(category, componentId, field);
  }
  return Object.freeze(result);
}

function humanConfigurationList(keys: readonly string[]): string {
  const labels = keys.map((key) => {
    switch (key) {
      case 'armLayout': return 'arm layout';
      case 'battery': return 'battery';
      default: return key;
    }
  });
  if (labels.length <= 1) return labels[0] ?? '';
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`;
  return `${labels.slice(0, -1).join(', ')} and ${labels.at(-1)}`;
}

interface BatterySnapshot {
  readonly batteryEnergyWh?: number;
  readonly usableBatteryEnergyWh?: number;
  readonly batteryMassContributionKg?: number;
  readonly totalMassKg?: number;
  readonly remainingMtowMarginKg?: number;
  readonly estimatedFlightTimeMinutes?: number;
  readonly massAccountingComplete: boolean;
}

function batterySnapshot(
  configuration: Readonly<DroneConfiguration>,
  battery: Readonly<Partial<Battery>> & { readonly id?: string },
  options?: FrameLayoutProfileOptions,
): BatterySnapshot {
  const candidateConfiguration: DroneConfiguration = {
    ...configuration,
    battery: battery as Battery,
  };
  const batteryEnergyWh = calculateBatteryEnergyWh(candidateConfiguration);
  const usableBatteryEnergyWh = calculateUsableBatteryEnergyWh(candidateConfiguration);
  const massAccounting = getMassAccountingStatus(candidateConfiguration, options);
  const display = getDisplayResults(candidateConfiguration, options);
  const selectionsComplete = display.status.missing.length === 0;
  const totalMassCandidate = massAccounting.complete && selectionsComplete
    ? calculateTotalMass(candidateConfiguration, options)
    : undefined;
  const totalMassKg = typeof totalMassCandidate === 'number'
    && Number.isFinite(totalMassCandidate)
    ? totalMassCandidate
    : undefined;
  const frameSpecification = resolveFrameSpecificationForConfiguration(
    candidateConfiguration,
    options,
  );
  const maxTakeoffWeightKg = frameSpecification?.maxTakeoffWeightKg;
  const remainingMtowMarginKg = totalMassKg !== undefined
    && maxTakeoffWeightKg !== undefined
    && Number.isFinite(maxTakeoffWeightKg)
    ? maxTakeoffWeightKg - totalMassKg
    : undefined;
  const weightKg = validPositiveNumber(battery.weightKg) ? battery.weightKg : undefined;
  const batteryMassContributionKg = weightKg !== undefined
    ? weightKg * BATTERY_SUPPORTED_QUANTITY
    : undefined;
  const estimatedFlightTimeMinutes = !isCoaxialConcept(candidateConfiguration)
    && display.status.state !== 'invalid'
    && display.status.state !== 'incomplete'
    && selectionsComplete
    && display.massAccounting.complete
    ? display.summary.estimatedFlightTimeMinutes
    : undefined;
  return {
    ...(batteryEnergyWh !== undefined ? { batteryEnergyWh } : {}),
    ...(usableBatteryEnergyWh !== undefined ? { usableBatteryEnergyWh } : {}),
    ...(batteryMassContributionKg !== undefined ? { batteryMassContributionKg } : {}),
    ...(totalMassKg !== undefined ? { totalMassKg } : {}),
    ...(remainingMtowMarginKg !== undefined ? { remainingMtowMarginKg } : {}),
    ...(estimatedFlightTimeMinutes !== undefined ? { estimatedFlightTimeMinutes } : {}),
    massAccountingComplete: massAccounting.complete,
  };
}

function signedDelta(value: number): number {
  return Math.abs(value) < 1e-9 ? 0 : value;
}

function createComparisonDelta(
  key: BatteryComparisonDelta['key'],
  label: string,
  value: number | undefined,
  unit: BatteryComparisonDelta['unit'],
  positiveIsImprovement: boolean,
): { readonly delta?: BatteryComparisonDelta; readonly value?: number } {
  if (value === undefined || !Number.isFinite(value)) return {};
  const normalized = signedDelta(value);
  const decimals = unit === 'kg' ? 3 : 1;
  const magnitude = Math.abs(normalized).toFixed(decimals);
  const formatted = normalized > 0
    ? `+${magnitude} ${unit}`
    : normalized < 0
      ? `-${magnitude} ${unit}`
      : `${magnitude} ${unit}`;
  const direction: BatteryComparisonDelta['direction'] = normalized > 0
    ? 'increase'
    : normalized < 0
      ? 'decrease'
      : 'unchanged';
  const tone: BatteryDeltaTone = normalized === 0
    ? 'neutral'
    : (normalized > 0) === positiveIsImprovement
      ? 'positive'
      : 'negative';
  const delta: BatteryComparisonDelta = Object.freeze({
    key,
    label,
    value: normalized,
    unit,
    formatted,
    direction,
    tone,
  });
  return { delta, value: normalized };
}

function buildBatteryComparison(
  configuration: Readonly<DroneConfiguration>,
  installedBattery: Battery,
  candidateBattery: Readonly<Partial<Battery>> & { readonly id: string },
  options?: FrameLayoutProfileOptions,
): BatteryComparison | undefined {
  if (!installedBattery || installedBattery.id === candidateBattery.id) return undefined;
  const installed = batterySnapshot(configuration, installedBattery, options);
  const candidate = batterySnapshot(configuration, candidateBattery, options);
  const deltas: BatteryComparisonDelta[] = [];
  const addDelta = (
    key: BatteryComparisonDelta['key'],
    label: string,
    value: number | undefined,
    unit: BatteryComparisonDelta['unit'],
    positiveIsImprovement: boolean,
  ): number | undefined => {
    const result = createComparisonDelta(key, label, value, unit, positiveIsImprovement);
    if (result.delta) deltas.push(result.delta);
    return result.value;
  };
  const batteryMassChangeKg = addDelta(
    'batteryMassChangeKg',
    'Battery mass change',
    installed.batteryMassContributionKg !== undefined
      && candidate.batteryMassContributionKg !== undefined
      ? candidate.batteryMassContributionKg - installed.batteryMassContributionKg
      : undefined,
    'kg',
    false,
  );
  const totalEnergyChangeWh = addDelta(
    'totalEnergyChangeWh',
    'Total energy change',
    installed.batteryEnergyWh !== undefined && candidate.batteryEnergyWh !== undefined
      ? candidate.batteryEnergyWh - installed.batteryEnergyWh
      : undefined,
    'Wh',
    true,
  );
  const usableEnergyChangeWh = addDelta(
    'usableEnergyChangeWh',
    'Usable energy change',
    installed.usableBatteryEnergyWh !== undefined && candidate.usableBatteryEnergyWh !== undefined
      ? candidate.usableBatteryEnergyWh - installed.usableBatteryEnergyWh
      : undefined,
    'Wh',
    true,
  );
  const totalDroneMassChangeKg = addDelta(
    'totalDroneMassChangeKg',
    'Total drone mass change',
    installed.totalMassKg !== undefined && candidate.totalMassKg !== undefined
      ? candidate.totalMassKg - installed.totalMassKg
      : undefined,
    'kg',
    false,
  );
  const remainingMtowMarginChangeKg = addDelta(
    'remainingMtowMarginChangeKg',
    'Remaining MTOW margin change',
    installed.remainingMtowMarginKg !== undefined
      && candidate.remainingMtowMarginKg !== undefined
      ? candidate.remainingMtowMarginKg - installed.remainingMtowMarginKg
      : undefined,
    'kg',
    true,
  );
  const estimatedHoverTimeChangeMinutes = addDelta(
    'estimatedHoverTimeChangeMinutes',
    'Estimated hover time change',
    installed.estimatedFlightTimeMinutes !== undefined
      && candidate.estimatedFlightTimeMinutes !== undefined
      ? candidate.estimatedFlightTimeMinutes - installed.estimatedFlightTimeMinutes
      : undefined,
    'min',
    true,
  );
  return Object.freeze({
    installedBatteryId: installedBattery.id,
    candidateBatteryId: candidateBattery.id,
    ...(batteryMassChangeKg !== undefined ? { batteryMassChangeKg } : {}),
    ...(totalEnergyChangeWh !== undefined ? { totalEnergyChangeWh } : {}),
    ...(usableEnergyChangeWh !== undefined ? { usableEnergyChangeWh } : {}),
    ...(totalDroneMassChangeKg !== undefined ? { totalDroneMassChangeKg } : {}),
    ...(remainingMtowMarginChangeKg !== undefined ? { remainingMtowMarginChangeKg } : {}),
    ...(estimatedHoverTimeChangeMinutes !== undefined
      ? {
        estimatedHoverTimeChangeMinutes,
        estimatedFlightTimeChangeMinutes: estimatedHoverTimeChangeMinutes,
      }
      : {}),
    estimatedHoverTimeAvailable: estimatedHoverTimeChangeMinutes !== undefined,
    deltas: Object.freeze(deltas),
  });
}

function resolveBatteryCandidate(
  candidateBattery: BatteryCompatibilityCandidate | string | undefined,
): {
  readonly id?: string;
  readonly battery?: Readonly<Partial<Battery>> & { readonly id?: string };
  readonly found: boolean;
} {
  if (candidateBattery === undefined) return { found: false };
  if (typeof candidateBattery === 'string') {
    const battery = batteries.find((item) => item.id === candidateBattery);
    return battery
      ? { id: battery.id, battery, found: true }
      : { id: candidateBattery, found: false };
  }
  return { id: candidateBattery.id, battery: candidateBattery, found: true };
}

export function compareBatteryCandidate(
  configuration: Readonly<DroneConfiguration>,
  candidateBattery: BatteryCompatibilityCandidate | string | undefined,
  options?: FrameLayoutProfileOptions,
): BatteryComparison | undefined {
  const installed = configuration.battery;
  if (!installed) return undefined;
  const candidate = resolveBatteryCandidate(candidateBattery);
  if (!candidate.found || !candidate.battery || !candidate.id) return undefined;
  if (installed.id === candidate.id) return undefined;
  return buildBatteryComparison(
    configuration,
    installed,
    { ...candidate.battery, id: candidate.id },
    options,
  );
}

/**
 * Pure, non-mutating candidate battery compatibility/energy preview for the
 * educational catalogue model. Reuses existing calculator energy helpers and
 * validator electrical rules on a temporary configuration object.
 */
export function evaluateBatteryCompatibility(
  configuration: Readonly<DroneConfiguration>,
  candidateBattery: BatteryCompatibilityCandidate | string | undefined,
  options?: FrameLayoutProfileOptions,
): BatteryCompatibilityEvaluation {
  const resolved = resolveBatteryCandidate(candidateBattery);
  const candidateId = resolved.id;
  const candidate = resolved.battery ?? {};
  const candidateConfiguration: DroneConfiguration = {
    ...configuration,
    battery: candidate as Battery,
  };
  const missingConfiguration: string[] = [];
  if (!resolved.found || !candidateId) missingConfiguration.push('battery');
  if (!configuration.motor) missingConfiguration.push('motor');
  if (!configuration.esc) missingConfiguration.push('esc');
  const propulsionProfile = resolvePropulsionProfile(candidateConfiguration, options);
  if (propulsionProfile.armCount === undefined) missingConfiguration.push('armLayout');

  const missingSpecifications: string[] = [];
  if (resolved.found) {
    for (const field of BATTERY_REQUIRED_FIELDS) {
      if (!validPositiveNumber(candidate[field])) {
        missingSpecifications.push(`battery.${field}`);
      }
    }
  }
  if (configuration.motor) {
    for (const field of MOTOR_REQUIRED_BATTERY_FIELDS) {
      if (!validPositiveNumber(configuration.motor[field])) {
        missingSpecifications.push(`motor.${field}`);
      }
    }
  }
  if (configuration.esc) {
    for (const field of ESC_REQUIRED_BATTERY_FIELDS) {
      if (!validPositiveNumber(configuration.esc[field])) {
        missingSpecifications.push(`esc.${field}`);
      }
    }
  }
  for (const component of configuration.electronics) {
    if (!validNonNegativeNumber(component.weightKg)) {
      missingSpecifications.push(`electronics.${component.id}.weightKg`);
    }
    if (!validNonNegativeNumber(component.averagePowerW)) {
      missingSpecifications.push(`electronics.${component.id}.averagePowerW`);
    }
  }

  const validationMessages = [
    ...validateVoltageRequirements(candidateConfiguration),
    ...validateCurrentRequirements(candidateConfiguration, options),
  ]
    .filter((message) => message.level === 'error'
      && BATTERY_ELECTRICAL_VALIDATION_CODES.has(message.code))
    .map((message) => Object.freeze({ ...message }));
  const frozenValidationMessages = Object.freeze(validationMessages);

  const conceptual = isCoaxialConcept(candidateConfiguration);
  const state: BatteryCompatibilityState = validationMessages.length > 0
    ? 'incompatible'
    : missingConfiguration.length > 0
      ? 'incomplete'
      : conceptual || missingSpecifications.length > 0
        ? 'unverified'
        : 'compatible';

  const snapshot = batterySnapshot(candidateConfiguration, candidate, options);
  const nominalVoltage = validPositiveNumber(candidate.voltage) ? candidate.voltage : undefined;
  const capacityAh = validPositiveNumber(candidate.capacityAh) ? candidate.capacityAh : undefined;
  const capacityMah = capacityAh !== undefined ? capacityAh * 1000 : undefined;
  const individualMassKg = validPositiveNumber(candidate.weightKg) ? candidate.weightKg : undefined;
  const batteryMassContributionKg = snapshot.batteryMassContributionKg;
  const specificEnergyWhPerKg = snapshot.batteryEnergyWh !== undefined
    && individualMassKg !== undefined
    && individualMassKg > 0
    ? snapshot.batteryEnergyWh / individualMassKg
    : undefined;
  const batteryMassSharePercent = batteryMassContributionKg !== undefined
    && snapshot.totalMassKg !== undefined
    && snapshot.totalMassKg > 0
    && snapshot.massAccountingComplete
    ? (batteryMassContributionKg / snapshot.totalMassKg) * 100
    : undefined;
  const maxContinuousCurrent = validPositiveNumber(candidate.maxContinuousCurrent)
    ? candidate.maxContinuousCurrent
    : undefined;

  const frameMassLimitations = Object.freeze(
    validateFrameLimits(candidateConfiguration, options)
      .filter((message) => message.code === 'frame-mtow-exceeded')
      .map((message) => Object.freeze({ ...message })),
  );
  const comparison = resolved.found && candidateId && configuration.battery
    && configuration.battery.id !== candidateId
    ? buildBatteryComparison(
      configuration,
      configuration.battery,
      { ...candidate, id: candidateId },
      options,
    )
    : undefined;

  const provenance: BatteryCompatibilityProvenance = Object.freeze({
    sourceType: 'DERIVED_VALUE',
    sourceReference:
      'src/configurator/batteryCompatibility.ts; src/configurator/calculator.ts; src/configurator/validator.ts; src/data/batteries.ts; docs/mathematical-model/03-5-battery-comparison.md',
    estimated: false,
    verificationStatus: 'derived',
    note: 'Educational catalogue-model battery compatibility, energy and comparison preview derived from existing calculator/validator helpers and catalogue specifications. Not manufacturer-certified and not a guarantee of overall configuration validity.',
    unit: 'count',
    batteryFields: batteryFieldMetadata('battery', candidateId, [
      'weightKg', 'voltage', 'capacityAh', 'maxContinuousCurrent',
    ]),
    ...(configuration.motor
      ? { motorFields: batteryFieldMetadata('motor', configuration.motor.id, MOTOR_REQUIRED_BATTERY_FIELDS) }
      : {}),
    ...(configuration.esc
      ? { escFields: batteryFieldMetadata('esc', configuration.esc.id, ESC_REQUIRED_BATTERY_FIELDS) }
      : {}),
    ...(configuration.electronics.length > 0
      ? {
        electronicsFields: Object.freeze(Object.fromEntries(
          configuration.electronics.map((component) => [
            component.id,
            Object.freeze({
              weightKg: resolveSpecificationMetadata('electronics', component.id, 'weightKg'),
              averagePowerW: resolveSpecificationMetadata('electronics', component.id, 'averagePowerW'),
            }),
          ]),
        )),
      }
      : {}),
  });

  let explanation: string;
  if (state === 'incompatible') {
    const errorText = validationMessages.map((message) => message.message).join(' ');
    const incompleteText = missingConfiguration.length > 0
      ? ` Incomplete selections: ${humanConfigurationList(missingConfiguration)}.`
      : '';
    const missingSpecText = missingSpecifications.length > 0
      ? ` Unavailable specifications: ${missingSpecifications.join(', ')}.`
      : '';
    explanation = `Incompatible in the educational catalogue model: ${errorText}${incompleteText}${missingSpecText}`;
  } else if (state === 'incomplete') {
    explanation = `Configuration incomplete for battery compatibility: select ${humanConfigurationList(missingConfiguration)} to evaluate this candidate.`;
  } else if (conceptual) {
    explanation = 'Conceptual coaxial configuration: battery electrical compatibility is unverified; catalogue energy and individual mass remain available, but no coaxial electrical or flight-performance estimates are inferred.';
  } else if (state === 'unverified') {
    explanation = `Required catalogue specifications unavailable: ${missingSpecifications.join(', ')}. Compatibility and dependent estimates cannot be verified.`;
  } else {
    explanation = 'Compatible in the educational catalogue model: all applicable battery voltage/current checks pass. Not manufacturer-certified; frame MTOW and overall configuration validity are separate findings.';
  }
  if (state !== 'incompatible' && frameMassLimitations.length > 0) {
    explanation += ' Separate frame mass finding: maximum takeoff weight exceeded.';
  }

  return Object.freeze({
    kind: 'battery',
    ...(candidateId ? { batteryId: candidateId } : {}),
    ...(typeof candidate.name === 'string' && candidate.name.length > 0
      ? { batteryName: candidate.name }
      : {}),
    state,
    compatibilityState: state,
    compatible: state === 'compatible',
    label: BATTERY_COMPATIBILITY_STATE_LABELS[state],
    icon: BATTERY_COMPATIBILITY_STATE_ICONS[state],
    validationMessages: frozenValidationMessages,
    validationCodes: Object.freeze(frozenValidationMessages.map((message) => message.code)),
    missingConfiguration: Object.freeze(missingConfiguration),
    missingSpecifications: Object.freeze(missingSpecifications),
    quantity: BATTERY_SUPPORTED_QUANTITY,
    ...(nominalVoltage !== undefined ? { nominalVoltage, voltage: nominalVoltage } : {}),
    ...(capacityAh !== undefined ? { capacityAh } : {}),
    ...(capacityMah !== undefined ? { capacityMah } : {}),
    ...(snapshot.batteryEnergyWh !== undefined ? { batteryEnergyWh: snapshot.batteryEnergyWh } : {}),
    ...(snapshot.usableBatteryEnergyWh !== undefined
      ? { usableBatteryEnergyWh: snapshot.usableBatteryEnergyWh }
      : {}),
    ...(individualMassKg !== undefined
      ? { individualMassKg, batteryMassKg: individualMassKg }
      : {}),
    ...(batteryMassContributionKg !== undefined ? { batteryMassContributionKg } : {}),
    ...(specificEnergyWhPerKg !== undefined ? { specificEnergyWhPerKg } : {}),
    ...(maxContinuousCurrent !== undefined ? { maxContinuousCurrent } : {}),
    ...(batteryMassSharePercent !== undefined ? { batteryMassSharePercent } : {}),
    ...(snapshot.totalMassKg !== undefined ? { totalMassKg: snapshot.totalMassKg } : {}),
    massAccountingComplete: snapshot.massAccountingComplete,
    frameMassLimitations,
    mtowExceeded: frameMassLimitations.length > 0,
    ...(comparison ? { comparison } : {}),
    supportedByFrame: isBatterySupportedByFrame(configuration.frame?.id, candidateId),
    conceptual,
    educationalModelOnly: true,
    manufacturerCertified: false,
    explanation,
    provenance,
  });
}

export interface BatteryDisplayValues {
  readonly nominalVoltage: string;
  readonly capacityAh: string;
  readonly capacityMah: string;
  readonly totalEnergy: string;
  readonly usableEnergy: string;
  readonly individualMass: string;
  readonly batteryMassContribution: string;
  readonly specificEnergy: string;
  readonly continuousCurrentRating: string;
  readonly batteryMassShare: string;
}

export function getBatteryDisplayValues(
  evaluation: BatteryCompatibilityEvaluation,
): BatteryDisplayValues {
  return Object.freeze({
    nominalVoltage: evaluation.nominalVoltage !== undefined
      ? `${evaluation.nominalVoltage.toFixed(1)} V`
      : 'Unavailable',
    capacityAh: evaluation.capacityAh !== undefined
      ? `${evaluation.capacityAh} Ah`
      : 'Unavailable',
    capacityMah: evaluation.capacityMah !== undefined
      ? `${Number(evaluation.capacityMah.toFixed(3))} mAh`
      : 'Unavailable',
    totalEnergy: evaluation.batteryEnergyWh !== undefined
      ? `${evaluation.batteryEnergyWh.toFixed(1)} Wh`
      : 'Unavailable',
    usableEnergy: evaluation.usableBatteryEnergyWh !== undefined
      ? `${evaluation.usableBatteryEnergyWh.toFixed(1)} Wh`
      : 'Unavailable',
    individualMass: evaluation.individualMassKg !== undefined
      ? `${evaluation.individualMassKg.toFixed(3)} kg`
      : 'Unavailable',
    batteryMassContribution: evaluation.batteryMassContributionKg !== undefined
      ? `${evaluation.batteryMassContributionKg.toFixed(3)} kg`
      : 'Unavailable',
    specificEnergy: evaluation.specificEnergyWhPerKg !== undefined
      ? `${evaluation.specificEnergyWhPerKg.toFixed(1)} Wh/kg`
      : 'Unavailable',
    continuousCurrentRating: evaluation.maxContinuousCurrent !== undefined
      ? `${evaluation.maxContinuousCurrent} A`
      : 'Unavailable',
    batteryMassShare: evaluation.batteryMassSharePercent !== undefined
      ? `${evaluation.batteryMassSharePercent.toFixed(1)}%`
      : 'Unavailable',
  });
}
