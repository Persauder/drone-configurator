import * as THREE from 'three';
import { VEGA_FIELD_ENVIRONMENT_LAYOUT } from './vegaFieldDemoData';

/**
 * Deterministic, pre-authored simulated vegetation condition map for the VEGA
 * multispectral educational demo. This is a seeded illustrative visualization;
 * it does not compute NDVI or any real vegetation index from imagery.
 */
export type VegetationConditionId =
  | 'excellent'
  | 'healthy'
  | 'moderate'
  | 'poor'
  | 'critical';

export interface VegetationConditionCategory {
  readonly id: VegetationConditionId;
  readonly label: string;
  readonly shortLabel: string;
  readonly swatchLabel: string;
  readonly colorHex: string;
  readonly colorSrgb: readonly [number, number, number];
}

export interface VegetationProblemRegion {
  readonly id: string;
  readonly name: string;
  readonly u: number;
  readonly v: number;
  readonly x: number;
  readonly z: number;
  readonly radiusMeters: number;
  readonly category: VegetationConditionId;
  readonly label: string;
  readonly colorHex: string;
}

export interface VegetationConditionStats {
  readonly counts: Readonly<Record<VegetationConditionId, number>>;
  readonly percentages: Readonly<Record<VegetationConditionId, number>>;
  readonly totalSamples: number;
  readonly overallScore: number;
  readonly overallLabel: string;
}

const FIELD_MIN_X = VEGA_FIELD_ENVIRONMENT_LAYOUT.fieldMinX;
const FIELD_MAX_X = VEGA_FIELD_ENVIRONMENT_LAYOUT.fieldMaxX;
const FIELD_MIN_Z = VEGA_FIELD_ENVIRONMENT_LAYOUT.fieldMinZ;
const FIELD_MAX_Z = VEGA_FIELD_ENVIRONMENT_LAYOUT.fieldMaxZ;
const FIELD_WIDTH = FIELD_MAX_X - FIELD_MIN_X;
const FIELD_DEPTH = FIELD_MAX_Z - FIELD_MIN_Z;

export const VEGETATION_CONDITION_SCAN_BANDS = 10;
export const VEGETATION_CONDITION_MAP_SIZE = 512;

function hexToSrgb(hex: string): readonly [number, number, number] {
  const value = Number.parseInt(hex.replace('#', ''), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

export const VEGETATION_CONDITIONS: readonly VegetationConditionCategory[] = Object.freeze([
  {
    id: 'excellent',
    label: 'Excellent condition',
    shortLabel: 'Excellent',
    swatchLabel: 'Dark green — excellent vegetation condition',
    colorHex: '#1d5a2c',
    colorSrgb: hexToSrgb('#1d5a2c'),
  },
  {
    id: 'healthy',
    label: 'Healthy vegetation',
    shortLabel: 'Healthy',
    swatchLabel: 'Light green — healthy vegetation',
    colorHex: '#77b347',
    colorSrgb: hexToSrgb('#77b347'),
  },
  {
    id: 'moderate',
    label: 'Moderate stress',
    shortLabel: 'Moderate',
    swatchLabel: 'Yellow — moderate vegetation stress',
    colorHex: '#d9c54a',
    colorSrgb: hexToSrgb('#d9c54a'),
  },
  {
    id: 'poor',
    label: 'Poor condition',
    shortLabel: 'Poor',
    swatchLabel: 'Orange — poor vegetation condition',
    colorHex: '#d78636',
    colorSrgb: hexToSrgb('#d78636'),
  },
  {
    id: 'critical',
    label: 'Critical condition',
    shortLabel: 'Critical',
    swatchLabel: 'Red — critical vegetation condition',
    colorHex: '#c23d32',
    colorSrgb: hexToSrgb('#c23d32'),
  },
]);

const CATEGORY_BY_ID: Readonly<Record<VegetationConditionId, VegetationConditionCategory>> =
  Object.fromEntries(VEGETATION_CONDITIONS.map((category) => [category.id, category])) as
    Record<VegetationConditionId, VegetationConditionCategory>;

export function getVegetationConditionCategory(
  id: VegetationConditionId,
): VegetationConditionCategory {
  return CATEGORY_BY_ID[id];
}

export function getVegetationConditionColorHex(id: VegetationConditionId): string {
  return CATEGORY_BY_ID[id].colorHex;
}

export const VEGETATION_CONDITION_THRESHOLDS = Object.freeze({
  critical: 0.22,
  poor: 0.37,
  moderate: 0.53,
  healthy: 0.77,
});

interface StressRegionDefinition {
  readonly id: string;
  readonly name: string;
  readonly u: number;
  readonly v: number;
  readonly radiusU: number;
  readonly radiusV: number;
  readonly strength: number;
  readonly seed: number;
  readonly radiusMeters: number;
}

const STRESS_REGIONS: readonly StressRegionDefinition[] = Object.freeze([
  {
    id: 'north-east-critical',
    name: 'North-east stress',
    u: 0.72, v: 0.63, radiusU: 0.135, radiusV: 0.15,
    strength: 0.74, seed: 0.4, radiusMeters: 8.2,
  },
  {
    id: 'west-poor',
    name: 'West-south stress',
    u: 0.24, v: 0.30, radiusU: 0.13, radiusV: 0.155,
    strength: 0.46, seed: 1.9, radiusMeters: 7.6,
  },
  {
    id: 'north-west-moderate',
    name: 'North-west stress',
    u: 0.36, v: 0.79, radiusU: 0.145, radiusV: 0.12,
    strength: 0.39, seed: 3.1, radiusMeters: 8.6,
  },
  {
    id: 'south-east-moderate',
    name: 'South-east stress',
    u: 0.84, v: 0.18, radiusU: 0.115, radiusV: 0.13,
    strength: 0.52, seed: 4.4, radiusMeters: 7.1,
  },
  {
    id: 'central-moderate',
    name: 'Central stress',
    u: 0.56, v: 0.45, radiusU: 0.085, radiusV: 0.105,
    strength: 0.38, seed: 5.7, radiusMeters: 5.4,
  },
]);

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-6, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** Continuous deterministic simulated condition score in [0, 1]. */
export function sampleVegetationConditionScore(uInput: number, vInput: number): number {
  const u = clamp01(uInput);
  const v = clamp01(vInput);
  // Organic domain warp keeps stress regions irregular instead of ellipses.
  const warpU = u
    + 0.032 * Math.sin(v * 18.0 + 0.8)
    + 0.018 * Math.sin((u + v) * 23.0 + 1.7)
    + 0.012 * Math.cos(v * 33.0 - u * 11.0);
  const warpV = v
    + 0.028 * Math.cos(u * 16.0 - 0.4)
    + 0.017 * Math.sin((u - v) * 19.0 + 2.1)
    + 0.011 * Math.sin(u * 29.0 + v * 9.0);
  const naturalVariation = 0.065 * Math.sin(u * 17.3 + Math.sin(v * 8.1) * 1.4)
    + 0.05 * Math.cos(v * 15.7 + u * 6.2)
    + 0.03 * Math.sin((u + v) * 31.0 + 0.6)
    + 0.018 * Math.cos(u * 41.0 - v * 27.0);
  let stress = 0;
  for (const region of STRESS_REGIONS) {
    const dx = (warpU - region.u) / region.radiusU;
    const dz = (warpV - region.v) / region.radiusV;
    const r2 = dx * dx + dz * dz;
    if (r2 > 5.2) continue;
    const angle = Math.atan2(dz, dx);
    const organicLobe = 0.82
      + 0.18 * Math.sin(angle * 3 + region.seed)
      + 0.09 * Math.sin(angle * 5 + region.seed * 2.1)
      + 0.05 * Math.cos(angle * 2 - region.seed * 0.7);
    stress += region.strength * organicLobe * Math.exp(-r2 * 1.55);
  }
  return clamp01(0.76 + naturalVariation - stress);
}

export function classifyVegetationCondition(score: number): VegetationConditionId {
  if (score >= VEGETATION_CONDITION_THRESHOLDS.healthy) return 'excellent';
  if (score >= VEGETATION_CONDITION_THRESHOLDS.moderate) return 'healthy';
  if (score >= VEGETATION_CONDITION_THRESHOLDS.poor) return 'moderate';
  if (score >= VEGETATION_CONDITION_THRESHOLDS.critical) return 'poor';
  return 'critical';
}

const SCORE_ANCHORS: readonly {
  id: VegetationConditionId;
  score: number;
}[] = Object.freeze([
  { id: 'critical', score: 0.17 },
  { id: 'poor', score: 0.30 },
  { id: 'moderate', score: 0.45 },
  { id: 'healthy', score: 0.64 },
  { id: 'excellent', score: 0.84 },
]);

/** Smooth sRGB color ramp with exact band interiors and soft transitions. */
export function getVegetationConditionColorSrgb(
  scoreInput: number,
  out: [number, number, number],
): [number, number, number] {
  const score = clamp01(scoreInput);
  for (let index = 0; index < SCORE_ANCHORS.length - 1; index++) {
    const low = SCORE_ANCHORS[index];
    const high = SCORE_ANCHORS[index + 1];
    if (score <= high.score || index === SCORE_ANCHORS.length - 2) {
      const t = smoothstep(low.score, high.score, score);
      const lowColor = CATEGORY_BY_ID[low.id].colorSrgb;
      const highColor = CATEGORY_BY_ID[high.id].colorSrgb;
      out[0] = lowColor[0] + (highColor[0] - lowColor[0]) * t;
      out[1] = lowColor[1] + (highColor[1] - lowColor[1]) * t;
      out[2] = lowColor[2] + (highColor[2] - lowColor[2]) * t;
      return out;
    }
  }
  const last = CATEGORY_BY_ID[SCORE_ANCHORS[SCORE_ANCHORS.length - 1].id].colorSrgb;
  out[0] = last[0]; out[1] = last[1]; out[2] = last[2];
  return out;
}

function srgbToLinear(value: number): number {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

/** Scan raster order: 10 south-to-north bands with alternating west/east sweep. */
export function getVegetationScanOrder(uInput: number, vInput: number): number {
  const u = clamp01(uInput);
  const v = clamp01(vInput);
  const scaled = v * VEGETATION_CONDITION_SCAN_BANDS;
  const band = Math.min(VEGETATION_CONDITION_SCAN_BANDS - 1, Math.floor(scaled));
  const within = band % 2 === 0 ? u : 1 - u;
  return clamp01((band + within) / VEGETATION_CONDITION_SCAN_BANDS);
}

export function fieldNormalizedToWorld(u: number, v: number): readonly [number, number] {
  return [FIELD_MIN_X + u * FIELD_WIDTH, FIELD_MIN_Z + v * FIELD_DEPTH];
}

export function fieldWorldToNormalized(x: number, z: number): readonly [number, number] {
  return [
    clamp01((x - FIELD_MIN_X) / FIELD_WIDTH),
    clamp01((z - FIELD_MIN_Z) / FIELD_DEPTH),
  ];
}

export const VEGETATION_PROBLEM_REGIONS: readonly VegetationProblemRegion[] =
  Object.freeze(STRESS_REGIONS.map((region) => {
    const score = sampleVegetationConditionScore(region.u, region.v);
    const categoryId = classifyVegetationCondition(score);
    const category = CATEGORY_BY_ID[categoryId];
    const [x, z] = fieldNormalizedToWorld(region.u, region.v);
    return Object.freeze({
      id: region.id,
      name: region.name,
      u: region.u,
      v: region.v,
      x,
      z,
      radiusMeters: region.radiusMeters,
      category: categoryId,
      label: category.label,
      colorHex: category.colorHex,
    });
  }));

interface MapCache {
  readonly texture: THREE.DataTexture;
  readonly stats: VegetationConditionStats;
}

let mapCache: MapCache | undefined;

function buildMapCache(): MapCache {
  if (mapCache) return mapCache;
  const size = VEGETATION_CONDITION_MAP_SIZE;
  const data = new Uint8Array(size * size * 4);
  const counts: Record<VegetationConditionId, number> = {
    excellent: 0, healthy: 0, moderate: 0, poor: 0, critical: 0,
  };
  const srgb: [number, number, number] = [0, 0, 0];
  let scoreTotal = 0;
  const totalSamples = size * size;
  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) / size;
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      const score = sampleVegetationConditionScore(u, v);
      getVegetationConditionColorSrgb(score, srgb);
      const offset = (y * size + x) * 4;
      data[offset] = Math.round(srgbToLinear(srgb[0]) * 255);
      data[offset + 1] = Math.round(srgbToLinear(srgb[1]) * 255);
      data[offset + 2] = Math.round(srgbToLinear(srgb[2]) * 255);
      data[offset + 3] = Math.round(getVegetationScanOrder(u, v) * 255);
      counts[classifyVegetationCondition(score)] += 1;
      scoreTotal += score;
    }
  }
  const order: VegetationConditionId[] = ['excellent', 'healthy', 'moderate', 'poor', 'critical'];
  const exact = order.map((id) => (counts[id] / totalSamples) * 100);
  const floors = exact.map((value) => Math.floor(value));
  let remaining = 100 - floors.reduce((sum, value) => sum + value, 0);
  const ranked = exact
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (let index = 0; index < ranked.length && remaining > 0; index++, remaining--) {
    floors[ranked[index].index] += 1;
  }
  const percentages = Object.fromEntries(
    order.map((id, index) => [id, floors[index]]),
  ) as Record<VegetationConditionId, number>;
  const overallScore = scoreTotal / totalSamples;
  const overallLabel = overallScore >= 0.58
    ? 'Healthy with localized simulated stress'
    : overallScore >= 0.46
      ? 'Moderate condition with localized stress areas'
      : 'Stressed simulated vegetation condition';
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.name = 'VegaSimulatedVegetationConditionMap';
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.colorSpace = THREE.NoColorSpace;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  mapCache = {
    texture,
    stats: {
      counts,
      percentages,
      totalSamples,
      overallScore,
      overallLabel,
    },
  };
  return mapCache;
}

/** Cached RGBA DataTexture: RGB linear false color, A normalized scan order. */
export function getVegetationConditionTexture(): THREE.DataTexture {
  return buildMapCache().texture;
}

export function getVegetationConditionStats(): VegetationConditionStats {
  return buildMapCache().stats;
}

export interface VegetationConditionCanvasCache {
  readonly canvas: HTMLCanvasElement;
  readonly size: number;
}

let canvasCache: VegetationConditionCanvasCache | undefined;

/** Cached sRGB minimap preview canvas (row 0 = north edge for canvas drawing). */
export function getVegetationConditionCanvas(size = 192): VegetationConditionCanvasCache | undefined {
  if (typeof document === 'undefined') return undefined;
  if (canvasCache && canvasCache.size === size) return canvasCache;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;
  const image = ctx.createImageData(size, size);
  const srgb: [number, number, number] = [0, 0, 0];
  for (let py = 0; py < size; py++) {
    const v = 1 - (py + 0.5) / size; // canvas top is north / high z
    for (let px = 0; px < size; px++) {
      const u = (px + 0.5) / size;
      const score = sampleVegetationConditionScore(u, v);
      getVegetationConditionColorSrgb(score, srgb);
      const offset = (py * size + px) * 4;
      image.data[offset] = Math.round(srgb[0] * 255);
      image.data[offset + 1] = Math.round(srgb[1] * 255);
      image.data[offset + 2] = Math.round(srgb[2] * 255);
      image.data[offset + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  canvasCache = { canvas, size };
  return canvasCache;
}
