import type {
  FrameBaseSpecification,
  FrameLayoutProfile,
  FrameLayoutProfileOverride,
} from '../configurator/frameLayoutProfiles';
import { frames } from './frames';

const DEFAULT_SPECIFICATION_SOURCE = 'frame catalog (shared frame defaults)';

export function frameLayoutProfileKey(frameId: string, armCount: number): string {
  return `${frameId}:${armCount}`;
}

/**
 * Shared frame-identity defaults inherited from the existing frame catalogue.
 * Layout profiles override these only when a layout-specific specification is
 * explicitly available.
 */
export const frameCatalogDefaults: ReadonlyMap<string, FrameBaseSpecification> = new Map(
  frames.map((frame) => [
    frame.id,
    {
      frameId: frame.id,
      frameMassKg: frame.weightKg,
      maxPayloadKg: frame.maxPayloadKg,
      maxTakeoffWeightKg: frame.maxTakeoffWeightKg,
      maxPropellerDiameterInch: frame.maxPropellerDiameterInch,
      specificationSource: DEFAULT_SPECIFICATION_SOURCE,
      estimated: false,
    },
  ]),
);

/**
 * Explicit per-layout overrides keyed by `${frameId}:${armCount}`.
 *
 * Initially empty: VEGA Quad and Hexa (and the other supported layouts) inherit
 * the shared catalogue defaults. A future layout-specific specification can be
 * added here without touching calculation or validation formulas. No wheelbase
 * is defined because no measured wheelbase is currently available in the
 * project data (the numeric part of a frame name is not a measurement).
 */
export const FRAME_LAYOUT_OVERRIDES: Readonly<
  Record<string, FrameLayoutProfileOverride>
> = {
  // Example key: 'frame-aster-680:6': { frameMassKg: 1.25 },
};

function buildLayoutProfile(
  frameId: string,
  armCount: number,
  defaults: FrameBaseSpecification,
  override: FrameLayoutProfileOverride | undefined,
): FrameLayoutProfile {
  if (!override) {
    return { ...defaults, frameId, armCount };
  }
  const profile: FrameLayoutProfile = {
    ...defaults,
    ...override,
    frameId,
    armCount,
  };
  return profile.wheelbaseMm === undefined
    ? {
      frameId: profile.frameId,
      armCount: profile.armCount,
      frameMassKg: profile.frameMassKg,
      maxPayloadKg: profile.maxPayloadKg,
      maxTakeoffWeightKg: profile.maxTakeoffWeightKg,
      maxPropellerDiameterInch: profile.maxPropellerDiameterInch,
      specificationSource: profile.specificationSource,
      estimated: profile.estimated,
    }
    : profile;
}

/** Supported physical frame layouts (Aster 450/960 and VEGA Quad/Hexa). */
export const frameLayoutProfiles: readonly FrameLayoutProfile[] = frames.flatMap((frame) => {
  const defaults = frameCatalogDefaults.get(frame.id);
  if (!defaults) return [];
  return frame.allowedRotorCounts.map((armCount) =>
    buildLayoutProfile(
      frame.id,
      armCount,
      defaults,
      FRAME_LAYOUT_OVERRIDES[frameLayoutProfileKey(frame.id, armCount)],
    ),
  );
});
