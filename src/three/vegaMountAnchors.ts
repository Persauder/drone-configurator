import * as THREE from 'three';

/**
 * Runtime logical anchor names created by the VEGA frame controller.
 * Standard-motor frame GLBs expose their mounting plate geometry beneath the
 * same node that acts as the logical attachment anchor for installed motors.
 */
export const VEGA_MOTOR_MOUNT_ANCHOR_PATTERN = /^VegaMotorMount_(?:Quad|Hexa)_\d{2}$/;

function markPlateVisuals(anchor: THREE.Object3D): void {
  for (const child of anchor.children) {
    if ((child as THREE.Mesh).isMesh) {
      child.userData.vegaStandardMountPlate = true;
    }
  }
}

/**
 * Convert a direct Mesh mounting node into a logical anchor Group with the
 * mounting mesh as a child visual. This keeps attachment transforms intact
 * while allowing the plate visual to be hidden without hiding installed
 * motor/propeller children.
 */
function convertMeshMountToAnchor(mesh: THREE.Mesh, anchorName: string): THREE.Group {
  const parent = mesh.parent;
  const index = parent ? parent.children.indexOf(mesh) : -1;
  const anchor = new THREE.Group();
  anchor.name = anchorName;
  anchor.position.copy(mesh.position);
  anchor.quaternion.copy(mesh.quaternion);
  anchor.scale.copy(mesh.scale);
  anchor.visible = mesh.visible;
  anchor.userData = { ...mesh.userData, vegaMotorMountAnchor: true };

  if (parent) parent.remove(mesh);
  // Preserve any existing children on the logical anchor rather than on the
  // visual plate mesh; their local transforms remain unchanged because the
  // anchor copies the original mesh world transform.
  for (const child of [...mesh.children]) {
    mesh.remove(child);
    anchor.add(child);
  }
  mesh.name = `${anchorName}_Plate`;
  mesh.position.set(0, 0, 0);
  mesh.quaternion.identity();
  mesh.scale.set(1, 1, 1);
  mesh.userData = { ...mesh.userData, vegaStandardMountPlate: true };
  anchor.add(mesh);

  if (parent) {
    parent.add(anchor);
    const currentIndex = parent.children.indexOf(anchor);
    if (currentIndex >= 0 && index >= 0 && currentIndex !== index) {
      parent.children.splice(currentIndex, 1);
      parent.children.splice(index, 0, anchor);
    }
  }
  return anchor;
}

/**
 * Normalize one already-named runtime mount clone into a logical anchor.
 * Supports both direct mesh mount nodes (single-primitive GLBs) and grouped
 * multi-primitive mounts whose visual plate meshes are child objects.
 */
export function prepareVegaMotorMountAnchor(
  mount: THREE.Object3D,
  anchorName: string,
): THREE.Object3D {
  if ((mount as THREE.Mesh).isMesh) {
    return convertMeshMountToAnchor(mount as THREE.Mesh, anchorName);
  }
  mount.name = anchorName;
  mount.userData = { ...mount.userData, vegaMotorMountAnchor: true };
  markPlateVisuals(mount);
  return mount;
}

/**
 * Ensure every mount anchor in a runtime frame exposes its plate meshes as
 * direct child Mesh visuals instead of being a Mesh anchor itself.
 */
export function normalizeVegaMotorMountAnchors(root: THREE.Object3D | undefined): void {
  if (!root) return;
  const meshMounts: THREE.Mesh[] = [];
  root.traverse((part) => {
    if ((part as THREE.Mesh).isMesh
      && VEGA_MOTOR_MOUNT_ANCHOR_PATTERN.test(part.name)) {
      meshMounts.push(part as THREE.Mesh);
    }
  });
  for (const mesh of meshMounts) {
    convertMeshMountToAnchor(mesh, mesh.name);
  }
  root.traverse((part) => {
    if (!VEGA_MOTOR_MOUNT_ANCHOR_PATTERN.test(part.name)) return;
    if ((part as THREE.Mesh).isMesh) return;
    markPlateVisuals(part);
  });
}

/**
 * Toggle only the frame-owned standard mounting plate visuals. The logical
 * anchor (and its installed motor/propeller children) always stays visible.
 */
export function setVegaStandardMountPlatesVisible(
  frame: THREE.Object3D | undefined,
  visible: boolean,
): void {
  if (!frame) return;
  normalizeVegaMotorMountAnchors(frame);
  frame.traverse((part) => {
    if (!VEGA_MOTOR_MOUNT_ANCHOR_PATTERN.test(part.name)) return;
    if ((part as THREE.Mesh).isMesh) return;
    for (const child of part.children) {
      if (!(child as THREE.Mesh).isMesh) continue;
      child.visible = visible;
    }
  });
}
