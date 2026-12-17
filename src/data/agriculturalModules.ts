import type { AgriculturalModule } from '../configurator/types';

/**
 * VEGA agricultural liquid tank catalog.
 *
 * These are conceptual simulator product options for the VEGA underbody
 * payload cradle. Empty tank masses are SIMULATION ASSUMPTIONS used only to
 * exercise mass accounting; they are not manufacturer specifications and must
 * not be read as validated engineering data.
 *
 * Frame compatibility follows the number of VEGA frame arms (rotorCount):
 *   - 4 arms (Quad): Compact 5 L only.
 *   - 6 arms (Hexa): Compact 5 L, Standard 10 L, Extended 15 L.
 * Coaxial layouts use the same arm count and therefore the same limits.
 */
export const LIQUID_TANK_FAMILY = 'liquid-tank' as const;
export const UNDERBODY_PAYLOAD_SLOT = 'underbody-payload' as const;
export const WATER_KG_PER_LITRE = 1 as const;

const MASS_ASSUMPTION_NOTE =
  'Estimated empty mass is a simulation assumption for the educational configurator, not a manufacturer specification.';

export const agriculturalModules: AgriculturalModule[] = [
  {
    id: 'tank-vega-5l',
    name: 'Compact Tank',
    family: LIQUID_TANK_FAMILY,
    capacityL: 5,
    emptyMassKg: 0.28,
    massEstimated: true,
    modelPath: '/models/agricultural/tanks/vega_tank_compact_5l.glb',
    compatibleFrameIds: ['frame-aster-680'],
    compatibleRotorCounts: [4, 6],
    missionIds: ['agriculture', 'custom'],
    slot: UNDERBODY_PAYLOAD_SLOT,
    exclusive: true,
    assumptionNote: MASS_ASSUMPTION_NOTE,
  },
  {
    id: 'tank-vega-10l',
    name: 'Standard Tank',
    family: LIQUID_TANK_FAMILY,
    capacityL: 10,
    emptyMassKg: 0.45,
    massEstimated: true,
    modelPath: '/models/agricultural/tanks/vega_tank_standard_10l.glb',
    compatibleFrameIds: ['frame-aster-680'],
    compatibleRotorCounts: [6],
    missionIds: ['agriculture', 'custom'],
    slot: UNDERBODY_PAYLOAD_SLOT,
    exclusive: true,
    assumptionNote: MASS_ASSUMPTION_NOTE,
  },
  {
    id: 'tank-vega-15l',
    name: 'Extended Tank',
    family: LIQUID_TANK_FAMILY,
    capacityL: 15,
    emptyMassKg: 0.65,
    massEstimated: true,
    modelPath: '/models/agricultural/tanks/vega_tank_extended_15l.glb',
    compatibleFrameIds: ['frame-aster-680'],
    compatibleRotorCounts: [6],
    missionIds: ['agriculture', 'custom'],
    slot: UNDERBODY_PAYLOAD_SLOT,
    exclusive: true,
    assumptionNote: MASS_ASSUMPTION_NOTE,
  },
];

export function getAgriculturalModule(id: string | undefined): AgriculturalModule | undefined {
  if (!id) return undefined;
  return agriculturalModules.find((module) => module.id === id);
}

export function getLiquidTank(id: string | undefined): AgriculturalModule | undefined {
  const module = getAgriculturalModule(id);
  return module?.family === LIQUID_TANK_FAMILY ? module : undefined;
}

export function isAgriculturalModuleId(id: string | undefined): boolean {
  return Boolean(id && agriculturalModules.some((module) => module.id === id));
}
