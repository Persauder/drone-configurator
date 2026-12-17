import type { Motor } from './types';

/**
 * Frame-class motor availability. Stable catalog IDs are used so that labels
 * can change without breaking the compatibility rules.
 *
 * frame-aster-450 = small class
 * frame-aster-680 = medium class
 * frame-aster-960 = large class
 */
export const FRAME_MOTOR_IDS: Readonly<Record<string, readonly string[]>> = {
  'frame-aster-450': ['motor-m2216', 'motor-m2814', 'motor-m3110'],
  // VEGA medium agricultural family: standard single-rotor motors followed by
  // the single reinforced conceptual coaxial motor for dual propellers.
  'frame-aster-680': [
    'motor-m3508', 'motor-m4012', 'motor-m5010',
    'motor-vega-coaxial-reinforced',
  ],
  'frame-aster-960': ['motor-m5010', 'motor-m6215'],
};

export const VEGA_COAXIAL_MOTOR_ID = 'motor-vega-coaxial-reinforced';

export const VEGA_COAXIAL_MOTOR_IDS = [
  VEGA_COAXIAL_MOTOR_ID,
] as const;

export function isCoaxialMotorId(motorId?: string): boolean {
  return Boolean(motorId && (VEGA_COAXIAL_MOTOR_IDS as readonly string[]).includes(motorId));
}

/** No frame means no compatibility context; an unknown frame means no motors. */
export function supportedMotorIdsForFrame(frameId?: string): readonly string[] | undefined {
  if (!frameId) return undefined;
  return FRAME_MOTOR_IDS[frameId] ?? [];
}

export function isMotorSupportedByFrame(
  frameId: string | undefined,
  motorId: string | undefined,
): boolean {
  if (!frameId || !motorId) return true;
  const ids = supportedMotorIdsForFrame(frameId);
  return ids ? ids.includes(motorId) : false;
}

/** Filter a catalog list without mutating it; the global catalog stays intact. */
export function filterMotorsForFrame<T extends Pick<Motor, 'id'>>(
  frameId: string | undefined,
  motorList: readonly T[],
): T[] {
  const ids = supportedMotorIdsForFrame(frameId);
  if (!ids) return [...motorList];
  return motorList.filter((motor) => ids.includes(motor.id));
}
