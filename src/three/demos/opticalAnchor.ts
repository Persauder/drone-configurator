import * as THREE from 'three';

export type CameraPreviewMode = 'thermal' | 'rgb' | 'gimbal' | 'multispectral';

const GIMBAL_LENS = 'SmallGimbalCamera_LensGlass';
const CAMERA_LENS = 'SmallCamera_LensGlass';
const VEGA_CAMERA_LENS = 'VegaRGB_Camera_LensAnchor';

function lensOf(root: THREE.Object3D | undefined, name: string): THREE.Object3D | undefined {
  return root?.getObjectByName(name);
}

/**
 * Resolve the actual optical node used by the requested demo.
 *
 * The camera/gimbal models point their lens along local +Z. The preview
 * controller rotates its PerspectiveCamera by 180 degrees around Y because a
 * Three.js camera looks along -Z.
 */
export function resolveOpticalAnchor(
  frame: THREE.Object3D,
  mountedCamera: THREE.Object3D | undefined,
  mountedGimbalCamera: THREE.Object3D | undefined,
  mode: CameraPreviewMode,
): THREE.Object3D | undefined {
  const gimbalLens = lensOf(mountedGimbalCamera, GIMBAL_LENS) ?? mountedGimbalCamera;
  const asterCameraLens = lensOf(mountedCamera, CAMERA_LENS);
  const vegaCameraLens = lensOf(mountedCamera, VEGA_CAMERA_LENS)
    ?? lensOf(frame, VEGA_CAMERA_LENS);
  const frameMount = frame.getObjectByName('SmallQuad_CameraMount');
  if (mode === 'gimbal') {
    return gimbalLens ?? asterCameraLens ?? vegaCameraLens ?? mountedCamera ?? frameMount;
  }
  if (mode === 'rgb' || mode === 'multispectral') {
    return asterCameraLens ?? vegaCameraLens ?? mountedCamera ?? gimbalLens ?? frameMount;
  }
  return gimbalLens ?? asterCameraLens ?? vegaCameraLens ?? mountedCamera ?? frameMount;
}

export function previewModeForDemo(type: string): CameraPreviewMode | undefined {
  if (type === 'gimbal') return 'gimbal';
  if (type === 'thermal') return 'thermal';
  if (type === 'camera') return 'rgb';
  return undefined;
}
