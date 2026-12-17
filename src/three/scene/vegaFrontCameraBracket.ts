import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/**
 * Conceptual fixed chassis bracket for the VEGA integrated front RGB camera.
 *
 * The bracket lives under VegaFrontCameraMount on the shared chassis, so it
 * stays stationary while the white shell opens and while VegaFrontCamera tilts
 * its head around the side trunnion pivot. Coordinates are mount-local in
 * VEGA frame space (metres, Three.js Y-up, camera forward +Z).
 */
export function createVegaFrontCameraBracket(): THREE.Group {
  const bracket = new THREE.Group();
  bracket.name = 'VegaFrontCameraBracket';
  bracket.userData.vegaFrontCameraBracket = true;
  bracket.userData.role = 'fixed-chassis-camera-mount-bracket';

  const graphite = new THREE.MeshStandardMaterial({
    color: 0x1d2527,
    roughness: 0.46,
    metalness: 0.34,
  });
  const carbon = new THREE.MeshStandardMaterial({
    color: 0x0d1213,
    roughness: 0.56,
    metalness: 0.16,
  });
  const metal = new THREE.MeshStandardMaterial({
    color: 0x8d9893,
    roughness: 0.3,
    metalness: 0.82,
  });
  const metalLight = new THREE.MeshStandardMaterial({
    color: 0xb9c3bf,
    roughness: 0.24,
    metalness: 0.86,
  });

  const addMesh = (
    name: string,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    position: readonly [number, number, number],
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.position.set(...position);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    bracket.add(mesh);
    return mesh;
  };

  const addBox = (
    name: string,
    size: readonly [number, number, number],
    radius: number,
    position: readonly [number, number, number],
    material: THREE.Material,
  ): THREE.Mesh => {
    const geometry = radius > 0
      ? new RoundedBoxGeometry(size[0], size[1], size[2], 2, radius)
      : new THREE.BoxGeometry(size[0], size[1], size[2]);
    return addMesh(name, geometry, material, position);
  };

  const addCylinder = (
    name: string,
    radius: number,
    depth: number,
    position: readonly [number, number, number],
    material: THREE.Material,
    radialSegments = 20,
  ): THREE.Mesh => {
    const geometry = new THREE.CylinderGeometry(radius, radius, depth, radialSegments);
    // Default cylinder axis is Y; rotate to the camera pitch/X axis.
    geometry.rotateZ(Math.PI / 2);
    return addMesh(name, geometry, material, position);
  };

  // Rear chassis flange surrounding the camera rear cradle.
  addBox(
    'VegaFrontCameraBracket_BasePlate',
    [0.170, 0.064, 0.014],
    0.005,
    [0, -0.002, -0.039],
    graphite,
  );
  addBox(
    'VegaFrontCameraBracket_RearGasket',
    [0.142, 0.050, 0.004],
    0.002,
    [0, -0.002, -0.0315],
    carbon,
  );
  // Lower support cradle under the camera housing.
  addBox(
    'VegaFrontCameraBracket_LowerCradle',
    [0.114, 0.008, 0.038],
    0.003,
    [0, -0.030, -0.014],
    graphite,
  );
  // Two forward yoke arms carry the side trunnion pivot pins.
  for (const side of [-1, 1] as const) {
    const label = side < 0 ? 'L' : 'R';
    addBox(
      `VegaFrontCameraBracket_Yoke_${label}`,
      [0.009, 0.044, 0.034],
      0.003,
      [side * 0.075, 0.001, -0.015],
      graphite,
    );
    addBox(
      `VegaFrontCameraBracket_YokePad_${label}`,
      [0.003, 0.032, 0.022],
      0.001,
      [side * 0.0705, 0.001, -0.012],
      carbon,
    );
    addCylinder(
      `VegaFrontCameraBracket_PivotPin_${label}`,
      0.0048,
      0.016,
      [side * 0.0735, 0.004, -0.010],
      metalLight,
    );
    addCylinder(
      `VegaFrontCameraBracket_PivotCap_${label}`,
      0.0062,
      0.0032,
      [side * 0.0815, 0.004, -0.010],
      metal,
      24,
    );
    // Small bracket fasteners on the outer yoke faces.
    addCylinder(
      `VegaFrontCameraBracket_Fastener_${label}_Upper`,
      0.0021,
      0.0024,
      [side * 0.0802, 0.016, -0.023],
      metalLight,
      12,
    );
    addCylinder(
      `VegaFrontCameraBracket_Fastener_${label}_Lower`,
      0.0021,
      0.0024,
      [side * 0.0802, -0.014, -0.023],
      metalLight,
      12,
    );
  }
  // Chassis flange fasteners top/bottom of the base plate.
  for (const [index, [x, y]] of [
    [-0.060, 0.026],
    [0.060, 0.026],
    [-0.060, -0.030],
    [0.060, -0.030],
  ].entries()) {
    addCylinder(
      `VegaFrontCameraBracket_BaseBolt_${String(index + 1).padStart(2, '0')}`,
      0.0024,
      0.0030,
      [x, y, -0.0318],
      metalLight,
      12,
    );
  }

  return bracket;
}
