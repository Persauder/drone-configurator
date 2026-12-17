import * as THREE from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/** Fit the camera to the current model bounds without changing the model. */
export function frameCameraToBounds(
  camera: THREE.PerspectiveCamera,
  controls: OrbitControls,
  modelBounds: THREE.Box3,
  resetView: boolean,
): void {
  const center = modelBounds.getCenter(new THREE.Vector3());
  const radius = modelBounds.getBoundingSphere(new THREE.Sphere()).radius;
  const verticalFov = THREE.MathUtils.degToRad(camera.fov);
  const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * camera.aspect);
  const fitDistance = radius / Math.sin(Math.min(verticalFov, horizontalFov) / 2) * 1.2;
  const distance = resetView ? fitDistance : Math.max(fitDistance, camera.position.distanceTo(controls.target));
  const direction = resetView
    ? new THREE.Vector3(4.5, 3.4, 5.5).normalize()
    : camera.position.clone().sub(controls.target).normalize();

  controls.target.copy(center);
  controls.minDistance = radius * 1.2;
  controls.maxDistance = Math.max(14, distance * 3);
  camera.near = Math.max(0.001, radius / 100);
  camera.far = Math.max(100, controls.maxDistance + radius * 2);
  camera.position.copy(center).addScaledVector(direction, distance);
  camera.updateProjectionMatrix();
  controls.update();
}
