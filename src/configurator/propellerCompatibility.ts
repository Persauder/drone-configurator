import { propellers } from '../data/propellers';
import type { Propeller } from './types';

/**
 * Frame-specific propeller availability.
 *
 * Aster 450 exposes the six approved small plain/guarded propellers. VEGA
 * (stable medium frame ID `frame-aster-680`) exposes only its dedicated
 * medium agricultural family. Other global catalog entries remain intact for
 * other/future frames but never leak into Aster or VEGA selections.
 *
 * All three VEGA models were checked against the actual Quad and Hexa geometry
 * (virtual swept-envelope fit only; not real-world mechanical certification).
 * The rotor-count support map keeps that restriction explicit and makes a
 * future rotor-specific restriction a data change, not a UI patch. The former
 * three-blade entry is removed from the active catalogue (source backed up).
 */
export const VEGA_FRAME_ID = 'frame-aster-680';
export const VEGA_PROPELLER_IDS = [
  'propeller-vega-v240',
  'propeller-vega-v280',
  'propeller-vega-v300',
] as const;

export const FRAME_PROPELLER_IDS: Readonly<Record<string, readonly string[]>> = {
  'frame-aster-450': [
    'propeller-p9045',
    'propeller-p9045-guarded',
    'propeller-p8038-3',
    'propeller-p8038-3-guarded',
    'propeller-p9045-3',
    'propeller-p9045-3-guarded',
  ],
  [VEGA_FRAME_ID]: VEGA_PROPELLER_IDS,
};

/** Supported rotor counts for each frame's propeller stage. */
export const FRAME_PROPELLER_ROTOR_COUNTS: Readonly<Record<string, readonly number[]>> = {
  'frame-aster-450': [4],
  [VEGA_FRAME_ID]: [4, 6],
};

/**
 * Rotor-count-specific propeller support. Every current VEGA model fits both
 * the four-rotor and six-rotor swept envelopes; the map is explicit so a
 * future incompatible model can be restricted without shrinking its mesh.
 */
export const PROPELLER_ROTOR_COUNTS: Readonly<Record<string, readonly number[]>> = {
  'propeller-p9045': [4],
  'propeller-p9045-guarded': [4],
  'propeller-p8038-3': [4],
  'propeller-p8038-3-guarded': [4],
  'propeller-p9045-3': [4],
  'propeller-p9045-3-guarded': [4],
  'propeller-vega-v240': [4, 6],
  'propeller-vega-v280': [4, 6],
  'propeller-vega-v300': [4, 6],
};

const guardedPropellerIds = new Set(
  propellers.filter((propeller) => propeller.guardId).map((propeller) => propeller.id),
);

export function isGuardedPropellerId(propellerId?: string): boolean {
  return Boolean(propellerId && guardedPropellerIds.has(propellerId));
}

export function supportedPropellerIdsForFrame(
  frameId?: string,
  rotorCount?: number,
): readonly string[] | undefined {
  if (!frameId) return undefined;
  const ids = FRAME_PROPELLER_IDS[frameId];
  if (!ids) return undefined;
  if (rotorCount === undefined) return ids;
  const allowedRotors = FRAME_PROPELLER_ROTOR_COUNTS[frameId];
  if (allowedRotors && !allowedRotors.includes(rotorCount)) return [];
  return ids.filter((id) => {
    const supportedRotors = PROPELLER_ROTOR_COUNTS[id];
    return !supportedRotors || supportedRotors.includes(rotorCount);
  });
}

export function isPropellerSupportedByFrame(
  frameId: string | undefined,
  propellerId: string | undefined,
  rotorCount?: number,
): boolean {
  if (!propellerId) return false;
  if (isGuardedPropellerId(propellerId) && frameId !== 'frame-aster-450') return false;
  // No frame means no compatibility context; preserve the global catalog view
  // (guarded variants remain excluded).
  if (!frameId) return true;
  const ids = supportedPropellerIdsForFrame(frameId, rotorCount);
  if (!ids) return true;
  if (!ids.includes(propellerId)) return false;
  if (rotorCount !== undefined) {
    const supportedRotors = PROPELLER_ROTOR_COUNTS[propellerId];
    if (supportedRotors && !supportedRotors.includes(rotorCount)) return false;
  }
  return true;
}

/** Filter a catalog list without mutating it; the global catalog stays intact. */
export function filterPropellersForFrame<T extends Pick<Propeller, 'id'>>(
  frameId: string | undefined,
  propellerList: readonly T[],
  rotorCount?: number,
): T[] {
  return propellerList.filter((propeller) =>
    isPropellerSupportedByFrame(frameId, propeller.id, rotorCount));
}
