import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { loadGltfAsset } from '../modelLoader';

export interface WorkshopEnvironmentController {
  readonly group: THREE.Group;
  setEnabled(enabled: boolean): void;
  isEnabled(): boolean;
  getCameraBounds(): THREE.Box3;
  dispose(): void;
}

export interface WorkshopEnvironmentOptions {
  scene: THREE.Scene;
  grid: THREE.GridHelper;
  renderer?: THREE.WebGLRenderer;
}

interface OwnedTexture {
  texture: THREE.Texture;
}

function standard(
  color: number,
  roughness: number,
  metalness = 0,
  extra: THREE.MeshStandardMaterialParameters = {},
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color, roughness, metalness, ...extra,
  });
}

function makeCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void,
  renderer?: THREE.WebGLRenderer,
  ownedTextures?: OwnedTexture[],
): THREE.CanvasTexture | undefined {
  if (typeof document === 'undefined') return undefined;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return undefined;
  draw(context, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  if (renderer) {
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  texture.needsUpdate = true;
  ownedTextures?.push({ texture });
  return texture;
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function drawWoodTexture(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): void {
  const random = seededRandom(1937);
  ctx.fillStyle = '#9a6a43';
  ctx.fillRect(0, 0, width, height);
  const plankCount = 4;
  const plankHeight = height / plankCount;
  const plankTones = ['#9c6c44', '#8e5f3b', '#a4754b', '#94643d'];
  for (let plank = 0; plank < plankCount; plank++) {
    const y0 = plank * plankHeight;
    ctx.fillStyle = plankTones[plank % plankTones.length];
    ctx.fillRect(0, y0, width, plankHeight);
    // Soft broad grain bands.
    for (let band = 0; band < 18; band++) {
      const baseY = y0 + random() * plankHeight;
      const amplitude = 2 + random() * 7;
      const frequency = 0.004 + random() * 0.012;
      const phase = random() * Math.PI * 2;
      ctx.strokeStyle = random() > 0.45
        ? `rgba(66, 38, 18, ${0.06 + random() * 0.12})`
        : `rgba(230, 188, 132, ${0.05 + random() * 0.10})`;
      ctx.lineWidth = 0.6 + random() * 1.8;
      ctx.beginPath();
      for (let x = 0; x <= width; x += 12) {
        const y = baseY + Math.sin(x * frequency + phase) * amplitude
          + Math.sin(x * frequency * 2.7 + phase * 0.6) * amplitude * 0.28;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // Fine pores and occasional knots.
    for (let index = 0; index < 90; index++) {
      const x = random() * width;
      const y = y0 + random() * plankHeight;
      ctx.fillStyle = `rgba(55, 30, 12, ${0.05 + random() * 0.10})`;
      ctx.fillRect(x, y, 2 + random() * 18, 1);
    }
    if (random() > 0.35) {
      const kx = random() * width;
      const ky = y0 + plankHeight * (0.25 + random() * 0.5);
      ctx.strokeStyle = 'rgba(64, 34, 15, 0.35)';
      ctx.lineWidth = 1.2;
      for (let ring = 1; ring <= 3; ring++) {
        ctx.beginPath();
        ctx.ellipse(kx, ky, 8 * ring, 3.5 * ring, random() * 0.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    // Plank seam shadow and highlight.
    ctx.fillStyle = 'rgba(30, 17, 8, 0.55)';
    ctx.fillRect(0, y0, width, 2.5);
    ctx.fillStyle = 'rgba(255, 224, 180, 0.10)';
    ctx.fillRect(0, y0 + 2.5, width, 1.2);
  }
  // Subtle end-grain joints and wear.
  for (const x of [width * 0.27, width * 0.68]) {
    ctx.fillStyle = 'rgba(32, 18, 9, 0.28)';
    ctx.fillRect(x, 0, 2, height);
  }
  ctx.fillStyle = 'rgba(255, 239, 215, 0.05)';
  ctx.fillRect(0, 0, width, height * 0.18);
}

function drawRubberTexture(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): void {
  ctx.fillStyle = '#1a1e21';
  ctx.fillRect(0, 0, width, height);
  const random = seededRandom(441);
  // Fine rubber grain.
  for (let index = 0; index < 6500; index++) {
    const shade = 18 + Math.floor(random() * 22);
    ctx.fillStyle = `rgba(${shade}, ${shade + 3}, ${shade + 5}, 0.5)`;
    ctx.fillRect(random() * width, random() * height, 2, 2);
  }
  // Subtle anti-slip diamond emboss.
  ctx.strokeStyle = 'rgba(63, 73, 78, 0.26)';
  ctx.lineWidth = 2;
  const cell = 42;
  for (let offset = -height; offset < width + height; offset += cell) {
    ctx.beginPath();
    ctx.moveTo(offset, 0);
    ctx.lineTo(offset + height, height);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(offset + height, 0);
    ctx.lineTo(offset, height);
    ctx.stroke();
  }
  // Gentle perimeter stitching band.
  ctx.strokeStyle = 'rgba(84, 94, 98, 0.35)';
  ctx.lineWidth = 8;
  ctx.strokeRect(16, 16, width - 32, height - 32);
}

function drawPegboardTexture(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): void {
  ctx.fillStyle = '#7d8580';
  ctx.fillRect(0, 0, width, height);
  const random = seededRandom(812);
  for (let index = 0; index < 1600; index++) {
    const shade = 105 + Math.floor(random() * 26);
    ctx.fillStyle = `rgba(${shade}, ${shade + 5}, ${shade + 2}, 0.25)`;
    ctx.fillRect(random() * width, random() * height, 2, 2);
  }
  const spacing = 32;
  for (let y = spacing / 2; y < height; y += spacing) {
    for (let x = spacing / 2; x < width; x += spacing) {
      ctx.fillStyle = 'rgba(24, 28, 27, 0.85)';
      ctx.beginPath();
      ctx.arc(x, y, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(230, 236, 230, 0.26)';
      ctx.beginPath();
      ctx.arc(x - 0.8, y - 0.8, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawConcreteFloorTexture(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): void {
  ctx.fillStyle = '#4f565a';
  ctx.fillRect(0, 0, width, height);
  const random = seededRandom(2741);
  for (let index = 0; index < 220; index++) {
    const x = random() * width;
    const y = random() * height;
    const radius = 18 + random() * 90;
    const tone = random() > 0.5 ? '255, 255, 255' : '8, 12, 15';
    const alpha = 0.015 + random() * 0.045;
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, `rgba(${tone}, ${alpha})`);
    gradient.addColorStop(1, `rgba(${tone}, 0)`);
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let index = 0; index < 3600; index++) {
    const shade = random() > 0.5 ? 205 : 28;
    ctx.fillStyle = `rgba(${shade}, ${shade + 4}, ${shade + 6}, ${0.035 + random() * 0.07})`;
    const size = 1 + random() * 2.2;
    ctx.fillRect(random() * width, random() * height, size, size);
  }
  // Large concrete floor tiles with dark expansion joints.
  const tiles = 4;
  ctx.lineWidth = 3;
  for (let row = 0; row < tiles; row++) {
    for (let col = 0; col < tiles; col++) {
      const x = (col / tiles) * width;
      const y = (row / tiles) * height;
      const tileW = width / tiles;
      const tileH = height / tiles;
      ctx.fillStyle = random() > 0.5
        ? 'rgba(255, 255, 255, 0.025)'
        : 'rgba(0, 0, 0, 0.04)';
      ctx.fillRect(x, y, tileW, tileH);
      ctx.strokeStyle = 'rgba(18, 23, 26, 0.82)';
      ctx.strokeRect(x + 1.5, y + 1.5, tileW - 3, tileH - 3);
      ctx.strokeStyle = 'rgba(190, 202, 208, 0.10)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 4, y + 4);
      ctx.lineTo(x + tileW - 4, y + 4);
      ctx.stroke();
      ctx.lineWidth = 3;
    }
  }
  // Subtle scuffs and traffic wear.
  for (let index = 0; index < 42; index++) {
    const x = random() * width;
    const y = random() * height;
    const length = 18 + random() * 70;
    ctx.strokeStyle = `rgba(210, 220, 224, ${0.025 + random() * 0.03})`;
    ctx.lineWidth = 1 + random() * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + length, y + (random() - 0.5) * 12);
    ctx.stroke();
  }
}

function makeSoftShadowTexture(): THREE.CanvasTexture | undefined {
  if (typeof document === 'undefined') return undefined;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  if (!context) return undefined;
  const gradient = context.createRadialGradient(64, 64, 2, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
  gradient.addColorStop(0.42, 'rgba(0, 0, 0, 0.30)');
  gradient.addColorStop(0.75, 'rgba(0, 0, 0, 0.10)');
  gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createWorkshopEnvironment(
  options: WorkshopEnvironmentOptions,
): WorkshopEnvironmentController {
  const { scene, grid, renderer } = options;
  const group = new THREE.Group();
  group.name = 'WorkshopEnvironment';
  group.visible = false;

  const floorY = grid.position.y;
  const benchTopY = floorY + 0.005;
  const floorLevel = floorY - 1.03;
  const ceilingY = floorY + 3.44;
  const roomLeft = -4.65;
  const roomRight = 4.55;
  const roomBack = -3.35;
  const roomFront = 3.5;
  const roomCenterX = (roomLeft + roomRight) / 2;
  const roomCenterZ = (roomBack + roomFront) / 2;
  const floorWidth = roomRight - roomLeft + 0.32;
  const floorDepth = roomFront - roomBack + 0.32;
  const wallHeight = ceilingY + 0.12 - floorLevel;
  const wallCenterY = (ceilingY + 0.12 + floorLevel) / 2;
  const cameraBounds = new THREE.Box3(
    new THREE.Vector3(roomLeft + 0.25, floorLevel + 0.25, roomBack + 0.22),
    new THREE.Vector3(roomRight - 0.25, ceilingY - 0.18, roomFront - 0.25),
  );
  const ownedTextures: OwnedTexture[] = [];
  const ownedGeometries = new Set<THREE.BufferGeometry>();
  const ownedMaterials = new Set<THREE.Material>();
  let disposed = false;
  const baseLights = scene.children
    .filter((child): child is THREE.Light => (child as THREE.Light).isLight)
    .map((light) => ({
      light,
      intensity: light.intensity,
      castShadow: (light as THREE.DirectionalLight).castShadow,
    }));
  const originalBackground = scene.background;
  const originalFog = scene.fog;
  const originalEnvironment = scene.environment;
  const originalEnvironmentIntensity = scene.environmentIntensity;

  const trackMaterial = <T extends THREE.Material>(material: T): T => {
    ownedMaterials.add(material);
    return material;
  };

  const woodMap = makeCanvasTexture(1024, 512, drawWoodTexture, renderer, ownedTextures);
  const rubberMap = makeCanvasTexture(512, 512, drawRubberTexture, renderer, ownedTextures);
  const pegboardMap = makeCanvasTexture(512, 256, drawPegboardTexture, renderer, ownedTextures);
  const floorMap = makeCanvasTexture(512, 512, drawConcreteFloorTexture, renderer, ownedTextures);
  const softShadowMap = makeSoftShadowTexture();
  const softShadowMaterial = trackMaterial(new THREE.MeshBasicMaterial({
    map: softShadowMap ?? null,
    color: softShadowMap ? 0xffffff : 0x000000,
    transparent: true,
    opacity: softShadowMap ? 1 : 0.24,
    depthWrite: false,
    toneMapped: false,
  }));

  const wallMaterial = trackMaterial(standard(0x555d62, 0.94));
  const wallPanel = trackMaterial(standard(0x60696e, 0.9));
  const wallTrim = trackMaterial(standard(0x2e363b, 0.78, 0.12));
  const ceilingMaterial = trackMaterial(standard(0x3d4448, 0.92));
  const floorMaterial = trackMaterial(new THREE.MeshStandardMaterial({
    color: floorMap ? 0xffffff : 0x4f565a,
    map: floorMap ?? null,
    bumpMap: floorMap ?? null,
    bumpScale: 0.006,
    roughness: 0.93,
    metalness: 0.02,
  }));
  const benchFrameMaterial = trackMaterial(standard(0x23292d, 0.58, 0.42));
  const darkMetal = trackMaterial(standard(0x778187, 0.34, 0.82));
  const brightMetal = trackMaterial(standard(0xc0c9ce, 0.24, 0.88));
  const lampHousing = trackMaterial(standard(0x2c3336, 0.46, 0.45));
  const lampDiffuser = trackMaterial(new THREE.MeshStandardMaterial({
    color: 0xfff3df,
    emissive: 0xffe0b5,
    emissiveIntensity: 2.4,
    roughness: 0.38,
    metalness: 0,
  }));
  const woodMaterial = trackMaterial(new THREE.MeshStandardMaterial({
    color: woodMap ? 0xffffff : 0x95643e,
    map: woodMap ?? null,
    bumpMap: woodMap ?? null,
    bumpScale: 0.016,
    roughness: 0.58,
    metalness: 0.02,
  }));
  const matMaterial = trackMaterial(new THREE.MeshStandardMaterial({
    color: rubberMap ? 0xffffff : 0x1c2023,
    map: rubberMap ?? null,
    bumpMap: rubberMap ?? null,
    bumpScale: 0.012,
    roughness: 0.93,
    metalness: 0.0,
  }));
  const pegboardMaterial = trackMaterial(new THREE.MeshStandardMaterial({
    color: pegboardMap ? 0xffffff : 0x7a837e,
    map: pegboardMap ?? null,
    bumpMap: pegboardMap ?? null,
    bumpScale: 0.01,
    roughness: 0.82,
    metalness: 0.05,
  }));

  const addMesh = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    position: [number, number, number],
    options: {
      castShadow?: boolean;
      receiveShadow?: boolean;
      rotation?: [number, number, number];
      parent?: THREE.Object3D;
      ownedGeometry?: boolean;
    } = {},
  ): THREE.Mesh => {
    if (options.ownedGeometry !== false) ownedGeometries.add(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...position);
    if (options.rotation) mesh.rotation.set(...options.rotation);
    mesh.castShadow = options.castShadow ?? true;
    mesh.receiveShadow = options.receiveShadow ?? true;
    (options.parent ?? group).add(mesh);
    return mesh;
  };

  const addContactShadow = (
    x: number,
    z: number,
    width: number,
    depth: number,
    y = benchTopY + 0.004,
    opacity = 0.34,
  ): void => {
    const material = softShadowMaterial.clone();
    material.opacity = opacity;
    trackMaterial(material);
    const mesh = addMesh(
      new THREE.PlaneGeometry(width, depth),
      material,
      [x, y, z],
      { castShadow: false, receiveShadow: false, rotation: [-Math.PI / 2, 0, 0] },
    );
    mesh.renderOrder = 2;
  };

  // Realistic wooden workbench slab with rounded edges.
  const benchWidth = 6.9;
  const benchDepth = 3.75;
  addMesh(
    new RoundedBoxGeometry(benchWidth, 0.17, benchDepth, 4, 0.045),
    woodMaterial,
    [0, floorY - 0.08, 0],
    { castShadow: false, receiveShadow: true },
  );
  // Edge banding and steel apron.
  addMesh(
    new RoundedBoxGeometry(benchWidth + 0.06, 0.055, benchDepth + 0.06, 2, 0.018),
    benchFrameMaterial,
    [0, floorY - 0.18, 0],
    { castShadow: false, receiveShadow: true },
  );
  addMesh(
    new RoundedBoxGeometry(benchWidth - 0.15, 0.035, benchDepth - 0.15, 2, 0.012),
    benchFrameMaterial,
    [0, floorY - 0.27, 0],
    { castShadow: false, receiveShadow: true },
  );
  for (const x of [-3.05, 3.05]) {
    for (const z of [-1.55, 1.55]) {
      addMesh(
        new RoundedBoxGeometry(0.14, 0.86, 0.14, 2, 0.02),
        benchFrameMaterial,
        [x, floorY - 0.6, z],
      );
    }
  }
  addMesh(
    new RoundedBoxGeometry(benchWidth - 0.4, 0.055, 0.09, 2, 0.015),
    benchFrameMaterial,
    [0, floorY - 0.38, 1.62],
  );
  addMesh(
    new RoundedBoxGeometry(benchWidth - 0.4, 0.055, 0.09, 2, 0.015),
    benchFrameMaterial,
    [0, floorY - 0.38, -1.62],
  );
  // Lower storage shelf visible beneath the bench.
  addMesh(
    new RoundedBoxGeometry(benchWidth - 0.35, 0.07, benchDepth - 0.45, 3, 0.025),
    woodMaterial,
    [0, floorY - 0.78, -0.05],
    { castShadow: false, receiveShadow: true },
  );
  // Drawer front under the front apron.
  addMesh(
    new RoundedBoxGeometry(1.25, 0.19, 0.06, 3, 0.02),
    woodMaterial,
    [1.65, floorY - 0.26, 1.71],
    { castShadow: false, receiveShadow: true },
  );
  addMesh(
    new RoundedBoxGeometry(0.38, 0.026, 0.04, 2, 0.01),
    darkMetal,
    [1.65, floorY - 0.26, 1.76],
  );

  // Dark rubber assembly mat with rounded corners and contact shadow.
  const matWidth = 3.2;
  const matDepth = 2.12;
  addMesh(
    new RoundedBoxGeometry(matWidth, 0.006, matDepth, 4, 0.0025),
    matMaterial,
    [0, floorY + 0.006, 0],
    { castShadow: false, receiveShadow: true },
  );
  // Small raised mat edge trim.
  const matTrim = trackMaterial(standard(0x31383c, 0.86));
  for (const z of [-matDepth / 2, matDepth / 2]) {
    addMesh(
      new RoundedBoxGeometry(matWidth + 0.03, 0.008, 0.025, 2, 0.006),
      matTrim,
      [0, floorY + 0.009, z],
      { castShadow: false, receiveShadow: true },
    );
  }
  for (const x of [-matWidth / 2, matWidth / 2]) {
    addMesh(
      new RoundedBoxGeometry(0.025, 0.008, matDepth + 0.03, 2, 0.006),
      matTrim,
      [x, floorY + 0.009, 0],
      { castShadow: false, receiveShadow: true },
    );
  }
  addContactShadow(0, 0, 2.65, 2.0, floorY + 0.0105, 0.28);

  // Enclosed workshop room: concrete floor, ceiling and four walls.
  addMesh(
    new RoundedBoxGeometry(floorWidth, 0.12, floorDepth, 2, 0.01),
    floorMaterial,
    [roomCenterX, floorLevel - 0.06, roomCenterZ],
    { castShadow: false, receiveShadow: true },
  );
  addContactShadow(0, 0, 6.7, 3.6, floorLevel + 0.004, 0.22);
  addMesh(
    new RoundedBoxGeometry(floorWidth, 0.12, floorDepth, 2, 0.01),
    ceilingMaterial,
    [roomCenterX, ceilingY + 0.06, roomCenterZ],
    { castShadow: false, receiveShadow: true },
  );
  addMesh(
    new RoundedBoxGeometry(floorWidth, wallHeight, 0.16, 2, 0.02),
    wallMaterial,
    [roomCenterX, wallCenterY, roomBack],
    { castShadow: false, receiveShadow: true },
  );
  addMesh(
    new RoundedBoxGeometry(floorWidth, wallHeight, 0.16, 2, 0.02),
    wallMaterial,
    [roomCenterX, wallCenterY, roomFront],
    { castShadow: false, receiveShadow: true },
  );
  addMesh(
    new RoundedBoxGeometry(0.16, wallHeight, floorDepth, 2, 0.02),
    wallMaterial,
    [roomLeft, wallCenterY, roomCenterZ],
    { castShadow: false, receiveShadow: true },
  );
  addMesh(
    new RoundedBoxGeometry(0.16, wallHeight, floorDepth, 2, 0.02),
    wallMaterial,
    [roomRight, wallCenterY, roomCenterZ],
    { castShadow: false, receiveShadow: true },
  );

  // Back wall trim, wainscot band and vertical panel seams.
  addMesh(
    new RoundedBoxGeometry(9.1, 0.95, 0.06, 2, 0.01),
    wallTrim,
    [roomCenterX, floorY + 0.55, roomBack + 0.11],
    { castShadow: false, receiveShadow: true },
  );
  addMesh(
    new RoundedBoxGeometry(9.1, 0.18, 0.08, 2, 0.015),
    wallTrim,
    [roomCenterX, floorLevel + 0.09, roomBack + 0.11],
    { castShadow: false, receiveShadow: true },
  );
  const panelBottomY = floorY + 0.15;
  const panelHeight = ceilingY - panelBottomY;
  const panelCenterY = (ceilingY + panelBottomY) / 2;
  for (const x of [-3.6, 0, 3.6]) {
    addMesh(
      new RoundedBoxGeometry(0.06, panelHeight, 0.08, 2, 0.012),
      wallPanel,
      [x, panelCenterY, roomBack + 0.10],
      { castShadow: false, receiveShadow: true },
    );
  }
  // Side and front wall paneling and baseboards complete the room shell.
  for (const side of [-1, 1] as const) {
    const wallX = side < 0 ? roomLeft : roomRight;
    const inward = side < 0 ? 1 : -1;
    addMesh(
      new RoundedBoxGeometry(0.10, panelHeight, floorDepth - 0.8, 2, 0.02),
      wallPanel,
      [wallX + inward * 0.10, panelCenterY, roomCenterZ],
      { castShadow: false, receiveShadow: true },
    );
    addMesh(
      new RoundedBoxGeometry(0.08, 0.18, floorDepth - 0.2, 2, 0.015),
      wallTrim,
      [wallX + inward * 0.11, floorLevel + 0.09, roomCenterZ],
      { castShadow: false, receiveShadow: true },
    );
  }
  addMesh(
    new RoundedBoxGeometry(9.1, 0.18, 0.08, 2, 0.015),
    wallTrim,
    [roomCenterX, floorLevel + 0.09, roomFront - 0.11],
    { castShadow: false, receiveShadow: true },
  );
  for (const x of [-3.6, 0, 3.6]) {
    addMesh(
      new RoundedBoxGeometry(0.06, panelHeight, 0.08, 2, 0.012),
      wallPanel,
      [x, panelCenterY, roomFront - 0.10],
      { castShadow: false, receiveShadow: true },
    );
  }

  // Wall-mounted tool pegboard with dark frame and subtle hanging hardware.
  addMesh(
    new RoundedBoxGeometry(3.85, 1.72, 0.055, 3, 0.018),
    benchFrameMaterial,
    [-0.35, floorY + 1.78, -3.22],
    { castShadow: false, receiveShadow: true },
  );
  addMesh(
    new RoundedBoxGeometry(3.68, 1.55, 0.035, 2, 0.012),
    pegboardMaterial,
    [-0.35, floorY + 1.78, -3.185],
    { castShadow: false, receiveShadow: true },
  );
  // Small pegboard hooks and a hanging paper parts list / shelf.
  for (const [x, y] of [[-1.45, 2.1], [-0.95, 2.15], [0.35, 2.05], [0.85, 1.9]] as const) {
    addMesh(
      new THREE.CylinderGeometry(0.008, 0.008, 0.055, 10),
      darkMetal,
      [x, floorY + y, -3.145],
      { rotation: [Math.PI / 2, 0, 0] },
    );
  }
  addMesh(
    new RoundedBoxGeometry(0.62, 0.42, 0.02, 2, 0.012),
    trackMaterial(standard(0xe5e1d6, 0.84)),
    [1.35, floorY + 1.95, -3.15],
    { castShadow: false, receiveShadow: true },
  );
  for (const y of [2.06, 1.98, 1.90]) {
    addMesh(
      new RoundedBoxGeometry(0.44, 0.014, 0.012, 2, 0.004),
      trackMaterial(standard(0x6f7678, 0.9)),
      [1.32, floorY + y, -3.135],
      { castShadow: false, receiveShadow: true },
    );
  }

  // Rear shelf with storage bins and small component drawers.
  addMesh(
    new RoundedBoxGeometry(2.4, 0.075, 0.42, 3, 0.02),
    benchFrameMaterial,
    [2.95, floorY + 1.35, -2.95],
    { castShadow: false, receiveShadow: true },
  );
  for (const [x, color] of [
    [2.15, 0x435158], [2.75, 0x4c5c57], [3.35, 0x565047],
  ] as const) {
    addMesh(
      new RoundedBoxGeometry(0.48, 0.26, 0.31, 3, 0.025),
      trackMaterial(standard(color, 0.78, 0.08)),
      [x, floorY + 1.53, -2.94],
    );
    addMesh(
      new RoundedBoxGeometry(0.26, 0.05, 0.02, 2, 0.008),
      darkMetal,
      [x, floorY + 1.47, -2.77],
    );
  }

  // Overhead industrial task light with warm diffuser and hanger rods.
  const lampY = floorY + 2.82;
  addMesh(
    new RoundedBoxGeometry(2.75, 0.105, 0.38, 4, 0.035),
    lampHousing,
    [0, lampY, -0.25],
  );
  addMesh(
    new RoundedBoxGeometry(2.45, 0.024, 0.25, 3, 0.012),
    lampDiffuser,
    [0, lampY - 0.062, -0.25],
    { castShadow: false },
  );
  for (const x of [-1.05, 1.05]) {
    addMesh(
      new THREE.CylinderGeometry(0.013, 0.013, 0.58, 10),
      darkMetal,
      [x, lampY + 0.33, -0.25],
    );
  }
  addMesh(
    new RoundedBoxGeometry(7.5, 0.10, 0.13, 2, 0.02),
    benchFrameMaterial,
    [0, floorY + 3.35, -0.45],
    { castShadow: false },
  );

  // Licensed CC0 hand tools from Poly Haven (see THIRD_PARTY_ASSETS.md).
  type ToolKind = 'screwdriver' | 'wrench' | 'pliers';
  const toolPaths: Readonly<Record<ToolKind, string>> = {
    screwdriver: '/models/workshop/tools/screwdriver/screwdriver.gltf',
    wrench: '/models/workshop/tools/wrench/wrench.gltf',
    pliers: '/models/workshop/tools/pliers/pliers.gltf',
  };
  const toolPlacements: Readonly<Record<ToolKind, {
    bench: { x: number; z: number; rotationY: number; scale: number };
    hanging: { x: number; y: number; scale: number };
  }>> = {
    screwdriver: {
      bench: { x: -2.05, z: 0.72, rotationY: 0.28, scale: 1.9 },
      hanging: { x: -0.72, y: 1.92, scale: 1.9 },
    },
    wrench: {
      bench: { x: 2.02, z: 0.8, rotationY: -0.36, scale: 1.6 },
      hanging: { x: -1.35, y: 1.87, scale: 1.5 },
    },
    pliers: {
      bench: { x: 1.8, z: 1.34, rotationY: 0.24, scale: 1.8 },
      hanging: { x: 0.72, y: 1.965, scale: 1.75 },
    },
  };
  const toolGeometries = new Set<THREE.BufferGeometry>();
  const toolMaterials = new Set<THREE.Material>();
  const toolTextures = new Set<THREE.Texture>();

  const prepareToolTemplate = (source: THREE.Group): THREE.Group => {
    source.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(source);
    const center = bounds.getCenter(new THREE.Vector3());
    const template = new THREE.Group();
    source.position.sub(center);
    template.add(source);
    template.traverse((part) => {
      const mesh = part as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (mesh.geometry) toolGeometries.add(mesh.geometry);
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) {
        if (!material) continue;
        const standardMaterial = material as THREE.MeshStandardMaterial;
        if ('envMapIntensity' in standardMaterial) standardMaterial.envMapIntensity = 0.9;
        toolMaterials.add(material);
        for (const value of Object.values(material)) {
          if (value && (value as THREE.Texture).isTexture) {
            const texture = value as THREE.Texture;
            if (renderer) {
              texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
            }
            toolTextures.add(texture);
          }
        }
      }
    });
    return template;
  };

  const disposeToolTemplate = (root: THREE.Object3D): void => {
    root.traverse((part) => {
      const mesh = part as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry?.dispose();
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) {
        if (!material) continue;
        for (const value of Object.values(material)) {
          if (value && (value as THREE.Texture).isTexture) (value as THREE.Texture).dispose();
        }
        material.dispose();
      }
    });
  };

  const addBenchTool = (kind: ToolKind, template: THREE.Group): void => {
    const placement = toolPlacements[kind].bench;
    const root = new THREE.Group();
    root.position.set(placement.x, 0, placement.z);
    root.rotation.y = placement.rotationY;
    const oriented = new THREE.Group();
    if (kind !== 'wrench') oriented.rotation.x = -Math.PI / 2;
    const model = template.clone(true);
    model.scale.setScalar(placement.scale);
    oriented.add(model);
    root.add(oriented);
    group.add(root);
    root.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(root);
    if (!bounds.isEmpty()) {
      root.position.y += benchTopY + 0.001 - bounds.min.y;
      root.updateMatrixWorld(true);
    }
  };

  const addHangingTool = (kind: ToolKind, template: THREE.Group): void => {
    const placement = toolPlacements[kind].hanging;
    const root = new THREE.Group();
    root.position.set(placement.x, floorY + placement.y, 0);
    const oriented = new THREE.Group();
    if (kind === 'wrench') oriented.rotation.x = -Math.PI / 2;
    const model = template.clone(true);
    model.scale.setScalar(placement.scale);
    oriented.add(model);
    root.add(oriented);
    group.add(root);
    root.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(root);
    if (!bounds.isEmpty()) {
      root.position.z += -3.152 - bounds.min.z;
      root.updateMatrixWorld(true);
    }
  };

  for (const kind of Object.keys(toolPaths) as ToolKind[]) {
    void loadGltfAsset(toolPaths[kind]).then((asset) => {
      if (disposed) {
        disposeToolTemplate(asset.scene);
        return;
      }
      const template = prepareToolTemplate(asset.scene);
      addBenchTool(kind, template);
      addHangingTool(kind, template);
    }).catch((error: unknown) => {
      console.warn(`Workshop tool model "${toolPaths[kind]}" unavailable.`, error);
    });
  }

  addContactShadow(-2.05, 0.72, 0.42, 0.26, benchTopY + 0.004, 0.22);
  addContactShadow(2.02, 0.8, 0.58, 0.34, benchTopY + 0.004, 0.22);
  addContactShadow(1.8, 1.34, 0.42, 0.28, benchTopY + 0.004, 0.2);

  // Small parts tray on the left rear of the wood worktop, outside the mat.
  const tray = new THREE.Group();
  tray.position.set(-2.0, benchTopY + 0.02, -0.48);
  tray.rotation.y = -0.18;
  const trayMaterial = trackMaterial(standard(0x2c3438, 0.78, 0.08));
  addMesh(
    new RoundedBoxGeometry(0.68, 0.028, 0.44, 3, 0.018),
    trayMaterial,
    [0, 0, 0],
    { parent: tray },
  );
  for (const z of [-0.21, 0.21]) {
    addMesh(
      new RoundedBoxGeometry(0.68, 0.075, 0.025, 2, 0.01),
      trayMaterial,
      [0, 0.036, z],
      { parent: tray },
    );
  }
  for (const x of [-0.33, 0.33]) {
    addMesh(
      new RoundedBoxGeometry(0.025, 0.075, 0.44, 2, 0.01),
      trayMaterial,
      [x, 0.036, 0],
      { parent: tray },
    );
  }
  addMesh(
    new RoundedBoxGeometry(0.022, 0.065, 0.4, 2, 0.008),
    trayMaterial,
    [0.06, 0.034, 0],
    { parent: tray },
  );
  const fastenerPositions = [
    [-0.22, 0.01, 0.07, 0.028, 0.016], [-0.18, 0.01, -0.08, 0.02, 0.03],
    [-0.06, 0.01, 0.05, 0.022, 0.02], [0.17, 0.01, -0.06, 0.024, 0.018],
    [0.25, 0.01, 0.09, 0.018, 0.026], [0.19, 0.01, 0.03, 0.03, 0.012],
  ] as const;
  for (const [x, y, z, radius, height] of fastenerPositions) {
    addMesh(
      new THREE.CylinderGeometry(radius, radius, height, 6),
      brightMetal,
      [x, y + 0.025, z],
      { parent: tray },
    );
    addMesh(
      new THREE.CylinderGeometry(radius * 0.45, radius * 0.45, height + 0.012, 10),
      darkMetal,
      [x, y + 0.028, z],
      { parent: tray },
    );
  }
  group.add(tray);
  addContactShadow(-2.0, -0.48, 0.8, 0.56, benchTopY + 0.004, 0.26);

  // Peg clips over the hanging tools.
  for (const x of [-1.35, -0.72, 0.72]) {
    addMesh(
      new THREE.CylinderGeometry(0.009, 0.009, 0.045, 10),
      darkMetal,
      [x, floorY + 2.13, -3.135],
      { rotation: [Math.PI / 2, 0, 0] },
    );
    addMesh(
      new THREE.CylinderGeometry(0.012, 0.012, 0.018, 12),
      brightMetal,
      [x, floorY + 2.13, -3.148],
      { rotation: [Math.PI / 2, 0, 0] },
    );
  }

  // Warm overhead spot light, neutral fill, subtle cool rim, and soft shadows.
  const warmFill = new THREE.PointLight(0xffdfb7, 1.8, 7.5, 1.8);
  warmFill.position.set(0, lampY - 0.35, -0.25);
  group.add(warmFill);
  const overhead = new THREE.SpotLight(0xffe4c2, 20, 9.5, Math.PI * 0.34, 0.85, 1.6);
  overhead.position.set(0.05, lampY - 0.12, -0.15);
  overhead.target.position.set(0, floorY - 0.02, 0.05);
  overhead.castShadow = true;
  overhead.shadow.mapSize.set(2048, 2048);
  overhead.shadow.camera.near = 0.45;
  overhead.shadow.camera.far = 8.5;
  overhead.shadow.bias = -0.0006;
  overhead.shadow.normalBias = 0.025;
  overhead.shadow.radius = 4;
  group.add(overhead);
  group.add(overhead.target);
  const neutralAmbient = new THREE.HemisphereLight(0xdbe6f0, 0x302a25, 0.55);
  group.add(neutralAmbient);
  const coolRim = new THREE.DirectionalLight(0xbfd7f2, 0.35);
  coolRim.position.set(-3.4, floorY + 2.6, 3.4);
  group.add(coolRim);

  scene.add(group);

  let enabled = false;
  let environmentTarget: THREE.WebGLRenderTarget | undefined;
  let environmentTexture: THREE.Texture | undefined;
  let pmremGenerator: THREE.PMREMGenerator | undefined;

  const ensureEnvironmentReflection = (): void => {
    if (!renderer || environmentTexture) return;
    try {
      pmremGenerator = new THREE.PMREMGenerator(renderer);
      const room = new RoomEnvironment();
      environmentTarget = pmremGenerator.fromScene(room, 0.04);
      environmentTexture = environmentTarget.texture;
      room.traverse((part) => {
        if ((part as THREE.Mesh).isMesh) {
          const mesh = part as THREE.Mesh;
          mesh.geometry?.dispose();
          const material = mesh.material;
          if (Array.isArray(material)) material.forEach((item) => item.dispose());
          else material?.dispose();
        }
      });
    } catch {
      environmentTarget = undefined;
      environmentTexture = undefined;
    }
  };

  const setEnabled = (nextEnabled: boolean): void => {
    enabled = nextEnabled;
    group.visible = nextEnabled;
    grid.visible = !nextEnabled;
    if (nextEnabled) {
      ensureEnvironmentReflection();
      scene.background = new THREE.Color(0x11161a);
      scene.fog = new THREE.Fog(0x11161a, 9.5, 24);
      if (environmentTexture && 'environmentIntensity' in scene) {
        scene.environment = environmentTexture;
        scene.environmentIntensity = 0.35;
      }
      for (const state of baseLights) {
        state.light.intensity = state.intensity * 0.18;
        if ('castShadow' in state.light) {
          (state.light as THREE.DirectionalLight).castShadow = false;
        }
      }
    } else {
      scene.background = originalBackground;
      scene.fog = originalFog;
      scene.environment = originalEnvironment;
      if ('environmentIntensity' in scene) {
        scene.environmentIntensity = originalEnvironmentIntensity ?? 1;
      }
      for (const state of baseLights) {
        state.light.intensity = state.intensity;
        if ('castShadow' in state.light) {
          (state.light as THREE.DirectionalLight).castShadow = state.castShadow;
        }
      }
    }
  };

  return {
    group,
    setEnabled,
    isEnabled: () => enabled,
    getCameraBounds: () => cameraBounds.clone(),
    dispose() {
      disposed = true;
      scene.remove(group);
      if (enabled) {
        scene.background = originalBackground;
        scene.fog = originalFog;
        scene.environment = originalEnvironment;
        if ('environmentIntensity' in scene) {
          scene.environmentIntensity = originalEnvironmentIntensity ?? 1;
        }
        grid.visible = true;
        for (const state of baseLights) {
          state.light.intensity = state.intensity;
          if ('castShadow' in state.light) {
            (state.light as THREE.DirectionalLight).castShadow = state.castShadow;
          }
        }
      }
      ownedTextures.forEach(({ texture }) => texture.dispose());
      softShadowMap?.dispose();
      ownedGeometries.forEach((geometry) => geometry.dispose());
      ownedMaterials.forEach((material) => material.dispose());
      toolGeometries.forEach((geometry) => geometry.dispose());
      toolMaterials.forEach((material) => material.dispose());
      toolTextures.forEach((texture) => texture.dispose());
      toolGeometries.clear();
      toolMaterials.clear();
      toolTextures.clear();
      environmentTarget?.dispose();
      pmremGenerator?.dispose();
    },
  };
}
