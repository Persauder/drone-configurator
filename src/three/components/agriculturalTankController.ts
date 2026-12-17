import * as THREE from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { loadComponentTemplate, type ComponentCache } from '../utils/assetCache';
import { WATER_KG_PER_LITRE } from '../../data/agriculturalModules';
import {
  VEGA_TANK_INSTALL_SECONDS,
  VEGA_TANK_REPLACE_IN_SECONDS,
  VEGA_TANK_REPLACE_OUT_SECONDS,
  clampFraction,
  getAgriculturalTankAsset,
  liquidSurfaceYForFill,
  type AgriculturalTankAsset,
} from '../agriculturalModels';

export interface AgriculturalTankDependencies {
  camera: THREE.PerspectiveCamera;
  controls: Pick<OrbitControls, 'target' | 'minDistance' | 'update'>;
  getFrame(): THREE.Group | undefined;
  getCurrentFrameId(): string | undefined;
  getCurrentRotorCount(): number | undefined;
  isFrameAssembled(): boolean;
  isFallback(): boolean;
  waitForFrameReady(): Promise<unknown>;
  isFlightDemoActive(): boolean;
  cancelFlightDemo(): void;
  tankCache: ComponentCache;
}

export interface AgriculturalTankController {
  setSelected(id?: string): Promise<void>;
  setLiquidMass(payloadKg: number): void;
  update(deltaSeconds: number): boolean;
  clear(): void;
  dispose(): void;
  readonly ready: Promise<void>;
  readonly mountedId: string | undefined;
  readonly root: THREE.Group | undefined;
  readonly isAnimating: boolean;
  readonly duration: number;
  readonly animationCount: number;
  readonly liquidFillFraction: number;
  readonly liquidSurfaceY: number | undefined;
  readonly liquidVisible: boolean;
}

interface RuntimeMaterialSet {
  readonly exterior: THREE.MeshStandardMaterial;
  readonly liquid: THREE.MeshStandardMaterial;
  readonly fillUniform: { value: number };
}

interface MountedTank {
  readonly id: string;
  readonly asset: AgriculturalTankAsset;
  readonly wrapper: THREE.Group;
  readonly model: THREE.Group;
  readonly materials: RuntimeMaterialSet;
  readonly liquidMesh: THREE.Mesh | undefined;
  readonly exteriorMesh: THREE.Mesh | undefined;
}

interface MotionState {
  readonly mode: 'out' | 'in';
  elapsed: number;
  readonly duration: number;
}

interface CameraFocusSnapshot {
  readonly position: THREE.Vector3;
  readonly target: THREE.Vector3;
  readonly minDistance: number;
}

const LIQUID_SHADER_KEY = 'vega-tank-liquid-fill-v1';
const INSTALL_START_DROP = 0.13;
const INSTALL_START_SCALE = 0.94;
const REMOVE_DROP = 0.11;

function baseName(name: string): string {
  return name.split('.')[0];
}

export function createAgriculturalTankController(
  deps: AgriculturalTankDependencies,
): AgriculturalTankController {
  const materialCache = new Map<string, RuntimeMaterialSet>();
  let mounted: MountedTank | undefined;
  let incoming: MountedTank | undefined;
  let motion: MotionState | undefined;
  let phase: 'idle' | 'loading' | 'out' | 'in' = 'idle';
  let pendingId: string | undefined;
  let focusSnapshot: CameraFocusSnapshot | undefined;
  let liquidMassKg = 0;
  let lastFillFraction = 0;
  let lastSurfaceY: number | undefined;
  let lastVisible = false;
  let version = 0;
  let ready: Promise<void> = Promise.resolve();
  let animationCount = 0;
  let disposed = false;

  const createRuntimeMaterials = (asset: AgriculturalTankAsset): RuntimeMaterialSet => {
    const cached = materialCache.get(asset.id);
    if (cached) return cached;
    const exterior = new THREE.MeshStandardMaterial({
      name: `VegaTankMilkPlasticRuntime_${asset.id}`,
      color: 0xe6eef0,
      roughness: 0.34,
      metalness: 0.0,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const fillUniform = { value: asset.liquidMinY };
    const liquid = new THREE.MeshStandardMaterial({
      name: `VegaTankLiquidRuntime_${asset.id}`,
      color: 0x2f82b8,
      roughness: 0.14,
      metalness: 0.0,
      transparent: true,
      opacity: 0.64,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    liquid.onBeforeCompile = (shader) => {
      shader.uniforms.uTankFillSurfaceY = fillUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying float vTankLiquidY;',
        )
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvTankLiquidY = position.y;',
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying float vTankLiquidY;\nuniform float uTankFillSurfaceY;',
        )
        .replace(
          '#include <clipping_planes_fragment>',
          '#include <clipping_planes_fragment>\nif (vTankLiquidY > uTankFillSurfaceY) discard;',
        );
    };
    liquid.customProgramCacheKey = () => LIQUID_SHADER_KEY;
    const materialSet = { exterior, liquid, fillUniform };
    materialCache.set(asset.id, materialSet);
    return materialSet;
  };

  const applyLiquidTo = (target: MountedTank | undefined): void => {
    if (!target) return;
    const capacity = target.asset.capacityL;
    const mass = Number.isFinite(liquidMassKg) && liquidMassKg > 0 ? liquidMassKg : 0;
    const fillFraction = capacity > 0
      ? clampFraction(mass / (capacity * WATER_KG_PER_LITRE))
      : 0;
    const surfaceY = liquidSurfaceYForFill(target.asset, fillFraction);
    target.materials.fillUniform.value = surfaceY;
    if (target.liquidMesh) {
      target.liquidMesh.visible = fillFraction > 1e-5;
    }
    if (target === mounted || target === incoming) {
      lastFillFraction = fillFraction;
      lastSurfaceY = surfaceY;
      lastVisible = fillFraction > 1e-5;
    }
  };

  const buildMounted = (
    asset: AgriculturalTankAsset,
    template: THREE.Group,
    frame: THREE.Group,
  ): MountedTank => {
    const materials = createRuntimeMaterials(asset);
    const wrapper = new THREE.Group();
    wrapper.name = 'VegaAgriculturalTank';
    wrapper.userData.agriculturalModuleId = asset.id;
    wrapper.userData.isAgriculturalModule = true;
    wrapper.userData.assetRootName = asset.rootName;
    const model = template.clone(true);
    let liquidMesh: THREE.Mesh | undefined;
    let exteriorMesh: THREE.Mesh | undefined;
    model.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      const name = baseName(part.name);
      if (name.endsWith('_Exterior')) {
        part.material = materials.exterior;
        part.renderOrder = 2;
        part.castShadow = false;
        part.receiveShadow = false;
        exteriorMesh = part;
      } else if (name.endsWith('_Liquid')) {
        part.material = materials.liquid;
        part.renderOrder = 1;
        part.castShadow = false;
        part.receiveShadow = false;
        liquidMesh = part;
      } else {
        part.castShadow = true;
        part.receiveShadow = true;
      }
      part.userData.agriculturalModuleId = asset.id;
    });
    wrapper.add(model);
    wrapper.position.set(...asset.attachment);
    frame.add(wrapper);
    wrapper.updateMatrixWorld(true);
    return {
      id: asset.id,
      asset,
      wrapper,
      model,
      materials,
      liquidMesh,
      exteriorMesh,
    };
  };

  const removeMountedTank = (target: MountedTank | undefined): void => {
    if (!target) return;
    target.wrapper.removeFromParent();
  };

  const captureFocus = (): void => {
    if (focusSnapshot) return;
    focusSnapshot = {
      position: deps.camera.position.clone(),
      target: deps.controls.target.clone(),
      minDistance: deps.controls.minDistance,
    };
  };

  const focusUnderside = (asset: AgriculturalTankAsset): void => {
    if (focusSnapshot) return;
    captureFocus();
    const frame = deps.getFrame();
    if (!frame) return;
    frame.updateWorldMatrix(true, false);
    const attach = asset.attachment;
    const centerY = attach[1] - asset.bounds.size[1] * 0.46;
    const centerWorld = frame.localToWorld(
      new THREE.Vector3(attach[0], centerY, attach[2]),
    );
    deps.controls.minDistance = 0.06;
    deps.controls.target.copy(centerWorld);
    deps.camera.position.copy(centerWorld).add(new THREE.Vector3(0.46, -0.24, 0.68));
    deps.controls.update();
  };

  const restoreFocus = (): void => {
    const snapshot = focusSnapshot;
    if (!snapshot) return;
    focusSnapshot = undefined;
    deps.camera.position.copy(snapshot.position);
    deps.controls.target.copy(snapshot.target);
    deps.controls.minDistance = snapshot.minDistance;
    deps.controls.update();
  };

  const resetTransient = (): void => {
    if (incoming) {
      removeMountedTank(incoming);
      incoming = undefined;
    }
    motion = undefined;
    phase = 'idle';
  };

  const beginInstall = (id: string, keepFocus: boolean): Promise<void> => {
    const asset = getAgriculturalTankAsset(id);
    if (!asset || disposed) {
      resetTransient();
      restoreFocus();
      pendingId = undefined;
      ready = Promise.resolve();
      return ready;
    }
    const token = ++version;
    phase = 'loading';
    pendingId = id;
    if (!keepFocus) {
      focusUnderside(asset);
    }
    const frameWait = Promise.resolve(deps.waitForFrameReady()).catch(() => undefined);
    const promise = frameWait
      .then(() => loadComponentTemplate(asset.path, deps.tankCache))
      .then((template) => {
        if (token !== version || disposed) return;
        const frame = deps.getFrame();
        if (!frame || deps.getCurrentFrameId() !== 'frame-aster-680'
          || deps.isFallback()) {
          resetTransient();
          restoreFocus();
          pendingId = undefined;
          return;
        }
        if (!keepFocus) focusUnderside(asset);
        incoming = buildMounted(asset, template, frame);
        applyLiquidTo(incoming);
        incoming.wrapper.position.set(
          asset.attachment[0],
          asset.attachment[1] - INSTALL_START_DROP,
          asset.attachment[2],
        );
        incoming.wrapper.scale.setScalar(INSTALL_START_SCALE);
        animationCount += 1;
        motion = {
          mode: 'in',
          elapsed: 0,
          duration: keepFocus ? VEGA_TANK_REPLACE_IN_SECONDS : VEGA_TANK_INSTALL_SECONDS,
        };
        phase = 'in';
      })
      .catch((error: unknown) => {
        if (token !== version || disposed) return;
        console.warn(`Agricultural tank GLB "${asset.path}" unavailable.`, error);
        resetTransient();
        restoreFocus();
        pendingId = undefined;
      });
    ready = promise.then(() => undefined);
    return ready;
  };

  const setSelected = (id?: string): Promise<void> => {
    if (disposed) return Promise.resolve();
    const next = id && getAgriculturalTankAsset(id) ? id : undefined;
    if (deps.isFlightDemoActive()) deps.cancelFlightDemo();
    if (!next) {
      ++version;
      resetTransient();
      removeMountedTank(mounted);
      mounted = undefined;
      pendingId = undefined;
      restoreFocus();
      ready = Promise.resolve();
      return ready;
    }
    if (phase === 'idle' && mounted?.id === next && !incoming) {
      pendingId = next;
      return ready;
    }
    if (phase === 'loading' || phase === 'in') {
      // Rapid change while loading/installing: discard transient tank and start over.
      ++version;
      resetTransient();
      restoreFocus();
    } else if (phase === 'out') {
      if (mounted?.id === next) {
        // Cancel the outgoing replacement and restore the still-compatible tank.
        ++version;
        resetTransientIfOut();
        const asset = mounted.asset;
        mounted.wrapper.position.set(...asset.attachment);
        mounted.wrapper.scale.setScalar(1);
        applyLiquidTo(mounted);
        pendingId = next;
        restoreFocus();
        ready = Promise.resolve();
        return ready;
      }
      ++version;
      resetTransient();
      removeMountedTank(mounted);
      mounted = undefined;
      restoreFocus();
    }
    if (mounted && mounted.id !== next) {
      // Replacement: focus underside, animate old tank out, then install new.
      focusUnderside(mounted.asset);
      pendingId = next;
      animationCount += 1;
      motion = {
        mode: 'out',
        elapsed: 0,
        duration: VEGA_TANK_REPLACE_OUT_SECONDS,
      };
      phase = 'out';
      ready = Promise.resolve();
      return ready;
    }
    pendingId = next;
    return beginInstall(next, false);
  };

  const resetTransientIfOut = (): void => {
    motion = undefined;
    phase = 'idle';
  };

  const setLiquidMass = (payloadKg: number): void => {
    if (disposed) return;
    liquidMassKg = Number.isFinite(payloadKg) && payloadKg > 0 ? payloadKg : 0;
    applyLiquidTo(mounted);
    applyLiquidTo(incoming);
  };

  const update = (deltaSeconds: number): boolean => {
    if (disposed) return false;
    const activeMotion = motion;
    if (!activeMotion) return false;
    const delta = Math.max(0, Math.min(Number.isFinite(deltaSeconds) ? deltaSeconds : 0, 0.25));
    activeMotion.elapsed = Math.min(activeMotion.duration, activeMotion.elapsed + delta);
    const t = activeMotion.duration > 0
      ? activeMotion.elapsed / activeMotion.duration
      : 1;

    if (activeMotion.mode === 'out') {
      if (mounted) {
        const ease = t * t;
        const asset = mounted.asset;
        mounted.wrapper.position.set(
          asset.attachment[0],
          asset.attachment[1] - REMOVE_DROP * ease,
          asset.attachment[2],
        );
        mounted.wrapper.scale.setScalar(1 - 0.08 * ease);
      }
      if (t >= 1) {
        removeMountedTank(mounted);
        mounted = undefined;
        motion = undefined;
        phase = 'idle';
        const nextId = pendingId;
        if (nextId) {
          void beginInstall(nextId, true);
        } else {
          restoreFocus();
        }
      }
      return true;
    }

    if (activeMotion.mode === 'in') {
      const target = incoming;
      if (!target) {
        motion = undefined;
        phase = 'idle';
        restoreFocus();
        return false;
      }
      const eased = 1 - (1 - t) ** 3;
      const asset = target.asset;
      target.wrapper.position.set(
        asset.attachment[0],
        asset.attachment[1] - INSTALL_START_DROP * (1 - eased),
        asset.attachment[2],
      );
      target.wrapper.scale.setScalar(
        INSTALL_START_SCALE + (1 - INSTALL_START_SCALE) * eased,
      );
      if (t >= 1) {
        target.wrapper.position.set(...asset.attachment);
        target.wrapper.scale.setScalar(1);
        mounted = target;
        incoming = undefined;
        motion = undefined;
        phase = 'idle';
        applyLiquidTo(mounted);
        restoreFocus();
      }
      return true;
    }
    return false;
  };

  const clear = (): void => {
    ++version;
    resetTransient();
    removeMountedTank(mounted);
    mounted = undefined;
    pendingId = undefined;
    restoreFocus();
    ready = Promise.resolve();
  };

  const dispose = (): void => {
    if (disposed) return;
    clear();
    disposed = true;
    materialCache.forEach((set) => {
      set.exterior.dispose();
      set.liquid.dispose();
    });
    materialCache.clear();
  };

  return {
    setSelected,
    setLiquidMass,
    update,
    clear,
    dispose,
    get ready() { return ready; },
    get mountedId() { return mounted?.id; },
    get root() { return mounted?.wrapper ?? incoming?.wrapper; },
    get isAnimating() { return phase !== 'idle'; },
    get duration() {
      if (phase === 'out') return VEGA_TANK_REPLACE_OUT_SECONDS + VEGA_TANK_REPLACE_IN_SECONDS;
      if (phase === 'in') return motion?.duration ?? VEGA_TANK_INSTALL_SECONDS;
      return VEGA_TANK_INSTALL_SECONDS;
    },
    get animationCount() { return animationCount; },
    get liquidFillFraction() { return lastFillFraction; },
    get liquidSurfaceY() { return lastSurfaceY; },
    get liquidVisible() { return lastVisible; },
  };
}
