import { resolveMotor } from '../data/motors';
import { resolvePropeller } from '../data/propellers';
import { resolvePropellerGuard } from '../data/propellerGuards';
import { motorPropellerProfiles as productionMotorPropellerProfiles } from '../data/motorPropellerProfiles';
import type { DroneConfiguration, Frame, Motor, Propeller } from './types';
import {
  isMotorSupportedByFrame,
} from './motorCompatibility';
import {
  isPropellerSupportedByFrame,
} from './propellerCompatibility';
import type {
  SpecificationMetadata,
  SpecificationSourceType,
  SpecificationVerificationStatus,
  SpecificationUnit,
} from './specificationProvenance';

export const MOTOR_PROPELLER_ARCHITECTURES = ['standard', 'coaxial'] as const;
export type MotorPropellerArchitecture = (typeof MOTOR_PROPELLER_ARCHITECTURES)[number];

export const DIGITAL_FRAME_COMPATIBILITIES = ['compatible', 'incompatible', 'unknown'] as const;
export type DigitalFrameCompatibility = (typeof DIGITAL_FRAME_COMPATIBILITIES)[number];

export const DIGITAL_GEOMETRY_VERIFICATION_STATUSES = [
  'verified-digital-fit',
  'not-verified',
  'unavailable',
  'not-applicable',
] as const;
export type DigitalGeometryVerificationStatus =
  (typeof DIGITAL_GEOMETRY_VERIFICATION_STATUSES)[number];

export const PERFORMANCE_DATA_CLASSIFICATIONS = [
  'combination-specific-documented',
  'component-catalogue-rating',
  'simulation-estimate',
  'missing',
] as const;
export type PerformanceDataClassification = (typeof PERFORMANCE_DATA_CLASSIFICATIONS)[number];

export const MOTOR_PROPELLER_RESOLUTION_STATUSES = [
  'resolved',
  'catalogue-fallback',
  'missing-motor',
  'missing-propeller',
  'missing-selection',
  'unknown-motor',
  'unknown-propeller',
] as const;
export type MotorPropellerResolutionStatus =
  (typeof MOTOR_PROPELLER_RESOLUTION_STATUSES)[number];

export const PERFORMANCE_DATA_LABELS: Readonly<Record<PerformanceDataClassification, string>> =
  Object.freeze({
    'combination-specific-documented': 'Combination-specific documented performance',
    'component-catalogue-rating': 'Catalogue rating',
    'simulation-estimate': 'Simulation estimate',
    missing: 'Performance data unavailable',
  });

export interface MotorPropellerCompatibilityState {
  readonly catalogueSelectable: boolean;
  /** Alias of catalogueSelectable for explicit catalogue-availability consumers. */
  readonly catalogueAvailable: boolean;
  readonly compatibleWithDigitalFrame: boolean;
  readonly digitalFrameCompatibility: DigitalFrameCompatibility;
  readonly digitallyFitted: boolean;
  readonly digitalFitStatus: DigitalGeometryVerificationStatus;
  /** Alias of digitalFitStatus matching the requirement wording. */
  readonly digitalGeometryVerificationStatus: DigitalGeometryVerificationStatus;
  /** True only when combination-specific documented performance data exists. */
  readonly performanceDataAvailable: boolean;
  readonly performanceDataClassification: PerformanceDataClassification;
  readonly catalogueRatingAvailable: boolean;
  readonly simulationEstimateAvailable: boolean;
  readonly legacySimulationFallback: boolean;
  readonly manufacturerVerified: boolean;
  readonly physicalCompatibilityVerified: boolean;
  readonly unknown: boolean;
  readonly guardId?: string;
  readonly guardSupported: boolean;
  readonly guardName?: string;
  readonly digitalFitNote: string;
  readonly performanceNote: string;
  readonly notes: readonly string[];
  readonly provenance: SpecificationMetadata;
  /** Alias of provenance for callers using the full requirement wording. */
  readonly specificationProvenance: SpecificationMetadata;
  readonly performanceProvenance: SpecificationMetadata;
}

export interface MotorPropellerCompatibilityProfile extends MotorPropellerCompatibilityState {
  readonly id: string;
  readonly motorId: string;
  readonly propellerId: string;
  readonly architecture: MotorPropellerArchitecture;
  readonly frameIds: readonly string[];
  /** Existing project product names preserved as descriptive metadata. */
  readonly motorName: string;
  readonly propellerName: string;
}

export interface MotorPropellerCompatibilityResolution extends MotorPropellerCompatibilityState {
  readonly id: string;
  readonly motorId?: string;
  readonly propellerId?: string;
  readonly architecture: MotorPropellerArchitecture;
  readonly frameIds: readonly string[];
  readonly resolutionStatus: MotorPropellerResolutionStatus;
  readonly missingMotor: boolean;
  readonly missingPropeller: boolean;
  readonly unknownMotor: boolean;
  readonly unknownPropeller: boolean;
  readonly fallbackUsed: boolean;
  readonly frameId?: string;
  readonly rotorCount?: number;
  readonly profile?: MotorPropellerCompatibilityProfile;
}

export interface MotorPropellerSelectionInput {
  readonly frame?: Pick<Frame, 'id'> | string;
  readonly rotorCount?: number;
  readonly motor?: Pick<Motor, 'id' | 'coaxial' | 'conceptual' | 'maxThrustKg' | 'kv' | 'baseMotorId'> | string;
  readonly propeller?: Pick<Propeller, 'id' | 'guardId' | 'estimated'> | string;
  readonly architecture?: MotorPropellerArchitecture;
  readonly motorId?: string;
  readonly propellerId?: string;
}

export interface MotorPropellerProfileOptions {
  /** Request-local compatibility profile overrides for synthetic fixtures. */
  readonly motorPropellerProfiles?: readonly MotorPropellerCompatibilityProfile[];
  readonly compatibilityProfiles?: readonly MotorPropellerCompatibilityProfile[];
  readonly profileOverrides?: readonly MotorPropellerCompatibilityProfile[];
}

function freezeMetadata(metadata: SpecificationMetadata): SpecificationMetadata {
  return Object.freeze({ ...metadata });
}

function metadata(
  sourceType: SpecificationSourceType,
  sourceReference: string,
  unit: SpecificationUnit,
  verificationStatus: SpecificationVerificationStatus,
  note: string,
  estimated = false,
): SpecificationMetadata {
  return freezeMetadata({
    sourceType,
    sourceReference,
    estimated,
    verificationStatus,
    note,
    unit,
  });
}

const FALLBACK_PROVENANCE = metadata(
  'CATALOGUE_DEFAULT',
  'src/configurator/motorPropellerProfiles.ts; existing catalogue compatibility pools',
  'count',
  'unverified',
  'Catalogue fallback relationship for a component pair without an explicit combination profile. Existing catalogue-level selections remain compatible, but digital fit and combination-specific performance are not verified.',
);

const MISSING_PROVENANCE = metadata(
  'UNKNOWN',
  'src/configurator/motorPropellerProfiles.ts; missing selection or unknown component',
  'count',
  'unavailable',
  'No motor-propeller combination profile can be resolved for a missing or unknown catalogue selection. No compatibility or performance value is fabricated.',
);

function performanceMetadata(
  motorId: string | undefined,
  architecture: MotorPropellerArchitecture,
  catalogueRatingAvailable: boolean,
): SpecificationMetadata {
  if (architecture === 'coaxial' || !catalogueRatingAvailable || !motorId) {
    return metadata(
      'UNKNOWN',
      'src/data/motors.ts; docs/mathematical-model/03-3-motor-propeller-profiles.md',
      'kgf',
      'unavailable',
      'Performance data unavailable: no validated coaxial or combination-specific motor-propeller performance data exists. No two-standard-motor equivalence or correction factor is assumed.',
    );
  }
  return metadata(
    'CATALOGUE_DEFAULT',
    `src/data/motors.ts (${motorId} maxThrustKg catalogue rating); docs/mathematical-model/03-3-motor-propeller-profiles.md`,
    'kgf',
    'unverified',
    'Component-level motor maxThrustKg catalogue rating only. It is not combination-specific documented performance; existing numerical results are a legacy simulation fallback pending later motor-propeller modelling.',
  );
}

function normalizeId(value: { readonly id?: string } | string | undefined): string | undefined {
  if (typeof value === 'string') return value.trim().length > 0 ? value : undefined;
  return value?.id;
}

function effectiveProfiles(
  options?: MotorPropellerProfileOptions,
): readonly MotorPropellerCompatibilityProfile[] {
  return options?.motorPropellerProfiles
    ?? options?.compatibilityProfiles
    ?? options?.profileOverrides
    ?? productionMotorPropellerProfiles;
}

function guardInfo(propeller: Propeller | undefined): {
  guardId?: string;
  guardSupported: boolean;
  guardName?: string;
} {
  if (!propeller?.guardId) {
    return { guardSupported: false };
  }
  const guard = resolvePropellerGuard(propeller.guardId);
  return {
    guardId: propeller.guardId,
    guardSupported: Boolean(guard),
    ...(guard ? { guardName: guard.name } : {}),
  };
}

function isFinitePositive(value: number | undefined): boolean {
  return value !== undefined && Number.isFinite(value) && value > 0;
}

function cloneState(
  state: MotorPropellerCompatibilityState,
  overrides: Partial<MotorPropellerCompatibilityState> = {},
): MotorPropellerCompatibilityState {
  const merged = { ...state, ...overrides };
  return Object.freeze({
    ...merged,
    notes: Object.freeze([...merged.notes]),
    provenance: freezeMetadata(merged.provenance),
    specificationProvenance: freezeMetadata(merged.specificationProvenance),
    performanceProvenance: freezeMetadata(merged.performanceProvenance),
  });
}

function buildProfileResolution(
  profile: MotorPropellerCompatibilityProfile,
  context: {
    readonly frameId?: string;
    readonly rotorCount?: number;
  },
): MotorPropellerCompatibilityResolution {
  const frameMatches = !context.frameId || profile.frameIds.includes(context.frameId);
  const motorAllowed = !context.frameId
    || isMotorSupportedByFrame(context.frameId, profile.motorId);
  const propellerAllowed = !context.frameId
    || isPropellerSupportedByFrame(
      context.frameId,
      profile.propellerId,
      context.rotorCount,
    );
  const catalogueSelectable = profile.catalogueSelectable
    && frameMatches
    && motorAllowed
    && propellerAllowed;
  let digitalFrameCompatibility: DigitalFrameCompatibility = profile.digitalFrameCompatibility;
  if (!frameMatches || !motorAllowed || !propellerAllowed) {
    digitalFrameCompatibility = 'incompatible';
  }
  const compatibleWithDigitalFrame = catalogueSelectable
    && profile.compatibleWithDigitalFrame;
  const digitallyFitted = catalogueSelectable && profile.digitallyFitted;
  const digitalFitStatus: DigitalGeometryVerificationStatus = catalogueSelectable
    ? profile.digitalFitStatus
    : 'not-verified';

  const contextNotes: string[] = [];
  if (context.frameId && !frameMatches) {
    contextNotes.push(`Selected frame ${context.frameId} is not in this profile's supported frame list (${profile.frameIds.join(', ')}).`);
  } else if (context.frameId && frameMatches && !catalogueSelectable) {
    contextNotes.push(`Selected frame/rotor context (${context.frameId}${context.rotorCount !== undefined ? ` / ${context.rotorCount} arms` : ''}) does not allow this catalogue combination.`);
  }
  const notes = Object.freeze([...profile.notes, ...contextNotes]);
  const adjustedProfile: MotorPropellerCompatibilityProfile = Object.freeze({
    ...profile,
    catalogueSelectable,
    catalogueAvailable: catalogueSelectable,
    compatibleWithDigitalFrame,
    digitalFrameCompatibility,
    digitallyFitted,
    digitalFitStatus,
    digitalGeometryVerificationStatus: digitalFitStatus,
    notes,
    provenance: profile.provenance,
    specificationProvenance: profile.specificationProvenance,
    performanceProvenance: profile.performanceProvenance,
  });
  return Object.freeze({
    ...adjustedProfile,
    id: profile.id,
    motorId: profile.motorId,
    propellerId: profile.propellerId,
    architecture: profile.architecture,
    frameIds: profile.frameIds,
    resolutionStatus: 'resolved',
    missingMotor: false,
    missingPropeller: false,
    unknownMotor: false,
    unknownPropeller: false,
    fallbackUsed: false,
    ...(context.frameId ? { frameId: context.frameId } : {}),
    ...(context.rotorCount !== undefined ? { rotorCount: context.rotorCount } : {}),
    profile: adjustedProfile,
  });
}

interface SelectionContext {
  readonly motorId?: string;
  readonly motorRecord?: Motor;
  readonly propellerId?: string;
  readonly propellerRecord?: Propeller;
  readonly frameId?: string;
  readonly rotorCount?: number;
  readonly architecture: MotorPropellerArchitecture;
}

function normalizeSelection(
  selection: MotorPropellerSelectionInput,
): SelectionContext {
  const motorId = normalizeId(selection.motor) ?? selection.motorId;
  const propellerId = normalizeId(selection.propeller) ?? selection.propellerId;
  const frameId = normalizeId(selection.frame);
  const motorCatalog = resolveMotor(motorId);
  const motorObject = typeof selection.motor === 'object' ? selection.motor : undefined;
  const motorRecord = motorCatalog ?? (motorObject as Motor | undefined);
  const propellerCatalog = resolvePropeller(propellerId);
  const propellerObject = typeof selection.propeller === 'object' ? selection.propeller : undefined;
  const propellerRecord = propellerCatalog ?? (propellerObject as Propeller | undefined);
  const architecture: MotorPropellerArchitecture = (motorRecord?.coaxial === true || motorRecord?.conceptual === true)
    ? 'coaxial'
    : selection.architecture === 'coaxial'
      ? 'coaxial'
      : 'standard';
  return {
    motorId,
    motorRecord,
    propellerId,
    propellerRecord,
    frameId,
    rotorCount: selection.rotorCount,
    architecture,
  };
}

function buildFallbackResolution(context: SelectionContext): MotorPropellerCompatibilityResolution {
  const {
    motorId, motorRecord, propellerId, propellerRecord, frameId, rotorCount, architecture,
  } = context;
  const motorAllowed = !frameId || isMotorSupportedByFrame(frameId, motorId);
  const propellerAllowed = !frameId || isPropellerSupportedByFrame(frameId, propellerId, rotorCount);
  const catalogueSelectable = motorAllowed && propellerAllowed;
  const digitalFrameCompatibility: DigitalFrameCompatibility = catalogueSelectable
    ? 'unknown'
    : 'incompatible';
  const catalogueRatingAvailable = architecture === 'standard'
    && isFinitePositive(motorRecord?.maxThrustKg);
  const simulationEstimateAvailable = architecture === 'standard' && catalogueRatingAvailable;
  const performanceDataClassification: PerformanceDataClassification = catalogueRatingAvailable
    ? 'component-catalogue-rating'
    : 'missing';
  const guard = guardInfo(propellerRecord);
  const notes = Object.freeze([
    'Combination is not in the explicit motor-propeller profile registry; existing catalogue fallback rules apply.',
    ...(catalogueSelectable
      ? ['Catalogue component selection is allowed by existing pools, but digital fit is not explicitly verified for this combination.']
      : ['Existing catalogue frame/rotor pools do not allow this combination.']),
    ...(performanceDataClassification === 'component-catalogue-rating'
      ? ['Only the component-level motor catalogue rating is available; it is used by the legacy simulation fallback and is not combination-specific documented performance.']
      : ['Missing performance information: no fabricated values or coaxial equivalence are introduced.']),
  ]);
  const provenance = FALLBACK_PROVENANCE;
  const performanceProvenance = performanceMetadata(
    motorId,
    architecture,
    catalogueRatingAvailable,
  );
  const state = cloneState({
    catalogueSelectable,
    catalogueAvailable: catalogueSelectable,
    compatibleWithDigitalFrame: false,
    digitalFrameCompatibility,
    digitallyFitted: false,
    digitalFitStatus: catalogueSelectable ? 'not-verified' : 'unavailable',
    digitalGeometryVerificationStatus: catalogueSelectable ? 'not-verified' : 'unavailable',
    performanceDataAvailable: false,
    performanceDataClassification,
    catalogueRatingAvailable,
    simulationEstimateAvailable,
    legacySimulationFallback: simulationEstimateAvailable,
    manufacturerVerified: false,
    physicalCompatibilityVerified: false,
    unknown: true,
    ...guard,
    digitalFitNote: catalogueSelectable
      ? 'No explicit digital fit profile exists for this combination; a visual/catalogue fallback must not be treated as validated physical compatibility.'
      : 'Digital frame compatibility is not available because existing catalogue pools reject this combination.',
    performanceNote: performanceDataClassification === 'component-catalogue-rating'
      ? 'Catalogue fallback source: component-level motor maxThrustKg catalogue rating (legacy simulation fallback). No combination-specific documented performance table exists.'
      : 'Performance data unavailable: the selected motor has no validated catalogue thrust rating or combination performance data.',
    notes,
    provenance,
    specificationProvenance: provenance,
    performanceProvenance,
  });
  return Object.freeze({
    ...state,
    id: `fallback:${motorId}:${propellerId}:${architecture}`,
    motorId,
    propellerId,
    architecture,
    frameIds: Object.freeze(frameId ? [frameId] : []),
    resolutionStatus: 'catalogue-fallback',
    missingMotor: false,
    missingPropeller: false,
    unknownMotor: false,
    unknownPropeller: false,
    fallbackUsed: true,
    ...(frameId ? { frameId } : {}),
    ...(rotorCount !== undefined ? { rotorCount } : {}),
  });
}

function buildMissingResolution(
  context: SelectionContext,
  resolutionStatus: MotorPropellerResolutionStatus,
): MotorPropellerCompatibilityResolution {
  const {
    motorId, motorRecord, propellerId, propellerRecord, frameId, rotorCount, architecture,
  } = context;
  const missingMotor = resolutionStatus === 'missing-motor' || resolutionStatus === 'missing-selection';
  const missingPropeller = resolutionStatus === 'missing-propeller' || resolutionStatus === 'missing-selection';
  const unknownMotor = resolutionStatus === 'unknown-motor';
  const unknownPropeller = resolutionStatus === 'unknown-propeller';
  const catalogueRatingAvailable = architecture === 'standard'
    && !missingMotor
    && !unknownMotor
    && isFinitePositive(motorRecord?.maxThrustKg);
  const simulationEstimateAvailable = architecture === 'standard' && catalogueRatingAvailable;
  const performanceDataClassification: PerformanceDataClassification = catalogueRatingAvailable
    ? 'component-catalogue-rating'
    : 'missing';
  const guard = guardInfo(propellerRecord);
  const notes = Object.freeze([
    resolutionStatus === 'missing-selection'
      ? 'No motor or propeller selection is available.'
      : missingMotor
        ? 'Motor selection is missing.'
        : missingPropeller
          ? 'Propeller selection is missing.'
          : unknownMotor
            ? 'Motor selection is not a known catalogue record.'
            : 'Propeller selection is not a known catalogue record.',
    'No motor-propeller combination profile is fabricated for missing or unknown selections.',
    ...(performanceDataClassification === 'component-catalogue-rating'
      ? ['A component-level motor catalogue rating exists for the selected motor, but no complete combination profile exists.']
      : ['Performance information is unavailable for the unresolved selection.']),
  ]);
  const provenance = MISSING_PROVENANCE;
  const performanceProvenance = performanceMetadata(
    motorId,
    architecture,
    catalogueRatingAvailable,
  );
  const state = cloneState({
    catalogueSelectable: false,
    catalogueAvailable: false,
    compatibleWithDigitalFrame: false,
    digitalFrameCompatibility: 'unknown',
    digitallyFitted: false,
    digitalFitStatus: 'not-applicable',
    digitalGeometryVerificationStatus: 'not-applicable',
    performanceDataAvailable: false,
    performanceDataClassification,
    catalogueRatingAvailable,
    simulationEstimateAvailable,
    legacySimulationFallback: simulationEstimateAvailable,
    manufacturerVerified: false,
    physicalCompatibilityVerified: false,
    unknown: true,
    ...guard,
    digitalFitNote: 'Not applicable until a complete motor-propeller selection exists.',
    performanceNote: performanceDataClassification === 'component-catalogue-rating'
      ? 'Only a component-level motor catalogue rating is present; no complete motor-propeller combination profile or documented performance data exists.'
      : 'Performance data unavailable for the unresolved motor-propeller selection.',
    notes,
    provenance,
    specificationProvenance: provenance,
    performanceProvenance,
  });
  return Object.freeze({
    ...state,
    id: `${resolutionStatus}:${motorId ?? 'no-motor'}:${propellerId ?? 'no-propeller'}`,
    ...(motorId ? { motorId } : {}),
    ...(propellerId ? { propellerId } : {}),
    architecture,
    frameIds: Object.freeze(frameId ? [frameId] : []),
    resolutionStatus,
    missingMotor,
    missingPropeller,
    unknownMotor,
    unknownPropeller,
    fallbackUsed: false,
    ...(frameId ? { frameId } : {}),
    ...(rotorCount !== undefined ? { rotorCount } : {}),
  });
}

/**
 * Centralized data-driven motor-propeller resolver. Keeps catalogue selection,
 * digital-frame compatibility, digital fit verification, combination
 * performance availability, manufacturer verification and unknown status
 * independent. Existing catalogue calculations remain the legacy simulation
 * fallback; no new aerodynamic coefficients are introduced here.
 */
export function resolveMotorPropellerProfile(
  selection: MotorPropellerSelectionInput,
  options?: MotorPropellerProfileOptions,
): MotorPropellerCompatibilityResolution;
export function resolveMotorPropellerProfile(
  motorId: string | undefined,
  propellerId: string | undefined,
  options?: MotorPropellerProfileOptions,
): MotorPropellerCompatibilityResolution;
export function resolveMotorPropellerProfile(
  input: MotorPropellerSelectionInput | string | undefined,
  second?: string | MotorPropellerProfileOptions,
  third?: MotorPropellerProfileOptions,
): MotorPropellerCompatibilityResolution {
  let selection: MotorPropellerSelectionInput;
  let options: MotorPropellerProfileOptions | undefined;
  if (typeof input === 'string' || input === undefined) {
    const propellerId = typeof second === 'string' ? second : undefined;
    options = typeof second === 'object' ? second : third;
    selection = { motorId: input, propellerId };
  } else {
    selection = input;
    options = typeof second === 'object' ? second : undefined;
  }
  const context = normalizeSelection(selection);
  if (!context.motorId && !context.propellerId) {
    return buildMissingResolution(context, 'missing-selection');
  }
  if (!context.motorId) {
    return buildMissingResolution(context, 'missing-motor');
  }
  if (!context.propellerId) {
    return buildMissingResolution(context, 'missing-propeller');
  }
  if (!context.motorRecord) {
    return buildMissingResolution(context, 'unknown-motor');
  }
  if (!context.propellerRecord) {
    return buildMissingResolution(context, 'unknown-propeller');
  }
  const profile = effectiveProfiles(options).find((candidate) =>
    candidate.motorId === context.motorId
    && candidate.propellerId === context.propellerId
    && candidate.architecture === context.architecture);
  if (profile) {
    return buildProfileResolution(profile, {
      frameId: context.frameId,
      rotorCount: context.rotorCount,
    });
  }
  return buildFallbackResolution(context);
}

/** Convenience configuration resolver preserving the existing configuration shape. */
export function resolveMotorPropellerProfileForConfiguration(
  configuration: Readonly<Pick<DroneConfiguration, 'frame' | 'rotorCount' | 'motor' | 'propeller'>>,
  options?: MotorPropellerProfileOptions,
): MotorPropellerCompatibilityResolution {
  return resolveMotorPropellerProfile(configuration, options);
}

export const resolveMotorPropellerCompatibility = resolveMotorPropellerProfile;

export function getMotorPropellerProfiles(
  options?: MotorPropellerProfileOptions,
): readonly MotorPropellerCompatibilityProfile[] {
  return effectiveProfiles(options);
}

export function getProductionMotorPropellerProfiles(): readonly MotorPropellerCompatibilityProfile[] {
  return productionMotorPropellerProfiles;
}

export function getMotorPropellerProfile(
  motorId: string | undefined,
  propellerId: string | undefined,
  architecture: MotorPropellerArchitecture = 'standard',
  options?: MotorPropellerProfileOptions,
): MotorPropellerCompatibilityProfile | undefined {
  if (!motorId || !propellerId) return undefined;
  return effectiveProfiles(options).find((profile) =>
    profile.motorId === motorId
    && profile.propellerId === propellerId
    && profile.architecture === architecture);
}

export interface MotorPropellerPerformanceSummary {
  readonly classification: PerformanceDataClassification;
  readonly dataLabel: string;
  readonly resultIndicatorLabel: 'Estimated' | 'Documented' | 'Unavailable';
  readonly performanceDataAvailable: boolean;
  readonly catalogueRatingAvailable: boolean;
  readonly simulationEstimateAvailable: boolean;
  readonly legacySimulationFallback: boolean;
  readonly manufacturerVerified: boolean;
  readonly estimated: boolean;
  readonly unavailable: boolean;
  readonly affectedResults: readonly string[];
  readonly affectedResultKeys: readonly string[];
  readonly note: string;
  readonly resolution: MotorPropellerCompatibilityResolution;
}

const AFFECTED_RESULT_KEYS = Object.freeze([
  'totalThrustKg',
  'thrustToWeight',
  'averageCurrentA',
  'maximumCurrentA',
  'averagePowerW',
  'estimatedFlightTimeMinutes',
]);

const AFFECTED_RESULT_LABELS = Object.freeze([
  'Total thrust',
  'Thrust-to-weight',
  'Average current',
  'Maximum current',
  'Average power',
  'Estimated flight time',
]);

export function getMotorPropellerPerformanceSummary(
  selection: MotorPropellerSelectionInput | Readonly<Pick<DroneConfiguration, 'frame' | 'rotorCount' | 'motor' | 'propeller'>>,
  options?: MotorPropellerProfileOptions,
): MotorPropellerPerformanceSummary {
  const resolution = resolveMotorPropellerProfile(selection, options);
  const classification = resolution.performanceDataClassification;
  const combinationResolved = resolution.resolutionStatus === 'resolved'
    || resolution.resolutionStatus === 'catalogue-fallback';
  const documented = classification === 'combination-specific-documented'
    && resolution.performanceDataAvailable;
  const estimated = combinationResolved
    && !documented
    && (classification === 'component-catalogue-rating' || classification === 'simulation-estimate')
    && resolution.simulationEstimateAvailable;
  const unavailable = !documented && !estimated;
  const dataLabel = PERFORMANCE_DATA_LABELS[classification];
  const resultIndicatorLabel: MotorPropellerPerformanceSummary['resultIndicatorLabel'] = estimated
    ? 'Estimated'
    : documented
      ? 'Documented'
      : 'Unavailable';
  const showAffected = classification !== 'combination-specific-documented';
  const note = documented
    ? resolution.performanceNote
    : estimated
      ? `${resolution.performanceNote} Affected numerical outputs are estimated simulation results using the legacy fallback, not verified combination performance.`
      : `${resolution.performanceNote} Performance-dependent results are unavailable rather than estimated.`;
  return Object.freeze({
    classification,
    dataLabel,
    resultIndicatorLabel,
    performanceDataAvailable: resolution.performanceDataAvailable,
    catalogueRatingAvailable: resolution.catalogueRatingAvailable,
    simulationEstimateAvailable: resolution.simulationEstimateAvailable,
    legacySimulationFallback: resolution.legacySimulationFallback,
    manufacturerVerified: resolution.manufacturerVerified,
    estimated,
    unavailable,
    affectedResults: showAffected ? AFFECTED_RESULT_LABELS : Object.freeze([]),
    affectedResultKeys: showAffected ? AFFECTED_RESULT_KEYS : Object.freeze([]),
    note,
    resolution,
  });
}

export function resolveMotorPropellerPerformance(
  selection: MotorPropellerSelectionInput | Readonly<Pick<DroneConfiguration, 'frame' | 'rotorCount' | 'motor' | 'propeller'>>,
  options?: MotorPropellerProfileOptions,
): MotorPropellerPerformanceSummary {
  return getMotorPropellerPerformanceSummary(selection, options);
}

export const MOTOR_PROPELLER_PROFILE_ISSUE_CODES = [
  'unsupported-manufacturer-claim',
  'unsupported-physical-compatibility-claim',
  'inconsistent-performance-classification',
  'inconsistent-catalogue-availability',
  'missing-provenance',
  'missing-source-reference',
] as const;
export type MotorPropellerProfileIssueCode =
  (typeof MOTOR_PROPELLER_PROFILE_ISSUE_CODES)[number];

export interface MotorPropellerProfileValidationIssue {
  readonly code: MotorPropellerProfileIssueCode;
  readonly severity: 'error' | 'warning';
  readonly profileId: string;
  readonly motorId: string;
  readonly propellerId: string;
  readonly message: string;
}

function isPlaceholderReference(reference: string | undefined): boolean {
  if (!reference || reference.trim().length === 0) return true;
  return /^(unknown|none|n\/a|na|todo|placeholder|example)$/i.test(reference.trim());
}

export function validateMotorPropellerProfile(
  profile: MotorPropellerCompatibilityProfile,
): readonly MotorPropellerProfileValidationIssue[] {
  const issues: MotorPropellerProfileValidationIssue[] = [];
  const addIssue = (
    code: MotorPropellerProfileIssueCode,
    message: string,
    severity: MotorPropellerProfileValidationIssue['severity'] = 'error',
  ): void => {
    issues.push(Object.freeze({
      code,
      severity,
      profileId: profile.id,
      motorId: profile.motorId,
      propellerId: profile.propellerId,
      message,
    }));
  };
  if (!profile.provenance || isPlaceholderReference(profile.provenance.sourceReference)) {
    addIssue('missing-source-reference', 'Combination profile provenance has an empty or placeholder source reference.');
  }
  if (!profile.provenance) {
    addIssue('missing-provenance', 'Combination profile has no specification provenance metadata.');
  }
  if (profile.performanceDataAvailable
    && profile.performanceDataClassification !== 'combination-specific-documented') {
    addIssue(
      'inconsistent-performance-classification',
      'performanceDataAvailable=true requires combination-specific-documented classification.',
    );
  }
  if (!profile.performanceDataAvailable
    && profile.performanceDataClassification === 'combination-specific-documented') {
    addIssue(
      'inconsistent-performance-classification',
      'combination-specific-documented classification requires performanceDataAvailable=true.',
    );
  }
  if (profile.manufacturerVerified) {
    const documented = profile.performanceDataAvailable
      && profile.performanceDataClassification === 'combination-specific-documented'
      && profile.performanceProvenance.sourceType === 'MANUFACTURER_DOCUMENTED'
      && !isPlaceholderReference(profile.performanceProvenance.sourceReference);
    if (!documented) {
      addIssue(
        'unsupported-manufacturer-claim',
        'manufacturerVerified=true requires combination-specific documented performance with a real MANUFACTURER_DOCUMENTED source reference.',
      );
    }
  }
  if (profile.physicalCompatibilityVerified) {
    const documented = profile.manufacturerVerified
      && profile.performanceProvenance.sourceType === 'MANUFACTURER_DOCUMENTED'
      && !isPlaceholderReference(profile.performanceProvenance.sourceReference);
    if (!documented) {
      addIssue(
        'unsupported-physical-compatibility-claim',
        'physicalCompatibilityVerified=true requires documented manufacturer evidence; digital visual fit alone cannot establish physical compatibility.',
      );
    }
  }
  if (profile.catalogueSelectable !== profile.catalogueAvailable) {
    addIssue(
      'inconsistent-catalogue-availability',
      'catalogueSelectable and catalogueAvailable aliases must agree.',
      'warning',
    );
  }
  return Object.freeze(issues);
}

export function validateMotorPropellerProfiles(
  profiles: readonly MotorPropellerCompatibilityProfile[] = productionMotorPropellerProfiles,
): readonly MotorPropellerProfileValidationIssue[] {
  return Object.freeze(profiles.flatMap((profile) => validateMotorPropellerProfile(profile)));
}

export function inspectMotorPropellerProfiles(
  profiles: readonly MotorPropellerCompatibilityProfile[] = productionMotorPropellerProfiles,
): {
  readonly totalProfiles: number;
  readonly byArchitecture: Readonly<Record<MotorPropellerArchitecture, number>>;
  readonly byPerformanceClassification: Readonly<Record<PerformanceDataClassification, number>>;
  readonly performanceDataAvailableCount: number;
  readonly missingPerformanceDataCount: number;
  readonly digitallyFittedCount: number;
  readonly verifiedDigitalFitCount: number;
  readonly manufacturerVerifiedCount: number;
  readonly issues: readonly MotorPropellerProfileValidationIssue[];
  readonly unresolvedPerformanceProfileIds: readonly string[];
} {
  const byArchitecture: Record<MotorPropellerArchitecture, number> = { standard: 0, coaxial: 0 };
  const byPerformanceClassification: Record<PerformanceDataClassification, number> = {
    'combination-specific-documented': 0,
    'component-catalogue-rating': 0,
    'simulation-estimate': 0,
    missing: 0,
  };
  for (const profile of profiles) {
    byArchitecture[profile.architecture] += 1;
    byPerformanceClassification[profile.performanceDataClassification] += 1;
  }
  return Object.freeze({
    totalProfiles: profiles.length,
    byArchitecture: Object.freeze(byArchitecture),
    byPerformanceClassification: Object.freeze(byPerformanceClassification),
    performanceDataAvailableCount: profiles.filter((profile) => profile.performanceDataAvailable).length,
    missingPerformanceDataCount: profiles.filter((profile) => !profile.performanceDataAvailable).length,
    digitallyFittedCount: profiles.filter((profile) => profile.digitallyFitted).length,
    verifiedDigitalFitCount: profiles.filter((profile) =>
      profile.digitalFitStatus === 'verified-digital-fit').length,
    manufacturerVerifiedCount: profiles.filter((profile) => profile.manufacturerVerified).length,
    issues: validateMotorPropellerProfiles(profiles),
    unresolvedPerformanceProfileIds: Object.freeze(profiles
      .filter((profile) => !profile.performanceDataAvailable)
      .map((profile) => profile.id)),
  });
}
