import { escs } from '../data/escs';
import { calculateEscQuantity } from './calculator';
import type { FrameLayoutProfileOptions } from './frameLayoutProfiles';
import { resolvePropulsionProfile, isCoaxialConcept } from './propulsionArchitecture';
import { resolveSpecificationMetadata } from './specificationProvenance';
import type { SpecificationMetadata } from './specificationProvenance';
import type { DroneConfiguration, ESC } from './types';
import { validateCurrentRequirements, validateVoltageRequirements } from './validator';
import type { ValidationMessage } from './validator';

/**
 * Physical ESC availability per frame class. Aster 450 uses the central 4-in-1
 * V25/V35/V45 family. VEGA uses its own individual V40/V55/V70 selection pool;
 * Aster-specific V25/V35/V45 are excluded from VEGA and VEGA-only V40/V55/V70
 * are excluded from Aster. Remaining catalog entries stay available in the
 * global catalog when no frame compatibility context is selected.
 */
export const FRAME_ESC_IDS: Readonly<Record<string, readonly string[]>> = {
  'frame-aster-450': ['esc-v25', 'esc-v35', 'esc-v45'],
  'frame-aster-680': ['esc-v40', 'esc-v55', 'esc-v70'],
};

export const ASTER_ESC_FAMILY_IDS = FRAME_ESC_IDS['frame-aster-450'];
export const VEGA_ESC_FAMILY_IDS = FRAME_ESC_IDS['frame-aster-680'];

/** No frame means no compatibility context; unknown frames keep the catalog. */
export function supportedEscIdsForFrame(frameId?: string): readonly string[] | undefined {
  if (!frameId) return undefined;
  return FRAME_ESC_IDS[frameId];
}

export function isEscSupportedByFrame(
  frameId: string | undefined,
  escId: string | undefined,
): boolean {
  if (!frameId || !escId) return true;
  const ids = supportedEscIdsForFrame(frameId);
  return ids ? ids.includes(escId) : true;
}

/** Filter without mutating the catalog; Aster 450 returns the family in tier order. */
export function filterEscsForFrame<T extends Pick<ESC, 'id'>>(
  frameId: string | undefined,
  escList: readonly T[],
): T[] {
  const ids = supportedEscIdsForFrame(frameId);
  if (!ids) return [...escList];
  const byId = new Map(escList.map((esc) => [esc.id, esc]));
  return ids.map((id) => byId.get(id)).filter((esc): esc is T => esc !== undefined);
}

/** Put the Aster 450 family first, then the VEGA family, in the unfiltered catalog list. */
export function orderEscsForCatalog<T extends Pick<ESC, 'id'>>(escList: readonly T[]): T[] {
  const byId = new Map(escList.map((esc) => [esc.id, esc]));
  const orderedIds = [...ASTER_ESC_FAMILY_IDS, ...VEGA_ESC_FAMILY_IDS];
  const family = orderedIds
    .map((id) => byId.get(id))
    .filter((esc): esc is T => esc !== undefined);
  const familyIds = new Set(orderedIds);
  return [...family, ...escList.filter((esc) => !familyIds.has(esc.id))];
}

/**
 * Smallest central ESC that satisfies the motor voltage window and per-channel
 * continuous current. Equality is accepted, matching validateCurrentRequirements.
 * Battery limits remain a separate check and are never overridden here.
 */
export function recommendEscForConfiguration(
  configuration: Readonly<DroneConfiguration>,
): ESC | undefined {
  const { frame, motor, battery } = configuration;
  if (frame?.id !== 'frame-aster-450' || !motor || !battery || motor.coaxial) return undefined;
  if (motor.minVoltage === undefined || motor.maxVoltage === undefined
    || motor.maxCurrent === undefined) return undefined;
  const { minVoltage, maxVoltage, maxCurrent } = motor;

  const candidates = ASTER_ESC_FAMILY_IDS
    .map((id) => escs.find((esc) => esc.id === id))
    .filter((esc): esc is ESC => esc !== undefined)
    .filter((esc) => {
      const voltageOverlapMin = Math.max(minVoltage, esc.minVoltage);
      const voltageOverlapMax = Math.min(maxVoltage, esc.maxVoltage);
      return voltageOverlapMin <= voltageOverlapMax
        && battery.voltage >= voltageOverlapMin
        && battery.voltage <= voltageOverlapMax
        && esc.continuousCurrent >= maxCurrent;
    })
    .sort((left, right) => left.continuousCurrent - right.continuousCurrent
      || (left.weightKg ?? 0) - (right.weightKg ?? 0));

  return candidates[0];
}

export interface EscRecommendation {
  level: 'recommended' | 'info' | 'warning';
  message: string;
}

/** Component-level advice; kept separate from mission recommendations. */
export function getEscRecommendation(
  configuration: Readonly<DroneConfiguration>,
): EscRecommendation[] {
  const recommended = recommendEscForConfiguration(configuration);
  if (!recommended) {
    const { frame, motor, battery } = configuration;
    if (frame?.id === 'frame-aster-450' && motor && battery
      && !motor.coaxial && motor.maxVoltage !== undefined
      && battery.voltage > motor.maxVoltage) {
      return [{
        level: 'warning',
        message: `${battery.name} exceeds ${motor.name}'s ${motor.maxVoltage.toFixed(1)} V limit; `
          + 'choose a 6S-capable motor such as M2814 700KV or M3110 650KV.',
      }];
    }
    return [];
  }
  if (configuration.esc?.id === recommended.id) {
    return [{
      level: 'info',
      message: `${recommended.name} is the smallest ESC that covers this motor and battery.`,
    }];
  }
  return [{
    level: 'recommended',
    message: `Consider ${recommended.name} as the smallest ESC that covers this motor and battery.`,
  }];
}

export const ESC_COMPATIBILITY_STATES = [
  'compatible',
  'incompatible',
  'incomplete',
  'unverified',
] as const;

export type EscCompatibilityState = (typeof ESC_COMPATIBILITY_STATES)[number];

export const ESC_COMPATIBILITY_STATE_LABELS: Readonly<Record<EscCompatibilityState, string>> =
  Object.freeze({
    compatible: 'Compatible',
    incompatible: 'Incompatible',
    incomplete: 'Incomplete',
    unverified: 'Unverified',
  });

export const ESC_COMPATIBILITY_STATE_ICONS: Readonly<Record<EscCompatibilityState, string>> =
  Object.freeze({
    compatible: '\u2713',
    incompatible: '\u2715',
    incomplete: '\u2026',
    unverified: '?',
  });

export type EscCompatibilityCandidate =
  | ESC
  | (Readonly<Partial<ESC>> & { readonly id: string });

export interface EscCompatibilityProvenance extends SpecificationMetadata {
  /** Existing Phase 2.3.1 ESC field metadata; no new metadata registry is created. */
  readonly escFields: Readonly<Record<string, SpecificationMetadata | undefined>>;
  readonly motorFields?: Readonly<Record<string, SpecificationMetadata | undefined>>;
  readonly batteryFields?: Readonly<Record<string, SpecificationMetadata | undefined>>;
}

export interface EscCompatibilityEvaluation {
  readonly kind: 'esc';
  readonly escId: string;
  readonly escName?: string;
  readonly state: EscCompatibilityState;
  readonly compatibilityState: EscCompatibilityState;
  readonly compatible: boolean;
  readonly label: string;
  readonly icon: string;
  /** Applicable existing voltage/current validation error messages only. */
  readonly validationMessages: readonly ValidationMessage[];
  readonly validationCodes: readonly string[];
  /** Missing required selections: motor, battery and/or armLayout. */
  readonly missingConfiguration: readonly string[];
  /** Missing required catalogue specification fields (for example esc.minVoltage). */
  readonly missingSpecifications: readonly string[];
  readonly topology?: ESC['topology'];
  /** Effective catalogue quantity used by the preview; undefined when not inferable. */
  readonly quantity?: number;
  /** Raw existing calculator quantity (`calculateEscQuantity`), if applicable. */
  readonly calculatorQuantity: number;
  /** Existing mass-breakdown category quantity semantics. */
  readonly massBreakdownQuantity?: number;
  readonly individualMassKg?: number;
  readonly totalMassKg?: number;
  readonly supportedByFrame: boolean;
  readonly conceptual: boolean;
  readonly educationalModelOnly: true;
  readonly manufacturerCertified: false;
  readonly explanation: string;
  readonly provenance: EscCompatibilityProvenance;
}

const ESC_ELECTRICAL_VALIDATION_CODES: ReadonlySet<string> = new Set([
  'motor-esc-voltage-incompatible',
  'battery-voltage-too-low',
  'battery-voltage-too-high',
  'esc-continuous-current-too-low',
  'battery-continuous-current-too-low',
]);

const ESC_REQUIRED_FIELDS = [
  'weightKg', 'minVoltage', 'maxVoltage', 'continuousCurrent', 'peakCurrent',
] as const;
const MOTOR_REQUIRED_ESC_FIELDS = ['minVoltage', 'maxVoltage', 'maxCurrent'] as const;
const BATTERY_REQUIRED_ESC_FIELDS = ['voltage', 'maxContinuousCurrent'] as const;

function validPositiveNumber(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value > 0;
}

function validNonNegativeNumber(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value >= 0;
}

function contextualFieldMetadata(
  category: 'esc' | 'motor' | 'battery',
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
      case 'esc': return 'candidate ESC';
      default: return key;
    }
  });
  if (labels.length <= 1) return labels[0] ?? '';
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`;
  return `${labels.slice(0, -1).join(', ')} and ${labels.at(-1)}`;
}

function formatEscMass(value: number | undefined, conceptual: boolean): string {
  if (conceptual) return 'Unavailable (conceptual)';
  return value === undefined ? 'Unavailable' : `${value.toFixed(3)} kg`;
}

/**
 * Pure, non-mutating candidate ESC compatibility preview for the educational
 * catalogue model. Reuses the existing validator voltage/current rules on a
 * temporary configuration object; no calculation or validation formulas are
 * duplicated and no state/scene/installation side effects are triggered.
 */
export function evaluateEscCompatibility(
  configuration: Readonly<DroneConfiguration>,
  candidateEsc: EscCompatibilityCandidate | string,
  options?: FrameLayoutProfileOptions,
): EscCompatibilityEvaluation {
  const candidateId = typeof candidateEsc === 'string' ? candidateEsc : candidateEsc.id;
  let candidate: Readonly<Partial<ESC>> & { readonly id: string };
  let candidateFound = true;
  if (typeof candidateEsc === 'string') {
    const catalogEsc = escs.find((item) => item.id === candidateEsc);
    if (catalogEsc) {
      candidate = catalogEsc;
    } else {
      candidate = { id: candidateEsc };
      candidateFound = false;
    }
  } else {
    candidate = candidateEsc;
  }

  const missingConfiguration: string[] = [];
  if (!candidateFound) missingConfiguration.push('esc');
  if (!configuration.motor) missingConfiguration.push('motor');
  if (!configuration.battery) missingConfiguration.push('battery');

  const candidateEscForValidation = {
    ...candidate,
    topology: candidate.topology === '4in1' || candidate.topology === 'individual'
      ? candidate.topology
      : 'individual',
  } as ESC;
  const candidateConfiguration: DroneConfiguration = {
    ...configuration,
    esc: candidateEscForValidation,
  };
  const propulsionProfile = resolvePropulsionProfile(candidateConfiguration, options);
  const armCount = propulsionProfile.armCount;
  if (armCount === undefined) missingConfiguration.push('armLayout');

  const missingSpecifications: string[] = [];
  for (const field of ESC_REQUIRED_FIELDS) {
    const value = candidate[field];
    const valid = field === 'weightKg'
      ? validNonNegativeNumber(value)
      : validPositiveNumber(value);
    if (!valid) missingSpecifications.push(`esc.${field}`);
  }
  if (candidate.topology !== '4in1' && candidate.topology !== 'individual') {
    missingSpecifications.push('esc.topology');
  }
  if (configuration.motor) {
    for (const field of MOTOR_REQUIRED_ESC_FIELDS) {
      if (!validPositiveNumber(configuration.motor[field])) {
        missingSpecifications.push(`motor.${field}`);
      }
    }
  }
  if (configuration.battery) {
    for (const field of BATTERY_REQUIRED_ESC_FIELDS) {
      if (!validPositiveNumber(configuration.battery[field])) {
        missingSpecifications.push(`battery.${field}`);
      }
    }
  }

  const validationMessages = [
    ...validateVoltageRequirements(candidateConfiguration),
    ...validateCurrentRequirements(candidateConfiguration, options),
  ]
    .filter((message) => message.level === 'error'
      && ESC_ELECTRICAL_VALIDATION_CODES.has(message.code))
    .map((message) => Object.freeze({ ...message }));
  const frozenValidationMessages = Object.freeze(validationMessages);
  const conceptual = isCoaxialConcept(candidateConfiguration);
  const state: EscCompatibilityState = validationMessages.length > 0
    ? 'incompatible'
    : missingConfiguration.length > 0
      ? 'incomplete'
      : conceptual || missingSpecifications.length > 0
        ? 'unverified'
        : 'compatible';

  const topology = candidate.topology === '4in1' || candidate.topology === 'individual'
    ? candidate.topology
    : undefined;
  const calculatorQuantity = topology === undefined
    ? 0
    : calculateEscQuantity(candidate as ESC, armCount);
  const massBreakdownQuantity = topology === '4in1'
    ? 1
    : topology === 'individual' && armCount !== undefined
      ? armCount
      : undefined;
  let quantity: number | undefined;
  if (!conceptual) {
    if (topology === '4in1') quantity = 1;
    else if (topology === 'individual' && armCount !== undefined && armCount > 0) {
      quantity = calculateEscQuantity(candidate as ESC, armCount);
    }
  }
  const individualMassKg = validNonNegativeNumber(candidate.weightKg)
    ? candidate.weightKg
    : undefined;
  const totalMassKg = individualMassKg !== undefined && quantity !== undefined
    ? individualMassKg * quantity
    : undefined;

  const provenance: EscCompatibilityProvenance = Object.freeze({
    sourceType: 'DERIVED_VALUE',
    sourceReference:
      'src/configurator/escCompatibility.ts; src/configurator/validator.ts; src/data/escs.ts; docs/mathematical-model/03-4-esc-compatibility.md',
    estimated: false,
    verificationStatus: 'derived',
    note: 'Educational catalogue-model ESC compatibility preview derived from existing validator voltage/current rules and catalogue specifications. Not manufacturer-certified compatibility and not a guarantee of overall configuration validity.',
    unit: 'count',
    escFields: contextualFieldMetadata('esc', candidate.id, [
      'weightKg', 'minVoltage', 'maxVoltage', 'continuousCurrent', 'peakCurrent',
    ]),
    ...(configuration.motor
      ? { motorFields: contextualFieldMetadata('motor', configuration.motor.id, MOTOR_REQUIRED_ESC_FIELDS) }
      : {}),
    ...(configuration.battery
      ? { batteryFields: contextualFieldMetadata('battery', configuration.battery.id, BATTERY_REQUIRED_ESC_FIELDS) }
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
    explanation = `Configuration incomplete for ESC compatibility: select ${humanConfigurationList(missingConfiguration)} to evaluate this candidate.`;
  } else if (conceptual) {
    explanation = 'Conceptual coaxial configuration: ESC electrical compatibility is unverified; no validated coaxial channel requirement, ESC mass or current is inferred in the educational catalogue model.';
  } else if (state === 'unverified') {
    explanation = `Required catalogue specifications unavailable: ${missingSpecifications.join(', ')}. Compatibility with this ESC cannot be verified.`;
  } else {
    explanation = 'Compatible in the educational catalogue model: all applicable catalogue voltage/current checks pass. Not manufacturer-certified and not a guarantee of overall drone validity.';
  }

  return Object.freeze({
    kind: 'esc',
    escId: candidateId,
    ...(typeof candidate.name === 'string' && candidate.name.length > 0
      ? { escName: candidate.name }
      : {}),
    state,
    compatibilityState: state,
    compatible: state === 'compatible',
    label: ESC_COMPATIBILITY_STATE_LABELS[state],
    icon: ESC_COMPATIBILITY_STATE_ICONS[state],
    validationMessages: frozenValidationMessages,
    validationCodes: Object.freeze(frozenValidationMessages.map((message) => message.code)),
    missingConfiguration: Object.freeze(missingConfiguration),
    missingSpecifications: Object.freeze(missingSpecifications),
    ...(topology ? { topology } : {}),
    ...(quantity !== undefined ? { quantity } : {}),
    calculatorQuantity,
    ...(massBreakdownQuantity !== undefined ? { massBreakdownQuantity } : {}),
    ...(individualMassKg !== undefined ? { individualMassKg } : {}),
    ...(totalMassKg !== undefined ? { totalMassKg } : {}),
    supportedByFrame: isEscSupportedByFrame(configuration.frame?.id, candidateId),
    conceptual,
    educationalModelOnly: true,
    manufacturerCertified: false,
    explanation,
    provenance,
  });
}

/** Compact display helpers for catalogue cards and QA reporting. */
export function getEscMassDisplay(evaluation: EscCompatibilityEvaluation): {
  readonly individualMass: string;
  readonly totalMass: string;
} {
  return Object.freeze({
    individualMass: formatEscMass(evaluation.individualMassKg, false),
    totalMass: formatEscMass(evaluation.totalMassKg, evaluation.conceptual),
  });
}
