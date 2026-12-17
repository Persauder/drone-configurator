import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { DroneConfiguration } from '../../configurator/types';
import { isCoaxialConcept } from '../../configurator/propulsionArchitecture';
import { getGhostPlan, type GhostPlanItem } from '../../ui/contextualCatalogue';
import { loadGltfAsset } from '../modelLoader';
import { applyVegaHubVariant } from '../propellerHubs';
import { VEGA_INTERNAL_SLOTS } from '../vegaInternalModels';

export interface GhostComponentSceneOptions {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  groundY: number;
  getConfiguration(): Readonly<DroneConfiguration>;
  isMissionSelected(): boolean;
  getFrame(): THREE.Object3D | undefined;
  onSelectComponent(componentId: string): void;
}

export interface GhostComponentController {
  readonly group: THREE.Group;
  setEnabled(enabled: boolean): void;
  isEnabled(): boolean;
  setActiveCategory(componentId?: string): void;
  refresh(): void;
  update(deltaSeconds?: number): void;
  dispose(): void;
}

interface MaterialState {
  material: THREE.MeshStandardMaterial;
  baseOpacity: number;
  baseEmissive: number;
}

interface LineState {
  material: THREE.LineBasicMaterial;
  baseOpacity: number;
}

interface GhostEntry {
  componentId: string;
  root: THREE.Group;
  anchor?: THREE.Object3D;
  anchorOffset: THREE.Vector3;
  anchorRotationY: number;
  materials: MaterialState[];
  lines: LineState[];
  ownedGeometries: THREE.BufferGeometry[];
  ownedMaterials: THREE.Material[];
  hover: number;
  hoverTarget: THREE.Object3D;
  hoverBaseScale: number;
  marker?: THREE.Object3D;
}

interface GhostMarkerMaterialState {
  material: THREE.MeshBasicMaterial | THREE.LineBasicMaterial;
  baseOpacity: number;
}

interface GhostMarker {
  componentId: string;
  root: THREE.Group;
  visual: THREE.Group;
  anchor?: THREE.Object3D;
  offset: THREE.Vector3;
  materials: GhostMarkerMaterialState[];
  ownedGeometries: THREE.BufferGeometry[];
  ownedMaterials: THREE.Material[];
  hover: number;
  baseScale: number;
  primary: boolean;
  spinner?: THREE.Object3D;
}

const GHOST_GROUP_NAME = 'GhostComponents';
const WORKSHOP_ENV_NAME = 'WorkshopEnvironment';
const GHOST_CYAN = 0x6fd0ff;
const GHOST_EMISSIVE = 0x1a5775;
// Matches ESC_INSTALLED_ROTATION_Y in components/escController.ts.
const ESC_GHOST_ROTATION_Y = -Math.PI / 2;

const VEGA_FRAME_ID = 'frame-aster-680';
const VEGA_PROP_GHOST_ASSET = '/models/propellers/vega/v280_cw.glb';
const VEGA_COAX_PROP_GHOST_LOWER_ASSET = '/models/propellers/vega/coaxial/v280_lower_ccw.glb';

const GHOST_ASSETS: Readonly<Record<string, string>> = {
  motor: '/models/motors/small/small_motor_closed.glb',
  propeller: '/models/propellers/small/small_propeller_cw.glb',
  esc: '/models/escs/small/esc_v25_4in1.glb',
  battery: '/models/batteries/small/small_battery.glb',
  'electronics-camera': '/models/electronics/camera/small_rgb_camera.glb',
  'electronics-gimbal': '/models/electronics/gimbal/small_gimbal.glb',
  'electronics-thermal-camera': '/models/workshop/ghosts/thermal_camera.glb',
  'electronics-lidar': '/models/workshop/ghosts/lidar_scanner.glb',
};

// Ghost-only external models are normalised to the payload attachment scale:
// thermal_camera.glb bounds: 0.19 x 0.24 x 0.145 m, pivot on footprint;
// lidar_scanner.glb bounds: 0.06 x 0.087 x 0.06 m, pivot on base.
const GHOST_ASSET_TRANSFORMS: Readonly<Record<string, {
  scale: number;
  offset: [number, number, number];
}>> = {
  'electronics-thermal-camera': {
    scale: 0.235,
    offset: [-0.015 * 0.235, -0.12 * 0.235, -0.0095 * 0.235],
  },
  'electronics-lidar': {
    scale: 0.9,
    offset: [0, -0.04354 * 0.9, 0],
  },
};

function isEffectivelyVisible(object: THREE.Object3D, stopAt?: THREE.Object3D): boolean {
  let current: THREE.Object3D | null = object;
  while (current) {
    if (!current.visible) return false;
    if (current === stopAt) return true;
    current = current.parent;
  }
  return true;
}

function findVisibleNodes(scene: THREE.Scene, pattern: RegExp): THREE.Object3D[] {
  const results: THREE.Object3D[] = [];
  scene.traverse((object) => {
    if (!pattern.test(object.name)) return;
    let ancestor: THREE.Object3D | null = object;
    while (ancestor) {
      if (ancestor.name === GHOST_GROUP_NAME || ancestor.name === WORKSHOP_ENV_NAME) return;
      ancestor = ancestor.parent;
    }
    if (!isEffectivelyVisible(object, scene)) return;
    results.push(object);
  });
  results.sort((left, right) => left.name.localeCompare(right.name));
  return results;
}

function resolveInstalledComponent(
  object: THREE.Object3D,
  scene: THREE.Scene,
  frameRoot: THREE.Object3D | undefined,
): string | undefined {
  let current: THREE.Object3D | null = object;
  while (current) {
    if (current.name === GHOST_GROUP_NAME || current.name === WORKSHOP_ENV_NAME) return undefined;
    const name = current.name;
    if (/^SmallQuad_Motor_\d+/.test(name)) return 'motor';
    if (/^SmallQuad_Propeller_|^SmallQuad_PropNut_|^SmallQuad_Motor\d+_PropellerMount/.test(name)) {
      return 'propeller';
    }
    if (/^VegaPropeller_|^VegaPropellerVisual_|^VegaCoaxialPropeller_|^VegaCoaxialPropellerVisual_/.test(name)
      || /^VegaMotor_(?:Quad|Hexa)_\d+_(?:Top|Bottom|Upper)?PropellerMount$/.test(name)) {
      return 'propeller';
    }
    if (/^VegaMotor_(?:Quad|Hexa)_\d+$|^VegaMotorMountHousing_|^VegaArmEndHousing_/.test(name)) {
      return 'motor';
    }
    if (/^SmallQuad_ESC|^VegaInternal_ESC/.test(name)) return 'esc';
    if (/^SmallQuad_Battery|^VegaInternal_Battery/.test(name)) return 'battery';
    if (/^VegaTank_|^VegaAgriculturalTank|^VegaAgriculturalModule/.test(name)) {
      return 'agricultural-modules';
    }
    if (/^VegaInternal_(?:FlightController|GNSS|RCReceiver)|^VegaExternal_RCAntenna|^VegaFrontCamera|^VegaRGB_Camera/.test(name)) {
      return 'required-electronics';
    }
    if (/^SmallQuad_Gimbal/.test(name)) return 'electronics-gimbal';
    if (/^SmallQuad_Camera/.test(name)) return 'electronics-camera';
    if (/^SmallQuad_(?:FlightController|GNSS|RCReceiver|RCAntenna|RC_Antenna)/.test(name)) {
      return 'required-electronics';
    }
    if (/^SmallQuad_Arm|^SmallQuad_TopPlate|^SmallQuad_BottomPlate|^SmallQuad_MotorMount_|^SmallQuad_ESCMount/.test(name)) {
      return 'frame';
    }
    if (/^VegaShell_|^VegaCore_|^VegaLanding_|^VegaArm_|^VegaMotorMount_|^VegaStabilizer_|^VegaAvionics_|^Vega_Root$/.test(name)) {
      return 'frame';
    }
    if (/^(?:Quad|Hexa|Octo)_Body$/.test(name)) return 'frame';
    if (current === scene) break;
    current = current.parent;
  }
  if (frameRoot) {
    let ancestor: THREE.Object3D | null = object;
    while (ancestor) {
      if (ancestor === frameRoot) return 'frame';
      ancestor = ancestor.parent;
    }
  }
  return undefined;
}

function ghostMaterial(
  opacity: number,
  emissiveIntensity = 0.45,
  color = GHOST_CYAN,
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    emissive: GHOST_EMISSIVE,
    emissiveIntensity,
    roughness: 0.3,
    metalness: 0.12,
    transparent: true,
    opacity,
    depthWrite: false,
    side: THREE.FrontSide,
  });
}

function ghostLineMaterial(opacity: number, dashed = false): THREE.LineBasicMaterial {
  if (dashed) {
    return new THREE.LineDashedMaterial({
      color: 0x98e2ff,
      transparent: true,
      opacity,
      dashSize: 0.045,
      gapSize: 0.035,
      depthWrite: false,
    }) as unknown as THREE.LineBasicMaterial;
  }
  return new THREE.LineBasicMaterial({
    color: 0x9be5ff,
    transparent: true,
    opacity,
    depthWrite: false,
  });
}

function addInvisibleHit(
  entry: GhostEntry,
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  position: [number, number, number] = [0, 0, 0],
  componentId = entry.componentId,
): void {
  entry.ownedGeometries.push(geometry);
  const material = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
    colorWrite: false,
  });
  entry.ownedMaterials.push(material);
  const hit = new THREE.Mesh(geometry, material);
  hit.position.set(...position);
  hit.userData.ghostComponentId = componentId;
  parent.add(hit);
}

function createRotorMarkerMesh(
  entry: GhostEntry,
  parent: THREE.Object3D,
  scale = 1,
): THREE.Group {
  const marker = new THREE.Group();
  const ringMaterial = ghostMaterial(0.85, 0.9);
  entry.ownedMaterials.push(ringMaterial);
  entry.materials.push({ material: ringMaterial, baseOpacity: 0.85, baseEmissive: 0.9 });
  const ringGeometry = new THREE.TorusGeometry(0.082 * scale, 0.009 * scale, 10, 44);
  entry.ownedGeometries.push(ringGeometry);
  const ring = new THREE.Mesh(ringGeometry, ringMaterial);
  ring.rotation.x = Math.PI / 2;
  marker.add(ring);
  const coreMaterial = ghostMaterial(0.95, 1.2);
  entry.ownedMaterials.push(coreMaterial);
  entry.materials.push({ material: coreMaterial, baseOpacity: 0.95, baseEmissive: 1.2 });
  const coreGeometry = new THREE.OctahedronGeometry(0.036 * scale, 1);
  entry.ownedGeometries.push(coreGeometry);
  const core = new THREE.Mesh(coreGeometry, coreMaterial);
  core.position.y = 0.025 * scale;
  marker.add(core);
  const dashedGeometry = new THREE.BufferGeometry().setFromPoints(
    Array.from({ length: 40 }, (_, index) => {
      const angle = (index / 40) * Math.PI * 2;
      return new THREE.Vector3(Math.cos(angle) * 0.12 * scale, 0, Math.sin(angle) * 0.12 * scale);
    }),
  );
  entry.ownedGeometries.push(dashedGeometry);
  const dashedMaterial = ghostLineMaterial(0.4, true);
  entry.ownedMaterials.push(dashedMaterial);
  entry.lines.push({ material: dashedMaterial, baseOpacity: 0.4 });
  const dashed = new THREE.LineLoop(dashedGeometry, dashedMaterial);
  dashed.computeLineDistances();
  marker.add(dashed);
  parent.add(marker);
  return marker;
}

export function createGhostComponentController(
  options: GhostComponentSceneOptions,
): GhostComponentController {
  const { scene, camera, renderer, groundY } = options;
  const group = new THREE.Group();
  group.name = GHOST_GROUP_NAME;
  group.visible = false;
  scene.add(group);

  const frameGhostRoot = new THREE.Group();
  frameGhostRoot.name = 'GhostFrameTarget';
  group.add(frameGhostRoot);
  const markerRoot = new THREE.Group();
  markerRoot.name = 'GhostMarkers';
  group.add(markerRoot);

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const entries: GhostEntry[] = [];
  const markers: GhostMarker[] = [];
  const templateCache = new Map<string, THREE.Group>();
  const templateGeometries = new Set<THREE.BufferGeometry>();
  const loadingTemplates = new Set<string>();
  const failedTemplates = new Set<string>();
  const pointerState = { down: undefined as { x: number; y: number; pointerId: number } | undefined };
  const hoverState = {
    dirty: false,
    clientX: 0,
    clientY: 0,
    componentId: undefined as string | undefined,
    inside: false,
  };
  let enabled = false;
  let disposed = false;
  let time = 0;
  let listenersAttached = false;
  let requestedCategory: string | undefined;

  const makeEntry = (componentId: string, root = new THREE.Group()): GhostEntry => {
    root.name = `Ghost_${componentId}`;
    root.userData.ghostComponentId = componentId;
    const entry: GhostEntry = {
      componentId,
      root,
      anchorOffset: new THREE.Vector3(),
      anchorRotationY: 0,
      materials: [],
      lines: [],
      ownedGeometries: [],
      ownedMaterials: [],
      hover: 0,
      hoverTarget: root,
      hoverBaseScale: 1,
    };
    return entry;
  };

  const addEntry = (entry: GhostEntry): void => {
    entries.push(entry);
    if (entry.root.parent !== group) group.add(entry.root);
  };

  const addGhostMesh = (
    entry: GhostEntry,
    parent: THREE.Object3D,
    geometry: THREE.BufferGeometry,
    opacity: number,
    emissiveIntensity = 0.45,
    position: [number, number, number] = [0, 0, 0],
    rotation?: [number, number, number],
    scale?: [number, number, number],
  ): THREE.Mesh => {
    entry.ownedGeometries.push(geometry);
    const material = ghostMaterial(opacity, emissiveIntensity);
    entry.ownedMaterials.push(material);
    entry.materials.push({ material, baseOpacity: opacity, baseEmissive: emissiveIntensity });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...position);
    if (rotation) mesh.rotation.set(...rotation);
    if (scale) mesh.scale.set(...scale);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.renderOrder = 3;
    mesh.userData.ghostComponentId = entry.componentId;
    parent.add(mesh);
    return mesh;
  };

  const disposeEntry = (entry: GhostEntry): void => {
    entry.root.removeFromParent();
    entry.ownedGeometries.forEach((geometry) => geometry.dispose());
    entry.ownedMaterials.forEach((material) => material.dispose());
  };

  const clearEntries = (): void => {
    for (const entry of entries) disposeEntry(entry);
    entries.length = 0;
  };

  const markerOffsetFor = (category: string): THREE.Vector3 => {
    if (category === 'esc' || category === 'battery') {
      const configuration = options.getConfiguration();
      if (configuration.frame?.id === VEGA_FRAME_ID) {
        return category === 'esc'
          ? new THREE.Vector3(0, 0.030, 0)
          : new THREE.Vector3(0, 0.045, 0);
      }
    }
    switch (category) {
      case 'motor': return new THREE.Vector3(0, 0.055, 0);
      case 'propeller': return new THREE.Vector3(0, 0.045, 0);
      case 'esc': return new THREE.Vector3(0, 0.095, 0);
      case 'battery': return new THREE.Vector3(0, 0.06, 0);
      case 'electronics-camera': return new THREE.Vector3(0, 0.06, 0);
      case 'electronics-gimbal': return new THREE.Vector3(0, 0.045, 0.02);
      case 'electronics-thermal-camera': return new THREE.Vector3(-0.095, 0.055, 0.01);
      case 'electronics-lidar': return new THREE.Vector3(0.095, 0.055, 0.01);
      case 'electronics-multispectral-camera': return new THREE.Vector3(0.035, 0.055, 0.01);
      case 'agricultural-modules': return new THREE.Vector3(0, -0.135, 0);
      default: return new THREE.Vector3();
    }
  };

  const applyMarkerTransform = (marker: GhostMarker): void => {
    if (!marker.anchor) return;
    marker.anchor.updateWorldMatrix(true, false);
    marker.anchor.getWorldPosition(marker.root.position);
    marker.root.position.add(marker.offset);
  };

  const disposeMarker = (marker: GhostMarker): void => {
    marker.root.removeFromParent();
    marker.ownedGeometries.forEach((geometry) => geometry.dispose());
    marker.ownedMaterials.forEach((material) => material.dispose());
  };

  const clearMarkers = (): void => {
    for (const marker of markers) disposeMarker(marker);
    markers.length = 0;
  };

  const createMarker = (
    componentId: string,
    anchor: THREE.Object3D | undefined,
    worldPosition: THREE.Vector3,
    primary = false,
  ): void => {
    const root = new THREE.Group();
    root.name = `GhostMarker_${componentId}`;
    root.userData.ghostComponentId = componentId;
    const visual = new THREE.Group();
    const ownedGeometries: THREE.BufferGeometry[] = [];
    const ownedMaterials: THREE.Material[] = [];
    const materials: GhostMarkerMaterialState[] = [];

    const addPart = (
      geometry: THREE.BufferGeometry,
      material: THREE.MeshBasicMaterial,
      baseOpacity: number,
      position: [number, number, number] = [0, 0, 0],
      rotation?: [number, number, number],
    ): THREE.Mesh => {
      ownedGeometries.push(geometry);
      ownedMaterials.push(material);
      materials.push({ material, baseOpacity });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(...position);
      if (rotation) mesh.rotation.set(...rotation);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.renderOrder = 5;
      mesh.userData.ghostComponentId = componentId;
      visual.add(mesh);
      return mesh;
    };

    const ringMaterial = new THREE.MeshBasicMaterial({
      color: primary ? 0x9be5ff : 0x8fd8ff,
      transparent: true,
      opacity: primary ? 0.82 : 0.58,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    });
    addPart(
      new THREE.TorusGeometry(primary ? 0.062 : 0.024, primary ? 0.0075 : 0.004, 8, primary ? 40 : 24),
      ringMaterial,
      primary ? 0.82 : 0.58,
      [0, 0, 0],
      [Math.PI / 2, 0, 0],
    );

    const coreMaterial = new THREE.MeshBasicMaterial({
      color: 0xc8f2ff,
      transparent: true,
      opacity: primary ? 0.92 : 0.76,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    });
    const core = primary
      ? addPart(
        new THREE.OctahedronGeometry(0.03, 1),
        coreMaterial,
        0.92,
        [0, 0.02, 0],
      )
      : addPart(
        new THREE.SphereGeometry(0.009, 12, 8),
        coreMaterial,
        0.76,
        [0, 0.008, 0],
      );

    if (primary) {
      const dashedGeometry = new THREE.BufferGeometry().setFromPoints(
        Array.from({ length: 48 }, (_, index) => {
          const angle = (index / 48) * Math.PI * 2;
          return new THREE.Vector3(Math.cos(angle) * 0.105, 0, Math.sin(angle) * 0.105);
        }),
      );
      const dashedMaterial = new THREE.LineDashedMaterial({
        color: 0x98e2ff,
        transparent: true,
        opacity: 0.36,
        dashSize: 0.045,
        gapSize: 0.035,
        depthWrite: false,
        depthTest: false,
      });
      ownedGeometries.push(dashedGeometry);
      ownedMaterials.push(dashedMaterial);
      materials.push({ material: dashedMaterial, baseOpacity: 0.36 });
      const dashed = new THREE.LineLoop(dashedGeometry, dashedMaterial);
      dashed.computeLineDistances();
      dashed.renderOrder = 5;
      visual.add(dashed);
    }

    const hitGeometry = new THREE.SphereGeometry(primary ? 0.14 : 0.075, 10, 8);
    const hitMaterial = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    });
    ownedGeometries.push(hitGeometry);
    ownedMaterials.push(hitMaterial);
    const hit = new THREE.Mesh(hitGeometry, hitMaterial);
    hit.position.y = 0.01;
    hit.userData.ghostComponentId = componentId;
    root.add(visual, hit);

    const marker: GhostMarker = {
      componentId,
      root,
      visual,
      anchor,
      offset: markerOffsetFor(componentId),
      materials,
      ownedGeometries,
      ownedMaterials,
      hover: 0,
      baseScale: 1,
      primary,
      spinner: primary ? core : undefined,
    };
    if (anchor) {
      applyMarkerTransform(marker);
    } else {
      root.position.copy(worldPosition).add(marker.offset);
    }
    markerRoot.add(root);
    markers.push(marker);
  };

  const disposeTemplate = (template: THREE.Object3D): void => {
    template.traverse((part) => {
      if ((part as THREE.Mesh).isMesh) {
        const mesh = part as THREE.Mesh;
        mesh.geometry?.dispose();
        const material = mesh.material;
        if (Array.isArray(material)) material.forEach((item) => item.dispose());
        else material?.dispose();
      }
    });
  };

  const ensureTemplate = (assetPath: string): void => {
    if (templateCache.has(assetPath) || loadingTemplates.has(assetPath)
      || failedTemplates.has(assetPath) || disposed) return;
    loadingTemplates.add(assetPath);
    loadGltfAsset(assetPath).then((asset) => {
      loadingTemplates.delete(assetPath);
      const template = asset.scene;
      if (disposed) {
        disposeTemplate(template);
        return;
      }
      template.traverse((part) => {
        if ((part as THREE.Mesh).isMesh) {
          const mesh = part as THREE.Mesh;
          templateGeometries.add(mesh.geometry);
          mesh.castShadow = false;
          mesh.receiveShadow = false;
        }
      });
      templateCache.set(assetPath, template);
      if (enabled) refresh();
    }).catch(() => {
      loadingTemplates.delete(assetPath);
      failedTemplates.add(assetPath);
    });
  };

  const attachTemplateGhost = (
    entry: GhostEntry,
    parent: THREE.Object3D,
    template: THREE.Group,
    opacity: number,
  ): void => {
    const clone = template.clone(true);
    const material = ghostMaterial(opacity, 0.4);
    entry.ownedMaterials.push(material);
    entry.materials.push({ material, baseOpacity: opacity, baseEmissive: 0.4 });
    clone.traverse((part) => {
      if ((part as THREE.Mesh).isMesh) {
        const mesh = part as THREE.Mesh;
        mesh.material = material;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mesh.renderOrder = 3;
        mesh.userData.ghostComponentId = entry.componentId;
      } else if ((part as THREE.Line).isLine) {
        part.visible = false;
      }
    });
    applyVegaHubVariant(clone, options.getConfiguration().motor?.id);
    const transform = GHOST_ASSET_TRANSFORMS[entry.componentId];
    if (transform) {
      const wrapper = new THREE.Group();
      clone.scale.setScalar(transform.scale);
      clone.position.set(...transform.offset);
      wrapper.add(clone);
      parent.add(wrapper);
    } else {
      parent.add(clone);
    }
  };

  const buildMotorFallback = (entry: GhostEntry, parent: THREE.Object3D): void => {
    addGhostMesh(entry, parent, new THREE.CylinderGeometry(0.036, 0.034, 0.04, 24),
      0.34, 0.45, [0, 0.02, 0]);
    addGhostMesh(entry, parent, new THREE.CylinderGeometry(0.043, 0.04, 0.012, 24),
      0.28, 0.35, [0, 0.002, 0]);
    addGhostMesh(entry, parent, new THREE.CylinderGeometry(0.01, 0.01, 0.03, 16),
      0.36, 0.5, [0, 0.052, 0]);
  };

  const buildPropellerFallback = (entry: GhostEntry, parent: THREE.Object3D): void => {
    addGhostMesh(entry, parent, new THREE.CylinderGeometry(0.02, 0.02, 0.022, 20),
      0.38, 0.5, [0, 0.01, 0]);
    addGhostMesh(entry, parent, new THREE.CapsuleGeometry(0.013, 0.27, 4, 10),
      0.25, 0.35, [0, 0.01, 0], [0, 0, Math.PI / 2], [1, 1, 0.45]);
  };

  const buildEscFallback = (entry: GhostEntry, parent: THREE.Object3D): void => {
    addGhostMesh(entry, parent, new RoundedBoxGeometry(0.105, 0.016, 0.07, 2, 0.006),
      0.3, 0.45, [0, 0.01, 0]);
    addGhostMesh(entry, parent, new THREE.CylinderGeometry(0.015, 0.015, 0.008, 18),
      0.36, 0.5, [-0.025, 0.022, 0.008]);
    addGhostMesh(entry, parent, new THREE.CylinderGeometry(0.015, 0.015, 0.008, 18),
      0.36, 0.5, [0.025, 0.022, -0.008]);
  };

  const buildBatteryFallback = (entry: GhostEntry, parent: THREE.Object3D): void => {
    addGhostMesh(entry, parent, new RoundedBoxGeometry(0.16, 0.062, 0.1, 3, 0.014),
      0.3, 0.45, [0, 0.035, 0]);
    addGhostMesh(entry, parent, new RoundedBoxGeometry(0.12, 0.012, 0.085, 2, 0.004),
      0.2, 0.3, [0, 0.071, 0]);
  };

  const buildVegaInternalEscGhost = (entry: GhostEntry, parent: THREE.Object3D): void => {
    // Matches the compact V40 internal-bay ESC concept silhouette.
    addGhostMesh(entry, parent, new RoundedBoxGeometry(0.054, 0.002, 0.038, 2, 0.0015),
      0.3, 0.45, [0, 0.001, 0]);
    addGhostMesh(entry, parent, new RoundedBoxGeometry(0.050, 0.011, 0.034, 2, 0.003),
      0.32, 0.48, [0, 0.0065, 0]);
    addGhostMesh(entry, parent, new RoundedBoxGeometry(0.044, 0.002, 0.028, 2, 0.0012),
      0.3, 0.44, [0, 0.0122, 0]);
    addGhostMesh(entry, parent, new RoundedBoxGeometry(0.032, 0.002, 0.024, 2, 0.001),
      0.36, 0.52, [0, 0.0138, 0]);
    for (let index = 0; index < 5; index += 1) {
      addGhostMesh(entry, parent, new THREE.BoxGeometry(0.0022, 0.0032, 0.021),
        0.38, 0.54, [-0.012 + index * 0.006, 0.0162, 0.001]);
    }
  };

  const buildVegaInternalBatteryGhost = (entry: GhostEntry, parent: THREE.Object3D): void => {
    // Matches the compact B6 10000 hard-case internal-bay battery concept.
    addGhostMesh(entry, parent, new RoundedBoxGeometry(0.106, 0.032, 0.188, 3, 0.006),
      0.3, 0.45, [0, 0.018, 0]);
    addGhostMesh(entry, parent, new RoundedBoxGeometry(0.096, 0.0024, 0.172, 2, 0.003),
      0.2, 0.32, [0, 0.0352, 0]);
    for (const z of [-0.036, 0.036]) {
      addGhostMesh(entry, parent, new THREE.BoxGeometry(0.024, 0.0075, 0.014),
        0.34, 0.5, [0, 0.0398, z]);
    }
    addGhostMesh(entry, parent, new THREE.CylinderGeometry(0.0044, 0.0044, 0.100, 16),
      0.36, 0.52, [0, 0.0436, 0], [Math.PI / 2, 0, 0]);
    addGhostMesh(entry, parent, new RoundedBoxGeometry(0.032, 0.002, 0.012, 2, 0.001),
      0.32, 0.46, [-0.025, 0.0360, -0.052]);
    for (let index = 0; index < 3; index += 1) {
      addGhostMesh(entry, parent, new THREE.BoxGeometry(0.0046, 0.0016, 0.0044),
        0.4, 0.55, [-0.034 + index * 0.009, 0.0372, -0.052]);
    }
    addGhostMesh(entry, parent, new RoundedBoxGeometry(0.030, 0.018, 0.020, 2, 0.003),
      0.34, 0.48, [0.020, 0.021, 0.100]);
    addGhostMesh(entry, parent, new THREE.BoxGeometry(0.020, 0.010, 0.010),
      0.42, 0.55, [0.020, 0.021, 0.110]);
  };

  const buildCameraFallback = (entry: GhostEntry, parent: THREE.Object3D): void => {
    addGhostMesh(entry, parent, new RoundedBoxGeometry(0.06, 0.05, 0.054, 3, 0.012),
      0.32, 0.45, [0, 0.025, 0]);
    addGhostMesh(entry, parent, new THREE.CylinderGeometry(0.023, 0.023, 0.02, 24),
      0.4, 0.55, [0, 0.025, 0.035], [Math.PI / 2, 0, 0]);
  };

  const buildGimbalFallback = (entry: GhostEntry, parent: THREE.Object3D): void => {
    addGhostMesh(entry, parent, new THREE.CylinderGeometry(0.032, 0.032, 0.022, 24),
      0.34, 0.45, [0, 0.01, 0]);
    addGhostMesh(entry, parent, new RoundedBoxGeometry(0.05, 0.07, 0.045, 3, 0.01),
      0.28, 0.4, [0, -0.045, 0]);
  };

  const buildMultispectralFallback = (entry: GhostEntry, parent: THREE.Object3D): void => {
    // Integrated low-profile sensor extension silhouette (not a large camera).
    addGhostMesh(entry, parent, new RoundedBoxGeometry(0.058, 0.016, 0.03, 2, 0.006),
      0.42, 0.55, [0, 0.008, 0]);
    for (const x of [-0.017, 0, 0.017]) {
      addGhostMesh(entry, parent, new THREE.CylinderGeometry(0.0065, 0.0065, 0.008, 16),
        0.46, 0.58, [x, 0.008, 0.018], [Math.PI / 2, 0, 0]);
    }
  };

  const buildAgriculturalTankGhost = (entry: GhostEntry, parent: THREE.Object3D): void => {
    // Underbody liquid tank silhouette hanging below the payload mount plate.
    addGhostMesh(entry, parent,
      new RoundedBoxGeometry(0.168, 0.146, 0.204, 4, 0.032),
      0.26, 0.42, [0, -0.094, 0], undefined, undefined);
    addGhostMesh(entry, parent,
      new RoundedBoxGeometry(0.168, 0.022, 0.276, 3, 0.008),
      0.36, 0.5, [0, -0.014, 0]);
    addGhostMesh(entry, parent,
      new THREE.CylinderGeometry(0.022, 0.022, 0.016, 20),
      0.44, 0.58, [0.036, -0.035, 0.094], [Math.PI / 2.6, 0, 0]);
    for (const sx of [-1, 1]) {
      addGhostMesh(entry, parent,
        new THREE.BoxGeometry(0.010, 0.040, 0.048),
        0.38, 0.52, [sx * 0.083, -0.036, 0.09]);
      addGhostMesh(entry, parent,
        new THREE.BoxGeometry(0.010, 0.040, 0.048),
        0.38, 0.52, [sx * 0.083, -0.036, -0.09]);
    }
  };

  const buildThermalFallback = (entry: GhostEntry, parent: THREE.Object3D): void => {
    addGhostMesh(entry, parent, new RoundedBoxGeometry(0.056, 0.046, 0.05, 3, 0.01),
      0.32, 0.45, [0, 0.023, 0]);
    addGhostMesh(entry, parent, new THREE.CylinderGeometry(0.018, 0.018, 0.018, 20),
      0.4, 0.55, [0, 0.023, 0.032], [Math.PI / 2, 0, 0]);
  };

  const buildLidarFallback = (entry: GhostEntry, parent: THREE.Object3D): void => {
    addGhostMesh(entry, parent, new THREE.CylinderGeometry(0.042, 0.044, 0.035, 28),
      0.3, 0.45, [0, 0.02, 0]);
    addGhostMesh(entry, parent, new THREE.CylinderGeometry(0.036, 0.04, 0.034, 28),
      0.38, 0.52, [0, 0.055, 0]);
    addGhostMesh(entry, parent, new THREE.CylinderGeometry(0.052, 0.052, 0.008, 28),
      0.28, 0.4, [0, 0.004, 0]);
  };

  const buildSimplifiedSilhouette = (
    category: string,
    entry: GhostEntry,
    parent: THREE.Object3D,
  ): void => {
    switch (category) {
      case 'motor': buildMotorFallback(entry, parent); break;
      case 'propeller': buildPropellerFallback(entry, parent); break;
      case 'esc': buildEscFallback(entry, parent); break;
      case 'battery': buildBatteryFallback(entry, parent); break;
      case 'electronics-camera': buildCameraFallback(entry, parent); break;
      case 'electronics-gimbal': buildGimbalFallback(entry, parent); break;
      case 'electronics-multispectral-camera': buildMultispectralFallback(entry, parent); break;
      case 'agricultural-modules': buildAgriculturalTankGhost(entry, parent); break;
      case 'electronics-thermal-camera': buildThermalFallback(entry, parent); break;
      case 'electronics-lidar': buildLidarFallback(entry, parent); break;
      default: {
        const geometry = new THREE.SphereGeometry(0.045, 18, 12);
        addGhostMesh(entry, parent, geometry, 0.3, 0.45);
      }
    }
  };

  const vegaInternalSlotWorld = (
    category: 'esc' | 'battery',
  ): THREE.Vector3 | undefined => {
    const configuration = options.getConfiguration();
    if (configuration.frame?.id !== VEGA_FRAME_ID) return undefined;
    const internalRoot = findVisibleNodes(scene, /^VegaInternalElectronics$/)[0]
      ?? options.getFrame();
    if (!internalRoot) return undefined;
    internalRoot.updateWorldMatrix(true, false);
    const slot = VEGA_INTERNAL_SLOTS[category].slot;
    return internalRoot.localToWorld(new THREE.Vector3(slot[0], slot[1], slot[2]));
  };

  const frameBoundsCenter = (): THREE.Vector3 => {
    const frameRoot = options.getFrame();
    if (!frameRoot) return new THREE.Vector3(0, groundY + 0.2, 0);
    const bounds = new THREE.Box3().setFromObject(frameRoot);
    if (bounds.isEmpty()) return new THREE.Vector3(0, groundY + 0.2, 0);
    return bounds.getCenter(new THREE.Vector3());
  };

  const frameTopPoint = (): THREE.Vector3 => {
    const frameRoot = options.getFrame();
    if (!frameRoot) return new THREE.Vector3(0, groundY + 0.34, 0);
    const bounds = new THREE.Box3().setFromObject(frameRoot);
    if (bounds.isEmpty()) return new THREE.Vector3(0, groundY + 0.34, 0);
    const center = bounds.getCenter(new THREE.Vector3());
    return new THREE.Vector3(center.x, bounds.max.y + 0.12, center.z);
  };

  const fallbackPointsFor = (category: string, count: number): THREE.Vector3[] => {
    const center = frameBoundsCenter();
    if (category === 'motor' || category === 'propeller') {
      const total = Math.max(count, 4);
      return Array.from({ length: total }, (_, index) => {
        const angle = (index / total) * Math.PI * 2 + Math.PI / 4;
        return new THREE.Vector3(
          center.x + Math.cos(angle) * 0.64,
          center.y + 0.04,
          center.z + Math.sin(angle) * 0.64,
        );
      });
    }
    if (category === 'battery' || category === 'esc') {
      return [new THREE.Vector3(center.x, center.y - 0.14, center.z)];
    }
    return [new THREE.Vector3(center.x, center.y + 0.06, center.z + 0.28)];
  };

  const anchorNodesFor = (
    category: string,
    configuration: Readonly<DroneConfiguration>,
  ): THREE.Object3D[] => {
    if (category === 'motor') {
      const aster = findVisibleNodes(scene, /^SmallQuad_MotorMount_\d+$/);
      if (aster.length > 0) return aster;
      const vega = findVisibleNodes(scene, /^VegaMotorMount_(?:Quad|Hexa)_\d+$/);
      if (vega.length > 0) return vega;
    }
    if (category === 'propeller') {
      const coaxial = isCoaxialConcept(configuration);
      const vegaAnchors = findVisibleNodes(
        scene,
        coaxial
          ? /^VegaMotor_(?:Quad|Hexa)_\d+_(?:Top|Bottom)PropellerMount$/
          : /^VegaMotor_(?:Quad|Hexa)_\d+_PropellerMount$/,
      );
      if (vegaAnchors.length > 0) return vegaAnchors;
      const motorAnchors = findVisibleNodes(scene, /^SmallQuad_Motor\d+_PropellerMount$/);
      if (motorAnchors.length > 0) return motorAnchors;
      return anchorNodesFor('motor', configuration);
    }
    if (category === 'esc') {
      const aster = findVisibleNodes(scene, /^SmallQuad_ESCMount$/);
      if (aster.length > 0) return aster;
      return findVisibleNodes(scene, /^VegaCore_ArmHubRing$/);
    }
    if (category === 'battery') {
      const aster = findVisibleNodes(scene, /^SmallQuad_BatteryMount$/);
      if (aster.length > 0) return aster;
      return findVisibleNodes(scene, /^VegaCore_PayloadMountPlate$/);
    }
    if (category === 'agricultural-modules') {
      return findVisibleNodes(scene, /^VegaCore_PayloadMountPlate$/);
    }
    if (category === 'rotorCount') {
      const aster = findVisibleNodes(scene, /^SmallQuad_TopPlate$/);
      if (aster.length > 0) return aster;
      return findVisibleNodes(scene, /^VegaCore_HubGasket$/);
    }
    if (category.startsWith('electronics-')) {
      if (category === 'electronics-multispectral-camera') {
        const cameraNodes = findVisibleNodes(
          scene,
          /^VegaFrontCamera_TiltPivot$|^VegaRGB_Camera_LensAnchor$/,
        );
        if (cameraNodes.length > 0) return [cameraNodes[0]];
      }
      const aster = findVisibleNodes(scene, /^SmallQuad_CameraMount$/);
      if (aster.length > 0) return aster;
      return findVisibleNodes(scene, /^VegaCore_PayloadMountPlate$/);
    }
    return [];
  };

  const applyAnchorTransform = (entry: GhostEntry): void => {
    if (!entry.anchor) return;
    entry.anchor.updateWorldMatrix(true, false);
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    entry.anchor.matrixWorld.decompose(position, quaternion, scale);
    position.add(entry.anchorOffset);
    entry.root.position.copy(position);
    entry.root.quaternion.copy(quaternion);
    if (entry.anchorRotationY !== 0) {
      entry.root.quaternion.multiply(
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), entry.anchorRotationY),
      );
    }
    entry.root.scale.copy(scale);
  };

  const buildComponentEntry = (
    category: string,
    anchor: THREE.Object3D | undefined,
    worldPosition: THREE.Vector3,
  ): void => {
    const entry = makeEntry(category);
    entry.root.userData.ghostState = 'available';
    const configuration = options.getConfiguration();
    const isVegaInternal = configuration.frame?.id === VEGA_FRAME_ID
      && (category === 'esc' || category === 'battery');
    const rotationY = isVegaInternal ? 0 : category === 'esc' ? ESC_GHOST_ROTATION_Y : 0;
    if (anchor) {
      entry.anchor = anchor;
      entry.anchorRotationY = rotationY;
      applyAnchorTransform(entry);
    } else {
      entry.root.position.copy(worldPosition);
      entry.root.rotation.y = rotationY;
    }
    const isVegaPropeller = category === 'propeller'
      && configuration.frame?.id === VEGA_FRAME_ID;
    const coaxial = isVegaPropeller && isCoaxialConcept(configuration);
    const isCoaxialTop = coaxial && Boolean(anchor?.name.endsWith('_TopPropellerMount'));
    const assetPath = isVegaInternal
      ? undefined
      : isVegaPropeller
        ? (coaxial
          ? (isCoaxialTop ? VEGA_PROP_GHOST_ASSET : VEGA_COAX_PROP_GHOST_LOWER_ASSET)
          : VEGA_PROP_GHOST_ASSET)
        : GHOST_ASSETS[category];
    if (assetPath && !templateCache.has(assetPath)) ensureTemplate(assetPath);
    const template = assetPath ? templateCache.get(assetPath) : undefined;
    if (template) {
      attachTemplateGhost(entry, entry.root, template, category === 'propeller' ? 0.24 : 0.3);
    } else if (category === 'esc' && isVegaInternal) {
      buildVegaInternalEscGhost(entry, entry.root);
    } else if (category === 'battery' && isVegaInternal) {
      buildVegaInternalBatteryGhost(entry, entry.root);
    } else {
      buildSimplifiedSilhouette(category, entry, entry.root);
    }
    const hitRadius = category === 'propeller' ? (isVegaPropeller ? 0.23 : 0.18)
      : category === 'battery' ? 0.13
        : category === 'rotorCount' ? 0.15
          : category === 'agricultural-modules' ? 0.17 : 0.09;
    addInvisibleHit(
      entry,
      entry.root,
      new THREE.SphereGeometry(hitRadius, 10, 8),
      category === 'agricultural-modules' ? [0, -0.09, 0] : [0, 0, 0],
    );
    addEntry(entry);
  };

  const silhouetteRadial = (theta: number): number => {
    const dx = Math.cos(theta);
    const dz = Math.sin(theta);
    let maxT = 0;
    for (let t = 0.02; t <= 0.86; t += 0.004) {
      const px = dx * t;
      const pz = dz * t;
      const inBody = (px / 0.255) ** 2 + (pz / 0.345) ** 2 <= 1;
      let inArm = false;
      if (!inBody) {
        for (const angle of [45, 135, 225, 315]) {
          const rad = THREE.MathUtils.degToRad(angle);
          const ax = Math.cos(rad);
          const az = -Math.sin(rad);
          const proj = px * ax + pz * az;
          if (proj >= 0.18 && proj <= 0.7) {
            const perp = Math.abs(px * az - pz * ax);
            if (perp <= 0.024) { inArm = true; break; }
          }
          const podX = ax * 0.72;
          const podZ = az * 0.72;
          if (Math.hypot(px - podX, pz - podZ) <= 0.065) { inArm = true; break; }
        }
      }
      if (inBody || inArm) maxT = t;
      else if (t > 0.42 && maxT > 0) break;
    }
    return maxT;
  };

  const buildFrameGhost = (): void => {
    const entry = makeEntry('frame', frameGhostRoot);
    entry.root.userData.ghostState = 'available';
    const frame = new THREE.Group();
    // Mat top sits ~0.009 above grid floor; ghost contact is right above it.
    frame.position.set(0, groundY + 0.012, 0);
    entry.root.add(frame);

    const bodyMaterialOpacity = 0.3;
    const bodyGeometry = new THREE.SphereGeometry(1, 48, 32);
    bodyGeometry.scale(0.25, 0.095, 0.34);
    addGhostMesh(entry, frame, bodyGeometry, bodyMaterialOpacity, 0.55, [0, 0.22, 0]);

    const armGeometryBase = () => new THREE.CapsuleGeometry(0.018, 0.46, 6, 16);
    for (const angle of [45, 135, 225, 315]) {
      const rad = THREE.MathUtils.degToRad(angle);
      const dx = Math.cos(rad);
      const dz = -Math.sin(rad);
      const arm = addGhostMesh(entry, frame, armGeometryBase(), 0.28, 0.45,
        [dx * 0.44, 0.205, dz * 0.44]);
      arm.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(dx, 0, dz).normalize(),
      );
      const podGeometry = new THREE.CylinderGeometry(0.052, 0.046, 0.044, 28);
      addGhostMesh(entry, frame, podGeometry, 0.32, 0.5, [dx * 0.72, 0.21, dz * 0.72]);
    }

    // Clean U-shaped skid silhouettes.
    for (const sx of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx * 0.16, 0.16, -0.19),
        new THREE.Vector3(sx * 0.235, 0.095, -0.255),
        new THREE.Vector3(sx * 0.265, 0.055, -0.23),
        new THREE.Vector3(sx * 0.265, 0.014, -0.19),
        new THREE.Vector3(sx * 0.265, 0.014, 0),
        new THREE.Vector3(sx * 0.265, 0.014, 0.19),
        new THREE.Vector3(sx * 0.265, 0.055, 0.23),
        new THREE.Vector3(sx * 0.235, 0.095, 0.255),
        new THREE.Vector3(sx * 0.16, 0.16, 0.19),
      ], false, 'centripetal');
      const tubeGeometry = new THREE.TubeGeometry(curve, 40, 0.0115, 8, false);
      addGhostMesh(entry, frame, tubeGeometry, 0.22, 0.35);
    }

    // Smooth outer silhouette contour (no triangulation or internal edges).
    const contourPoints: THREE.Vector3[] = [];
    const contourSegments = 180;
    for (let index = 0; index < contourSegments; index++) {
      const theta = (index / contourSegments) * Math.PI * 2;
      const radius = silhouetteRadial(theta);
      contourPoints.push(new THREE.Vector3(
        Math.cos(theta) * radius, 0.205, Math.sin(theta) * radius,
      ));
    }
    const contourGeometry = new THREE.BufferGeometry().setFromPoints(contourPoints);
    entry.ownedGeometries.push(contourGeometry);
    const contourMaterial = ghostLineMaterial(0.7);
    entry.ownedMaterials.push(contourMaterial);
    entry.lines.push({ material: contourMaterial, baseOpacity: 0.7 });
    const contour = new THREE.LineLoop(contourGeometry, contourMaterial);
    contour.userData.ghostComponentId = 'frame';
    frame.add(contour);

    // Restrained dashed ground selection ring.
    const ringPoints = Array.from({ length: 96 }, (_, index) => {
      const angle = (index / 96) * Math.PI * 2;
      return new THREE.Vector3(Math.cos(angle) * 0.88, 0.003, Math.sin(angle) * 0.88);
    });
    const ringGeometry = new THREE.BufferGeometry().setFromPoints(ringPoints);
    entry.ownedGeometries.push(ringGeometry);
    const ringMaterial = ghostLineMaterial(0.32, true) as THREE.LineDashedMaterial;
    entry.ownedMaterials.push(ringMaterial);
    entry.lines.push({ material: ringMaterial, baseOpacity: 0.32 });
    const selectionRing = new THREE.LineLoop(ringGeometry, ringMaterial);
    selectionRing.computeLineDistances();
    frame.add(selectionRing);

    // One clear central interaction marker.
    const marker = createRotorMarkerMesh(entry, frame, 1.15);
    marker.position.set(0, 0.355, 0);
    entry.hoverTarget = marker;
    entry.hoverBaseScale = marker.scale.x;
    entry.marker = marker;

    addInvisibleHit(
      entry, frame, new THREE.SphereGeometry(0.78, 16, 10), [0, 0.18, 0], 'frame',
    );
    addEntry(entry);
  };

  const applyActiveGhostVisibility = (): void => {
    const activeCategory = hoverState.componentId ?? requestedCategory;
    for (const entry of entries) {
      if (entry.componentId === 'frame') {
        entry.root.visible = true;
        continue;
      }
      const visible = entry.componentId === activeCategory;
      entry.root.visible = visible;
      if (!visible) entry.hover = 0;
    }
  };

  const refresh = (): void => {
    clearEntries();
    clearMarkers();
    if (!enabled || disposed) return;
    const configuration = options.getConfiguration();
    const missionSelected = options.isMissionSelected();
    if (!configuration.frame) {
      buildFrameGhost();
      return;
    }
    const plan: GhostPlanItem[] = getGhostPlan(configuration, missionSelected);
    const rotorCount = configuration.rotorCount ?? 4;
    const vegaFrame = configuration.frame?.id === VEGA_FRAME_ID;
    for (const item of plan) {
      const category = item.componentId;
      if (category === 'frame' || category === 'future-modules'
        || category === 'required-electronics') continue;
      // LiDAR and thermal-camera ghost icons are intentionally suppressed on
      // VEGA: optional payloads are not part of the clean white-shell top deck
      // or the conceptual internal electronics bay. Catalog/calculations stay.
      if (vegaFrame && (category === 'electronics-lidar'
        || category === 'electronics-thermal-camera')) continue;
      if (item.state !== 'available' || !item.selectable) continue;
      if (category === 'rotorCount') {
        createMarker('rotorCount', undefined, frameTopPoint(), true);
        continue;
      }
      if (vegaFrame && (category === 'esc' || category === 'battery')) {
        const slotPoint = vegaInternalSlotWorld(category);
        if (slotPoint) {
          buildComponentEntry(category, undefined, slotPoint.clone());
          createMarker(category, undefined, slotPoint.clone());
          continue;
        }
      }
      const anchors = anchorNodesFor(category, configuration);
      if (category === 'propeller' && configuration.frame?.id === VEGA_FRAME_ID
        && anchors.length === 0) {
        // Wait for the actual motor-propeller anchors; do not show available
        // VEGA propeller ghosts at fallback frame positions before motors load.
        continue;
      }
      if (anchors.length > 0) {
        for (const anchor of anchors) {
          const world = new THREE.Vector3();
          anchor.getWorldPosition(world);
          buildComponentEntry(category, anchor, world);
          createMarker(category, anchor, world);
        }
      } else {
        for (const point of fallbackPointsFor(category, rotorCount)) {
          buildComponentEntry(category, undefined, point.clone());
          createMarker(category, undefined, point.clone());
        }
      }
    }
    applyActiveGhostVisibility();
  };

  const findGhostComponent = (): string | undefined => {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((hoverState.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    pointer.y = -((hoverState.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const markerHits = raycaster.intersectObjects(markerRoot.children, true);
    for (const hit of markerHits) {
      let current: THREE.Object3D | null = hit.object;
      while (current && current !== markerRoot) {
        const componentId = current.userData.ghostComponentId as string | undefined;
        if (componentId) return componentId;
        current = current.parent;
      }
    }
    const hits = raycaster.intersectObjects(group.children, true);
    for (const hit of hits) {
      let current: THREE.Object3D | null = hit.object;
      let visible = true;
      while (current && current !== group) {
        if (!current.visible) {
          visible = false;
          break;
        }
        current = current.parent;
      }
      if (!visible) continue;
      current = hit.object;
      while (current && current !== group) {
        const componentId = current.userData.ghostComponentId as string | undefined;
        if (componentId) return componentId;
        current = current.parent;
      }
    }
    return undefined;
  };

  const update = (deltaSeconds = 0): void => {
    if (!enabled || disposed) return;
    const delta = Math.max(0, Math.min(deltaSeconds, 0.1));
    time += delta;
    if (hoverState.inside) {
      const nextHover = findGhostComponent();
      hoverState.componentId = nextHover;
      renderer.domElement.style.cursor = nextHover ? 'pointer' : '';
    } else if (hoverState.componentId !== undefined) {
      hoverState.componentId = undefined;
      renderer.domElement.style.cursor = '';
    }
    applyActiveGhostVisibility();
    for (const entry of entries) {
      if (!entry.root.visible) continue;
      if (entry.anchor) applyAnchorTransform(entry);
      const target = hoverState.componentId === entry.componentId ? 1 : 0;
      entry.hover += (target - entry.hover) * Math.min(1, delta * 12);
      const hover = entry.hover;
      for (const state of entry.materials) {
        state.material.opacity = Math.min(0.78, state.baseOpacity + hover * 0.18);
        state.material.emissiveIntensity = state.baseEmissive + hover * 0.95;
      }
      for (const state of entry.lines) {
        state.material.opacity = Math.min(0.95, state.baseOpacity + hover * 0.2);
      }
      if (entry.marker) {
        const pulse = 1 + Math.sin(time * 2.1) * 0.035;
        const targetScale = entry.hoverBaseScale * pulse * (1 + hover * 0.12);
        entry.marker.scale.setScalar(
          entry.marker.scale.x + (targetScale - entry.marker.scale.x) * Math.min(1, delta * 10),
        );
        entry.marker.rotation.y += delta * (0.35 + hover * 0.6);
      } else {
        const scaleFactor = entry.hoverBaseScale * (1 + hover * 0.045);
        const currentScale = entry.root.scale.x;
        const next = currentScale + (scaleFactor - currentScale) * Math.min(1, delta * 10);
        entry.root.scale.setScalar(next);
      }
    }
    for (const marker of markers) {
      if (marker.anchor) applyMarkerTransform(marker);
      const highlighted = hoverState.componentId === marker.componentId
        || requestedCategory === marker.componentId;
      const target = highlighted ? 1 : 0;
      marker.hover += (target - marker.hover) * Math.min(1, delta * 12);
      const pulse = marker.primary ? 1 + Math.sin(time * 2.1) * 0.035 : 1;
      marker.visual.scale.setScalar(marker.baseScale * pulse * (1 + marker.hover * 0.22));
      for (const state of marker.materials) {
        state.material.opacity = Math.min(0.96, state.baseOpacity + marker.hover * 0.3);
      }
      if (marker.spinner) marker.spinner.rotation.y += delta * (0.35 + marker.hover * 0.6);
    }
  };

  const handleClick = (event: PointerEvent): void => {
    if (!enabled || disposed) return;
    hoverState.clientX = event.clientX;
    hoverState.clientY = event.clientY;
    const ghostComponent = findGhostComponent();
    if (ghostComponent) {
      options.onSelectComponent(ghostComponent);
      return;
    }
    if (!options.getConfiguration().frame) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const frameRoot = options.getFrame();
    const interactive: THREE.Object3D[] = [];
    scene.traverse((object) => {
      if (!(object as THREE.Mesh).isMesh) return;
      let ancestor: THREE.Object3D | null = object;
      while (ancestor) {
        if (ancestor.name === GHOST_GROUP_NAME || ancestor.name === WORKSHOP_ENV_NAME) return;
        if (!ancestor.visible) return;
        ancestor = ancestor.parent;
      }
      interactive.push(object);
    });
    const hits = raycaster.intersectObjects(interactive, false);
    for (const hit of hits) {
      const componentId = resolveInstalledComponent(hit.object, scene, frameRoot);
      if (componentId) {
        options.onSelectComponent(componentId);
        return;
      }
    }
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (!enabled) return;
    hoverState.clientX = event.clientX;
    hoverState.clientY = event.clientY;
    hoverState.inside = true;
  };

  const onPointerLeave = (): void => {
    hoverState.inside = false;
    hoverState.componentId = undefined;
    renderer.domElement.style.cursor = '';
  };

  const onPointerDown = (event: PointerEvent): void => {
    if (!enabled || event.button !== 0) return;
    pointerState.down = { x: event.clientX, y: event.clientY, pointerId: event.pointerId };
  };

  const onPointerUp = (event: PointerEvent): void => {
    if (!enabled || !pointerState.down || event.pointerId !== pointerState.down.pointerId) return;
    const distance = Math.hypot(event.clientX - pointerState.down.x, event.clientY - pointerState.down.y);
    pointerState.down = undefined;
    if (distance <= 6) handleClick(event);
  };

  const attachListeners = (): void => {
    if (listenersAttached) return;
    const canvas = renderer.domElement;
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerleave', onPointerLeave);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerup', onPointerUp);
    listenersAttached = true;
  };

  const detachListeners = (): void => {
    if (!listenersAttached) return;
    const canvas = renderer.domElement;
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerleave', onPointerLeave);
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.style.cursor = '';
    pointerState.down = undefined;
    listenersAttached = false;
  };

  const setActiveCategory = (componentId?: string): void => {
    const next = componentId ?? undefined;
    if (requestedCategory === next) return;
    requestedCategory = next;
    applyActiveGhostVisibility();
  };

  const setEnabled = (nextEnabled: boolean): void => {
    enabled = nextEnabled;
    group.visible = nextEnabled;
    if (nextEnabled) {
      attachListeners();
      refresh();
    } else {
      detachListeners();
      clearEntries();
      clearMarkers();
      hoverState.inside = false;
      hoverState.componentId = undefined;
    }
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    detachListeners();
    clearEntries();
    clearMarkers();
    templateCache.forEach((template) => {
      disposeTemplate(template);
    });
    templateCache.clear();
    templateGeometries.clear();
    scene.remove(group);
    enabled = false;
  };

  return {
    group,
    setEnabled,
    isEnabled: () => enabled,
    setActiveCategory,
    refresh,
    update,
    dispose,
  };
}
