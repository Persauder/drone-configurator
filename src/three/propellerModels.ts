export interface PropellerModelPair {
  readonly cw: string;
  readonly ccw: string;
  readonly bladeCount: number;
  /** Open-bore CCW propeller used as the lower half of a conceptual coaxial pair. */
  readonly coaxialLowerCcw?: string;
}

const p9045: PropellerModelPair = {
  cw: '/models/propellers/small/small_propeller_cw.glb',
  ccw: '/models/propellers/small/small_propeller_ccw.glb',
  bladeCount: 2,
};
const p8038_3: PropellerModelPair = {
  cw: '/models/propellers/small/8in-3blade/cw.glb',
  ccw: '/models/propellers/small/8in-3blade/ccw.glb',
  bladeCount: 3,
};
const p9045_3: PropellerModelPair = {
  cw: '/models/propellers/small/9in-3blade/cw.glb',
  ccw: '/models/propellers/small/9in-3blade/ccw.glb',
  bladeCount: 3,
};

// Dedicated VEGA medium agricultural propeller family. Each variant has its
// own CW/CCW geometry, motor-adapted hub shells and integrated retaining cap;
// no Aster cap asset is reused and no second retaining cap is attached at
// runtime. The coaxial concept reuses the same standard CW GLB for the upper
// rotor and pairs it with an open-bore lower CCW GLB of the same diameter.
const v240: PropellerModelPair = {
  cw: '/models/propellers/vega/v240_cw.glb',
  ccw: '/models/propellers/vega/v240_ccw.glb',
  coaxialLowerCcw: '/models/propellers/vega/coaxial/v240_lower_ccw.glb',
  bladeCount: 2,
};
const v280: PropellerModelPair = {
  cw: '/models/propellers/vega/v280_cw.glb',
  ccw: '/models/propellers/vega/v280_ccw.glb',
  coaxialLowerCcw: '/models/propellers/vega/coaxial/v280_lower_ccw.glb',
  bladeCount: 2,
};
const v300: PropellerModelPair = {
  cw: '/models/propellers/vega/v300_cw.glb',
  ccw: '/models/propellers/vega/v300_ccw.glb',
  coaxialLowerCcw: '/models/propellers/vega/coaxial/v300_lower_ccw.glb',
  bladeCount: 2,
};

const propellerModels: Readonly<Record<string, PropellerModelPair>> = {
  // Plain and guarded variants share the same approved blade geometry; the
  // guard is an additional part driven by the propeller's guardId metadata.
  'propeller-p9045': p9045,
  'propeller-p9045-guarded': p9045,
  'propeller-p8038-3': p8038_3,
  'propeller-p8038-3-guarded': p8038_3,
  'propeller-p9045-3': p9045_3,
  'propeller-p9045-3-guarded': p9045_3,
  'propeller-vega-v240': v240,
  'propeller-vega-v280': v280,
  'propeller-vega-v300': v300,
};

export const PROPELLER_CAP_PATH = '/models/propellers/small/small_prop_retaining_cap.glb';

// These motor numbers were verified against the approved Blender anchors:
// 01 lower left, 02 lower right, 03 upper right, 04 upper left.
export const ASTER_PROPELLER_HANDEDNESS = ['cw', 'ccw', 'cw', 'ccw'] as const;

// Counter-rotating pair convention for standard VEGA rotor slots 01..N.
// Adjacent mounts around both the Quad and Hexa circles always alternate
// handedness.
export const VEGA_QUAD_PROPELLER_HANDEDNESS = ['cw', 'ccw', 'cw', 'ccw'] as const;
export const VEGA_HEXA_PROPELLER_HANDEDNESS = ['cw', 'ccw', 'cw', 'ccw', 'cw', 'ccw'] as const;

export const VEGA_PROPELLER_MODEL_IDS = Object.freeze([
  'propeller-vega-v240',
  'propeller-vega-v280',
  'propeller-vega-v300',
] as const);

export function isVegaPropellerId(propellerId?: string): boolean {
  return Boolean(propellerId
    && (VEGA_PROPELLER_MODEL_IDS as readonly string[]).includes(propellerId));
}

export function vegaPropellerHandedness(
  rotorCount: number,
  slotIndex: number,
): 'cw' | 'ccw' | undefined {
  if (rotorCount === 4) return VEGA_QUAD_PROPELLER_HANDEDNESS[slotIndex];
  if (rotorCount === 6) return VEGA_HEXA_PROPELLER_HANDEDNESS[slotIndex];
  return undefined;
}

export function resolvePropellerModel(propellerId?: string): PropellerModelPair | undefined {
  return propellerId ? propellerModels[propellerId] : undefined;
}

/**
 * Open-bore lower counter-rotating propeller for a VEGA coaxial pair.
 * Returns undefined for non-VEGA or unknown IDs so no Aster asset can leak in.
 */
export function resolveVegaCoaxialLowerModel(
  propellerId?: string,
): string | undefined {
  if (!isVegaPropellerId(propellerId)) return undefined;
  return propellerModels[propellerId ?? '']?.coaxialLowerCcw;
}
