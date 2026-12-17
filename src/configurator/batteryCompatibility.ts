import type { Battery } from './types';

/**
 * Physical battery availability per frame class. Aster 450 uses the approved
 * small top-tray family (Light B4 4000 / Balanced B4 6000 / Endurance B6 5000).
 * VEGA uses the three larger packs (B6 10000 / B8 12000 / B12 16000) and
 * excludes the Aster-specific small packs. Remaining catalog entries stay
 * available when no frame compatibility context is selected.
 */
export const FRAME_BATTERY_IDS: Readonly<Record<string, readonly string[]>> = {
  'frame-aster-450': ['battery-b4-4000', 'battery-b4-6000', 'battery-b6-5000'],
  'frame-aster-680': ['battery-b6-10000', 'battery-b8-12000', 'battery-b12-16000'],
};

export const ASTER_BATTERY_FAMILY_IDS = FRAME_BATTERY_IDS['frame-aster-450'];
export const VEGA_BATTERY_FAMILY_IDS = FRAME_BATTERY_IDS['frame-aster-680'];

export function supportedBatteryIdsForFrame(frameId?: string): readonly string[] | undefined {
  if (!frameId) return undefined;
  return FRAME_BATTERY_IDS[frameId];
}

export function isBatterySupportedByFrame(
  frameId: string | undefined,
  batteryId: string | undefined,
): boolean {
  if (!frameId || !batteryId) return true;
  const ids = supportedBatteryIdsForFrame(frameId);
  return ids ? ids.includes(batteryId) : true;
}

/** Filter without mutating the catalog; Aster 450 returns Light/Balanced/Endurance. */
export function filterBatteriesForFrame<T extends Pick<Battery, 'id'>>(
  frameId: string | undefined,
  batteryList: readonly T[],
): T[] {
  const ids = supportedBatteryIdsForFrame(frameId);
  if (!ids) return [...batteryList];
  const byId = new Map(batteryList.map((battery) => [battery.id, battery]));
  return ids.map((id) => byId.get(id)).filter((battery): battery is T => battery !== undefined);
}

/** Put the Aster 450 family first, then the VEGA family, in the unfiltered catalog list. */
export function orderBatteriesForCatalog<T extends Pick<Battery, 'id'>>(
  batteryList: readonly T[],
): T[] {
  const byId = new Map(batteryList.map((battery) => [battery.id, battery]));
  const orderedIds = [...ASTER_BATTERY_FAMILY_IDS, ...VEGA_BATTERY_FAMILY_IDS];
  const family = orderedIds
    .map((id) => byId.get(id))
    .filter((battery): battery is T => battery !== undefined);
  const familyIds = new Set(orderedIds);
  return [...family, ...batteryList.filter((battery) => !familyIds.has(battery.id))];
}
