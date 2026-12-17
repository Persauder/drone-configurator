import type { ElectronicComponent } from './types';
import { VEGA_FRAME_ID } from './propulsionArchitecture';

/** Optional VEGA integrated multispectral sensor extension (no separate large camera model). */
export const MULTISPECTRAL_CAMERA_ID = 'electronics-multispectral-camera';

export interface MultispectralUnavailable {
  state: 'unavailable' | 'locked';
  reason: string;
}

export function hasMultispectralCamera(
  electronics: readonly Pick<ElectronicComponent, 'id'>[],
): boolean {
  return electronics.some((item) => item.id === MULTISPECTRAL_CAMERA_ID);
}

export function isVegaQuadOrHexaConfiguration(
  frameId: string | undefined,
  rotorCount: number | undefined,
): boolean {
  return frameId === VEGA_FRAME_ID && (rotorCount === 4 || rotorCount === 6);
}

/**
 * The optional multispectral module is an integrated sensor extension of the
 * VEGA front camera platform only. It is not offered on Aster 450 and requires
 * a VEGA Quad (4) or Hexa (6) configuration.
 */
export function getMultispectralCameraUnavailableReason(
  frameId: string | undefined,
  rotorCount: number | undefined,
): MultispectralUnavailable | undefined {
  if (frameId !== VEGA_FRAME_ID) {
    return {
      state: 'unavailable',
      reason: 'Multispectral Camera is available only on VEGA agricultural drones.',
    };
  }
  if (rotorCount !== 4 && rotorCount !== 6) {
    return {
      state: 'locked',
      reason: 'Select a VEGA Quad (4) or Hexa (6) configuration first.',
    };
  }
  return undefined;
}

export function isMultispectralCameraId(id: string | undefined): boolean {
  return id === MULTISPECTRAL_CAMERA_ID;
}
