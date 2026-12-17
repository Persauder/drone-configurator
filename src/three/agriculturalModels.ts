import {
  agriculturalModules,
  getAgriculturalModule,
} from '../data/agriculturalModules';
import type { AgriculturalModule } from '../configurator/types';

/**
 * Runtime GLB mapping for the VEGA agricultural liquid tank family.
 * Geometry originates from scripts/build_vega_tanks.py in the Blender
 * workspace; fill profiles are sampled from the actual liquid mesh volumes so
 * the visible fill height represents the requested liquid volume fraction for
 * the irregular tank shape.
 */
export interface TankFillProfile {
  readonly normalizedHeights: readonly number[];
  readonly volumeFractions: readonly number[];
}

export interface AgriculturalTankAsset {
  readonly id: string;
  readonly name: string;
  readonly capacityL: number;
  readonly path: string;
  readonly rootName: string;
  readonly prefix: string;
  readonly attachment: readonly [number, number, number];
  readonly liquidNodeName: string;
  readonly exteriorNodeName: string;
  readonly liquidMinY: number;
  readonly liquidMaxY: number;
  readonly liquidHeight: number;
  readonly fullVolumeLitres: number;
  readonly fillProfile: TankFillProfile;
  readonly bounds: {
    readonly min: readonly [number, number, number];
    readonly max: readonly [number, number, number];
    readonly size: readonly [number, number, number];
  };
}

/** VEGA frame-local three.js coordinates of the underbody cradle mount plane. */
export const VEGA_TANK_ATTACHMENT: readonly [number, number, number] = [0, 0.358, 0];

export const VEGA_TANK_INSTALL_SECONDS = 0.9;
export const VEGA_TANK_REPLACE_OUT_SECONDS = 0.34;
export const VEGA_TANK_REPLACE_IN_SECONDS = 0.58;

export const AGRICULTURAL_TANK_ASSETS: Readonly<Record<string, AgriculturalTankAsset>> = {
  'tank-vega-5l': {
    id: 'tank-vega-5l',
    name: 'Compact Tank',
    capacityL: 5.0,
    path: '/models/agricultural/tanks/vega_tank_compact_5l.glb',
    rootName: 'VegaTank_Compact_5L',
    prefix: 'VegaTank_5L',
    attachment: VEGA_TANK_ATTACHMENT,
    liquidNodeName: 'VegaTank_5L_Liquid',
    exteriorNodeName: 'VegaTank_5L_Exterior',
    liquidMinY: -0.19345,
    liquidMaxY: -0.01655,
    liquidHeight: 0.1769,
    fullVolumeLitres: 4.9569,
    fillProfile: {
      normalizedHeights: [0.0, 0.025, 0.05, 0.075, 0.1, 0.125, 0.15, 0.175, 0.2, 0.225, 0.25, 0.275, 0.3, 0.325, 0.35, 0.375, 0.4, 0.425, 0.45, 0.475, 0.5, 0.525, 0.55, 0.575, 0.6, 0.625, 0.65, 0.675, 0.7, 0.725, 0.75, 0.775, 0.8, 0.825, 0.85, 0.875, 0.9, 0.925, 0.95, 0.975, 1.0],
      volumeFractions: [0.0, 0.012243, 0.035046, 0.060706, 0.089228, 0.120352, 0.153149, 0.186891, 0.221055, 0.255373, 0.289767, 0.324155, 0.358361, 0.392182, 0.425434, 0.457867, 0.48931, 0.519657, 0.548823, 0.576784, 0.60356, 0.629199, 0.6538, 0.677463, 0.700327, 0.722563, 0.74432, 0.765784, 0.787147, 0.808483, 0.829818, 0.851153, 0.872488, 0.893823, 0.915159, 0.936494, 0.957829, 0.979164, 1.0, 1.0, 1.0],
    },
    bounds: {
      min: [-0.10357, -0.2, -0.155],
      max: [0.10585, 0.001, 0.162],
      size: [0.20943, 0.201, 0.317],
    },
  },
  'tank-vega-10l': {
    id: 'tank-vega-10l',
    name: 'Standard Tank',
    capacityL: 10.0,
    path: '/models/agricultural/tanks/vega_tank_standard_10l.glb',
    rootName: 'VegaTank_Standard_10L',
    prefix: 'VegaTank_10L',
    attachment: VEGA_TANK_ATTACHMENT,
    liquidNodeName: 'VegaTank_10L_Liquid',
    exteriorNodeName: 'VegaTank_10L_Exterior',
    liquidMinY: -0.23786,
    liquidMaxY: -0.01814,
    liquidHeight: 0.21972,
    fullVolumeLitres: 10.0398,
    fillProfile: {
      normalizedHeights: [0.0, 0.025, 0.05, 0.075, 0.1, 0.125, 0.15, 0.175, 0.2, 0.225, 0.25, 0.275, 0.3, 0.325, 0.35, 0.375, 0.4, 0.425, 0.45, 0.475, 0.5, 0.525, 0.55, 0.575, 0.6, 0.625, 0.65, 0.675, 0.7, 0.725, 0.75, 0.775, 0.8, 0.825, 0.85, 0.875, 0.9, 0.925, 0.95, 0.975, 1.0],
      volumeFractions: [0.0, 0.021445, 0.047272, 0.076588, 0.109027, 0.143905, 0.179916, 0.216435, 0.253121, 0.289948, 0.326896, 0.363947, 0.401077, 0.438205, 0.475228, 0.511935, 0.547947, 0.582925, 0.616408, 0.648088, 0.677797, 0.705399, 0.730877, 0.754288, 0.775736, 0.795411, 0.813503, 0.83026, 0.845988, 0.860954, 0.875479, 0.88988, 0.904256, 0.918633, 0.933009, 0.947386, 0.961762, 0.976139, 0.990515, 1.0, 1.0],
    },
    bounds: {
      min: [-0.15375, -0.246, -0.155],
      max: [0.15585, 0.001, 0.162],
      size: [0.30961, 0.247, 0.317],
    },
  },
  'tank-vega-15l': {
    id: 'tank-vega-15l',
    name: 'Extended Tank',
    capacityL: 15.0,
    path: '/models/agricultural/tanks/vega_tank_extended_15l.glb',
    rootName: 'VegaTank_Extended_15L',
    prefix: 'VegaTank_15L',
    attachment: VEGA_TANK_ATTACHMENT,
    liquidNodeName: 'VegaTank_15L_Liquid',
    exteriorNodeName: 'VegaTank_15L_Exterior',
    liquidMinY: -0.2755,
    liquidMaxY: -0.01945,
    liquidHeight: 0.25605,
    fullVolumeLitres: 15.0427,
    fillProfile: {
      normalizedHeights: [0.0, 0.025, 0.05, 0.075, 0.1, 0.125, 0.15, 0.175, 0.2, 0.225, 0.25, 0.275, 0.3, 0.325, 0.35, 0.375, 0.4, 0.425, 0.45, 0.475, 0.5, 0.525, 0.55, 0.575, 0.6, 0.625, 0.65, 0.675, 0.7, 0.725, 0.75, 0.775, 0.8, 0.825, 0.85, 0.875, 0.9, 0.925, 0.95, 0.975, 1.0],
      volumeFractions: [0.0, 0.022886, 0.049588, 0.080105, 0.113721, 0.149053, 0.184947, 0.221082, 0.257377, 0.293816, 0.330381, 0.367056, 0.40382, 0.440652, 0.477519, 0.51433, 0.55089, 0.586955, 0.622086, 0.655794, 0.687723, 0.717544, 0.745092, 0.770317, 0.793223, 0.813926, 0.832579, 0.849395, 0.864653, 0.878605, 0.891565, 0.903899, 0.915887, 0.92782, 0.939741, 0.951663, 0.963584, 0.975506, 0.987427, 0.999349, 1.0],
    },
    bounds: {
      min: [-0.16982, -0.284, -0.16075],
      max: [0.17106, 0.001, 0.16534],
      size: [0.34088, 0.285, 0.32609],
    },
  },
};

export function getAgriculturalTankAsset(
  id: string | undefined,
): AgriculturalTankAsset | undefined {
  return id ? AGRICULTURAL_TANK_ASSETS[id] : undefined;
}

export function getAgriculturalModuleAsset(
  module: Pick<AgriculturalModule, 'id'> | undefined,
): AgriculturalTankAsset | undefined {
  return module ? getAgriculturalTankAsset(module.id) : undefined;
}

export function clampFraction(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

/**
 * Maps a represented liquid volume fraction (0..1) to the visible fill height
 * fraction (0..1) of the actual irregular liquid geometry by inverting the
 * sampled cumulative-volume profile.
 */
export function fillHeightFractionForVolume(
  asset: AgriculturalTankAsset,
  volumeFractionInput: number,
): number {
  const target = clampFraction(volumeFractionInput);
  if (target <= 0) return 0;
  if (target >= 1) return 1;
  const heights = asset.fillProfile.normalizedHeights;
  const volumes = asset.fillProfile.volumeFractions;
  for (let index = 1; index < volumes.length; index++) {
    const previous = volumes[index - 1];
    const current = volumes[index];
    if (current >= target) {
      const span = current - previous;
      const local = span > 1e-9 ? (target - previous) / span : 0;
      const heightPrevious = heights[index - 1];
      const heightCurrent = heights[index];
      return heightPrevious + (heightCurrent - heightPrevious) * clampFraction(local);
    }
  }
  return 1;
}

/** Tank-local Y (glTF/three local coordinates) of the liquid surface. */
export function liquidSurfaceYForFill(
  asset: AgriculturalTankAsset,
  fillFractionInput: number,
): number {
  const fill = clampFraction(fillFractionInput);
  if (fill <= 0) return asset.liquidMinY;
  return asset.liquidMinY + fillHeightFractionForVolume(asset, fill) * asset.liquidHeight;
}

export function getConfiguredTankAsset(
  tankId: string | undefined,
): AgriculturalTankAsset | undefined {
  const module = getAgriculturalModule(tankId);
  if (!module || module.family !== 'liquid-tank') return undefined;
  return getAgriculturalTankAsset(module.id);
}

export function getAgriculturalTankCatalogIds(): string[] {
  return agriculturalModules
    .filter((module) => module.family === 'liquid-tank')
    .map((module) => module.id);
}
