import { escs } from '../data/escs';
import type { DroneConfiguration, ESC } from './types';

/**
 * Physical ESC availability per frame class. Aster 450 uses the central 4-in-1
 * V25/V35/V45 family. VEGA uses its own individual V40/V55/V70 selection pool;
 * Aster-specific V25/V35/V45 are excluded from VEGA and VEGA-only V40/V55/V70
 * are excluded from Aster. Remaining catalog entries stay available in the
 * global catalog when no frame compatibility context is selected.
 */
export const FRAME_ESC_IDS: Readonly<Record<string, readonly string[]>> = {
  'frame-aster-450': ['esc-v25', 'esc-v35', 'esc-v45'],
  'frame-aster-680': ['esc-v40', 'esc-v55', 'esc-v70'],
};

export const ASTER_ESC_FAMILY_IDS = FRAME_ESC_IDS['frame-aster-450'];
export const VEGA_ESC_FAMILY_IDS = FRAME_ESC_IDS['frame-aster-680'];

/** No frame means no compatibility context; unknown frames keep the catalog. */
export function supportedEscIdsForFrame(frameId?: string): readonly string[] | undefined {
  if (!frameId) return undefined;
  return FRAME_ESC_IDS[frameId];
}

export function isEscSupportedByFrame(
  frameId: string | undefined,
  escId: string | undefined,
): boolean {
  if (!frameId || !escId) return true;
  const ids = supportedEscIdsForFrame(frameId);
  return ids ? ids.includes(escId) : true;
}

/** Filter without mutating the catalog; Aster 450 returns the family in tier order. */
export function filterEscsForFrame<T extends Pick<ESC, 'id'>>(
  frameId: string | undefined,
  escList: readonly T[],
): T[] {
  const ids = supportedEscIdsForFrame(frameId);
  if (!ids) return [...escList];
  const byId = new Map(escList.map((esc) => [esc.id, esc]));
  return ids.map((id) => byId.get(id)).filter((esc): esc is T => esc !== undefined);
}

/** Put the Aster 450 family first, then the VEGA family, in the unfiltered catalog list. */
export function orderEscsForCatalog<T extends Pick<ESC, 'id'>>(escList: readonly T[]): T[] {
  const byId = new Map(escList.map((esc) => [esc.id, esc]));
  const orderedIds = [...ASTER_ESC_FAMILY_IDS, ...VEGA_ESC_FAMILY_IDS];
  const family = orderedIds
    .map((id) => byId.get(id))
    .filter((esc): esc is T => esc !== undefined);
  const familyIds = new Set(orderedIds);
  return [...family, ...escList.filter((esc) => !familyIds.has(esc.id))];
}

/**
 * Smallest central ESC that satisfies the motor voltage window and per-channel
 * continuous current. Equality is accepted, matching validateCurrentRequirements.
 * Battery limits remain a separate check and are never overridden here.
 */
export function recommendEscForConfiguration(
  configuration: Readonly<DroneConfiguration>,
): ESC | undefined {
  const { frame, motor, battery } = configuration;
  if (frame?.id !== 'frame-aster-450' || !motor || !battery || motor.coaxial) return undefined;
  if (motor.minVoltage === undefined || motor.maxVoltage === undefined
    || motor.maxCurrent === undefined) return undefined;
  const { minVoltage, maxVoltage, maxCurrent } = motor;

  const candidates = ASTER_ESC_FAMILY_IDS
    .map((id) => escs.find((esc) => esc.id === id))
    .filter((esc): esc is ESC => esc !== undefined)
    .filter((esc) => {
      const voltageOverlapMin = Math.max(minVoltage, esc.minVoltage);
      const voltageOverlapMax = Math.min(maxVoltage, esc.maxVoltage);
      return voltageOverlapMin <= voltageOverlapMax
        && battery.voltage >= voltageOverlapMin
        && battery.voltage <= voltageOverlapMax
        && esc.continuousCurrent >= maxCurrent;
    })
    .sort((left, right) => left.continuousCurrent - right.continuousCurrent
      || (left.weightKg ?? 0) - (right.weightKg ?? 0));

  return candidates[0];
}

export interface EscRecommendation {
  level: 'recommended' | 'info' | 'warning';
  message: string;
}

/** Component-level advice; kept separate from mission recommendations. */
export function getEscRecommendation(
  configuration: Readonly<DroneConfiguration>,
): EscRecommendation[] {
  const recommended = recommendEscForConfiguration(configuration);
  if (!recommended) {
    const { frame, motor, battery } = configuration;
    if (frame?.id === 'frame-aster-450' && motor && battery
      && !motor.coaxial && motor.maxVoltage !== undefined
      && battery.voltage > motor.maxVoltage) {
      return [{
        level: 'warning',
        message: `${battery.name} exceeds ${motor.name}'s ${motor.maxVoltage.toFixed(1)} V limit; `
          + 'choose a 6S-capable motor such as M2814 700KV or M3110 650KV.',
      }];
    }
    return [];
  }
  if (configuration.esc?.id === recommended.id) {
    return [{
      level: 'info',
      message: `${recommended.name} is the smallest ESC that covers this motor and battery.`,
    }];
  }
  return [{
    level: 'recommended',
    message: `Consider ${recommended.name} as the smallest ESC that covers this motor and battery.`,
  }];
}
