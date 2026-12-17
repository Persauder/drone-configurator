import type { Propeller } from '../configurator/types';
import {
    COMPACT_GUARD_8IN_ID,
    COMPACT_GUARD_9IN_ID,
} from './propellerGuards';

/**
 * Guarded entries are complete propeller configurations: the blades keep their
 * existing mass and 3D pair, while guardId adds the matching compact ring and
 * its mass. Plain entries have no guardId.
 */
export const propellers: Propeller[] = [
    { id: 'propeller-p9045', name: '9" Two-Blade P9045', weightKg: 0.015, diameterInch: 9, pitchInch: 4.5, bladeCount: 2 },
    {
        id: 'propeller-p9045-guarded', name: '9" Two-Blade P9045 + Guards',
        weightKg: 0.015, diameterInch: 9, pitchInch: 4.5, bladeCount: 2,
        guardId: COMPACT_GUARD_9IN_ID,
    },
    { id: 'propeller-p1045', name: 'P1045', weightKg: 0.02, diameterInch: 10, pitchInch: 4.5, bladeCount: 2 },
    { id: 'propeller-p1240', name: 'P1240', weightKg: 0.028, diameterInch: 12, pitchInch: 4, bladeCount: 2 },
    { id: 'propeller-p1555', name: 'P1555', weightKg: 0.045, diameterInch: 15, pitchInch: 5.5, bladeCount: 2 },
    { id: 'propeller-p1860', name: 'P1860', weightKg: 0.065, diameterInch: 18, pitchInch: 6, bladeCount: 2 },
    { id: 'propeller-p2480', name: 'P2480', weightKg: 0.12, diameterInch: 24, pitchInch: 8, bladeCount: 2 },
    // Three-blade masses are derived from the approved mesh volumes relative to
    // the existing P9045 reference mass (0.015 kg at equal effective density).
    { id: 'propeller-p8038-3', name: '8" Three-Blade Performance', weightKg: 0.030, diameterInch: 8, pitchInch: 3.8, bladeCount: 3 },
    {
        id: 'propeller-p8038-3-guarded', name: '8" Three-Blade Performance + Guards',
        weightKg: 0.030, diameterInch: 8, pitchInch: 3.8, bladeCount: 3,
        guardId: COMPACT_GUARD_8IN_ID,
    },
    { id: 'propeller-p9045-3', name: '9" Three-Blade High Thrust', weightKg: 0.036, diameterInch: 9, pitchInch: 4.5, bladeCount: 3 },
    {
        id: 'propeller-p9045-3-guarded', name: '9" Three-Blade High Thrust + Guards',
        weightKg: 0.036, diameterInch: 9, pitchInch: 4.5, bladeCount: 3,
        guardId: COMPACT_GUARD_9IN_ID,
    },
    // VEGA dedicated medium agricultural propeller family (project-specific
    // conceptual models, not tested commercial products). Mass is a clearly
    // identified project estimate and pitchInch is a nominal catalog/geometry
    // assumption for the simplified calculator, not manufacturer data.
    {
        id: 'propeller-vega-v240', name: 'V240 24" Two-Blade',
        weightKg: 0.155, diameterInch: 24, pitchInch: 9.0, bladeCount: 2,
        estimated: true,
    },
    {
        id: 'propeller-vega-v280', name: 'V280 28" Two-Blade',
        weightKg: 0.200, diameterInch: 28, pitchInch: 10.0, bladeCount: 2,
        estimated: true,
    },
    {
        id: 'propeller-vega-v300', name: 'V300 30" Two-Blade',
        weightKg: 0.235, diameterInch: 30, pitchInch: 11.0, bladeCount: 2,
        estimated: true,
    },
    // The former three-blade VEGA option was removed from the active
    // catalogue; its source assets remain in the Blender workspace backup.
];

export function resolvePropeller(id?: string): Propeller | undefined {
    return id ? propellers.find((propeller) => propeller.id === id) : undefined;
}
