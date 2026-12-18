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

// Phase 2.4.4 implements the approved modified Scenario B recalibration:
// Quad structural mass 1.50 kg, max payload 5 kg, MTOW 12 kg;
// Hexa structural mass 1.95 kg, max payload 15 kg, MTOW 24 kg.
// All values remain explicit PROJECT_ESTIMATE simulation specifications, not
// verified physical or manufacturer specifications.
const VEGA_QUAD_PROVISIONAL_LIMITS = Object.freeze({
  maxPayloadKg: 5,
  maxTakeoffWeightKg: 12,
  maxPropellerDiameterInch: vegaFrame.maxPropellerDiameterInch,
});
const VEGA_HEXA_PROVISIONAL_LIMITS = Object.freeze({
  maxPayloadKg: 15,
  maxTakeoffWeightKg: 24,
  maxPropellerDiameterInch: vegaFrame.maxPropellerDiameterInch,
});

/**
 * Explicit per-layout overrides keyed by `${frameId}:${armCount}`.
 *
 * VEGA Quad and Hexa use independent Phase 2.4.4 recalibrated provisional
 * modular structural mass profiles from `frameMassProfiles.ts` (Hexa includes
 * its additional physical arms/motor mounts and larger shell) and independent
 * provisional payload/MTOW limits. All values are estimated PROJECT_ESTIMATE
 * simulation assumptions pending physical verification. No wheelbase is defined
 * because no measured wheelbase is available (the numeric part of a frame name
 * is not a measurement). Legacy Aster frames inherit the shared catalogue
 * defaults without overrides.
 */
export const FRAME_LAYOUT_OVERRIDES: Readonly<
  Record<string, FrameLayoutProfileOverride>
> = {
  'frame-aster-680:4': {
    frameMassKg: activeVegaFrameMassTotals.quadMassKg,
    ...VEGA_QUAD_PROVISIONAL_LIMITS,
    specificationSource: 'VEGA Quad Phase 2.4.4 provisional recalibrated structural mass 1.50 kg, payload 5 kg and MTOW 12 kg (PROJECT_ESTIMATE; not verified physical specification)',
    estimated: true,
  },
  'frame-aster-680:6': {
    frameMassKg: activeVegaFrameMassTotals.hexaMassKg,
    ...VEGA_HEXA_PROVISIONAL_LIMITS,
    specificationSource: 'VEGA Hexa Phase 2.4.4 provisional recalibrated structural mass 1.95 kg, payload 15 kg and MTOW 24 kg (PROJECT_ESTIMATE; not verified physical specification)',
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
