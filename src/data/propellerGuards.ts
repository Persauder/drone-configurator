import type { PropellerGuard } from '../configurator/types';

export const COMPACT_GUARD_8IN_ID = 'propguard-compact-8in';
export const COMPACT_GUARD_9IN_ID = 'propguard-compact-9in';

/**
 * Compact guards are per-propeller-family parts. Their mass is a geometric
 * estimate at 1.20 g/cm3 from the approved ring/strut topology, not a measured
 * production mass. Selecting a guarded propeller adds one guard per rotor.
 */
export const propellerGuards: PropellerGuard[] = [
    {
        id: COMPACT_GUARD_9IN_ID,
        name: '9" Compact Circular Guard',
        weightKg: 0.01969,
        innerDiameterMm: 237,
        outerDiameterMm: 243,
    },
    {
        id: COMPACT_GUARD_8IN_ID,
        name: '8" Compact Circular Guard',
        weightKg: 0.01754,
        innerDiameterMm: 211,
        outerDiameterMm: 217,
    },
];

export function resolvePropellerGuard(id?: string): PropellerGuard | undefined {
    return id ? propellerGuards.find((guard) => guard.id === id) : undefined;
}
