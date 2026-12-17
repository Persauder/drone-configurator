import type { DroneConfiguration, MissionType } from './types';
import {
  createConfigurationStore,
  type ConfigurationActionOk,
  type ConfigurationActionFailed,
  type ConfigurationActionResult,
  type ConfigurationChange,
  type ConfigurationListener,
  type ConfigurationStoreOptions,
  type ConfirmRemoval,
} from './configurationStore';
import type { DependencyContext } from './componentDependencies';

export interface ConfiguratorSceneAdapter {
  setDroneFrame(rotorCount: number | undefined, frameId?: string): Promise<unknown>;
  setSelectedMotor(id?: string): Promise<void>;
  setSelectedPropeller(id?: string): Promise<void>;
  setSelectedEsc(id?: string): Promise<void>;
  setSelectedBattery(id?: string): Promise<void>;
  setFrontPayload(cameraId?: string, gimbalId?: string): Promise<void>;
  setSelectedLiDAR(id?: string): Promise<void>;
  setSelectedThermalCamera(id?: string): Promise<void>;
  setSelectedMultispectralCamera?(id?: string): Promise<void> | void;
  setSelectedAgriculturalModule?(id?: string): Promise<void> | void;
  setTankLiquidMass?(payloadKg: number): void;
}

export interface ConfigurationControllerOptions extends ConfigurationStoreOptions {
  configuration: DroneConfiguration;
  scene?: ConfiguratorSceneAdapter;
}

export interface ConfigurationController {
  readonly configuration: DroneConfiguration;
  isMissionSelected(): boolean;
  subscribe(listener: ConfigurationListener): () => void;
  setConfirmHandler(confirm: ConfirmRemoval): void;
  selectMission(missionId: MissionType): ConfigurationActionResult;
  ensureMissionSelected(): ConfigurationActionResult;
  setFrame(frameId?: string): ConfigurationActionResult;
  setRotorCount(rotorCount?: number): ConfigurationActionResult;
  setMotor(motorId?: string): ConfigurationActionResult;
  setPropeller(propellerId?: string): ConfigurationActionResult;
  setEsc(escId?: string): ConfigurationActionResult;
  setBattery(batteryId?: string): ConfigurationActionResult;
  setElectronicsSelected(electronicsId: string, selected: boolean): ConfigurationActionResult;
  setAgriculturalModule(moduleId?: string): ConfigurationActionResult;
  setPayloadKg(payloadKg: number): ConfigurationActionResult;
  getContext(): DependencyContext;
}

interface SceneSelectionSnapshot {
  frameId?: string;
  rotorCount?: number;
  motorId?: string;
  propellerId?: string;
  escId?: string;
  batteryId?: string;
  cameraId?: string;
  gimbalId?: string;
  lidarId?: string;
  thermalId?: string;
  multispectralId?: string;
  agriculturalModuleId?: string;
  payloadKg: number;
}

function sceneSnapshot(configuration: Readonly<DroneConfiguration>): SceneSelectionSnapshot {
  return {
    frameId: configuration.frame?.id,
    rotorCount: configuration.rotorCount,
    motorId: configuration.motor?.id,
    propellerId: configuration.propeller?.id,
    escId: configuration.esc?.id,
    batteryId: configuration.battery?.id,
    cameraId: configuration.electronics.some((item) => item.id === 'electronics-camera')
      ? 'electronics-camera' : undefined,
    gimbalId: configuration.electronics.some((item) => item.id === 'electronics-gimbal')
      ? 'electronics-gimbal' : undefined,
    lidarId: configuration.electronics.some((item) => item.id === 'electronics-lidar')
      ? 'electronics-lidar' : undefined,
    thermalId: configuration.electronics.some((item) => item.id === 'electronics-thermal-camera')
      ? 'electronics-thermal-camera' : undefined,
    multispectralId: configuration.electronics.some((item) => item.id === 'electronics-multispectral-camera')
      ? 'electronics-multispectral-camera' : undefined,
    agriculturalModuleId: configuration.agriculturalModule?.id,
    payloadKg: configuration.payloadKg,
  };
}

export function createConfigurationController(
  options: ConfigurationControllerOptions,
): ConfigurationController {
  const { configuration, scene } = options;
  let lastSnapshot = sceneSnapshot(configuration);

  const syncScene = (): void => {
    const next = sceneSnapshot(configuration);
    if (scene) {
      if (lastSnapshot.frameId !== next.frameId
        || lastSnapshot.rotorCount !== next.rotorCount) {
        void scene.setDroneFrame(next.rotorCount, next.frameId);
      }
      if (lastSnapshot.motorId !== next.motorId) {
        void scene.setSelectedMotor(next.motorId);
      }
      if (lastSnapshot.propellerId !== next.propellerId) {
        void scene.setSelectedPropeller(next.propellerId);
      }
      if (lastSnapshot.escId !== next.escId) {
        void scene.setSelectedEsc(next.escId);
      }
      if (lastSnapshot.batteryId !== next.batteryId) {
        void scene.setSelectedBattery(next.batteryId);
      }
      // The VEGA integrated front RGB camera is owned by the VEGA required-
      // electronics controller, never by the Aster front-payload controller.
      const vegaRequiredCamera = next.frameId === 'frame-aster-680'
        && next.cameraId === 'electronics-camera'
        && !next.gimbalId;
      const enteringAster = next.frameId === 'frame-aster-450'
        && lastSnapshot.frameId !== next.frameId
        && Boolean(next.cameraId || next.gimbalId);
      if (!vegaRequiredCamera && (
        lastSnapshot.cameraId !== next.cameraId
        || lastSnapshot.gimbalId !== next.gimbalId
        || enteringAster
      )) {
        void scene.setFrontPayload(next.cameraId, next.gimbalId);
      }
      if (lastSnapshot.lidarId !== next.lidarId) {
        void scene.setSelectedLiDAR(next.lidarId);
      }
      if (lastSnapshot.thermalId !== next.thermalId) {
        void scene.setSelectedThermalCamera(next.thermalId);
      }
      if (lastSnapshot.multispectralId !== next.multispectralId) {
        void scene.setSelectedMultispectralCamera?.(next.multispectralId);
      }
      if (lastSnapshot.agriculturalModuleId !== next.agriculturalModuleId) {
        void scene.setSelectedAgriculturalModule?.(next.agriculturalModuleId);
      }
      if (lastSnapshot.payloadKg !== next.payloadKg) {
        scene.setTankLiquidMass?.(next.payloadKg);
      }
    }
    lastSnapshot = next;
  };

  const store = createConfigurationStore(configuration, {
    ...options,
    onConfigurationMutated: syncScene,
  });

  return {
    configuration,
    isMissionSelected: store.isMissionSelected,
    subscribe: store.subscribe,
    setConfirmHandler: store.setConfirmHandler,
    selectMission: store.selectMission,
    ensureMissionSelected: store.ensureMissionSelected,
    setFrame: store.setFrame,
    setRotorCount: store.setRotorCount,
    setMotor: store.setMotor,
    setPropeller: store.setPropeller,
    setEsc: store.setEsc,
    setBattery: store.setBattery,
    setElectronicsSelected: store.setElectronicsSelected,
    setAgriculturalModule: store.setAgriculturalModule,
    setPayloadKg: store.setPayloadKg,
    getContext: store.getContext,
  };
}

export type { ConfigurationActionOk, ConfigurationActionFailed, ConfigurationChange };
