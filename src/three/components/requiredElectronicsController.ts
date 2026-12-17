import * as THREE from 'three';
import { loadGltfAsset } from '../modelLoader';
import { requiredElectronicsInstallOrder } from '../electronicsModels';
import {
  clearAssetFailure,
  reportAssetFailure,
} from '../assetStatus';

interface RequiredElectronicsDependencies {
  getFrame(): THREE.Group | undefined;
  isFrameAssembled(): boolean;
  isFallback(): boolean;
  getCurrentFrameId(): string | undefined;
  getCurrentRotorCount(): number | undefined;
}

export interface RequiredElectronicsController {
  mount(): Promise<void>;
  clear(): void;
  isActive(): boolean;
  whenReady(): Promise<void>;
  after<T>(action: () => Promise<T>): Promise<T>;
  update(delta: number): void;
  readonly ready: Promise<void>;
  readonly stage: string | undefined;
}

export function createRequiredElectronicsController(
  deps: RequiredElectronicsDependencies,
): RequiredElectronicsController {
  let version = 0;
  let ready: Promise<void> = Promise.resolve();
  let stage: string | undefined;
  let mounted: THREE.Group[] = [];
  const cache = new Map<string, Promise<THREE.Group>>();
  let tween: {
    group: THREE.Group;
    elapsed: number;
    duration: number;
    startPosition: THREE.Vector3;
    resolve: () => void;
    version: number;
    timeout: number;
  } | undefined;

  const isActive = (): boolean => stage !== undefined || tween !== undefined;

  const whenReady = async (): Promise<void> => {
    while (isActive()) {
      const pending = ready;
      await pending;
      // A frame switch can cancel the old sequence and start a new one while
      // this caller is waiting. Follow the newest sequence before mounting.
      if (pending === ready) return;
    }
  };

  const after = <T>(action: () => Promise<T>): Promise<T> => {
    if (!isActive()) return action();
    return whenReady().then(action);
  };

  const clear = (): void => {
    ++version;
    stage = undefined;
    if (tween) {
      window.clearTimeout(tween.timeout);
      const resolve = tween.resolve;
      tween = undefined;
      resolve();
    }
    for (const component of mounted) component.removeFromParent();
    mounted = [];
    ready = Promise.resolve();
  };

  const loadTemplate = (path: string): Promise<THREE.Group> => {
    let pending = cache.get(path);
    if (!pending) {
      pending = loadGltfAsset(path).then((asset) => asset.scene).catch((error: unknown) => {
        cache.delete(path);
        throw error;
      });
      cache.set(path, pending);
    }
    return pending;
  };

  const finishTween = (current: NonNullable<typeof tween>): void => {
    if (tween !== current) return;
    window.clearTimeout(current.timeout);
    current.group.position.set(0, 0, 0);
    current.group.scale.setScalar(1);
    tween = undefined;
    current.resolve();
  };

  const animateComponent = (
    component: THREE.Group,
    duration: number,
    requestVersion: number,
  ): Promise<void> => new Promise((resolve) => {
    const nextTween = {
      group: component,
      elapsed: 0,
      duration,
      startPosition: component.position.clone(),
      resolve,
      version: requestVersion,
      timeout: 0,
    };
    nextTween.timeout = window.setTimeout(() => finishTween(nextTween), duration * 1000 + 80);
    tween = nextTween;
    component.visible = true;
  });

  const mount = (): Promise<void> => {
    clear();
    for (const entry of requiredElectronicsInstallOrder) {
      clearAssetFailure(`required:${entry.id}`);
    }
    const requestVersion = version;
    const frame = deps.getFrame();
    if (!frame || !deps.isFrameAssembled() || deps.isFallback()
      || deps.getCurrentFrameId() !== 'frame-aster-450' || deps.getCurrentRotorCount() !== 4) {
      return ready;
    }
    ready = (async () => {
      for (const entry of requiredElectronicsInstallOrder) {
        if (requestVersion !== version || frame !== deps.getFrame()) return;
        stage = entry.id;
        const anchor = frame.getObjectByName(entry.mount);
        if (!anchor) {
          console.warn(`Aster 450 required electronics anchor "${entry.mount}" was not found.`);
          continue;
        }
        let template: THREE.Group;
        try {
          template = await loadTemplate(entry.path);
        } catch (error: unknown) {
          console.warn(`Required component GLB "${entry.path}" unavailable.`, error);
          reportAssetFailure(
            `required:${entry.id}`,
            'required-electronics',
            `the selected ${entry.name} model`,
            error,
            mount,
          );
          continue;
        }
        if (requestVersion !== version || frame !== deps.getFrame()) return;
        const component = new THREE.Group();
        component.name = entry.runtimeName;
        component.visible = false;
        component.position.set(0, 0.006, 0);
        component.scale.setScalar(0.94);
        const visual = template.clone(true);
        visual.name = `Selected${entry.runtimeName.replace(/^SmallQuad_/, '')}Visual`;
        visual.traverse((part) => {
          if (part instanceof THREE.Mesh) {
            part.castShadow = true;
            part.receiveShadow = true;
          }
        });
        component.add(visual);
        anchor.add(component);
        mounted.push(component);
        await animateComponent(component, entry.durationSeconds, requestVersion);
        if (requestVersion !== version || frame !== deps.getFrame()) return;
        component.position.set(0, 0, 0);
        component.scale.setScalar(1);
        component.visible = true;
      }
      if (requestVersion === version) stage = undefined;
    })();
    return ready;
  };

  const update = (delta: number): void => {
    if (!tween) return;
    const current = tween;
    current.elapsed = Math.min(current.duration, current.elapsed + delta);
    const t = current.duration > 0 ? current.elapsed / current.duration : 1;
    const eased = t * t * (3 - 2 * t);
    current.group.position.copy(current.startPosition).multiplyScalar(1 - eased);
    current.group.scale.setScalar(0.94 + 0.06 * eased);
    if (current.elapsed >= current.duration) finishTween(current);
  };

  return {
    mount,
    clear,
    isActive,
    whenReady,
    after,
    update,
    get ready() { return ready; },
    get stage() { return stage; },
  };
}
