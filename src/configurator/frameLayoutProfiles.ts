import {
  frameCatalogDefaults,
  frameLayoutProfileKey,
  frameLayoutProfiles,
} from '../data/frameLayoutProfiles';
import type { Frame } from './types';

export { frameLayoutProfiles };

/**
 * Reusable physical frame-layout profile.
 *
 * A frame identity (for example VEGA `frame-aster-680`) can expose several
 * physical arm layouts. Each layout owns its mass and engineering limits so a
 * layout can change through profile data without editing calculation formulas.
 */
export interface FrameLayoutProfile {
  readonly frameId: string;
  readonly armCount: number;
  readonly frameMassKg: number;
  readonly maxPayloadKg: number;
  readonly maxTakeoffWeightKg: number;
  readonly maxPropellerDiameterInch: number;
  /** Optional measured wheelbase; omitted when the catalogue has no measurement. */
  readonly wheelbaseMm?: number;
  readonly specificationSource: string;
  readonly estimated: boolean;
}

export type FrameLayoutProfileOverride = Partial<
  Pick<
    FrameLayoutProfile,
    | 'frameMassKg'
    | 'maxPayloadKg'
    | 'maxTakeoffWeightKg'
    | 'maxPropellerDiameterInch'
    | 'wheelbaseMm'
    | 'specificationSource'
    | 'estimated'
  >
>;

/** Shared frame-identity defaults used when no physical arm layout is selected. */
export interface FrameBaseSpecification {
  readonly frameId: string;
  readonly frameMassKg: number;
  readonly maxPayloadKg: number;
  readonly maxTakeoffWeightKg: number;
  readonly maxPropellerDiameterInch: number;
  readonly wheelbaseMm?: number;
  readonly specificationSource: string;
  readonly estimated: boolean;
}

/** Effective frame limits: a layout profile when selected, otherwise frame defaults. */
export type FrameSpecification = FrameBaseSpecification & {
  readonly armCount?: number;
};

export interface FrameLayoutProfileOptions {
  /**
   * Optional profile overrides/replacements keyed by frameId + armCount.
   * Intended for deterministic synthetic fixtures and future profile studies.
   */
  readonly profiles?: readonly FrameLayoutProfile[];
}

/** Minimal frame record required to resolve a physical layout. */
export type FrameLayoutFrameRecord = Pick<Frame, 'id' | 'allowedRotorCounts'> &
  Partial<
    Pick<
      Frame,
      'weightKg' | 'maxPayloadKg' | 'maxTakeoffWeightKg' | 'maxPropellerDiameterInch'
    >
  >;

export interface FrameLayoutSelection {
  readonly frame?: FrameLayoutFrameRecord;
  readonly rotorCount?: number;
}

function effectiveProfiles(
  options?: FrameLayoutProfileOptions,
): readonly FrameLayoutProfile[] {
  const overrides = options?.profiles;
  if (!overrides || overrides.length === 0) return frameLayoutProfiles;
  const overrideByKey = new Map<string, FrameLayoutProfile>();
  for (const profile of overrides) {
    overrideByKey.set(frameLayoutProfileKey(profile.frameId, profile.armCount), profile);
  }
  const merged: FrameLayoutProfile[] = frameLayoutProfiles.map((profile) => {
    const key = frameLayoutProfileKey(profile.frameId, profile.armCount);
    return overrideByKey.get(key) ?? profile;
  });
  const productionKeys = new Set(
    frameLayoutProfiles.map((profile) => frameLayoutProfileKey(profile.frameId, profile.armCount)),
  );
  for (const profile of overrides) {
    const key = frameLayoutProfileKey(profile.frameId, profile.armCount);
    if (!productionKeys.has(key)) merged.push(profile);
  }
  return merged;
}

function sameNumberList(left: readonly number[], right: readonly number[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function isValidArmCount(armCount: number | undefined): armCount is number {
  return armCount !== undefined && Number.isInteger(armCount) && armCount > 0;
}

type FrameSpecificationFieldOverrides = Partial<{
  frameMassKg: number;
  maxPayloadKg: number;
  maxTakeoffWeightKg: number;
  maxPropellerDiameterInch: number;
}>;

/**
 * Existing calculation/validation tests pass shallow frame-record copies with
 * explicit limit changes. Treat only fields that differ from the catalogue
 * defaults as request-local overrides; a catalogue-identical frame record never
 * shadows profile data.
 */
function frameRecordOverrides(
  frame: FrameLayoutFrameRecord,
): FrameSpecificationFieldOverrides {
  const catalog = frameCatalogDefaults.get(frame.id);
  if (!catalog) {
    const fallback: FrameSpecificationFieldOverrides = {};
    if (frame.weightKg !== undefined) fallback.frameMassKg = frame.weightKg;
    if (frame.maxPayloadKg !== undefined) fallback.maxPayloadKg = frame.maxPayloadKg;
    if (frame.maxTakeoffWeightKg !== undefined) {
      fallback.maxTakeoffWeightKg = frame.maxTakeoffWeightKg;
    }
    if (frame.maxPropellerDiameterInch !== undefined) {
      fallback.maxPropellerDiameterInch = frame.maxPropellerDiameterInch;
    }
    return fallback;
  }
  const overrides: FrameSpecificationFieldOverrides = {};
  if (frame.weightKg !== undefined && frame.weightKg !== catalog.frameMassKg) {
    overrides.frameMassKg = frame.weightKg;
  }
  if (frame.maxPayloadKg !== undefined && frame.maxPayloadKg !== catalog.maxPayloadKg) {
    overrides.maxPayloadKg = frame.maxPayloadKg;
  }
  if (frame.maxTakeoffWeightKg !== undefined
    && frame.maxTakeoffWeightKg !== catalog.maxTakeoffWeightKg) {
    overrides.maxTakeoffWeightKg = frame.maxTakeoffWeightKg;
  }
  if (frame.maxPropellerDiameterInch !== undefined
    && frame.maxPropellerDiameterInch !== catalog.maxPropellerDiameterInch) {
    overrides.maxPropellerDiameterInch = frame.maxPropellerDiameterInch;
  }
  return overrides;
}

function applyFrameRecordOverrides<T extends FrameBaseSpecification>(
  specification: T,
  frame: FrameLayoutFrameRecord,
): T {
  const overrides = frameRecordOverrides(frame);
  return Object.keys(overrides).length > 0
    ? { ...specification, ...overrides }
    : specification;
}

/** Supported physical arm counts for a frame identity, from profile data. */
export function resolveFrameArmCounts(
  frame: Pick<Frame, 'id' | 'allowedRotorCounts'> | undefined,
  options?: FrameLayoutProfileOptions,
): readonly number[] {
  if (!frame) return [];
  const catalogFrame = frameCatalogDefaults.get(frame.id);
  const catalogCounts = frameLayoutProfiles
    .filter((profile) => profile.frameId === frame.id)
    .map((profile) => profile.armCount);
  const frameCounts = Array.isArray(frame.allowedRotorCounts) ? frame.allowedRotorCounts : [];
  if (!catalogFrame || !sameNumberList(frameCounts, catalogCounts)) {
    return frameCounts;
  }
  const effectiveCounts = effectiveProfiles(options)
    .filter((profile) => profile.frameId === frame.id)
    .map((profile) => profile.armCount);
  return effectiveCounts.length > 0 ? effectiveCounts : frameCounts;
}

/** All resolved layout profiles for a frame identity in declaration order. */
export function getFrameLayoutProfilesForFrame(
  frameId: string | undefined,
  options?: FrameLayoutProfileOptions,
): readonly FrameLayoutProfile[] {
  if (!frameId) return [];
  return effectiveProfiles(options).filter((profile) => profile.frameId === frameId);
}

/**
 * Centralized exact layout profile resolver. Missing frames, unknown layouts
 * and invalid arm counts deliberately resolve to undefined: no arm layout is
 * fabricated for Core or malformed configurations.
 */
export function resolveFrameLayoutProfile(
  frameId: string | undefined,
  armCount: number | undefined,
  options?: FrameLayoutProfileOptions,
): FrameLayoutProfile | undefined {
  if (!frameId || !isValidArmCount(armCount)) return undefined;
  return effectiveProfiles(options).find(
    (profile) => profile.frameId === frameId && profile.armCount === armCount,
  );
}

/** Resolve the physical layout selected by a configuration/context. */
export function resolveFrameLayoutProfileForConfiguration(
  selection: FrameLayoutSelection,
  options?: FrameLayoutProfileOptions,
): FrameLayoutProfile | undefined {
  const { frame } = selection;
  if (!frame || !isValidArmCount(selection.rotorCount)) return undefined;
  const armCounts = resolveFrameArmCounts(frame, options);
  if (!armCounts.includes(selection.rotorCount)) return undefined;
  const profile = resolveFrameLayoutProfile(frame.id, selection.rotorCount, options);
  return profile ? applyFrameRecordOverrides(profile, frame) : undefined;
}

/**
 * Resolve the effective frame limits for validation and mass accounting.
 * With a selected layout this returns the layout profile. For a Core frame
 * (no selected layout) it returns only shared frame-identity defaults; no
 * Quad/Hexa assumption is introduced.
 */
export function resolveFrameSpecificationForConfiguration(
  selection: FrameLayoutSelection,
  options?: FrameLayoutProfileOptions,
): FrameSpecification | undefined {
  const { frame } = selection;
  if (!frame) return undefined;
  const profile = resolveFrameLayoutProfileForConfiguration(selection, options);
  if (profile) return profile;
  const base = frameCatalogDefaults.get(frame.id) ?? {
    frameId: frame.id,
    frameMassKg: frame.weightKg ?? 0,
    maxPayloadKg: frame.maxPayloadKg ?? 0,
    maxTakeoffWeightKg: frame.maxTakeoffWeightKg ?? 0,
    maxPropellerDiameterInch: frame.maxPropellerDiameterInch ?? 0,
    specificationSource: 'configuration frame record',
    estimated: false,
  };
  return applyFrameRecordOverrides(base, frame);
}
