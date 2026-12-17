import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/**
 * Persistent VEGA chassis hardware below the white shell: side avionics bay
 * covers and subtle lower chassis reinforcement braces. All flight-control,
 * GNSS and receiver electronics now live inside the removable upper shell and
 * are represented by the separate modular internal electronics controller;
 * the white top deck stays completely clean across neutral/quad/hexa states.
 */
export function createVegaAvionicsDetails(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'VegaAvionicsGroup';

  const material = (
    name: string,
    color: number,
    roughness: number,
    metalness: number,
    emissive?: number,
    emissiveIntensity = 0,
  ): THREE.MeshStandardMaterial => {
    const created = new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      emissive: emissive ?? 0x000000,
      emissiveIntensity,
    });
    created.name = name;
    return created;
  };

  const graphite = material('Vega_Graphite', 0x1b2424, 0.48, 0.18);
  const carbon = material('Vega_Carbon', 0x0d1112, 0.55, 0.05);
  const metal = material('Vega_Metal', 0x68706c, 0.34, 0.72);
  const metalLight = material('Vega_Metal_Light', 0xb6bcb8, 0.30, 0.80);
  const green = material('Vega_Green', 0x246b3b, 0.42, 0.05, 0x123d22, 0.55);

  const add = (
    name: string,
    geometry: THREE.BufferGeometry,
    mat: THREE.Material,
    position: [number, number, number],
    rotation?: [number, number, number],
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.name = `VegaAvionics_${name}`;
    mesh.position.set(...position);
    if (rotation) mesh.rotation.set(...rotation);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  // Side avionics bay access panels with fasteners and a subtle status strip.
  for (const [label, side] of [['L', -1], ['R', 1]] as const) {
    add(
      `AvionicsBay_${label}`,
      new RoundedBoxGeometry(0.012, 0.040, 0.132, 2, 0.005),
      graphite,
      [side * 0.205, 0.420, 0],
    );
    add(
      `AvionicsBaySeam_${label}`,
      new RoundedBoxGeometry(0.003, 0.030, 0.112, 2, 0.001),
      carbon,
      [side * 0.212, 0.420, 0],
    );
    add(
      `AvionicsBayStatus_${label}`,
      new RoundedBoxGeometry(0.003, 0.006, 0.036, 2, 0.0015),
      green,
      [side * 0.213, 0.430, 0.026],
    );
    for (const z of [-0.046, 0.046]) {
      add(
        `AvionicsBayScrew_${label}_${z < 0 ? 'Rear' : 'Front'}`,
        new THREE.CylinderGeometry(0.0028, 0.0028, 0.004, 10),
        metalLight,
        [side * 0.213, 0.414, z],
        [0, 0, Math.PI / 2],
      );
    }
  }

  // Subtle carbon chassis reinforcement rails embedded into the curved
  // front/rear lower chassis faces (centered on the face, short enough that
  // the whole rail seats into the chassis across its width).
  for (const [label, sign] of [['Front', -1], ['Rear', 1]] as const) {
    add(
      `StructuralBrace_${label}`,
      new RoundedBoxGeometry(0.12, 0.018, 0.012, 2, 0.003),
      carbon,
      [0, 0.406, sign * 0.255],
    );
    add(
      `StructuralBraceSeam_${label}`,
      new RoundedBoxGeometry(0.10, 0.004, 0.003, 2, 0.001),
      graphite,
      [0, 0.406, sign * 0.262],
    );
    for (const x of [-0.043, 0.043]) {
      add(
        `StructuralBraceBolt_${label}_${x < 0 ? 'L' : 'R'}`,
        new THREE.CylinderGeometry(0.0035, 0.0035, 0.004, 8),
        metal,
        [x, 0.406, sign * 0.2635],
        [Math.PI / 2, 0, 0],
      );
    }
  }

  return group;
}
