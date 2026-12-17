/**
 * Optional RGB camera asset and motion paths for the Aster 450.
 *
 * The camera is deliberately a standalone component: it mounts below
 * SmallQuad_CameraMount so a future gimbal can replace the direct fit without
 * baking the camera into the frame.
 */
export const CAMERA_CATALOG_ID = 'electronics-camera';
export const CAMERA_MODEL_PATH = '/models/electronics/camera/small_rgb_camera.glb';
export const CAMERA_MOTION_PATH = '/models/animations/aster-450/aster450_camera_assembly.glb';

/**
 * Conceptual VEGA integrated front-nose RGB camera. It reuses the existing
 * camera catalog record (no new mass/power specifications) but is a distinct
 * VEGA-specific asset mounted on the shared chassis, not the Aster payload.
 */
export const VEGA_RGB_CAMERA_MODEL_PATH = '/models/electronics/vega/vega_rgb_camera.glb';
export const VEGA_RGB_CAMERA_ROOT = 'VegaRGB_Camera';
export const VEGA_RGB_CAMERA_LENS_ANCHOR = 'VegaRGB_Camera_LensAnchor';
export const VEGA_RGB_CAMERA_RUNTIME_NAME = 'VegaFrontCamera';
