/**
 * Optional compact 2-axis gimbal assets for the Aster 450.
 *
 * The combined GLB contains:
 *   SmallQuad_Gimbal
 *     SmallQuad_GimbalMount
 *     SmallQuad_GimbalYaw
 *       SmallQuad_GimbalCamera
 *
 * The camera is a child of the gimbal cradle, so it can be hidden until its
 * seating stage while the gimbal itself is still being installed.
 */
export const GIMBAL_CATALOG_ID = 'electronics-gimbal';
export const GIMBAL_MODEL_PATH = '/models/electronics/gimbal/small_gimbal_camera.glb';
export const GIMBAL_ONLY_MODEL_PATH = '/models/electronics/gimbal/small_gimbal.glb';
export const GIMBAL_MOTION_PATH = '/models/animations/aster-450/aster450_gimbal_assembly.glb';
export const GIMBAL_CAMERA_MOTION_PATH = '/models/animations/aster-450/aster450_gimbal_camera_assembly.glb';
