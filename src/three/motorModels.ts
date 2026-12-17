export interface MotorAsset {
  id: string;
  path: string;
  /** Unique node that must exist in this asset's source scene. */
  signature: string;
  /** True for a single compact integrated coaxial motor module. */
  coaxial?: boolean;
}

// Stable catalog IDs, not labels, determine which approved small motor fits.
const motorAssets: Readonly<Record<string, MotorAsset>> = Object.freeze({
  'motor-m2216': Object.freeze({
    id: 'motor-m2216',
    path: '/models/motors/small/small_motor_open.glb',
    signature: 'SmallMotorOpen_Base',
  }),
  'motor-m2814': Object.freeze({
    id: 'motor-m2814',
    path: '/models/motors/small/m2814_700kv.glb',
    signature: 'SmallMotor_M2814_Base',
  }),
  'motor-m3110': Object.freeze({
    id: 'motor-m3110',
    path: '/models/motors/small/m3110_650kv.glb',
    signature: 'SmallMotor_M3110_Base',
  }),
  // VEGA medium agricultural propulsion family (distinct models and proportions).
  'motor-m3508': Object.freeze({
    id: 'motor-m3508',
    path: '/models/motors/medium/m3508_580kv.glb',
    signature: 'MediumMotor_M3508_Base',
  }),
  'motor-m4012': Object.freeze({
    id: 'motor-m4012',
    path: '/models/motors/medium/m4012_400kv.glb',
    signature: 'MediumMotor_M4012_Base',
  }),
  'motor-m5010': Object.freeze({
    id: 'motor-m5010',
    path: '/models/motors/medium/m5010_320kv.glb',
    signature: 'MediumMotor_M5010_Base',
  }),
  // Single reinforced integrated coaxial motor concept for dual propellers
  // (one visual block per arm with one top and one bottom propeller mount).
  'motor-vega-coaxial-reinforced': Object.freeze({
    id: 'motor-vega-coaxial-reinforced',
    path: '/models/motors/medium/vega_coaxial_reinforced.glb',
    signature: 'VegaCoaxialMotor_Reinforced_Housing',
    coaxial: true,
  }),
});

export const VEGA_MOTOR_MOUNT_HOUSING_PATH = '/models/motors/medium/vega_arm_end_housing.glb';

export function resolveMotorAsset(motorId?: string): MotorAsset | undefined {
  return motorId ? motorAssets[motorId] : undefined;
}

export function resolveMotorModel(motorId?: string): string | undefined {
  return resolveMotorAsset(motorId)?.path;
}
