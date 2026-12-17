import * as THREE from 'three';
import {
  VEGA_FIELD_BOUNDARY,
  VEGA_FIELD_CROP_ROW_TEXTURE,
  VEGA_FIELD_ENVIRONMENT_LAYOUT,
  VEGA_FIELD_NEIGHBOR_CROP_TEXTURE,
  VEGA_FIELD_NEIGHBOR_FIELDS,
  isPointInsideVegaField,
  type VegaFieldNeighborField,
} from './demos/vegaFieldDemoData';
import {
  VEGA_VEGETATION_URLS,
  firstVegetationMesh,
  loadVegaVegetationTemplate,
  loadVegaVegetationTexture,
} from './vegaVegetationAssets';

export interface VegaAgriculturalEnvironmentOptions {
  groundY?: number;
  renderer?: THREE.WebGLRenderer;
}

export interface VegaAgriculturalEnvironment {
  readonly root: THREE.Group;
  /** Selected-field high-resolution crop-row texture path. */
  readonly texturePath: string;
  readonly groundY: number;
  /** Resolves once cached CC0 vegetation assets and field textures are ready. */
  readonly ready: Promise<void>;
  /** Shared selected-field crop-row texture (reused by the multispectral overlay). */
  getFieldCropTexture(): THREE.Texture | undefined;
  applySceneAtmosphere(scene: THREE.Scene, grid?: THREE.GridHelper): () => void;
  dispose(): void;
}

type XZPoint = readonly [number, number];

interface RoadDefinition {
  readonly points: readonly XZPoint[];
  readonly width: number;
}

interface TreeTransform {
  readonly x: number;
  readonly z: number;
  readonly scale: number;
  readonly yaw: number;
}

interface GrassTransform {
  readonly x: number;
  readonly z: number;
  readonly scale: number;
  readonly yaw: number;
  readonly shade: number;
}

const TERRAIN_TEXTURE = '/models/demos/agriculture/textures/aerial_grass_rock_diff_2k.jpg';
const ROAD_TEXTURE = '/models/demos/agriculture/textures/dirt_aerial_02_diff_2k.jpg';
const TERRAIN_SIZE = 1900;
const TERRAIN_CENTER_Z = VEGA_FIELD_ENVIRONMENT_LAYOUT.centerZ;
const TERRAIN_TILE_WORLD = 32;
const NEIGHBOR_CROP_TILE_WORLD = 24;
const MEADOW_TILE_WORLD = 34;
const STUBBLE_TILE_WORLD = 26;

const FIELD_MIN_X = VEGA_FIELD_ENVIRONMENT_LAYOUT.fieldMinX;
const FIELD_MAX_X = VEGA_FIELD_ENVIRONMENT_LAYOUT.fieldMaxX;
const FIELD_MIN_Z = VEGA_FIELD_ENVIRONMENT_LAYOUT.fieldMinZ;
const FIELD_MAX_Z = VEGA_FIELD_ENVIRONMENT_LAYOUT.fieldMaxZ;
const FIELD_CENTER_X = (FIELD_MIN_X + FIELD_MAX_X) * 0.5;
const FIELD_CENTER_Z = (FIELD_MIN_Z + FIELD_MAX_Z) * 0.5;

const ROADS: readonly RoadDefinition[] = Object.freeze([
  // South / north farm roads along the square field.
  {
    width: 1.55,
    points: [[-460, 4.0], [-220, 4.15], [-80, 3.9], [0, 3.8], [80, 3.9], [220, 4.1], [460, 4.0]],
  },
  {
    width: 1.55,
    points: [[-460, 95.5], [-220, 95.3], [-80, 95.4], [12, 95.4], [80, 95.6], [220, 95.4], [460, 95.5]],
  },
  // West / east boundary tracks (widths unchanged from the previous demo).
  {
    width: 1.15,
    points: [[-45.2, -190], [-45.4, -40], [-45.2, 4], [-45.3, 90], [-45.0, 200], [-44.7, 330]],
  },
  {
    width: 1.15,
    points: [[46.2, -190], [46.0, -40], [46.2, 4], [46.4, 90], [46.1, 200], [46.4, 330]],
  },
  // Outer access roads between neighboring agricultural areas.
  {
    width: 1.15,
    points: [[-160, -210], [-159, -60], [-160, 50], [-158, 180], [-160, 340]],
  },
  {
    width: 1.15,
    points: [[158, -210], [159, -60], [157, 50], [159, 180], [160, 340]],
  },
  {
    width: 1.15,
    points: [[-420, -88], [-160, -86], [-40, -88], [80, -86], [400, -88]],
  },
  {
    width: 1.15,
    points: [[-420, 194], [-160, 192], [-40, 195], [80, 193], [400, 195]],
  },
]);

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function terrainHeightAt(x: number, z: number): number {
  const dx = x - FIELD_CENTER_X;
  const dz = z - TERRAIN_CENTER_Z;
  const distance = Math.hypot(dx, dz);
  const rise = THREE.MathUtils.smoothstep(distance, 410, 840);
  const broad = Math.sin(x * 0.0062 + 0.7) * Math.cos(z * 0.0054 - 0.4) * 13
    + Math.sin(x * 0.0115 - z * 0.0085 + 1.8) * 6.5
    + Math.cos(z * 0.0048 + 1.2) * 5.5;
  return Math.max(0, rise * (19 + broad));
}

function configureTexture(
  texture: THREE.Texture,
  wrap: THREE.Wrapping,
  anisotropy = 8,
): THREE.Texture {
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = wrap;
  texture.wrapT = wrap;
  texture.repeat.set(1, 1);
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = Math.max(texture.anisotropy, anisotropy);
  texture.needsUpdate = true;
  return texture;
}

function createFieldPlaneGeometry(
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  y: number,
  options: {
    tileWorld?: number;
    swapRows?: boolean;
    offsetU?: number;
    offsetV?: number;
    color?: THREE.Color;
  } = {},
): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    x0, y, z0,
    x1, y, z0,
    x1, y, z1,
    x0, y, z1,
  ], 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute([
    0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0,
  ], 3));
  let uv: number[];
  if (options.tileWorld) {
    const tile = options.tileWorld;
    const offsetU = options.offsetU ?? 0;
    const offsetV = options.offsetV ?? 0;
    if (options.swapRows) {
      uv = [
        (z0 + offsetU) / tile, (x0 + offsetV) / tile,
        (z0 + offsetU) / tile, (x1 + offsetV) / tile,
        (z1 + offsetU) / tile, (x1 + offsetV) / tile,
        (z1 + offsetU) / tile, (x0 + offsetV) / tile,
      ];
    } else {
      uv = [
        (x0 + offsetU) / tile, (z0 + offsetV) / tile,
        (x1 + offsetU) / tile, (z0 + offsetV) / tile,
        (x1 + offsetU) / tile, (z1 + offsetV) / tile,
        (x0 + offsetU) / tile, (z1 + offsetV) / tile,
      ];
    }
  } else {
    uv = [0, 0, 1, 0, 1, 1, 0, 1];
  }
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (options.color) {
    const colors: number[] = [];
    for (let index = 0; index < 4; index++) {
      colors.push(options.color.r, options.color.g, options.color.b);
    }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  }
  geometry.setIndex([0, 3, 1, 1, 3, 2]);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function createTerrainGeometry(): THREE.BufferGeometry {
  const segments = 160;
  const geometry = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, segments, segments);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(FIELD_CENTER_X, 0, TERRAIN_CENTER_Z);
  const positions = geometry.getAttribute('position') as THREE.BufferAttribute;
  const colors = new Float32Array(positions.count * 3);
  const uv = geometry.getAttribute('uv') as THREE.BufferAttribute;
  const color = new THREE.Color();
  for (let index = 0; index < positions.count; index++) {
    const x = positions.getX(index);
    const z = positions.getZ(index);
    positions.setY(index, terrainHeightAt(x, z));
    uv.setXY(index, (x - FIELD_CENTER_X) / TERRAIN_TILE_WORLD, (z - TERRAIN_CENTER_Z) / TERRAIN_TILE_WORLD);
    const variation = 0.5 + 0.5 * Math.sin(x * 0.016 + Math.cos(z * 0.013) * 1.4)
      * Math.cos(z * 0.012 - 0.6);
    const dry = THREE.MathUtils.clamp(
      0.5 + 0.5 * Math.sin(x * 0.007 + z * 0.008 + 0.8),
      0,
      1,
    );
    const patch = 0.5 + 0.5 * Math.sin(x * 0.036 + Math.cos(z * 0.029) * 1.7);
    color.setRGB(
      0.58 + variation * 0.2 + dry * 0.09 + patch * 0.03,
      0.72 + variation * 0.16 + dry * 0.04 + patch * 0.02,
      0.53 + variation * 0.17 + dry * 0.03,
    );
    colors[index * 3] = color.r;
    colors[index * 3 + 1] = color.g;
    colors[index * 3 + 2] = color.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  positions.needsUpdate = true;
  uv.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function createFlatRibbonGeometry(
  points: readonly XZPoint[],
  width: number,
  y: number,
  closed = false,
  uvWorldLength = 6,
): THREE.BufferGeometry {
  const path = closed ? [...points, points[0]] : [...points];
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const half = width / 2;
  let distance = 0;
  for (let index = 0; index < path.length; index++) {
    const current = path[index];
    const previous = index > 0
      ? path[index - 1]
      : (closed ? path[path.length - 2] : current);
    const next = index < path.length - 1
      ? path[index + 1]
      : (closed ? path[1] : current);
    if (index > 0) {
      distance += Math.hypot(current[0] - path[index - 1][0], current[1] - path[index - 1][1]);
    }
    let dx = next[0] - previous[0];
    let dz = next[1] - previous[1];
    const length = Math.hypot(dx, dz);
    if (length > 1e-8) {
      dx /= length;
      dz /= length;
    } else {
      dx = 0;
      dz = 1;
    }
    const nx = -dz * half;
    const nz = dx * half;
    positions.push(
      current[0] + nx, y, current[1] + nz,
      current[0] - nx, y, current[1] - nz,
    );
    uvs.push(0, distance / uvWorldLength, 1, distance / uvWorldLength);
    if (index < path.length - 1) {
      const base = index * 2;
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function distanceToSegment(px: number, pz: number, a: XZPoint, b: XZPoint): number {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const lengthSq = dx * dx + dz * dz;
  if (lengthSq < 1e-8) return Math.hypot(px - a[0], pz - a[1]);
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / lengthSq));
  return Math.hypot(px - (a[0] + dx * t), pz - (a[1] + dz * t));
}

function distanceToRoads(x: number, z: number): number {
  let minimum = Infinity;
  for (const road of ROADS) {
    const clearance = road.width * 0.5;
    for (let index = 1; index < road.points.length; index++) {
      const distance = distanceToSegment(x, z, road.points[index - 1], road.points[index]) - clearance;
      if (distance < minimum) minimum = distance;
    }
  }
  return minimum;
}

function isInsideNeighborField(x: number, z: number, margin = 0): boolean {
  return VEGA_FIELD_NEIGHBOR_FIELDS.some((field) => {
    const [x0, x1, z0, z1] = field.bounds;
    return x > x0 - margin && x < x1 + margin && z > z0 - margin && z < z1 + margin;
  });
}

function isInTrackingCorridor(x: number, z: number): boolean {
  // Keep the takeoff/observation/preview corridor and immediate camera path
  // free of tall trees so the RGB preview and establishing view stay clear.
  return Math.abs(x - FIELD_CENTER_X * 0) < 17 && z > -26 && z < 20;
}

function buildTreePositions(): TreeTransform[] {
  const random = seededRandom(9021);
  const transforms: TreeTransform[] = [];
  const addTree = (x: number, z: number, scaleBoost = 1): void => {
    if (isPointInsideVegaField(x, z)) return;
    if (isInsideNeighborField(x, z, 0.8)) return;
    if (isInTrackingCorridor(x, z)) return;
    if (distanceToRoads(x, z) < 0.75) return;
    transforms.push({
      x,
      z,
      scale: (0.82 + random() * 0.42) * scaleBoost,
      yaw: random() * Math.PI * 2,
    });
  };

  // Trees primarily around the selected square field boundaries, with the
  // south boundary kept open near the observation/preview corridor.
  const edgeSpacing = 5.8;
  const placeEdge = (
    ax: number, az: number, bx: number, bz: number,
    normalX: number, normalZ: number, offset: number, spacing: number,
    skip?: (x: number, z: number) => boolean,
  ): void => {
    const length = Math.hypot(bx - ax, bz - az);
    const count = Math.max(1, Math.floor(length / spacing));
    for (let index = 0; index < count; index++) {
      if (random() < 0.05) continue;
      const t = (index + 0.5 + (random() - 0.5) * 0.5) / count;
      let x = ax + (bx - ax) * t + normalX * (offset + random() * 0.7);
      let z = az + (bz - az) * t + normalZ * (offset + random() * 0.7);
      if (skip && skip(x, z)) continue;
      // Small along-edge jitter while staying outside the field.
      x += (bx - ax) / Math.max(1, length) * (random() - 0.5) * 2.0;
      z += (bz - az) / Math.max(1, length) * (random() - 0.5) * 2.0;
      addTree(x, z, 1.02);
    }
  };

  // Selected field perimeter (south edge has a wide open corridor).
  placeEdge(FIELD_MIN_X, FIELD_MIN_Z, FIELD_MAX_X, FIELD_MIN_Z, 0, -1, 0.9, edgeSpacing,
    (x) => Math.abs(x) < 18);
  placeEdge(FIELD_MIN_X, FIELD_MAX_Z, FIELD_MAX_X, FIELD_MAX_Z, 0, 1, 1.1, edgeSpacing);
  placeEdge(FIELD_MIN_X, FIELD_MIN_Z, FIELD_MIN_X, FIELD_MAX_Z, -1, 0, 1.1, edgeSpacing);
  placeEdge(FIELD_MAX_X, FIELD_MIN_Z, FIELD_MAX_X, FIELD_MAX_Z, 1, 0, 1.1, edgeSpacing);

  // Neighboring field boundaries: denser near the selected field and sparser
  // farther away to create depth/scale without thousands of objects.
  VEGA_FIELD_NEIGHBOR_FIELDS.forEach((field, fieldIndex) => {
    const [x0, x1, z0, z1] = field.bounds;
    const centerDistance = Math.hypot((x0 + x1) * 0.5 - FIELD_CENTER_X, (z0 + z1) * 0.5 - FIELD_CENTER_Z);
    const spacing = centerDistance < 180 ? 13.5 : 24;
    const offset = 1.7;
    const edges: [number, number, number, number, number, number][] = [
      [x0, z0, x1, z0, 0, -1],
      [x0, z1, x1, z1, 0, 1],
      [x0, z0, x0, z1, -1, 0],
      [x1, z0, x1, z1, 1, 0],
    ];
    edges.forEach(([ax, az, bx, bz, nx, nz], edgeIndex) => {
      if ((fieldIndex + edgeIndex) % 3 === 0 && random() < 0.25) return;
      placeEdge(ax, az, bx, bz, nx, nz, offset, spacing, (x, z) => {
        // Keep the selected-field preview corridor and central south approach clear.
        if (isInTrackingCorridor(x, z)) return true;
        if (fieldIndex === 10 && nx === 0 && nz === -1) return true; // south-crop north edge
        return false;
      });
    });
  });

  // Spaced distant shelter-belt trees along far roads/field edges to
  // communicate the larger landscape scale.
  for (let x = -350; x <= 350; x += 28) {
    addTree(x + (random() - 0.5) * 8, 199 + (random() - 0.5) * 5, 1.05);
    addTree(x + (random() - 0.5) * 8, -93 + (random() - 0.5) * 5, 1.0);
  }
  return transforms;
}

function buildShrubPositions(): { x: number; z: number; scale: number }[] {
  const random = seededRandom(3117);
  const positions: { x: number; z: number; scale: number }[] = [];
  const addShrub = (x: number, z: number): void => {
    if (isPointInsideVegaField(x, z)) return;
    if (isInsideNeighborField(x, z, 0.2)) return;
    if (distanceToRoads(x, z) < 0.45) return;
    if (positions.some((item) => Math.hypot(item.x - x, item.z - z) < 3.5)) return;
    positions.push({ x, z, scale: 0.78 + random() * 0.42 });
  };
  const edges: [number, number, number, number, number, number][] = [
    [FIELD_MIN_X, FIELD_MIN_Z, FIELD_MAX_X, FIELD_MIN_Z, 0, -1],
    [FIELD_MIN_X, FIELD_MAX_Z, FIELD_MAX_X, FIELD_MAX_Z, 0, 1],
    [FIELD_MIN_X, FIELD_MIN_Z, FIELD_MIN_X, FIELD_MAX_Z, -1, 0],
    [FIELD_MAX_X, FIELD_MIN_Z, FIELD_MAX_X, FIELD_MAX_Z, 1, 0],
  ];
  edges.forEach(([ax, az, bx, bz, nx, nz]) => {
    const length = Math.hypot(bx - ax, bz - az);
    const count = Math.floor(length / 8.5);
    for (let index = 0; index < count; index++) {
      if (random() < 0.2) continue;
      const t = (index + 0.5 + (random() - 0.5) * 0.5) / count;
      const x = ax + (bx - ax) * t + nx * (0.9 + random() * 1.2);
      const z = az + (bz - az) * t + nz * (0.9 + random() * 1.2);
      addShrub(x, z);
    }
  });
  // A few low roadside shrubs along the south farm road.
  for (let x = -140; x <= 140; x += 17) {
    if (Math.abs(x) < 18) continue;
    addShrub(x + (random() - 0.5) * 4, 2.0 + (random() - 0.5) * 0.7);
  }
  return positions;
}

function cloneMaterialForEnvironment(
  source: THREE.Material | THREE.Material[],
  ownedMaterials: Set<THREE.Material>,
  sharedMap?: Map<THREE.Material, THREE.Material>,
): THREE.Material | THREE.Material[] {
  const cloneOne = (material: THREE.Material): THREE.Material => {
    const existing = sharedMap?.get(material);
    if (existing) return existing;
    const cloned = material.clone();
    const standard = cloned as THREE.MeshStandardMaterial;
    if (standard.map) {
      standard.alphaTest = Math.max(standard.alphaTest, 0.32);
      standard.transparent = false;
      standard.depthWrite = true;
      standard.side = THREE.DoubleSide;
    }
    standard.envMapIntensity = 0.75;
    ownedMaterials.add(cloned);
    sharedMap?.set(material, cloned);
    return cloned;
  };
  return Array.isArray(source) ? source.map(cloneOne) : cloneOne(source);
}

function cloneTemplateForEnvironment(
  template: THREE.Object3D,
  ownedMaterials: Set<THREE.Material>,
  sharedMap?: Map<THREE.Material, THREE.Material>,
): THREE.Object3D {
  const clone = template.clone(true);
  const materialMap = new Map<THREE.Material, THREE.Material>();
  clone.traverse((part) => {
    const mesh = part as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map((material) => {
        let replacement = materialMap.get(material);
        if (!replacement) {
          replacement = cloneMaterialForEnvironment(material, ownedMaterials, sharedMap) as THREE.Material;
          materialMap.set(material, replacement);
        }
        return replacement;
      });
    } else if (mesh.material) {
      let replacement = materialMap.get(mesh.material);
      if (!replacement) {
        replacement = cloneMaterialForEnvironment(mesh.material, ownedMaterials, sharedMap) as THREE.Material;
        materialMap.set(mesh.material, replacement);
      }
      mesh.material = replacement;
    }
  });
  return clone;
}

export function createVegaAgriculturalEnvironment(
  options: VegaAgriculturalEnvironmentOptions = {},
): VegaAgriculturalEnvironment {
  const groundY = options.groundY ?? VEGA_FIELD_ENVIRONMENT_LAYOUT.groundY;
  const root = new THREE.Group();
  root.name = 'VegaAgriculturalEnvironment';
  root.userData.vegaAgriculturalEnvironment = true;
  root.userData.reusableForFutureDemos = true;
  root.position.set(0, groundY, 0);

  const ownedGeometries = new Set<THREE.BufferGeometry>();
  const ownedMaterials = new Set<THREE.Material>();
  let disposed = false;

  const trackGeometry = <T extends THREE.BufferGeometry>(geometry: T): T => {
    ownedGeometries.add(geometry);
    return geometry;
  };
  const trackMaterial = <T extends THREE.Material>(material: T): T => {
    ownedMaterials.add(material);
    return material;
  };
  const standard = (
    name: string,
    color: number,
    roughness: number,
    metalness = 0,
    extra: THREE.MeshStandardMaterialParameters = {},
  ): THREE.MeshStandardMaterial => trackMaterial(new THREE.MeshStandardMaterial({
    name, color, roughness, metalness, ...extra,
  }));
  const anisotropy = options.renderer
    ? Math.min(16, options.renderer.capabilities.getMaxAnisotropy())
    : 8;

  // Expanded rolling terrain with natural color variation and CC0 texture.
  const terrainMaterial = standard('VegaFieldBaseTerrain', 0xffffff, 0.98, 0, {
    vertexColors: true,
  });
  const terrain = new THREE.Mesh(trackGeometry(createTerrainGeometry()), terrainMaterial);
  terrain.name = 'VegaFieldBaseTerrain';
  terrain.receiveShadow = true;
  root.add(terrain);

  // Selected 85 x 85 m square field with unique high-resolution crop-row texture.
  const selectedFieldMaterial = standard('VegaFieldCropFieldMaterial', 0x83a356, 0.93, 0);
  const selectedField = new THREE.Mesh(
    trackGeometry(createFieldPlaneGeometry(
      FIELD_MIN_X, FIELD_MAX_X, FIELD_MIN_Z, FIELD_MAX_Z, 0.022,
    )),
    selectedFieldMaterial,
  );
  selectedField.name = 'VegaFieldCropField_Selected';
  selectedField.receiveShadow = true;
  root.add(selectedField);

  // Neighboring agricultural parcels using shared materials + world-space UVs
  // so texture density stays consistent regardless of parcel dimensions.
  const neighborCropMaterial = standard('VegaFieldNeighborCropMaterial', 0x86a85a, 0.94, 0, {
    vertexColors: true,
  });
  const neighborMeadowMaterial = standard('VegaFieldNeighborMeadowMaterial', 0x8fae68, 0.97, 0, {
    vertexColors: true,
  });
  const neighborStubbleMaterial = standard('VegaFieldNeighborStubbleMaterial', 0xb9aa80, 0.97, 0, {
    vertexColors: true,
  });
  const neighborMaterialFor = (field: VegaFieldNeighborField): THREE.MeshStandardMaterial => {
    if (field.kind === 'crop') return neighborCropMaterial;
    if (field.kind === 'meadow') return neighborMeadowMaterial;
    return neighborStubbleMaterial;
  };
  VEGA_FIELD_NEIGHBOR_FIELDS.forEach((field, index) => {
    const [x0, x1, z0, z1] = field.bounds;
    const color = new THREE.Color(field.tint);
    const tileWorld = field.kind === 'crop'
      ? NEIGHBOR_CROP_TILE_WORLD
      : field.kind === 'meadow'
        ? MEADOW_TILE_WORLD
        : STUBBLE_TILE_WORLD;
    const geometry = trackGeometry(createFieldPlaneGeometry(x0, x1, z0, z1, 0.016 + index * 0.0004, {
      tileWorld,
      swapRows: field.rotateRows,
      offsetU: (index * 7.3) % tileWorld,
      offsetV: (index * 11.1) % tileWorld,
      color,
    }));
    const parcel = new THREE.Mesh(geometry, neighborMaterialFor(field));
    parcel.name = `VegaFieldNeighbor_${field.id}`;
    parcel.receiveShadow = true;
    root.add(parcel);
  });

  // Sky dome scaled for the expanded landscape and distant visible horizon.
  const sunDirection = new THREE.Vector3(26, 32, -18).normalize();
  const skyMaterial = trackMaterial(new THREE.ShaderMaterial({
    name: 'VegaFieldSky',
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x4f8fce) },
      horizonColor: { value: new THREE.Color(0xd2e2ec) },
      sunColor: { value: new THREE.Color(0xfff0d0) },
      sunDirection: { value: sunDirection },
    },
    vertexShader: `
      varying vec3 vWorldPosition;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPosition.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 sunColor;
      uniform vec3 sunDirection;
      varying vec3 vWorldPosition;
      void main() {
        vec3 dir = normalize(vWorldPosition - cameraPosition);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 color = mix(horizonColor, topColor, pow(h, 0.58));
        float sun = pow(max(dot(dir, normalize(sunDirection)), 0.0), 220.0);
        color += sunColor * sun * 0.7;
        gl_FragColor = vec4(color, 1.0);
      }
    `,
  }));
  const sky = new THREE.Mesh(trackGeometry(new THREE.SphereGeometry(760, 32, 20)), skyMaterial);
  sky.name = 'VegaFieldSkyDome';
  sky.position.set(FIELD_CENTER_X, 0, TERRAIN_CENTER_Z);
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  root.add(sky);

  // Natural daylight with soft sun shadows and sky/ground ambient bounce.
  const hemi = new THREE.HemisphereLight(0xe2f2ff, 0x5c7442, 1.05);
  hemi.name = 'VegaFieldNaturalHemisphere';
  root.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1dc, 1.75);
  sun.name = 'VegaFieldNaturalSun';
  sun.target.position.set(FIELD_CENTER_X, 0, TERRAIN_CENTER_Z);
  sun.position.copy(sun.target.position).addScaledVector(sunDirection, 210);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -58;
  sun.shadow.camera.right = 58;
  sun.shadow.camera.top = 58;
  sun.shadow.camera.bottom = -58;
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 430;
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 3;
  root.add(sun, sun.target);
  const fill = new THREE.DirectionalLight(0xcfe3ff, 0.34);
  fill.name = 'VegaFieldNaturalFill';
  fill.position.set(-120, 60, 120);
  root.add(fill);

  // Surrounding farm roads/tracks keep their original narrow widths while
  // extending through the enlarged landscape.
  const roadMaterial = standard('VegaFieldFarmRoad', 0xe8dfcc, 0.97, 0, {
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  ROADS.forEach((road, index) => {
    const mesh = new THREE.Mesh(
      trackGeometry(createFlatRibbonGeometry(road.points, road.width, 0.036, false, 7.5)),
      roadMaterial,
    );
    mesh.name = `VegaFieldFarmRoad_${index + 1}`;
    mesh.receiveShadow = true;
    root.add(mesh);
  });

  // Thin natural field borders around selected and neighboring parcels.
  const selectedBorderMaterial = standard('VegaFieldSelectedBorder', 0x3f4a2c, 0.98, 0);
  const neighborBorderMaterial = standard('VegaFieldNeighborBorder', 0x56673e, 0.98, 0);
  const selectedBorder = new THREE.Mesh(
    trackGeometry(createFlatRibbonGeometry(VEGA_FIELD_BOUNDARY, 0.26, 0.052, true)),
    selectedBorderMaterial,
  );
  selectedBorder.name = 'VegaFieldBorder_Selected';
  selectedBorder.receiveShadow = true;
  root.add(selectedBorder);
  VEGA_FIELD_NEIGHBOR_FIELDS.forEach((field, index) => {
    const [x0, x1, z0, z1] = field.bounds;
    const borderPath: XZPoint[] = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
    const border = new THREE.Mesh(
      trackGeometry(createFlatRibbonGeometry(borderPath, 0.13, 0.047, true)),
      neighborBorderMaterial,
    );
    border.name = `VegaFieldBorder_Neighbor_${index + 1}`;
    border.receiveShadow = true;
    root.add(border);
  });

  const vegetationGroup = new THREE.Group();
  vegetationGroup.name = 'VegaFieldVegetation';
  root.add(vegetationGroup);
  const sharedGrassMaterials = new Map<THREE.Material, THREE.Material>();

  const treePositions = buildTreePositions();
  const shrubPositions = buildShrubPositions();

  const ready = Promise.allSettled([
    loadVegaVegetationTexture(VEGA_FIELD_CROP_ROW_TEXTURE).then((texture) => {
      if (disposed) return;
      configureTexture(texture, THREE.ClampToEdgeWrapping, anisotropy);
      selectedFieldMaterial.map = texture;
      selectedFieldMaterial.color.set(0xffffff);
      selectedFieldMaterial.needsUpdate = true;
    }).catch((error: unknown) => {
      console.warn('VEGA crop-row field texture unavailable.', error);
    }),
    loadVegaVegetationTexture(VEGA_FIELD_NEIGHBOR_CROP_TEXTURE).then((texture) => {
      if (disposed) return;
      configureTexture(texture, THREE.RepeatWrapping, anisotropy);
      neighborCropMaterial.map = texture;
      neighborCropMaterial.color.set(0xffffff);
      neighborCropMaterial.needsUpdate = true;
    }).catch((error: unknown) => {
      console.warn('VEGA neighbor crop texture unavailable.', error);
    }),
    loadVegaVegetationTexture(TERRAIN_TEXTURE).then((texture) => {
      if (disposed) return;
      configureTexture(texture, THREE.RepeatWrapping, anisotropy);
      terrainMaterial.map = texture;
      neighborMeadowMaterial.map = texture;
      terrainMaterial.needsUpdate = true;
      neighborMeadowMaterial.color.set(0xffffff);
      neighborMeadowMaterial.needsUpdate = true;
    }).catch((error: unknown) => {
      console.warn('VEGA terrain texture unavailable.', error);
    }),
    loadVegaVegetationTexture(ROAD_TEXTURE).then((texture) => {
      if (disposed) return;
      configureTexture(texture, THREE.RepeatWrapping, anisotropy);
      roadMaterial.map = texture;
      neighborStubbleMaterial.map = texture;
      roadMaterial.needsUpdate = true;
      neighborStubbleMaterial.color.set(0xffffff);
      neighborStubbleMaterial.needsUpdate = true;
    }).catch((error: unknown) => {
      console.warn('VEGA road texture unavailable.', error);
    }),
    loadVegaVegetationTexture(VEGA_VEGETATION_URLS.treeBillboard).then((texture) => {
      if (disposed) return;
      configureTexture(texture, THREE.ClampToEdgeWrapping, anisotropy);
      const aspect = ((texture.image as { width?: number } | undefined)?.width ?? 695)
        / Math.max(1, (texture.image as { height?: number } | undefined)?.height ?? 1024);
      const treeMaterial = standard('VegaFieldTreeBillboardMaterial', 0xffffff, 0.9, 0, {
        map: texture,
        alphaTest: 0.36,
        side: THREE.DoubleSide,
        transparent: false,
        depthWrite: true,
      });
      const planeGeometry = trackGeometry(new THREE.PlaneGeometry(1, 1));
      planeGeometry.translate(0, 0.5, 0);
      const angles = [0, Math.PI / 3, (Math.PI * 2) / 3];
      const nearPositions = treePositions.filter((position) =>
        Math.hypot(position.x - FIELD_CENTER_X, position.z - TERRAIN_CENTER_Z) < 125);
      const farPositions = treePositions.filter((position) =>
        Math.hypot(position.x - FIELD_CENTER_X, position.z - TERRAIN_CENTER_Z) >= 125);
      const addTreeBatch = (prefix: string, positions: readonly TreeTransform[], castShadow: boolean) => {
        if (positions.length === 0) return;
        const random = seededRandom(prefix.endsWith('Near') ? 9121 : 9781);
        angles.forEach((planeAngle, planeIndex) => {
          const mesh = new THREE.InstancedMesh(planeGeometry, treeMaterial, positions.length);
          mesh.name = `${prefix}Cross_${planeIndex + 1}`;
          mesh.castShadow = castShadow;
          mesh.receiveShadow = true;
          const matrix = new THREE.Matrix4();
          const position = new THREE.Vector3();
          const quaternion = new THREE.Quaternion();
          const scale = new THREE.Vector3();
          const color = new THREE.Color();
          const axisY = new THREE.Vector3(0, 1, 0);
          positions.forEach((tree, index) => {
            const height = 4.7 * tree.scale;
            const width = height * aspect * 0.92;
            position.set(tree.x, 0.0, tree.z);
            quaternion.setFromAxisAngle(axisY, tree.yaw + planeAngle);
            scale.set(width, height, 1);
            matrix.compose(position, quaternion, scale);
            mesh.setMatrixAt(index, matrix);
            const shade = planeIndex === 0
              ? 0.82 + random() * 0.22
              : 0.82 + (index % 5) * 0.045;
            color.setRGB(shade * 0.95, shade, shade * 0.88);
            mesh.setColorAt(index, color);
          });
          mesh.instanceMatrix.needsUpdate = true;
          if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
          mesh.computeBoundingSphere();
          vegetationGroup.add(mesh);
        });
      };
      addTreeBatch('VegaFieldTreesNear', nearPositions, true);
      addTreeBatch('VegaFieldTreesFar', farPositions, false);
    }).catch((error: unknown) => {
      console.warn('VEGA tree billboard texture unavailable.', error);
    }),
    loadVegaVegetationTemplate(VEGA_VEGETATION_URLS.grassLarge).then((template) => {
      if (disposed) return;
      addGrassInstances(template, 'VegaFieldGrassLargeNear', buildSouthGrassTransforms(40, 1.0), 0.95);
    }).catch((error: unknown) => {
      console.warn('VEGA grass large asset unavailable.', error);
    }),
    loadVegaVegetationTemplate(VEGA_VEGETATION_URLS.grassMid).then((template) => {
      if (disposed) return;
      addGrassInstances(template, 'VegaFieldGrassBorder', buildBorderGrassTransforms(false), 0.85);
      addGrassInstances(template, 'VegaFieldCropTuftsNear', buildRouteCropTransforms(), 0.68);
    }).catch((error: unknown) => {
      console.warn('VEGA grass mid asset unavailable.', error);
    }),
    loadVegaVegetationTemplate(VEGA_VEGETATION_URLS.grassTall).then((template) => {
      if (disposed) return;
      addGrassInstances(template, 'VegaFieldGrassTall', buildBorderGrassTransforms(true), 0.9);
      addGrassInstances(template, 'VegaFieldGrassRoadside', buildRoadsideGrassTransforms(), 0.85);
      const chunks = buildFieldCropTransformsByQuadrant();
      chunks.forEach((transforms, index) => {
        addGrassInstances(template, `VegaFieldCropTufts_${index + 1}`, transforms, 0.62);
      });
    }).catch((error: unknown) => {
      console.warn('VEGA grass tall asset unavailable.', error);
    }),
    loadVegaVegetationTemplate(VEGA_VEGETATION_URLS.shrubModel).then(async (template) => {
      if (disposed) return;
      let billboardTexture: THREE.Texture | null = null;
      try {
        billboardTexture = await loadVegaVegetationTexture(VEGA_VEGETATION_URLS.shrubBillboard);
        configureTexture(billboardTexture, THREE.ClampToEdgeWrapping, anisotropy);
      } catch {
        billboardTexture = null;
      }
      if (disposed) return;
      addShrubs(template, billboardTexture);
    }).catch((error: unknown) => {
      console.warn('VEGA shrub asset unavailable.', error);
    }),
  ]).then(() => undefined);

  function addGrassInstances(
    template: THREE.Object3D,
    name: string,
    transforms: readonly GrassTransform[],
    scaleMultiplier: number,
  ): void {
    if (transforms.length === 0) return;
    const source = firstVegetationMesh(template);
    if (!source) return;
    const material = cloneMaterialForEnvironment(
      source.material,
      ownedMaterials,
      sharedGrassMaterials,
    );
    const mesh = new THREE.InstancedMesh(source.geometry, material, transforms.length);
    mesh.name = name;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    // Split batches are bounded properly so default frustum culling can skip
    // chunks outside the current view.
    mesh.frustumCulled = true;
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const color = new THREE.Color();
    const axisY = new THREE.Vector3(0, 1, 0);
    transforms.forEach((transform, index) => {
      const size = transform.scale * scaleMultiplier;
      position.set(transform.x, 0.018, transform.z);
      quaternion.setFromAxisAngle(axisY, transform.yaw);
      scale.set(size, size * (0.85 + (index % 4) * 0.06), size);
      matrix.compose(position, quaternion, scale);
      mesh.setMatrixAt(index, matrix);
      color.setRGB(0.88 + transform.shade * 0.18, 0.92 + transform.shade * 0.14, 0.84);
      mesh.setColorAt(index, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    vegetationGroup.add(mesh);
  }

  function addShrubs(template: THREE.Object3D, billboardTexture: THREE.Texture | null): void {
    const random = seededRandom(3117);
    let billboardMaterial: THREE.Material | undefined;
    if (billboardTexture) {
      billboardMaterial = standard('VegaFieldShrubBillboardMaterial', 0xffffff, 0.92, 0, {
        map: billboardTexture,
        alphaTest: 0.35,
        side: THREE.DoubleSide,
      });
    }
    const sharedHighMaterials = new Map<THREE.Material, THREE.Material>();
    const cardGeometry = trackGeometry(new THREE.PlaneGeometry(1, 1));
    cardGeometry.translate(0, 0.5, 0);
    shrubPositions.forEach(({ x, z, scale }, index) => {
      const lod = new THREE.LOD();
      lod.name = `VegaFieldShrub_${String(index + 1).padStart(2, '0')}`;
      lod.position.set(x, 0.015, z);
      const high = cloneTemplateForEnvironment(template, ownedMaterials, sharedHighMaterials);
      high.scale.setScalar(scale * (0.85 + random() * 0.35));
      high.rotation.y = random() * Math.PI * 2;
      lod.addLevel(high, 0);
      if (billboardMaterial) {
        const card = new THREE.Group();
        for (const angle of [0, Math.PI / 2]) {
          const plane = new THREE.Mesh(cardGeometry, billboardMaterial);
          plane.rotation.y = angle;
          plane.scale.set(scale * 0.95, scale * 0.95, 1);
          plane.castShadow = false;
          plane.receiveShadow = false;
          card.add(plane);
        }
        lod.addLevel(card, 34);
      }
      vegetationGroup.add(lod);
    });
  }

  let restoreAtmosphere: (() => void) | undefined;
  const skyColor = new THREE.Color(0x91b9d6);

  const applySceneAtmosphere = (
    scene: THREE.Scene,
    grid?: THREE.GridHelper,
  ): () => void => {
    const savedBackground = scene.background;
    const savedFog = scene.fog;
    const savedGridVisible = grid?.visible;
    const baseLights: Array<{
      light: THREE.Light;
      intensity: number;
      castShadow?: boolean;
    }> = [];
    const isInsideEnvironment = (object: THREE.Object3D): boolean => {
      let current: THREE.Object3D | null = object;
      while (current) {
        if (current === root) return true;
        current = current.parent;
      }
      return false;
    };
    for (const child of scene.children) {
      if (!(child as THREE.Light).isLight || isInsideEnvironment(child)) continue;
      const light = child as THREE.Light;
      const directional = light as THREE.DirectionalLight;
      baseLights.push({
        light,
        intensity: light.intensity,
        castShadow: directional.castShadow,
      });
      light.intensity *= 0.18;
      if ('castShadow' in directional) directional.castShadow = false;
    }
    scene.background = skyColor;
    scene.fog = new THREE.Fog(0xd0e0ea, 120, 700);
    if (grid) grid.visible = false;
    let restored = false;
    const restore = (): void => {
      if (restored) return;
      restored = true;
      scene.background = savedBackground;
      scene.fog = savedFog;
      for (const saved of baseLights) {
        saved.light.intensity = saved.intensity;
        if (saved.castShadow !== undefined) {
          (saved.light as THREE.DirectionalLight).castShadow = saved.castShadow;
        }
      }
      if (grid && savedGridVisible !== undefined) grid.visible = savedGridVisible;
    };
    restoreAtmosphere = restore;
    return restore;
  };

  function buildBorderGrassTransforms(sparse: boolean): GrassTransform[] {
    const random = seededRandom(sparse ? 7731 : 4412);
    const transforms: GrassTransform[] = [];
    const step = sparse ? 2.4 : 1.25;
    const edges: [number, number, number, number, number, number][] = [
      [FIELD_MIN_X, FIELD_MIN_Z, FIELD_MAX_X, FIELD_MIN_Z, 0, -1],
      [FIELD_MIN_X, FIELD_MAX_Z, FIELD_MAX_X, FIELD_MAX_Z, 0, 1],
      [FIELD_MIN_X, FIELD_MIN_Z, FIELD_MIN_X, FIELD_MAX_Z, -1, 0],
      [FIELD_MAX_X, FIELD_MIN_Z, FIELD_MAX_X, FIELD_MAX_Z, 1, 0],
    ];
    edges.forEach(([ax, az, bx, bz, nx, nz], edgeIndex) => {
      const length = Math.hypot(bx - ax, bz - az);
      const count = Math.max(2, Math.floor(length / step));
      for (let item = 0; item < count; item++) {
        const t = (item + 0.5 + (random() - 0.5) * 0.55) / count;
        const x = ax + (bx - ax) * t + nx * (0.35 + random() * 1.0);
        const z = az + (bz - az) * t + nz * (0.35 + random() * 1.0);
        if (isPointInsideVegaField(x, z)) continue;
        if (distanceToRoads(x, z) < 0.18) continue;
        // Dense near the south/observation corridor; sparse elsewhere.
        if (!sparse && edgeIndex !== 0 && random() < 0.72) continue;
        if (sparse && edgeIndex === 0 && random() < 0.68) continue;
        transforms.push({
          x,
          z,
          scale: (sparse ? 0.7 : 0.62) + random() * 0.5,
          yaw: random() * Math.PI * 2,
          shade: random(),
        });
      }
    });
    return transforms;
  }

  function buildSouthGrassTransforms(count: number, laneOffset: number): GrassTransform[] {
    const random = seededRandom(5519);
    const transforms: GrassTransform[] = [];
    for (let index = 0; index < count; index++) {
      const x = -46 + (index / Math.max(1, count - 1)) * 92 + (random() - 0.5) * 1.3;
      const z = 5.55 + laneOffset * 0.25 + (random() - 0.5) * 0.7;
      if (isPointInsideVegaField(x, z)) continue;
      transforms.push({
        x,
        z,
        scale: 0.58 + random() * 0.52,
        yaw: random() * Math.PI * 2,
        shade: random(),
      });
    }
    return transforms;
  }

  function buildRoadsideGrassTransforms(): GrassTransform[] {
    const random = seededRandom(8811);
    const transforms: GrassTransform[] = [];
    for (let x = -180; x <= 180; x += 4.2) {
      const z = 2.15 + (random() - 0.5) * 0.6;
      if (distanceToRoads(x, z) < 0.05) continue;
      transforms.push({
        x: x + (random() - 0.5) * 1.6,
        z,
        scale: 0.55 + random() * 0.5,
        yaw: random() * Math.PI * 2,
        shade: random(),
      });
    }
    return transforms;
  }

  function buildRouteCropTransforms(): GrassTransform[] {
    const random = seededRandom(6293);
    const transforms: GrassTransform[] = [];
    // Denser near crop tufts along the low-altitude south/east presentation
    // corridor; constant individual plant scale is preserved.
    for (let x = -22; x <= 26; x += 3.1) {
      for (let z = 12; z <= 58; z += 3.6) {
        if (random() < 0.32) continue;
        const px = x + (random() - 0.5) * 1.4;
        const pz = z + (random() - 0.5) * 1.5;
        if (!isPointInsideVegaField(px, pz)) continue;
        transforms.push({
          x: px,
          z: pz,
          scale: 0.44 + random() * 0.26,
          yaw: random() * Math.PI * 2,
          shade: random(),
        });
      }
    }
    return transforms;
  }

  function buildFieldCropTransformsByQuadrant(): GrassTransform[][] {
    const quadrants: GrassTransform[][] = [[], [], [], []];
    const random = seededRandom(8521);
    const rowPitch = 2.75;
    const stepZ = 4.9;
    for (let rowIndex = 0; rowIndex * rowPitch + FIELD_MIN_X + 3 <= FIELD_MAX_X - 3; rowIndex++) {
      const rowX = FIELD_MIN_X + 3 + rowIndex * rowPitch;
      for (let z = FIELD_MIN_Z + 3; z <= FIELD_MAX_Z - 3; z += stepZ) {
        if (random() < 0.18) continue;
        const px = rowX + (random() - 0.5) * 0.7;
        const pz = z + (random() - 0.5) * 1.1;
        if (!isPointInsideVegaField(px, pz)) continue;
        const quadX = px < FIELD_CENTER_X ? 0 : 1;
        const quadZ = pz < FIELD_CENTER_Z ? 0 : 1;
        const quadrantIndex = quadX + quadZ * 2;
        quadrants[quadrantIndex].push({
          x: px,
          z: pz,
          scale: 0.48 + random() * 0.28,
          yaw: random() * Math.PI * 2,
          shade: random(),
        });
      }
    }
    return quadrants;
  }

  return {
    root,
    texturePath: VEGA_FIELD_CROP_ROW_TEXTURE,
    groundY,
    ready,
    getFieldCropTexture: () => selectedFieldMaterial.map ?? undefined,
    applySceneAtmosphere,
    dispose() {
      if (disposed) return;
      disposed = true;
      restoreAtmosphere?.();
      root.removeFromParent();
      ownedGeometries.forEach((geometry) => geometry.dispose());
      ownedMaterials.forEach((material) => material.dispose());
      ownedGeometries.clear();
      ownedMaterials.clear();
    },
  };
}
