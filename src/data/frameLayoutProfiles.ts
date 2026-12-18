import type {
  FrameBaseSpecification,
  FrameLayoutProfile,
  FrameLayoutProfileOverride,
} from '../configurator/frameLayoutProfiles';
import { frames } from './frames';
import { activeVegaFrameMassTotals } from './frameMassProfiles';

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

const vegaFrame = frames.find((frame) => frame.id === 'frame-aster-680');
if (!vegaFrame) {
  throw new Error('VEGA frame catalogue record is missing.');
}

// No independently verified VEGA layout limits exist yet. The legacy frame
// limits are retained as explicit provisional defaults; only the modular
// structural mass estimates differ between Quad and Hexa.
const VEGA_PROVISIONAL_LIMITS = Object.freeze({
  maxPayloadKg: vegaFrame.maxPayloadKg,
  maxTakeoffWeightKg: vegaFrame.maxTakeoffWeightKg,
  maxPropellerDiameterInch: vegaFrame.maxPropellerDiameterInch,
});

/**
 * Explicit per-layout overrides keyed by `${frameId}:${armCount}`.
 *
 * VEGA Quad and Hexa use independent provisional modular structural mass
 * profiles from `frameMassProfiles.ts` (Hexa includes its additional physical
 * arms/motor mounts and larger shell). Independent justified structural limits
 * are not yet available, so the legacy payload/MTOW/propeller limits are
 * retained as explicit provisional defaults for both layouts. No wheelbase is
 * defined because no measured wheelbase is available (the numeric part of a
 * frame name is not a measurement). Legacy Aster frames inherit the shared
 * catalogue defaults without overrides.
 */
export const FRAME_LAYOUT_OVERRIDES: Readonly<
  Record<string, FrameLayoutProfileOverride>
> = {
  'frame-aster-680:4': {
    frameMassKg: activeVegaFrameMassTotals.quadMassKg,
    ...VEGA_PROVISIONAL_LIMITS,
    specificationSource: 'VEGA Quad provisional modular structural mass and legacy provisional limits (Phase 2.3.2; not verified physical specification)',
    estimated: true,
  },
  'frame-aster-680:6': {
    frameMassKg: activeVegaFrameMassTotals.hexaMassKg,
    ...VEGA_PROVISIONAL_LIMITS,
    specificationSource: 'VEGA Hexa provisional modular structural mass and legacy provisional limits (Phase 2.3.2; not verified physical specification)',
    estimated: true,
  },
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
