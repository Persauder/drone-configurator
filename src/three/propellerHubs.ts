import type * as THREE from 'three';

export type VegaHubVariant = 'M3508' | 'M4012' | 'M5010';

export const VEGA_HUB_VARIANTS: readonly VegaHubVariant[] = ['M3508', 'M4012', 'M5010'];
export const DEFAULT_VEGA_HUB_VARIANT: VegaHubVariant = 'M4012';

/** Map a VEGA motor catalog ID (standard or coaxial module) to its adapted hub. */
export function vegaHubVariantForMotor(motorId?: string): VegaHubVariant {
  if (motorId === 'motor-m3508') return 'M3508';
  if (motorId === 'motor-m5010' || motorId === 'motor-vega-coaxial-reinforced') return 'M5010';
  return DEFAULT_VEGA_HUB_VARIANT;
}

/**
 * Show only the hub/bearing variant matching the installed VEGA motor. The
 * three hub meshes ship in each propeller GLB (Hub_M3508 / Hub_M4012 /
 * Hub_M5010); the coaxial lower props also expose matching bearing variants.
 * The lower skirt follows the actual upper-motor envelope for that variant.
 */
export function applyVegaHubVariant(root: THREE.Object3D, motorId?: string): VegaHubVariant {
  const variant = vegaHubVariantForMotor(motorId);
  root.traverse((part) => {
    if (!/_(?:Hub|Bearing)_(?:M3508|M4012|M5010)$/.test(part.name)) return;
    part.visible = part.name.endsWith(`_${variant}`);
  });
  return variant;
}
