import * as THREE from 'three';

export type ThermalRegion =
  | 'body' | 'clothing' | 'hair' | 'shoes' | 'eyes' | 'teeth'
  | 'brow' | 'lining' | 'other';

const clamp01 = (value: number): number => THREE.MathUtils.clamp(value, 0, 1);

export function thermalRegionForMesh(
  objectName: string,
  materialNames: readonly string[] = [],
): ThermalRegion {
  const name = `${objectName} ${materialNames.join(' ')}`.toLowerCase();
  if (name.includes('eyebrow') || name.includes('eyelash')) return 'brow';
  if (objectName.toLowerCase() === 'low-poly' || name.includes('eyeball')) return 'eyes';
  if (name.includes('teeth')) return 'teeth';
  if (name.includes('hairline') || name.includes('short01') || name.includes('hair')) return 'hair';
  if (name.includes('shoe')) return 'shoes';
  if (name.includes('ankle lining')) return 'lining';
  if (name.includes('casualsuit') || name.includes('cloth') || name.includes('shirt')
    || name.includes('pant') || name.includes('trouser')) return 'clothing';
  if (name.includes('anatomical body') || name.includes('skin') || name.includes('body')) return 'body';
  return 'other';
}

/**
 * Smooth illustrative heat value for a single human vertex.
 *
 * Coordinates are in the character's local bind pose (Y up, roughly 0..1.8 m).
 * The values are deliberately not temperatures: they are an artistic field
 * designed to read as warm skin, cooler clothing/hair and cool footwear under
 * an Ironbow palette.
 */
export function thermalHeatForVertex(
  region: ThermalRegion,
  position: THREE.Vector3,
): number {
  const x = position.x;
  const y = position.y;
  const z = position.z;
  const ax = Math.abs(x);
  const head = THREE.MathUtils.smoothstep(y, 1.36, 1.63);
  const hand = Math.exp(
    -Math.pow((ax - 0.255) / 0.075, 2)
    - Math.pow((y - 0.94) / 0.115, 2),
  );
  const collar = Math.exp(-Math.pow((y - 1.42) / 0.105, 2));
  const cuff = Math.exp(
    -Math.pow((ax - 0.255) / 0.08, 2)
    - Math.pow((y - 0.96) / 0.14, 2),
  );
  let heat: number;
  switch (region) {
    case 'body': {
      heat = 0.70 + 0.10 * head + 0.08 * hand + 0.02 * THREE.MathUtils.smoothstep(y, 0.25, 1.55);
      if (head > 0.01) {
        const facing = THREE.MathUtils.smoothstep(z, 0.01, 0.075);
        const nose = Math.exp(-Math.pow(x / 0.035, 2) - Math.pow((y - 1.575) / 0.045, 2));
        const eyeSocket = Math.exp(
          -Math.pow((Math.abs(x) - 0.034) / 0.028, 2)
          - Math.pow((y - 1.625) / 0.034, 2),
        );
        const ear = Math.exp(
          -Math.pow((Math.abs(x) - 0.095) / 0.028, 2)
          - Math.pow((y - 1.575) / 0.052, 2),
        );
        const forehead = THREE.MathUtils.smoothstep(y, 1.66, 1.75);
        heat += (0.035 * nose - 0.045 * eyeSocket - 0.025 * ear - 0.018 * forehead) * facing;
      }
      break;
    }
    case 'clothing':
      heat = 0.33
        + 0.07 * THREE.MathUtils.smoothstep(y, 0.25, 1.42)
        + 0.21 * collar
        + 0.13 * cuff
        - 0.05 * (1 - THREE.MathUtils.smoothstep(y, 0.3, 0.95));
      break;
    case 'hair':
      heat = 0.235 + 0.045 * THREE.MathUtils.smoothstep(y, 1.25, 1.8);
      break;
    case 'shoes':
      heat = 0.14 + 0.025 * (1 - THREE.MathUtils.smoothstep(y, 0.02, 0.18));
      break;
    case 'eyes':
      heat = 0.94;
      break;
    case 'teeth':
      heat = 0.86;
      break;
    case 'brow':
      heat = 0.215;
      break;
    case 'lining':
      heat = 0.18;
      break;
    default:
      heat = 0.27;
      break;
  }
  // Low-frequency variation avoids a completely flat surface without turning
  // the demonstration into noisy synthetic sensor data.
  heat += 0.011 * Math.sin(x * 29.7 + z * 17.3) * Math.cos(y * 23.1);
  heat += 0.006 * Math.sin(y * 61.7 + x * 13.1);
  return clamp01(heat);
}

/** Add a per-vertex `thermalHeat` attribute to a character mesh. */
export function attachThermalField(root: THREE.Object3D): void {
  root.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    const geometry = part.geometry;
    if (!geometry.getAttribute('position')) return;
    if (geometry.getAttribute('thermalHeat')) {
      part.userData.thermalVertexHeat = true;
      return;
    }
    const materials = Array.isArray(part.material) ? part.material : [part.material];
    const region = thermalRegionForMesh(
      part.name,
      materials.map((material) => material?.name ?? ''),
    );
    const positions = geometry.getAttribute('position') as THREE.BufferAttribute;
    const values = new Float32Array(positions.count);
    const vertex = new THREE.Vector3();
    for (let index = 0; index < positions.count; index++) {
      vertex.fromBufferAttribute(positions, index);
      values[index] = thermalHeatForVertex(region, vertex);
    }
    geometry.setAttribute('thermalHeat', new THREE.BufferAttribute(values, 1));
    part.userData.thermalVertexHeat = true;
  });
}

/**
 * Fallback heat for objects that are not part of the human (environment,
 * airframe, props). Explicit `userData.thermalBase` wins.
 */
export function thermalBaseForObject(object: THREE.Object3D): number {
  if (typeof object.userData.thermalBase === 'number') {
    return clamp01(object.userData.thermalBase);
  }
  let label = object.name.toLowerCase();
  let parent = object.parent;
  for (let depth = 0; depth < 3 && parent; depth++) {
    label += ` ${parent.name.toLowerCase()}`;
    parent = parent.parent;
  }
  if (label.includes('ground') || label.includes('pad') || label.includes('concrete')
    || label.includes('floor')) return 0.075;
  if (label.includes('hedge') || label.includes('planter') || label.includes('foliage')) return 0.065;
  if (label.includes('wall') || label.includes('fence') || label.includes('curb')) return 0.11;
  if (label.includes('barrier') || label.includes('cone') || label.includes('sign')
    || label.includes('case') || label.includes('marking')) return 0.14;
  if (label.includes('battery') || label.includes('esc') || label.includes('flight controller')) return 0.34;
  if (label.includes('motor')) return 0.31;
  if (label.includes('propeller')) return 0.245;
  if (label.includes('smallquad') || label.includes('gimbal') || label.includes('camera')) return 0.235;
  return 0.15;
}

/** Ensure every visible mesh has a thermal attribute before the thermal pass. */
export function ensureThermalSceneAttributes(root: THREE.Object3D): void {
  root.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    const geometry = part.geometry;
    if (geometry.getAttribute('thermalHeat')) return;
    const positions = geometry.getAttribute('position');
    if (!positions) return;
    const heat = thermalBaseForObject(part);
    const values = new Float32Array(positions.count);
    values.fill(heat);
    geometry.setAttribute('thermalHeat', new THREE.BufferAttribute(values, 1));
  });
}
