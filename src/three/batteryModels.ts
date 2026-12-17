// Stable catalog IDs for the Aster 450 small top-tray battery family and the
// VEGA B6 10000 / B8 12000 / B12 16000 hard-case battery concepts.
export interface VegaBatteryAsset {
  id: string;
  path: string;
  root: string;
  label: string;
}

const ASTER_BATTERY_MODELS: Readonly<Record<string, string>> = {
  'battery-b4-4000': '/models/batteries/small/battery_light_b4-4000.glb',
  'battery-b4-6000': '/models/batteries/small/battery_balanced_b4-6000.glb',
  'battery-b6-5000': '/models/batteries/small/battery_endurance_b6-5000.glb',
};

export const VEGA_BATTERY_MODELS: Readonly<Record<string, VegaBatteryAsset>> = {
  'battery-b6-10000': {
    id: 'battery-b6-10000',
    path: '/models/batteries/vega/vega_battery_b6_10000.glb',
    root: 'VegaBattery_B6_10000',
    label: 'B6 10000',
  },
  'battery-b8-12000': {
    id: 'battery-b8-12000',
    path: '/models/batteries/vega/vega_battery_b8_12000.glb',
    root: 'VegaBattery_B8_12000',
    label: 'B8 12000',
  },
  'battery-b12-16000': {
    id: 'battery-b12-16000',
    path: '/models/batteries/vega/vega_battery_b12_16000.glb',
    root: 'VegaBattery_B12_16000',
    label: 'B12 16000',
  },
};

const batteryModels: Readonly<Record<string, string>> = {
  ...ASTER_BATTERY_MODELS,
  ...Object.fromEntries(Object.values(VEGA_BATTERY_MODELS).map((asset) => [asset.id, asset.path])),
};

// Aster 450 small top-tray mechanical stop positions only; VEGA hard-case
// batteries are conceptual internal-bay modules with no Aster tray stop.
export const BATTERY_STOP_MM: Readonly<Record<string, number>> = {
  'battery-b4-4000': 39.5,
  'battery-b4-6000': 52.5,
  'battery-b6-5000': 62.5,
};

export const BATTERY_TRAY_BASE_STOP_MM = 52.5;

// Battery-only motion source: one wrapper clip, one installation stage.
export const BATTERY_MOTION_PATH =
  '/models/animations/aster-450/aster450_battery_assembly.glb';

export function resolveBatteryModel(batteryId?: string): string | undefined {
  return batteryId ? batteryModels[batteryId] : undefined;
}

export function resolveVegaBatteryAsset(batteryId?: string): VegaBatteryAsset | undefined {
  return batteryId ? VEGA_BATTERY_MODELS[batteryId] : undefined;
}

export function resolveBatteryStopMm(batteryId?: string): number | undefined {
  return batteryId ? BATTERY_STOP_MM[batteryId] : undefined;
}
