import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  ASTER_PROPELLER_HANDEDNESS,
  PROPELLER_CAP_PATH,
  isVegaPropellerId,
  resolvePropellerModel,
  resolveVegaCoaxialLowerModel,
  vegaPropellerHandedness,
} from '../propellerModels';
import type { PropulsionArchitecture } from '../../configurator/types';
import {
  createStaggeredSeatPlayback,
  preparePropellerInstallation,
} from '../selectionAnimations';
import type { SelectionPlayback } from '../selectionAnimations';
import { SELECTION_TIMING } from '../animationTimings';
import { applyVegaHubVariant } from '../propellerHubs';
import { loadComponentTemplate } from '../utils/assetCache';
import {
  assetLabel,
  beginAssetLoad,
  clearAssetFailure,
  failAssetLoad,
  finishAssetLoad,
} from '../assetStatus';

const ASTER_FRAME_ID = 'frame-aster-450';
const VEGA_FRAME_ID = 'frame-aster-680';
const VEGA_PROP_DROP_HEIGHT = 0.095;
const VEGA_PROP_BASE_DURATION = 0.28;

interface PropellerDependencies {
  getFrame(): THREE.Group | undefined;
  isFrameAssembled(): boolean;
  isMotorAssembled(): boolean;
  getMotors(): readonly THREE.Group[];
  isFallback(): boolean;
  getCurrentFrameId(): string | undefined;
  getCurrentRotorCount(): number | undefined;
  /** Optional for non-VEGA callers; defaults to the standard architecture. */
  getPropulsionArchitecture?(): PropulsionArchitecture;
  getLoadedFrameId(): string | undefined;
  getLoadedRotorCount(): number | undefined;
  loadMotionAsset(): Promise<GLTF>;
  afterRequired<T>(action: () => Promise<T>): Promise<T>;
  isFlightDemoActive(): boolean;
  cancelFlightDemo(): void;
  propellerCache: Map<string, Promise<THREE.Group>>;
}

export interface PropellerController {
  setSelected(id?: string): Promise<void>;
  select(id?: string): void;
  mount(): Promise<void>;
  mountSelected(): Promise<void>;
  clear(): void;
  completeSelection(): void;
  update(delta: number): boolean;
  seek(seconds: number): boolean;
  getPropellers(): readonly THREE.Group[];
  getSelectedId(): string | undefined;
  hasSelection(): boolean;
  isMotionActive(): boolean;
  readonly ready: Promise<void>;
  readonly motion: SelectionPlayback | undefined;
  readonly duration: number;
}

export function createPropellerController(
  deps: PropellerDependencies,
): PropellerController {
  let selectedId: string | undefined;
  let version = 0;
  let ready: Promise<void> = Promise.resolve();
  let motion: SelectionPlayback | undefined;
  let duration = 0;
  let propellers: THREE.Group[] = [];
  let nuts: THREE.Group[] = [];

  const clear = (): void => {
    ++version;
    motion?.cancel();
    motion = undefined;
    for (const propeller of propellers) propeller.removeFromParent();
    for (const nut of nuts) nut.removeFromParent();
    propellers = [];
    nuts = [];
  };

  const mountAster = (
    frame: THREE.Group,
    propellerId: string,
    pair: NonNullable<ReturnType<typeof resolvePropellerModel>>,
    requestVersion: number,
  ): Promise<void> => {
    const motors = deps.getMotors();
    const anchors = motors.map((motor, index) =>
      motor.getObjectByName(`SmallQuad_Motor${String(index + 1).padStart(2, '0')}_PropellerMount`));
    if (anchors.some((anchor) => !anchor)) {
      console.warn('Selected motor is missing an Aster 450 PropellerMount anchor; propellers were not placed.');
      ready = Promise.resolve();
      return ready;
    }
    const label = assetLabel('propeller', propellerId);
    const token = beginAssetLoad('propeller', label);
    ready = Promise.all([
      loadComponentTemplate(pair.cw, deps.propellerCache),
      loadComponentTemplate(pair.ccw, deps.propellerCache),
      loadComponentTemplate(PROPELLER_CAP_PATH, deps.propellerCache),
      deps.loadMotionAsset().catch((error: unknown) => {
        console.warn('Aster 450 propeller motion unavailable; mounting propellers in their final positions.', error);
        return undefined;
      }),
    ]).then(([cw, ccw, cap, asset]) => {
      if (requestVersion !== version || frame !== deps.getFrame()) {
        finishAssetLoad('propeller', token);
        return;
      }
      const nextPropellers: THREE.Group[] = [];
      const nextNuts: THREE.Group[] = [];
      for (let index = 0; index < 4; index++) {
        const suffix = String(index + 1).padStart(2, '0');
        const anchor = anchors[index]!;
        const propeller = new THREE.Group();
        propeller.name = `SmallQuad_Propeller_${suffix}`;
        propeller.visible = false;
        const handedness = ASTER_PROPELLER_HANDEDNESS[index];
        propeller.userData.propellerId = propellerId;
        propeller.userData.handedness = handedness;
        propeller.userData.bladeCount = pair.bladeCount;
        // glTF is Y-up. Keep the named runtime root's local +Z on the shaft
        // for future RPM control, while the imported blade mesh stays seated.
        propeller.rotation.x = -Math.PI / 2;
        const visual = (handedness === 'cw' ? cw : ccw).clone(true);
        visual.name = `SelectedPropellerVisual_${suffix}`;
        visual.rotation.x = Math.PI / 2;
        visual.userData.propellerId = propellerId;
        visual.userData.handedness = handedness;
        visual.userData.bladeCount = pair.bladeCount;
        visual.userData.assetUrl = handedness === 'cw' ? pair.cw : pair.ccw;
        visual.traverse((part) => {
          if (part instanceof THREE.Mesh) { part.castShadow = true; part.receiveShadow = true; }
        });
        propeller.add(visual);
        anchor.add(propeller);
        nextPropellers.push(propeller);

        const nut = new THREE.Group();
        nut.name = `SmallQuad_PropNut_${suffix}`;
        nut.visible = false;
        const capVisual = cap.clone(true);
        capVisual.name = `SelectedPropNutVisual_${suffix}`;
        const capMesh = capVisual.getObjectByName('SmallProp_RetainingNut');
        if (!capMesh) throw new Error('Retaining cap GLB is missing SmallProp_RetainingNut.');
        capMesh.name = `SmallQuad_PropNut_${suffix}_Mesh`;
        if (capMesh instanceof THREE.Mesh) {
          capMesh.castShadow = true;
          capMesh.receiveShadow = true;
        }
        nut.add(capVisual);
        anchor.add(nut);
        nextNuts.push(nut);
      }
      propellers = nextPropellers;
      nuts = nextNuts;
      if (asset) {
        try {
          const prepared = preparePropellerInstallation(frame, asset.animations);
          motion = prepared.playback;
          duration = prepared.window.duration;
        } catch (error) {
          console.warn('Aster 450 propeller clips could not bind; mounting in final positions.', error);
        }
      }
      propellers.forEach((root) => { root.visible = true; });
      nuts.forEach((root) => { root.visible = true; });
      finishAssetLoad('propeller', token);
    }, (error: unknown) => {
      if (requestVersion === version) {
        failAssetLoad('propeller', token, label, error, () => { void mountSelected(); });
        console.warn('Aster 450 propeller assets unavailable.', error);
      } else {
        finishAssetLoad('propeller', token);
      }
    });
    return ready;
  };

  const mountVega = (
    frame: THREE.Group,
    propellerId: string,
    pair: NonNullable<ReturnType<typeof resolvePropellerModel>>,
    rotorCount: 4 | 6,
    requestVersion: number,
  ): Promise<void> => {
    const layoutLabel = rotorCount === 4 ? 'Quad' : 'Hexa';
    const motors = deps.getMotors();
    const anchors = motors.map((motor, index) => {
      const suffix = String(index + 1).padStart(2, '0');
      return motor.getObjectByName(`VegaMotor_${layoutLabel}_${suffix}_PropellerMount`);
    });
    if (anchors.some((anchor) => !anchor)) {
      console.warn('Selected VEGA motor is missing a PropellerMount anchor; propellers were not placed.');
      ready = Promise.resolve();
      return ready;
    }
    const label = assetLabel('propeller', propellerId);
    const token = beginAssetLoad('propeller', label);
    const created: THREE.Group[] = [];
    ready = Promise.all([
      loadComponentTemplate(pair.cw, deps.propellerCache),
      loadComponentTemplate(pair.ccw, deps.propellerCache),
    ]).then(([cw, ccw]) => {
      if (requestVersion !== version || frame !== deps.getFrame()
        || (deps.getPropulsionArchitecture?.() ?? 'standard') !== 'standard') {
        finishAssetLoad('propeller', token);
        return;
      }
      try {
        const nextPropellers: THREE.Group[] = [];
        const spins: number[] = [];
        for (let index = 0; index < rotorCount; index++) {
          const suffix = String(index + 1).padStart(2, '0');
          const anchor = anchors[index]!;
          const handedness = vegaPropellerHandedness(rotorCount, index);
          if (!handedness) throw new Error(`No VEGA propeller handedness for slot ${suffix}.`);
          const propeller = new THREE.Group();
          propeller.name = `VegaPropeller_${layoutLabel}_${suffix}`;
          propeller.visible = false;
          propeller.userData.propellerId = propellerId;
          propeller.userData.handedness = handedness;
          propeller.userData.bladeCount = pair.bladeCount;
          propeller.userData.frameId = VEGA_FRAME_ID;
          propeller.userData.rotorCount = rotorCount;
          propeller.userData.slotIndex = index + 1;
          const motorId = motors[index].userData.motorId as string | undefined;
          propeller.userData.motorId = motorId;
          const visual = (handedness === 'cw' ? cw : ccw).clone(true);
          visual.name = `VegaPropellerVisual_${layoutLabel}_${suffix}`;
          visual.userData.propellerId = propellerId;
          visual.userData.handedness = handedness;
          visual.userData.bladeCount = pair.bladeCount;
          visual.userData.assetUrl = handedness === 'cw' ? pair.cw : pair.ccw;
          const hubVariant = applyVegaHubVariant(visual, motorId);
          propeller.userData.hubVariant = hubVariant;
          visual.userData.hubVariant = hubVariant;
          visual.traverse((part) => {
            if (part instanceof THREE.Mesh) { part.castShadow = true; part.receiveShadow = true; }
          });
          propeller.add(visual);
          anchor.add(propeller);
          created.push(propeller);
          nextPropellers.push(propeller);
          spins.push(handedness === 'cw' ? -Math.PI * 0.55 : Math.PI * 0.55);
        }
        propellers = nextPropellers;
        nuts = [];
        const prepared = createStaggeredSeatPlayback(nextPropellers, {
          dropHeight: VEGA_PROP_DROP_HEIGHT,
          baseDuration: VEGA_PROP_BASE_DURATION,
          stagger: SELECTION_TIMING.propeller.stagger ?? 0,
          rotations: spins,
        });
        motion = prepared.playback;
        duration = prepared.window.duration;
        finishAssetLoad('propeller', token);
      } catch (error: unknown) {
        for (const propeller of created) propeller.removeFromParent();
        if (requestVersion === version) {
          failAssetLoad('propeller', token, label, error, () => { void mountSelected(); });
          console.warn('VEGA propeller assembly failed.', error);
        } else {
          finishAssetLoad('propeller', token);
        }
      }
    }, (error: unknown) => {
      if (requestVersion === version) {
        failAssetLoad('propeller', token, label, error, () => { void mountSelected(); });
        console.warn('VEGA propeller assets unavailable.', error);
      } else {
        finishAssetLoad('propeller', token);
      }
    });
    return ready;
  };

  const mountVegaCoaxial = (
    frame: THREE.Group,
    propellerId: string,
    pair: NonNullable<ReturnType<typeof resolvePropellerModel>>,
    lowerPath: string,
    rotorCount: 4 | 6,
    requestVersion: number,
  ): Promise<void> => {
    const layoutLabel = rotorCount === 4 ? 'Quad' : 'Hexa';
    const motors = deps.getMotors();
    const anchors = motors.map((motor, index) => {
      const suffix = String(index + 1).padStart(2, '0');
      return {
        bottom: motor.getObjectByName(`VegaMotor_${layoutLabel}_${suffix}_BottomPropellerMount`)
          ?? motor.getObjectByName(`VegaMotor_${layoutLabel}_${suffix}_PropellerMount`),
        top: motor.getObjectByName(`VegaMotor_${layoutLabel}_${suffix}_TopPropellerMount`)
          ?? motor.getObjectByName(`VegaMotor_${layoutLabel}_${suffix}_UpperPropellerMount`),
      };
    });
    if (anchors.some((anchor) => !anchor.bottom || !anchor.top)) {
      console.warn('Selected VEGA coaxial motor is missing top/bottom PropellerMount anchors; coaxial propellers were not placed.');
      ready = Promise.resolve();
      return ready;
    }
    const label = assetLabel('propeller', propellerId);
    const token = beginAssetLoad('propeller', label);
    const created: THREE.Group[] = [];
    ready = Promise.all([
      loadComponentTemplate(pair.cw, deps.propellerCache),
      loadComponentTemplate(lowerPath, deps.propellerCache),
    ]).then(([upperCw, lowerCcw]) => {
      if (requestVersion !== version || frame !== deps.getFrame()
        || (deps.getPropulsionArchitecture?.() ?? 'standard') !== 'coaxial') {
        finishAssetLoad('propeller', token);
        return;
      }
      try {
        const nextPropellers: THREE.Group[] = [];
        const spins: number[] = [];
        for (let index = 0; index < rotorCount; index++) {
          const suffix = String(index + 1).padStart(2, '0');
          const motor = motors[index];
          const motorId = motor.userData.motorId as string | undefined;
          const bottomAnchor = anchors[index]!.bottom!;
          const topAnchor = anchors[index]!.top!;
          const armIndex = index + 1;

          const buildHalf = (
            role: 'bottom' | 'top',
            handedness: 'cw' | 'ccw',
            anchor: THREE.Object3D,
            template: THREE.Group,
            assetUrl: string,
            representedRotorIndex: number,
          ): void => {
            const roleLabel = role === 'bottom' ? 'Bottom' : 'Top';
            const propeller = new THREE.Group();
            propeller.name = `VegaCoaxialPropeller_${layoutLabel}_${suffix}_${roleLabel}`;
            propeller.visible = false;
            propeller.userData.propellerId = propellerId;
            propeller.userData.handedness = handedness;
            propeller.userData.bladeCount = pair.bladeCount;
            propeller.userData.frameId = VEGA_FRAME_ID;
            propeller.userData.rotorCount = rotorCount;
            propeller.userData.slotIndex = armIndex;
            propeller.userData.armIndex = armIndex;
            propeller.userData.representedRotorIndex = representedRotorIndex;
            propeller.userData.propulsionArchitecture = 'coaxial';
            propeller.userData.coaxialRole = role;
            propeller.userData.motorId = motorId;

            const visual = template.clone(true);
            visual.name = `VegaCoaxialPropellerVisual_${layoutLabel}_${suffix}_${roleLabel}`;
            visual.userData.propellerId = propellerId;
            visual.userData.handedness = handedness;
            visual.userData.bladeCount = pair.bladeCount;
            visual.userData.assetUrl = assetUrl;
            visual.userData.coaxialRole = role;
            const hubVariant = applyVegaHubVariant(visual, motorId);
            propeller.userData.hubVariant = hubVariant;
            visual.userData.hubVariant = hubVariant;
            visual.traverse((part) => {
              if (part instanceof THREE.Mesh) {
                part.castShadow = true;
                part.receiveShadow = true;
              }
            });
            propeller.add(visual);
            anchor.add(propeller);
            created.push(propeller);
            nextPropellers.push(propeller);
            spins.push(handedness === 'cw' ? -Math.PI * 0.55 : Math.PI * 0.55);
          };

          // Bottom open-bore CCW propeller on the compact module bottom mount;
          // top standard CW propeller on the compact module top mount.
          buildHalf('bottom', 'ccw', bottomAnchor, lowerCcw, lowerPath, index * 2 + 1);
          buildHalf('top', 'cw', topAnchor, upperCw, pair.cw, index * 2 + 2);
        }
        propellers = nextPropellers;
        nuts = [];
        const prepared = createStaggeredSeatPlayback(nextPropellers, {
          dropHeight: VEGA_PROP_DROP_HEIGHT,
          baseDuration: VEGA_PROP_BASE_DURATION,
          stagger: SELECTION_TIMING.propeller.stagger ?? 0,
          rotations: spins,
        });
        motion = prepared.playback;
        duration = prepared.window.duration;
        finishAssetLoad('propeller', token);
      } catch (error: unknown) {
        for (const propeller of created) propeller.removeFromParent();
        if (requestVersion === version) {
          failAssetLoad('propeller', token, label, error, () => { void mountSelected(); });
          console.warn('VEGA coaxial propeller assembly failed.', error);
        } else {
          finishAssetLoad('propeller', token);
        }
      }
    }, (error: unknown) => {
      if (requestVersion === version) {
        failAssetLoad('propeller', token, label, error, () => { void mountSelected(); });
        console.warn('VEGA coaxial propeller assets unavailable.', error);
      } else {
        finishAssetLoad('propeller', token);
      }
    });
    return ready;
  };

  const mount = (): Promise<void> => {
    clear();
    const requestVersion = version;
    const frame = deps.getFrame();
    const propellerId = selectedId;
    const pair = resolvePropellerModel(propellerId);
    const frameId = deps.getCurrentFrameId();
    const rotorCount = deps.getCurrentRotorCount();
    const motors = deps.getMotors();
    const architecture = deps.getPropulsionArchitecture?.() ?? 'standard';
    if (!frame || !propellerId || !pair || !deps.isFrameAssembled()
      || !deps.isMotorAssembled() || deps.isFallback()
      || deps.getLoadedFrameId() !== frameId
      || deps.getLoadedRotorCount() !== rotorCount) {
      ready = Promise.resolve();
      return ready;
    }
    if (architecture === 'standard' && frameId === ASTER_FRAME_ID && rotorCount === 4
      && motors.length === 4 && !isVegaPropellerId(propellerId)) {
      return mountAster(frame, propellerId, pair, requestVersion);
    }
    if (frameId === VEGA_FRAME_ID && (rotorCount === 4 || rotorCount === 6)
      && motors.length === rotorCount && isVegaPropellerId(propellerId)) {
      if (architecture === 'coaxial') {
        const lowerPath = resolveVegaCoaxialLowerModel(propellerId);
        if (!lowerPath) {
          ready = Promise.resolve();
          return ready;
        }
        return mountVegaCoaxial(
          frame, propellerId, pair, lowerPath, rotorCount as 4 | 6, requestVersion,
        );
      }
      return mountVega(frame, propellerId, pair, rotorCount as 4 | 6, requestVersion);
    }
    ready = Promise.resolve();
    return ready;
  };

  const select = (id?: string): void => {
    if (deps.isFlightDemoActive()) deps.cancelFlightDemo();
    clearAssetFailure('propeller');
    selectedId = id;
  };

  const mountSelected = (): Promise<void> => {
    ready = deps.afterRequired(mount);
    return ready;
  };

  const setSelected = (id?: string): Promise<void> => {
    select(id);
    return mountSelected();
  };

  const completeSelection = (): void => {
    motion?.finish();
    motion = undefined;
  };

  const update = (delta: number): boolean => {
    if (!motion) return false;
    if (motion.update(delta)) completeSelection();
    return true;
  };

  const seek = (seconds: number): boolean => {
    if (!motion) return false;
    motion.seek(seconds);
    if (motion.time >= motion.duration) completeSelection();
    return true;
  };

  return {
    setSelected,
    select,
    mount,
    mountSelected,
    clear,
    completeSelection,
    update,
    seek,
    getPropellers: () => propellers,
    getSelectedId: () => selectedId,
    hasSelection: () => Boolean(selectedId),
    isMotionActive: () => motion !== undefined,
    get ready() { return ready; },
    get motion() { return motion; },
    get duration() { return duration; },
  };
}
