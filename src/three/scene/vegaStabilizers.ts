import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Arm-end stabilization legs inspired by the reference concept: a vertical
 * telescoping strut under each propulsion pod with a diagonal brace back to
 * the arm and a bright green foot pad. The struts are deliberately shorter
 * than the U-shaped landing skids: the skids (y = 0.01) carry the airframe
 * while the green stabilizer feet stop at y = 0.105. The legs live inside each
 * rotor wrapper, so Quad gets four and Hexa gets six, and they travel with the
 * arms during modular layout transitions.
 *
 * Local coordinates of each stabilizer group:
 *   +X = radially outward from the airframe centre, origin at the arm-end pod
 *   Y  = VEGA rig height
 *   Z  = tangential
 */

const LEG_X = -0.040;
const BRACE_ARM_X = -0.250;
const ARM_CENTER_Y = 0.436;
/** Green stabilizer feet stay clearly above the skid landing plane (y = 0.01). */
const FOOT_BOTTOM_Y = 0.105;

interface Bucket {
  material: THREE.MeshStandardMaterial;
  geometries: THREE.BufferGeometry[];
}

let prototypeCache: THREE.Group | undefined;

function makeMaterial(
  name: string,
  color: number,
  roughness: number,
  metalness: number,
  emissive?: number,
  emissiveIntensity = 0,
): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    emissive: emissive ?? 0x000000,
    emissiveIntensity,
  });
  material.name = name;
  return material;
}

function latheGeometry(
  profile: readonly (readonly [number, number])[],
  segments = 28,
): THREE.LatheGeometry {
  return new THREE.LatheGeometry(
    profile.map(([radius, y]) => new THREE.Vector2(radius, y)),
    segments,
  );
}

function createPrototype(): THREE.Group {
  const materials = {
    graphite: makeMaterial('Vega_Graphite', 0x1b2424, 0.48, 0.18),
    carbon: makeMaterial('Vega_Carbon', 0x0d1112, 0.55, 0.05),
    metal: makeMaterial('Vega_Metal', 0x68706c, 0.34, 0.72),
    metalLight: makeMaterial('Vega_Metal_Light', 0xb6bcb8, 0.30, 0.80),
    foot: makeMaterial('Vega_StabilizerFoot', 0x53c987, 0.42, 0.05, 0x1a5c38, 0.45),
  };

  const buckets: Record<keyof typeof materials, Bucket> = {
    graphite: { material: materials.graphite, geometries: [] },
    carbon: { material: materials.carbon, geometries: [] },
    metal: { material: materials.metal, geometries: [] },
    metalLight: { material: materials.metalLight, geometries: [] },
    foot: { material: materials.foot, geometries: [] },
  };

  const addGeometry = (
    key: keyof typeof materials,
    source: THREE.BufferGeometry,
    position: readonly [number, number, number],
    rotation?: readonly [number, number, number],
  ): void => {
    const geometry = source.index ? source.toNonIndexed() : source.clone();
    source.dispose();
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(...position),
      new THREE.Quaternion().setFromEuler(
        new THREE.Euler(...(rotation ?? [0, 0, 0])),
      ),
      new THREE.Vector3(1, 1, 1),
    );
    geometry.applyMatrix4(matrix);
    buckets[key].geometries.push(geometry);
  };

  const addBolt = (
    key: keyof typeof materials,
    radius: number,
    from: THREE.Vector3,
    to: THREE.Vector3,
    segments = 14,
  ): void => {
    const direction = new THREE.Vector3().subVectors(to, from);
    const length = direction.length();
    const geometry = new THREE.CylinderGeometry(radius, radius, length, segments);
    const quaternion = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      direction.clone().normalize(),
    );
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3().addVectors(from, to).multiplyScalar(0.5),
      quaternion,
      new THREE.Vector3(1, 1, 1),
    );
    const nonIndexed = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    geometry.dispose();
    nonIndexed.applyMatrix4(matrix);
    buckets[key].geometries.push(nonIndexed);
  };

  const vec = (x: number, y: number, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);

  // Shorter green stabilizer leg: the bulbous foot hangs above the skid plane.
  addGeometry(
    'foot',
    latheGeometry([
      [0, FOOT_BOTTOM_Y], [0.012, FOOT_BOTTOM_Y], [0.018, FOOT_BOTTOM_Y + 0.004],
      [0.024, FOOT_BOTTOM_Y + 0.016], [0.027, FOOT_BOTTOM_Y + 0.032],
      [0.026, FOOT_BOTTOM_Y + 0.046], [0.022, FOOT_BOTTOM_Y + 0.058],
      [0.017, FOOT_BOTTOM_Y + 0.068], [0.016, FOOT_BOTTOM_Y + 0.080],
      [0, FOOT_BOTTOM_Y + 0.080],
    ], 32),
    [LEG_X, 0, 0],
  );

  // Knurled collar/ring just above the foot pad.
  addGeometry(
    'carbon',
    latheGeometry([
      [0, 0.177], [0.020, 0.177], [0.025, 0.180], [0.026, 0.185],
      [0.026, 0.196], [0.024, 0.201], [0.019, 0.203], [0, 0.203],
    ], 28),
    [LEG_X, 0, 0],
  );
  const toothCount = 12;
  for (let index = 0; index < toothCount; index += 1) {
    const angle = (index / toothCount) * Math.PI * 2;
    addGeometry(
      'graphite',
      new RoundedBoxGeometry(0.012, 0.012, 0.0115, 2, 0.0035),
      [LEG_X + Math.cos(angle) * 0.026, 0.190, Math.sin(angle) * 0.026],
      [0, -angle, 0],
    );
  }

  // Lower telescoping leg section and stepped collar.
  addGeometry(
    'graphite',
    latheGeometry([
      [0, 0.195], [0.012, 0.195], [0.0145, 0.199], [0.0145, 0.238],
      [0.016, 0.242], [0.016, 0.258], [0, 0.258],
    ], 24),
    [LEG_X, 0, 0],
  );
  addGeometry(
    'graphite',
    latheGeometry([
      [0, 0.219], [0.018, 0.219], [0.0205, 0.223],
      [0.0205, 0.232], [0.018, 0.236], [0, 0.236],
    ], 24),
    [LEG_X, 0, 0],
  );

  // Mid brace joint/coupler.
  addGeometry(
    'graphite',
    latheGeometry([
      [0, 0.244], [0.018, 0.244], [0.022, 0.248], [0.0235, 0.254],
      [0.0235, 0.272], [0.022, 0.278], [0.018, 0.282], [0, 0.282],
    ], 28),
    [LEG_X, 0, 0],
  );

  // Upper leg tube and metal sleeve below the pod socket.
  addGeometry(
    'graphite',
    latheGeometry([
      [0, 0.276], [0.0165, 0.276], [0.0185, 0.282], [0.0185, 0.366],
      [0.017, 0.374], [0, 0.374],
    ], 24),
    [LEG_X, 0, 0],
  );
  addGeometry(
    'metal',
    latheGeometry([
      [0, 0.366], [0.0205, 0.366], [0.023, 0.370],
      [0.023, 0.381], [0.021, 0.386], [0, 0.386],
    ], 28),
    [LEG_X, 0, 0],
  );

  // Socket block under the arm-end propulsion pod.
  addGeometry(
    'graphite',
    new RoundedBoxGeometry(0.062, 0.036, 0.054, 3, 0.010),
    [LEG_X, 0.397, 0],
  );
  addGeometry(
    'metal',
    new RoundedBoxGeometry(0.050, 0.005, 0.044, 2, 0.002),
    [LEG_X, 0.386, 0],
  );

  // Brace clamp around the arm tube (arm radius at this station is ~20.5 mm).
  addGeometry(
    'graphite',
    new THREE.CylinderGeometry(0.0255, 0.0255, 0.034, 24),
    [BRACE_ARM_X, ARM_CENTER_Y, 0],
    [0, 0, Math.PI / 2],
  );
  for (const offset of [-0.014, 0.014]) {
    addGeometry(
      'metal',
      new THREE.TorusGeometry(0.0255, 0.0024, 8, 24),
      [BRACE_ARM_X + offset, ARM_CENTER_Y, 0],
      [0, Math.PI / 2, 0],
    );
  }
  addGeometry(
    'metalLight',
    new THREE.CylinderGeometry(0.0042, 0.0042, 0.006, 12),
    [BRACE_ARM_X, ARM_CENTER_Y + 0.0275, 0],
  );

  // Diagonal stabilizer brace from the arm clamp down to the mid leg collar.
  const braceTop = vec(BRACE_ARM_X, 0.404, 0);
  const braceBottom = vec(LEG_X, 0.263, 0);
  addBolt('graphite', 0.0074, braceTop, braceBottom, 14);
  addGeometry(
    'metal',
    new THREE.SphereGeometry(0.0115, 16, 12),
    [braceTop.x, braceTop.y, braceTop.z],
  );
  addGeometry(
    'graphite',
    new THREE.SphereGeometry(0.0115, 16, 12),
    [braceBottom.x, braceBottom.y, braceBottom.z],
  );
  addGeometry(
    'metal',
    new THREE.CapsuleGeometry(0.0090, 0.036, 4, 14),
    [LEG_X, 0.263, 0],
    [Math.PI / 2, 0, 0],
  );

  // Small brace rod collars near both ends.
  const braceDirection = new THREE.Vector3().subVectors(braceBottom, braceTop);
  for (const t of [0.16, 0.84]) {
    const point = braceTop.clone().addScaledVector(braceDirection, t);
    const collar = new THREE.CylinderGeometry(0.0105, 0.0105, 0.022, 14);
    const quaternion = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      braceDirection.clone().normalize(),
    );
    const geometry = collar.index ? collar.toNonIndexed() : collar.clone();
    collar.dispose();
    geometry.applyMatrix4(new THREE.Matrix4().compose(
      point,
      quaternion,
      new THREE.Vector3(1, 1, 1),
    ));
    buckets.metal.geometries.push(geometry);
  }

  const group = new THREE.Group();
  group.name = 'StabilizerProto';
  for (const [key, bucket] of Object.entries(buckets) as Array<
    [keyof typeof materials, Bucket]
  >) {
    if (bucket.geometries.length === 0) continue;
    const merged = mergeGeometries(bucket.geometries, false);
    for (const geometry of bucket.geometries) geometry.dispose();
    if (!merged) throw new Error(`VEGA stabilizer geometry merge failed for ${key}.`);
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, bucket.material);
    const label = key.charAt(0).toUpperCase() + key.slice(1);
    mesh.name = `StabilizerProto_${label}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

function getPrototype(): THREE.Group {
  if (!prototypeCache) prototypeCache = createPrototype();
  return prototypeCache;
}

/**
 * Clone the shared stabilizer leg prototype for one active arm wrapper.
 * Every descendant receives a unique name (the scene tests require globally
 * unique persistent node names), while geometry and materials remain shared.
 */
/**
 * Show/hide the additional under-pod stabilization stands without touching the
 * approved main U-shaped landing skids. Used by the motor controller so that
 * conceptual coaxial motor modules replace the stands visually and standard
 * motors restore them.
 */
export function setVegaStabilizersVisible(
  root: THREE.Object3D | undefined,
  visible: boolean,
): void {
  if (!root) return;
  root.traverse((part) => {
    if (/^VegaStabilizer_(?:Quad|Hexa)_\d{2}$/.test(part.name)) part.visible = visible;
  });
}

export function createVegaStabilizerArm(
  layout: 'quad' | 'hexa',
  index: number,
  mountPosition: THREE.Vector3Like,
  radial: THREE.Vector3,
): THREE.Group {
  const label = layout === 'quad' ? 'Quad' : 'Hexa';
  const suffix = String(index).padStart(2, '0');
  const group = getPrototype().clone(true);
  group.name = `VegaStabilizer_${label}_${suffix}`;
  group.position.set(mountPosition.x, 0, mountPosition.z);
  group.rotation.y = Math.atan2(-radial.z, radial.x);
  group.traverse((part) => {
    if (part === group) return;
    const role = part.name.replace(/^StabilizerProto_/, '') || 'Part';
    part.name = `VegaStabilizer_${label}_${suffix}_${role}`;
  });
  return group;
}
