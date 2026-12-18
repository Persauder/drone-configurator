import type { DroneConfiguration } from './types';
import {
  resolveFrameLayoutProfileForConfiguration,
  resolveFrameSpecificationForConfiguration,
  type FrameLayoutProfileOptions,
} from './frameLayoutProfiles';
import {
  ACTIVE_FRAME_MASS_SCENARIO_ID,
  activeExcludedFrameMassEntries,
  activeSharedFrameMassEntries,
  activeSharedFrameMassSubtotalKg,
  frameMassProfiles,
  frameMassScenarios,
} from '../data/frameMassProfiles';
import type {
  SpecificationMetadata,
  SpecificationSourceType,
  SpecificationVerificationStatus,
} from './specificationProvenance';

export const VEGA_FRAME_ID = 'frame-aster-680';

export const FRAME_MASS_ACCOUNTING_CLASSES = [
  'shared-structural',
  'layout-dependent',
  'separately-selected',
  'included-in-another-assembly',
  'unknown-mass',
  'legacy-fallback',
] as const;

export type FrameMassAccountingClass =
  (typeof FRAME_MASS_ACCOUNTING_CLASSES)[number];

export type StructuralMassScope =
  | 'shared'
  | 'layout-specific'
  | 'legacy-fallback'
  | 'excluded-policy';

export interface FrameStructuralMassEntry {
  readonly id: string;
  readonly name: string;
  readonly scope: StructuralMassScope;
  readonly accountingClass: FrameMassAccountingClass;
  readonly unitMassKg?: number;
  readonly quantity: number;
  readonly totalMassKg?: number;
  readonly unit: 'kg';
  readonly sourceType: SpecificationSourceType;
  readonly sourceReference: string;
  readonly verificationStatus: SpecificationVerificationStatus;
  readonly estimated: boolean;
  readonly included: boolean;
  readonly inclusionReason?: string;
  readonly exclusionReason?: string;
  readonly note: string;
}

export interface FrameStructuralMassProfile {
  readonly frameId: string;
  readonly frameName: string;
  readonly scenarioId: string;
  readonly layoutName: 'Quad' | 'Hexa';
  readonly armCount: number;
  readonly entries: readonly FrameStructuralMassEntry[];
  readonly excludedEntries: readonly FrameStructuralMassEntry[];
  readonly sharedEntries: readonly FrameStructuralMassEntry[];
  readonly layoutSpecificEntries: readonly FrameStructuralMassEntry[];
  readonly sharedSubtotalKg: number;
  readonly layoutSpecificSubtotalKg: number;
  readonly totalMassKg: number;
  readonly complete: boolean;
  readonly estimated: boolean;
  readonly assumptions: readonly string[];
  readonly provenance: SpecificationMetadata;
}

export interface FrameMassScenarioComponentParameters {
  readonly centralChassisKg: number;
  readonly electronicsTrayKg: number;
  readonly landingSupportsKg: number;
  readonly payloadCradleKg: number;
}

export interface FrameMassScenarioLayoutParameters {
  readonly upperShellKg: number;
  readonly armAssemblyUnitKg: number;
  readonly motorMountUnitKg: number;
}

export interface FrameMassScenarioDefinition {
  readonly id: string;
  readonly name: string;
  readonly status: 'active-provisional-default' | 'review-only-provisional';
  readonly description: string;
  readonly shared: FrameMassScenarioComponentParameters;
  readonly quad: FrameMassScenarioLayoutParameters;
  readonly hexa: FrameMassScenarioLayoutParameters;
  readonly assumptions: readonly string[];
}

export interface FrameMassScenario {
  readonly id: string;
  readonly name: string;
  readonly status: 'active-provisional-default' | 'review-only-provisional';
  readonly description: string;
  readonly assumptions: readonly string[];
  readonly profiles: readonly FrameStructuralMassProfile[];
  readonly quadTotalMassKg: number;
  readonly hexaTotalMassKg: number;
}

export interface FrameStructuralMassBreakdown {
  readonly frameId: string;
  readonly frameName: string;
  readonly scenarioId: string;
  readonly layoutName: 'Quad' | 'Hexa' | 'Core' | 'Legacy';
  readonly armCount?: number;
  readonly resolvedFrom:
    | 'modular-profile'
    | 'shared-subtotal-core'
    | 'legacy-fallback'
    | 'layout-profile-override';
  readonly legacyFallback: boolean;
  readonly entries: readonly FrameStructuralMassEntry[];
  readonly includedEntries: readonly FrameStructuralMassEntry[];
  readonly excludedEntries: readonly FrameStructuralMassEntry[];
  readonly sharedSubtotalKg?: number;
  readonly layoutSpecificSubtotalKg?: number;
  readonly knownSubtotalKg?: number;
  readonly totalMassKg?: number;
  readonly complete: boolean;
  readonly estimated: boolean;
  readonly assumptions: readonly string[];
  readonly missingReasons: readonly string[];
  readonly provenance: SpecificationMetadata;
}

export interface FrameStructuralMassResolutionOptions extends FrameLayoutProfileOptions {
  /** Request-local structural mass profiles for synthetic fixtures; production is never mutated. */
  readonly structuralMassProfiles?: readonly FrameStructuralMassProfile[];
}

export const ACTIVE_FRAME_MASS_SCENARIO = ACTIVE_FRAME_MASS_SCENARIO_ID;

export function getFrameMassScenarios(): readonly FrameMassScenario[] {
  return frameMassScenarios;
}

export function isValidFrameMassKg(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value >= 0;
}

function roundMass(value: number): number {
  return Number(value.toFixed(9));
}

export function resolveFrameStructuralMassProfile(
  frameId: string | undefined,
  armCount: number | undefined,
  options?: Pick<FrameStructuralMassResolutionOptions, 'structuralMassProfiles'>,
): FrameStructuralMassProfile | undefined {
  if (!frameId || armCount === undefined || !Number.isInteger(armCount) || armCount <= 0) {
    return undefined;
  }
  const override = options?.structuralMassProfiles?.find(
    (profile) => profile.frameId === frameId && profile.armCount === armCount,
  );
  if (override) return override;
  return frameMassProfiles.find(
    (profile) => profile.frameId === frameId && profile.armCount === armCount,
  );
}

interface ProfileValidation {
  readonly validProfileEntries: boolean;
  readonly validOverride: boolean;
}

function validateProfileAndOverride(
  profile: FrameStructuralMassProfile,
  authoritativeMass: number | undefined,
): ProfileValidation {
  const entries = profile.entries.filter((entry) => entry.included);
  const validProfileEntries = isValidFrameMassKg(profile.totalMassKg)
    && isValidFrameMassKg(profile.sharedSubtotalKg)
    && isValidFrameMassKg(profile.layoutSpecificSubtotalKg)
    && entries.length > 0
    && entries.every((entry) =>
      entry.included
      && isValidFrameMassKg(entry.totalMassKg)
      && entry.quantity > 0
      && Number.isFinite(entry.quantity));
  const validOverride = authoritativeMass === undefined || isValidFrameMassKg(authoritativeMass);
  return { validProfileEntries, validOverride };
}

function cloneBreakdown(
  profile: FrameStructuralMassProfile,
  frameSpecificationMassKg: number | undefined,
  frameEstimated: boolean | undefined,
): FrameStructuralMassBreakdown {
  const authoritativeMass = frameSpecificationMassKg;
  const validation = validateProfileAndOverride(profile, authoritativeMass);
  const missingReasons: string[] = [];
  if (!validation.validOverride) {
    missingReasons.push('Request-local frame structural mass override is invalid; structural mass unavailable.');
  }
  if (!validation.validProfileEntries) {
    missingReasons.push('Frame structural mass profile contains invalid or unavailable included entries.');
  }

  if (missingReasons.length > 0) {
    const includedEntries = profile.entries.filter((entry) => entry.included);
    return Object.freeze({
      frameId: profile.frameId,
      frameName: profile.frameName,
      scenarioId: profile.scenarioId,
      layoutName: profile.layoutName,
      armCount: profile.armCount,
      resolvedFrom: !validation.validOverride ? 'layout-profile-override' : 'modular-profile',
      legacyFallback: false,
      entries: profile.entries,
      includedEntries,
      excludedEntries: profile.excludedEntries,
      sharedSubtotalKg: undefined,
      layoutSpecificSubtotalKg: undefined,
      knownSubtotalKg: undefined,
      totalMassKg: undefined,
      complete: false,
      estimated: true,
      assumptions: profile.assumptions,
      missingReasons: Object.freeze(missingReasons),
      provenance: Object.freeze({
        ...profile.provenance,
        estimated: true,
        verificationStatus: 'unavailable',
        note: `${profile.provenance.note} Invalid/unavailable request-local override detected; totals are not reported.`,
      }),
    });
  }

  let entries = profile.entries;
  let excludedEntries = profile.excludedEntries;
  let sharedSubtotalKg = profile.sharedSubtotalKg;
  let layoutSpecificSubtotalKg = profile.layoutSpecificSubtotalKg;
  let totalMassKg = profile.totalMassKg;
  let resolvedFrom: FrameStructuralMassBreakdown['resolvedFrom'] = 'modular-profile';
  let provenance = profile.provenance;

  if (authoritativeMass !== undefined
    && Math.abs(authoritativeMass - profile.totalMassKg) > 1e-9) {
    const adjustment = roundMass(authoritativeMass - profile.totalMassKg);
    const adjustmentEntry: FrameStructuralMassEntry = Object.freeze({
      id: 'layout-profile-override-adjustment',
      name: 'Layout profile override adjustment',
      scope: 'layout-specific',
      accountingClass: 'layout-dependent',
      unitMassKg: adjustment,
      quantity: 1,
      totalMassKg: adjustment,
      unit: 'kg',
      sourceType: 'DERIVED_VALUE',
      sourceReference: 'request-local FrameLayoutProfile override',
      verificationStatus: 'derived',
      estimated: false,
      included: true,
      inclusionReason: 'Included only to reconcile a request-local frame layout profile mass override with the structural breakdown.',
      note: 'Request-local override difference; not part of production frame structural assumptions.',
    });
    entries = Object.freeze([...profile.entries, adjustmentEntry]);
    layoutSpecificSubtotalKg = roundMass(profile.layoutSpecificSubtotalKg + adjustment);
    totalMassKg = roundMass(authoritativeMass);
    resolvedFrom = 'layout-profile-override';
    provenance = Object.freeze({
      ...profile.provenance,
      sourceReference: 'request-local FrameLayoutProfile override reconciled with modular profile',
      note: `${profile.provenance.note} Request-local frame mass override reconciled with the structural breakdown; production data unchanged.`,
    });
  }

  const includedSumKg = roundMass(entries
    .filter((entry) => entry.included)
    .reduce((sum, entry) => sum + (entry.totalMassKg ?? 0), 0));
  if (Math.abs(includedSumKg - totalMassKg) > 1e-9) {
    const reconciliation = roundMass(totalMassKg - includedSumKg);
    const reconciliationEntry: FrameStructuralMassEntry = Object.freeze({
      id: 'profile-total-reconciliation-adjustment',
      name: 'Profile total reconciliation adjustment',
      scope: 'layout-specific',
      accountingClass: 'layout-dependent',
      unitMassKg: reconciliation,
      quantity: 1,
      totalMassKg: reconciliation,
      unit: 'kg',
      sourceType: 'DERIVED_VALUE',
      sourceReference: 'request-local structural mass profile total / included entry sum reconciliation',
      verificationStatus: 'derived',
      estimated: false,
      included: true,
      inclusionReason: 'Included only to reconcile a request-local structural mass profile total with the sum of its included entries.',
      note: 'Request-local fixture difference; production frame mass profiles have consistent entry sums.',
    });
    entries = Object.freeze([...entries, reconciliationEntry]);
    layoutSpecificSubtotalKg = roundMass(layoutSpecificSubtotalKg + reconciliation);
  }

  const estimated = profile.estimated
    || entries.some((entry) => entry.included && entry.estimated)
    || frameEstimated === true;
  return Object.freeze({
    frameId: profile.frameId,
    frameName: profile.frameName,
    scenarioId: profile.scenarioId,
    layoutName: profile.layoutName,
    armCount: profile.armCount,
    resolvedFrom,
    legacyFallback: false,
    entries,
    includedEntries: entries.filter((entry) => entry.included),
    excludedEntries,
    sharedSubtotalKg,
    layoutSpecificSubtotalKg,
    knownSubtotalKg: totalMassKg,
    totalMassKg,
    complete: profile.complete && validation.validProfileEntries,
    estimated,
    assumptions: profile.assumptions,
    missingReasons: Object.freeze([]),
    provenance,
  });
}

function buildCoreBreakdown(
  frameId: string,
  frameName: string,
  frameSpecification: ReturnType<typeof resolveFrameSpecificationForConfiguration>,
): FrameStructuralMassBreakdown {
  const baseEntries = activeSharedFrameMassEntries;
  const baseExcluded = activeExcludedFrameMassEntries;
  const authoritativeMass = frameSpecification?.frameMassKg;
  const overrideInvalid = authoritativeMass !== undefined && !isValidFrameMassKg(authoritativeMass);
  let entries: readonly FrameStructuralMassEntry[] = [...baseEntries, ...baseExcluded];
  let sharedSubtotalKg: number | undefined = activeSharedFrameMassSubtotalKg;
  let resolvedFrom: FrameStructuralMassBreakdown['resolvedFrom'] = 'shared-subtotal-core';
  let missingReasons: readonly string[] = Object.freeze([
    'No VEGA arm layout selected; Quad/Hexa layout-specific structural components are unresolved.',
  ]);

  if (overrideInvalid) {
    sharedSubtotalKg = undefined;
    resolvedFrom = 'layout-profile-override';
    missingReasons = Object.freeze([
      'Request-local frame structural mass override is invalid; shared structural subtotal unavailable.',
      'No VEGA arm layout selected; Quad/Hexa layout-specific structural components are unresolved.',
    ]);
  } else if (authoritativeMass !== undefined
    && Math.abs(authoritativeMass - activeSharedFrameMassSubtotalKg) > 1e-9) {
    const adjustment = roundMass(authoritativeMass - activeSharedFrameMassSubtotalKg);
    const adjustmentEntry: FrameStructuralMassEntry = Object.freeze({
      id: 'core-frame-mass-override-adjustment',
      name: 'Frame mass override adjustment',
      scope: 'shared',
      accountingClass: 'shared-structural',
      unitMassKg: adjustment,
      quantity: 1,
      totalMassKg: adjustment,
      unit: 'kg',
      sourceType: 'DERIVED_VALUE',
      sourceReference: 'request-local frame record/core frame mass override',
      verificationStatus: 'derived',
      estimated: false,
      included: true,
      inclusionReason: 'Included only to reconcile a request-local Core frame mass override with the shared structural subtotal.',
      note: 'Request-local override difference; not part of production frame structural assumptions.',
    });
    entries = Object.freeze([...baseEntries, ...baseExcluded, adjustmentEntry]);
    sharedSubtotalKg = roundMass(authoritativeMass);
    resolvedFrom = 'layout-profile-override';
  }

  const includedEntries = entries.filter((entry) => entry.included);
  const excludedEntries = entries.filter((entry) => !entry.included);
  const provenance: SpecificationMetadata = Object.freeze({
    sourceType: 'PROJECT_ESTIMATE',
    sourceReference: `src/data/frameMassProfiles.ts (${ACTIVE_FRAME_MASS_SCENARIO_ID}); shared subtotal only`,
    estimated: true,
    verificationStatus: overrideInvalid ? 'unavailable' : 'estimated',
    note: 'VEGA Core has no selected arm layout. Only shared structural components are shown as a known provisional subtotal; Quad/Hexa layout-specific shell, arms and mounts are not assumed and structural mass is incomplete.',
    unit: 'kg',
  });
  return Object.freeze({
    frameId,
    frameName,
    scenarioId: ACTIVE_FRAME_MASS_SCENARIO_ID,
    layoutName: 'Core',
    armCount: undefined,
    resolvedFrom,
    legacyFallback: false,
    entries,
    includedEntries,
    excludedEntries,
    sharedSubtotalKg,
    layoutSpecificSubtotalKg: undefined,
    knownSubtotalKg: sharedSubtotalKg,
    totalMassKg: undefined,
    complete: false,
    estimated: true,
    assumptions: frameMassScenarios.find((scenario) => scenario.id === ACTIVE_FRAME_MASS_SCENARIO_ID)?.assumptions ?? [],
    missingReasons,
    provenance,
  });
}

function buildLegacyBreakdown(
  frameId: string,
  frameName: string,
  layoutName: 'Quad' | 'Hexa' | 'Core' | 'Legacy',
  armCount: number | undefined,
  frameSpecification: ReturnType<typeof resolveFrameSpecificationForConfiguration>,
): FrameStructuralMassBreakdown {
  const massKg = frameSpecification?.frameMassKg;
  const valid = isValidFrameMassKg(massKg);
  const estimated = frameSpecification?.estimated === true;
  const entry: FrameStructuralMassEntry = Object.freeze({
    id: `legacy-frame-mass:${frameId}`,
    name: 'Frame structure (legacy catalogue mass)',
    scope: 'legacy-fallback',
    accountingClass: 'legacy-fallback',
    unitMassKg: valid ? massKg : undefined,
    quantity: 1,
    totalMassKg: valid ? massKg : undefined,
    unit: 'kg',
    sourceType: estimated ? 'PROJECT_ESTIMATE' : 'CATALOGUE_DEFAULT',
    sourceReference: 'src/data/frames.ts; docs/mathematical-model/03-1-catalogue-provenance.md',
    verificationStatus: estimated ? 'estimated' : 'unverified',
    estimated,
    included: true,
    inclusionReason: 'Included once as the legacy frame catalogue mass fallback; detailed modular structural breakdown is not defined for this frame.',
    note: frameId === 'frame-aster-450'
      ? 'Legacy Aster 450 frame catalogue mass fallback. The 7.44 g battery tray/strap estimate is not a separate web entry and is not added again. Additional hardware/wiring/fasteners remain unresolved and are not assigned arbitrary mass.'
      : frameId === 'frame-aster-960'
        ? 'Reserved Aster 960 frame record with no production geometry; legacy catalogue mass retained as fallback only, no new geometry or structural breakdown is invented.'
        : 'Legacy frame catalogue mass fallback.',
  });
  const provenance: SpecificationMetadata = Object.freeze({
    sourceType: entry.sourceType,
    sourceReference: entry.sourceReference,
    estimated,
    verificationStatus: entry.verificationStatus,
    note: entry.note,
    unit: 'kg',
  });
  return Object.freeze({
    frameId,
    frameName,
    scenarioId: 'legacy-fallback',
    layoutName,
    armCount,
    resolvedFrom: 'legacy-fallback',
    legacyFallback: true,
    entries: Object.freeze([entry]),
    includedEntries: Object.freeze([entry]),
    excludedEntries: Object.freeze([]),
    sharedSubtotalKg: undefined,
    layoutSpecificSubtotalKg: undefined,
    knownSubtotalKg: valid ? massKg : undefined,
    totalMassKg: valid ? massKg : undefined,
    complete: valid,
    estimated,
    assumptions: Object.freeze([
      'Legacy frame catalogue mass fallback; no modular structural component masses are assumed.',
      'Unresolved components remain tracked in the Phase 2.3.1 provenance registry and are not added as arbitrary percentages.',
    ]),
    missingReasons: valid ? [] : ['Legacy frame mass is unavailable.'],
    provenance,
  });
}

function layoutNameForArmCount(armCount: number | undefined): 'Quad' | 'Hexa' | 'Core' | 'Legacy' {
  if (armCount === 4) return 'Quad';
  if (armCount === 6) return 'Hexa';
  if (armCount === undefined) return 'Core';
  return 'Legacy';
}

/**
 * Pure structural-mass breakdown resolver for a configuration.
 *
 * VEGA Quad/Hexa resolve independent modular profiles; X8/X12 inherit the
 * physical arm layout profile (never represented rotor/propeller count);
 * VEGA Core shows only the shared provisional subtotal and reports
 * incomplete structural mass; legacy frames/Aster 960 use a compatible
 * fallback without inventing component masses.
 */
export function resolveFrameStructuralMassBreakdown(
  configuration: Readonly<Pick<DroneConfiguration, 'frame' | 'rotorCount'>>,
  options?: FrameStructuralMassResolutionOptions,
): FrameStructuralMassBreakdown | undefined {
  const frame = configuration.frame;
  if (!frame) return undefined;
  const layoutProfile = resolveFrameLayoutProfileForConfiguration({
    frame,
    rotorCount: configuration.rotorCount,
  }, options);
  const frameSpecification = resolveFrameSpecificationForConfiguration({
    frame,
    rotorCount: configuration.rotorCount,
  }, options);
  const armCount = layoutProfile?.armCount;

  if (frame.id === VEGA_FRAME_ID && armCount === undefined) {
    return buildCoreBreakdown(frame.id, frame.name, frameSpecification);
  }

  if (frame.id === VEGA_FRAME_ID && armCount !== undefined) {
    const profile = resolveFrameStructuralMassProfile(frame.id, armCount, options);
    if (profile) {
      return cloneBreakdown(profile, frameSpecification?.frameMassKg, frameSpecification?.estimated);
    }
  }

  if (frame.id !== VEGA_FRAME_ID) {
    return buildLegacyBreakdown(
      frame.id,
      frame.name,
      layoutNameForArmCount(armCount),
      armCount,
      frameSpecification,
    );
  }

  return buildCoreBreakdown(frame.id, frame.name, frameSpecification);
}

/** Convenience helper for callers/tests that only need the active VEGA layout profile. */
export function resolveVegaFrameStructuralMassProfile(
  armCount: 4 | 6,
  options?: Pick<FrameStructuralMassResolutionOptions, 'structuralMassProfiles'>,
): FrameStructuralMassProfile | undefined {
  return resolveFrameStructuralMassProfile(VEGA_FRAME_ID, armCount, options);
}
