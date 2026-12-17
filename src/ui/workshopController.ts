import * as THREE from 'three';
import type { MissionType } from '../configurator/types';
import type { ConfigurationController } from '../configurator/configurationController';
import type { FlightDemoState, FlightDemoType } from '../three/flightDemos';
import type { VegaFieldDemoState } from '../three/demos/vegaFieldRecognitionDemo';
import type { MultispectralDemoState } from '../three/demos/multispectralDemoController';
import type { MultispectralCameraMode } from '../three/demos/multispectralDemoData';
import { buildWorkshopCatalogue } from './contextualCatalogue';
import { createVegaFieldDemoUI, type VegaFieldDemoUI } from './vegaFieldDemoUI';
import { createMultispectralDemoUI, type MultispectralDemoUI } from './multispectralDemoUI';
import { createMissionSelection } from './missionSelection';
import { createWorkshopUI, type WorkshopUI } from './workshopUI';
import { createWorkspaceSession, type WorkspaceSession } from './workshopSession';
import { createWorkshopEnvironment } from '../three/scene/workshopEnvironment';
import { createGhostComponentController } from '../three/workshop/ghostComponentController';
import { createWorkshopDemoPanel, type WorkshopDemoPanel } from './workshopDemoPanel';

export interface WorkshopSceneView {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  controls: {
    target: THREE.Vector3;
    minDistance: number;
    maxDistance: number;
    enablePan?: boolean;
    update(): void;
  };
  grid: THREE.GridHelper;
  getCurrentFrame(): THREE.Object3D | undefined;
  setFrameVisible(visible: boolean): void;
  resetFrameView(): void;
  setAutoFrameOnResize?(enabled: boolean): void;
  setCameraBounds?(bounds?: THREE.Box3): void;
  addUpdateListener(listener: (deltaSeconds: number) => void): () => void;
  resize(): void;
  readonly modelReady: Promise<unknown>;
  readonly internalsAvailable?: boolean;
  readonly internalsOpen?: boolean;
  readonly coverOpen?: boolean;
  readonly rgbPreviewAvailable?: boolean;
  readonly rgbPreviewOpen?: boolean;
  readonly rgbCameraTiltAvailable?: boolean;
  readonly rgbCameraTilt?: number;
  readonly rgbCameraTiltSweep?: boolean;
  toggleInternals?(): boolean;
  toggleCover?(): boolean;
  toggleRgbPreview?(): boolean;
  setRgbCameraTilt?(degrees: number, options?: { immediate?: boolean }): boolean;
  toggleRgbCameraTiltSweep?(): boolean;
  readonly flightDemoActive: boolean;
  readonly vegaFieldDemoActive?: boolean;
  readonly vegaFieldDemoState?: VegaFieldDemoState;
  readonly vegaMultispectralDemoActive?: boolean;
  readonly vegaMultispectralDemoState?: MultispectralDemoState;
  onFlightDemoStateChange(listener: (state: FlightDemoState) => void): void;
  getFlightDemoAvailability(): Record<FlightDemoType, { available: boolean; reason?: string }>;
  startFlightDemo(type: FlightDemoType): boolean;
  cancelFlightDemo(): void;
  getVegaFieldDemoAvailability?(): { available: boolean; reason?: string };
  startVegaFieldDemo?(): boolean;
  cancelVegaFieldDemo?(): void;
  pauseVegaFieldDemo?(): void;
  resumeVegaFieldDemo?(): void;
  restartVegaFieldDemo?(): void;
  seekVegaFieldDemo?(seconds: number): void;
  toggleVegaFieldDemoPreviewExpanded?(): boolean;
  onVegaFieldDemoStateChange?(listener: (state: VegaFieldDemoState) => void): void;
  getVegaMultispectralDemoAvailability?(): { available: boolean; reason?: string };
  startVegaMultispectralDemo?(): boolean;
  cancelVegaMultispectralDemo?(): void;
  pauseVegaMultispectralDemo?(): void;
  resumeVegaMultispectralDemo?(): void;
  restartVegaMultispectralDemo?(): void;
  seekVegaMultispectralDemo?(seconds: number): void;
  toggleVegaMultispectralPreviewExpanded?(): boolean;
  setVegaMultispectralCameraMode?(mode: MultispectralCameraMode): void;
  projectVegaFieldPoint?(x: number, z: number): { x: number; y: number; visible: boolean };
  onVegaMultispectralDemoStateChange?(listener: (state: MultispectralDemoState) => void): void;
}

export interface WorkshopControllerOptions {
  missionContainer: HTMLElement;
  workspaceShell: HTMLElement;
  threeContainer: HTMLElement;
  droneView: WorkshopSceneView;
  configurator: ConfigurationController;
}

export interface WorkshopController {
  readonly session: WorkspaceSession;
  update(): void;
  dispose(): void;
}

function computeVisibleBounds(root: THREE.Object3D): THREE.Box3 {
  const bounds = new THREE.Box3();
  const meshBox = new THREE.Box3();
  root.updateWorldMatrix(true, true);
  const visit = (object: THREE.Object3D): void => {
    if (!object.visible) return;
    const mesh = object as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      const geometry = mesh.geometry;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      const box = geometry.boundingBox;
      if (box) {
        meshBox.copy(box).applyMatrix4(mesh.matrixWorld);
        bounds.union(meshBox);
      }
    }
    for (const child of object.children) visit(child);
  };
  visit(root);
  return bounds;
}

export function createWorkshopController(
  options: WorkshopControllerOptions,
): WorkshopController {
  const { missionContainer, workspaceShell, threeContainer, droneView, configurator } = options;
  workspaceShell.classList.add('mode-workshop');
  droneView.setAutoFrameOnResize?.(false);
  if (droneView.controls.enablePan !== undefined) droneView.controls.enablePan = false;
  const configuration = configurator.configuration;
  const session = createWorkspaceSession({ screen: 'mission', mode: 'workshop' });
  let catalogueOpen = false;
  let selectedCategoryId: string | undefined;
  let catalogueHoverCategory: string | undefined;
  let presentationKey = '';
  let ghostRefreshTimer: number | undefined;
  let demoRefreshAccumulator = 0;
  let disposed = false;

  let flightDemoActive = droneView.flightDemoActive;
  let vegaFieldDemoActive = Boolean(droneView.vegaFieldDemoActive);
  let vegaMultispectralDemoActive = Boolean(droneView.vegaMultispectralDemoActive);
  const isDemoActive = (): boolean =>
    flightDemoActive || vegaFieldDemoActive || vegaMultispectralDemoActive;
  let lastInternalsOpen = Boolean(droneView.internalsOpen);
  let lastInternalsAvailable = Boolean(droneView.internalsAvailable);
  let lastCoverOpen = Boolean(droneView.coverOpen ?? droneView.internalsOpen);
  let lastRgbPreviewOpen = Boolean(droneView.rgbPreviewOpen);
  let lastRgbPreviewAvailable = Boolean(droneView.rgbPreviewAvailable);
  let lastCameraTiltAvailable = Boolean(droneView.rgbCameraTiltAvailable);
  let lastCameraTilt = Math.round(Number(droneView.rgbCameraTilt ?? 0));
  let lastCameraTiltSweep = Boolean(droneView.rgbCameraTiltSweep);
  const workshopEnvironment = createWorkshopEnvironment({
    scene: droneView.scene,
    grid: droneView.grid,
    renderer: droneView.renderer,
  });

  let workshopUI: WorkshopUI | undefined;
  let ghost: ReturnType<typeof createGhostComponentController> | undefined;
  let missionSelection: ReturnType<typeof createMissionSelection> | undefined;
  let demoPanel: WorkshopDemoPanel | undefined;
  let fieldDemoUI: VegaFieldDemoUI | undefined;
  let multispectralDemoUI: MultispectralDemoUI | undefined;

  const selectComponentFromScene = (componentId: string): void => {
    if (session.getScreen() !== 'workshop' || isDemoActive()) return;
    catalogueHoverCategory = undefined;
    selectedCategoryId = componentId;
    catalogueOpen = true;
    update();
  };

  ghost = createGhostComponentController({
    scene: droneView.scene,
    camera: droneView.camera,
    renderer: droneView.renderer,
    groundY: droneView.grid.position.y,
    getConfiguration: () => configuration,
    isMissionSelected: () => configurator.isMissionSelected(),
    getFrame: () => droneView.getCurrentFrame(),
    onSelectComponent: selectComponentFromScene,
  });

  const syncGhostActiveCategory = (): void => {
    const activeCategory = catalogueOpen
      ? (catalogueHoverCategory ?? selectedCategoryId)
      : undefined;
    ghost?.setActiveCategory(activeCategory);
  };

  const installCategory = (categoryId: string, optionId: string) => {
    let result;
    switch (categoryId) {
      case 'frame': result = configurator.setFrame(optionId); break;
      case 'rotorCount': result = configurator.setRotorCount(Number(optionId)); break;
      case 'motor': result = configurator.setMotor(optionId); break;
      case 'propeller': result = configurator.setPropeller(optionId); break;
      case 'esc': result = configurator.setEsc(optionId); break;
      case 'battery': result = configurator.setBattery(optionId); break;
      case 'agricultural-modules': result = configurator.setAgriculturalModule(optionId); break;
      default:
        if (categoryId.startsWith('electronics-')) {
          result = configurator.setElectronicsSelected(categoryId, true);
        } else {
          result = { ok: false, reason: 'Component is not available.' };
        }
    }
    if (!result.ok) {
      if (!result.cancelled) {
        workshopUI?.showNotice(result.reason ?? 'Component is locked.', 'warning');
      }
      update();
    } else if ((result.removed ?? []).length > 0) {
      workshopUI?.showNotice(
        `Removed incompatible components: ${(result.removed ?? [])
          .map((item) => `${item.name} (${item.reason})`).join('; ')}`,
        'warning',
      );
    } else if (result.notice) {
      workshopUI?.showNotice(result.notice, 'info');
    } else {
      workshopUI?.clearNotice();
    }
  };

  const removeCategory = (categoryId: string) => {
    let result;
    switch (categoryId) {
      case 'frame': result = configurator.setFrame(undefined); break;
      case 'rotorCount': result = configurator.setRotorCount(undefined); break;
      case 'motor': result = configurator.setMotor(undefined); break;
      case 'propeller': result = configurator.setPropeller(undefined); break;
      case 'esc': result = configurator.setEsc(undefined); break;
      case 'battery': result = configurator.setBattery(undefined); break;
      case 'agricultural-modules': result = configurator.setAgriculturalModule(undefined); break;
      default:
        if (categoryId.startsWith('electronics-')) {
          result = configurator.setElectronicsSelected(categoryId, false);
        } else {
          result = { ok: false, reason: 'Component cannot be removed.' };
        }
    }
    if (!result.ok) {
      if (!result.cancelled) {
        workshopUI?.showNotice(result.reason ?? 'Component cannot be removed.', 'warning');
      }
      update();
    } else if ((result.removed ?? []).length > 0) {
      workshopUI?.showNotice(
        `Removed incompatible components: ${(result.removed ?? [])
          .map((item) => `${item.name} (${item.reason})`).join('; ')}`,
        'warning',
      );
    } else if (result.notice) {
      workshopUI?.showNotice(result.notice, 'info');
    } else {
      workshopUI?.clearNotice();
    }
  };

  const applyWorkshopCamera = (): void => {
    const { camera, controls } = droneView;
    const direction = new THREE.Vector3(1.15, 1.0, 1.32).normalize();
    const verticalFov = THREE.MathUtils.degToRad(camera.fov);
    const horizontalFov = 2 * Math.atan(
      Math.tan(verticalFov / 2) * Math.max(camera.aspect, 0.5),
    );
    const tanV = Math.tan(verticalFov / 2);
    const tanH = Math.tan(horizontalFov / 2);
    const frame = configuration.frame ? droneView.getCurrentFrame() : undefined;
    if (frame) {
      const bounds = computeVisibleBounds(frame);
      if (!bounds.isEmpty()) {
        const center = bounds.getCenter(new THREE.Vector3());
        const size = bounds.getSize(new THREE.Vector3());
        const forward = direction.clone().negate();
        const right = new THREE.Vector3()
          .crossVectors(forward, new THREE.Vector3(0, 1, 0))
          .normalize();
        const up = new THREE.Vector3().crossVectors(right, forward).normalize();
        const corner = new THREE.Vector3();
        const relative = new THREE.Vector3();
        let distance = 0;
        for (const sx of [-0.5, 0.5]) {
          for (const sy of [-0.5, 0.5]) {
            for (const sz of [-0.5, 0.5]) {
              corner.set(
                center.x + sx * size.x,
                center.y + sy * size.y,
                center.z + sz * size.z,
              );
              relative.copy(corner).sub(center);
              const x = Math.abs(relative.dot(right));
              const y = Math.abs(relative.dot(up));
              const along = relative.dot(forward);
              distance = Math.max(
                distance,
                x / tanH - along,
                y / tanV - along,
              );
            }
          }
        }
        const radius = Math.max(bounds.getBoundingSphere(new THREE.Sphere()).radius, 0.2);
        distance = Math.max(distance * 1.2, radius * 1.25);
        controls.target.copy(center);
        controls.minDistance = Math.max(0.35, radius * 0.75);
        controls.maxDistance = 3.15;
        camera.near = Math.max(0.015, radius / 100);
        camera.far = Math.max(100, controls.maxDistance + radius * 2);
        camera.position.copy(center).addScaledVector(direction, distance);
        camera.updateProjectionMatrix();
        controls.update();
        return;
      }
    }
    const target = new THREE.Vector3(0, droneView.grid.position.y + 0.17, 0.02);
    // Keep the assembly area dominant while leaving bench-side tools visible.
    const fitHeight = 2.45 / (2 * tanV);
    const fitWidth = 4.4 / (2 * tanH);
    const distance = Math.max(fitHeight, fitWidth);
    controls.target.copy(target);
    controls.minDistance = 1.0;
    controls.maxDistance = 3.15;
    camera.near = 0.03;
    camera.far = 100;
    camera.position.copy(target).addScaledVector(direction, distance);
    camera.updateProjectionMatrix();
    controls.update();
  };

  const handleCameraAction = (action: 'reset' | 'zoom-in' | 'zoom-out' | 'top'): void => {
    const { camera, controls } = droneView;
    if (action === 'reset') {
      applyWorkshopCamera();
      return;
    }
    const offset = camera.position.clone().sub(controls.target);
    const distance = offset.length();
    if (action === 'top') {
      camera.position.copy(controls.target).add(new THREE.Vector3(0, Math.max(distance, 1.5), 0.001));
      controls.update();
      return;
    }
    const factor = action === 'zoom-in' ? 0.82 : 1.22;
    const nextDistance = Math.min(
      controls.maxDistance,
      Math.max(controls.minDistance, distance * factor),
    );
    if (distance > 1e-6) {
      offset.multiplyScalar(nextDistance / distance);
      camera.position.copy(controls.target).add(offset);
      controls.update();
    }
  };

  workshopUI = createWorkshopUI(threeContainer, {
    onBackToMission: () => {
      catalogueOpen = false;
      selectedCategoryId = undefined;
      catalogueHoverCategory = undefined;
      session.showMission();
    },
    onOpenCatalogue: () => {
      catalogueHoverCategory = undefined;
      if (catalogueOpen) {
        catalogueOpen = false;
      } else {
        catalogueOpen = true;
        selectedCategoryId = undefined;
      }
      update();
    },
    onCloseCatalogue: () => {
      catalogueOpen = false;
      catalogueHoverCategory = undefined;
      update();
    },
    onSelectCategory: (categoryId) => {
      catalogueHoverCategory = undefined;
      selectedCategoryId = categoryId;
      catalogueOpen = true;
      update();
    },
    onHoverCategory: (categoryId) => {
      catalogueHoverCategory = categoryId;
      syncGhostActiveCategory();
    },
    onBackToCatalogue: () => {
      catalogueHoverCategory = undefined;
      selectedCategoryId = undefined;
      catalogueOpen = true;
      update();
    },
    onInstall: installCategory,
    onRemove: removeCategory,
    onPayloadChange: (payloadKg) => {
      const result = configurator.setPayloadKg(payloadKg);
      if (!result.ok) workshopUI?.showNotice(result.reason ?? 'Invalid payload.', 'warning');
    },
    onCameraAction: handleCameraAction,
    onToggleInternals: () => {
      if (!droneView.internalsAvailable) return;
      droneView.toggleInternals?.();
      update();
    },
    onToggleCover: () => {
      if (!droneView.internalsAvailable) return;
      droneView.toggleCover?.();
      update();
    },
    onToggleRgbPreview: () => {
      if (!droneView.rgbPreviewAvailable) return;
      droneView.toggleRgbPreview?.();
      update();
    },
    onCameraTiltChange: (degrees) => {
      if (!droneView.rgbCameraTiltAvailable) return;
      droneView.setRgbCameraTilt?.(degrees);
      update();
    },
    onToggleCameraTiltSweep: () => {
      if (!droneView.rgbCameraTiltAvailable) return;
      droneView.toggleRgbCameraTiltSweep?.();
      update();
    },
  });

  const demoHost = threeContainer.querySelector<HTMLElement>('#workshop-demo-panel-host');
  if (demoHost) {
    demoPanel = createWorkshopDemoPanel(demoHost, droneView);
  }
  fieldDemoUI = createVegaFieldDemoUI(threeContainer, droneView);
  multispectralDemoUI = createMultispectralDemoUI(threeContainer, droneView);

  missionSelection = createMissionSelection(missionContainer, {
    onChooseMission: (missionId: MissionType) => {
      const result = configurator.selectMission(missionId);
      if (!result.ok) {
        if (!result.cancelled) {
          window.alert(result.reason ?? 'Mission cannot be selected.');
        }
        return;
      }
      selectedCategoryId = undefined;
      catalogueHoverCategory = undefined;
      catalogueOpen = false;
      session.enterWorkshop('workshop');
      update();
      if (result.removed.length > 0) {
        workshopUI?.showNotice(
          `Mission changed; removed incompatible components: ${result.removed.map((item) => item.name).join(', ')}`,
          'warning',
        );
      }
    },
  });

  const updatePresentation = (): void => {
    const screen = session.getScreen();
    const showWorkshop = screen === 'workshop';
    const decorationsAllowed = showWorkshop && !isDemoActive();
    // Flight-demo transitions only toggle decorations; they must not disturb
    // the camera restored by the demonstration controller.
    const key = `${screen}|${Boolean(configuration.frame)}|${configuration.mission}`;
    const enteredWorkshop = key !== presentationKey;

    if (screen === 'mission') {
      missionSelection?.show();
      workshopUI?.hide();
      missionSelection?.update(configuration.mission, configurator.isMissionSelected());
    } else {
      missionSelection?.hide();
    }

    if (showWorkshop) {
      workshopUI?.show();
      if (decorationsAllowed) {
        if (enteredWorkshop || !workshopEnvironment.isEnabled()) workshopEnvironment.setEnabled(true);
        if (!ghost?.isEnabled()) ghost?.setEnabled(true);
        droneView.setCameraBounds?.(workshopEnvironment.getCameraBounds());
        droneView.setFrameVisible(Boolean(configuration.frame));
        if (enteredWorkshop && ghost?.isEnabled()) ghost.refresh();
      } else {
        if (workshopEnvironment.isEnabled()) workshopEnvironment.setEnabled(false);
        if (ghost?.isEnabled()) ghost?.setEnabled(false);
        droneView.setCameraBounds?.(undefined);
        droneView.setFrameVisible(true);
      }
    } else {
      workshopUI?.hide();
      if (enteredWorkshop || workshopEnvironment.isEnabled()) workshopEnvironment.setEnabled(false);
      if (ghost?.isEnabled()) ghost?.setEnabled(false);
      droneView.setCameraBounds?.(undefined);
      droneView.setFrameVisible(true);
    }

    if (enteredWorkshop) {
      presentationKey = key;
      droneView.resize();
      if (showWorkshop && decorationsAllowed) {
        if (!configuration.frame) {
          applyWorkshopCamera();
        } else {
          void droneView.modelReady.then(() => {
            if (!disposed && session.getScreen() === 'workshop'
              && !isDemoActive() && configuration.frame) {
              applyWorkshopCamera();
            }
          });
        }
      }
    }
  };

  const update = (): void => {
    if (disposed) return;
    const missionSelected = configurator.isMissionSelected();
    const categories = buildWorkshopCatalogue(configuration, missionSelected);
    if (selectedCategoryId && !categories.some((category) => category.id === selectedCategoryId)) {
      selectedCategoryId = undefined;
    }
    missionSelection?.update(configuration.mission, missionSelected);
    lastInternalsOpen = Boolean(droneView.internalsOpen);
    lastInternalsAvailable = Boolean(droneView.internalsAvailable);
    lastCoverOpen = Boolean(droneView.coverOpen ?? droneView.internalsOpen);
    lastRgbPreviewOpen = Boolean(droneView.rgbPreviewOpen);
    lastRgbPreviewAvailable = Boolean(droneView.rgbPreviewAvailable);
    lastCameraTiltAvailable = Boolean(droneView.rgbCameraTiltAvailable);
    lastCameraTilt = Math.round(Number(droneView.rgbCameraTilt ?? 0));
    lastCameraTiltSweep = Boolean(droneView.rgbCameraTiltSweep);
    workshopUI?.update({
      configuration,
      missionSelected,
      categories,
      selectedCategoryId,
      catalogueOpen,
      internalsAvailable: lastInternalsAvailable,
      internalsOpen: lastInternalsOpen,
      coverOpen: lastCoverOpen,
      rgbPreviewAvailable: lastRgbPreviewAvailable,
      rgbPreviewOpen: lastRgbPreviewOpen,
      cameraTiltAvailable: lastCameraTiltAvailable,
      cameraTiltDegrees: lastCameraTilt,
      cameraTiltSweep: lastCameraTiltSweep,
    });
    updatePresentation();
    syncGhostActiveCategory();
    demoPanel?.update();
  };

  const unsubscribeStore = configurator.subscribe((change) => {
    if (disposed) return;
    update();
    if (change.type === 'payload') return;
    window.clearTimeout(ghostRefreshTimer);
    if (change.type === 'frame') {
      void droneView.modelReady.then(() => {
        if (disposed) return;
        if (session.getScreen() === 'workshop' && !isDemoActive()) {
          applyWorkshopCamera();
        }
        if (ghost?.isEnabled()) ghost.refresh();
        demoPanel?.update();
      });
      return;
    }
    // Component selections animate into place before their anchors settle.
    if (ghost?.isEnabled()) ghost.refresh();
    ghostRefreshTimer = window.setTimeout(() => {
      if (!disposed && ghost?.isEnabled()) ghost.refresh();
    }, 1400);
  });

  const unsubscribeSession = session.subscribe(() => {
    if (disposed) return;
    if (session.getScreen() !== 'workshop') {
      catalogueOpen = false;
    }
    update();
  });

  droneView.onFlightDemoStateChange((state) => {
    if (disposed) return;
    if (flightDemoActive === state.active) return;
    flightDemoActive = state.active;
    updatePresentation();
    demoPanel?.update();
    if (!state.active) {
      // Let the demonstration controller finish restoring the frame/camera first.
      window.setTimeout(() => {
        if (disposed || isDemoActive()) return;
        if (session.getScreen() === 'workshop' && ghost?.isEnabled()) ghost.refresh();
      }, 0);
    }
  });

  droneView.onVegaFieldDemoStateChange?.((state) => {
    if (disposed) return;
    const nextActive = state.active;
    if (nextActive === vegaFieldDemoActive) return;
    vegaFieldDemoActive = nextActive;
    updatePresentation();
    demoPanel?.update();
    if (!nextActive) {
      window.setTimeout(() => {
        if (disposed || isDemoActive()) return;
        if (session.getScreen() === 'workshop' && ghost?.isEnabled()) ghost.refresh();
      }, 0);
    }
  });

  droneView.onVegaMultispectralDemoStateChange?.((state) => {
    if (disposed) return;
    const nextActive = state.active;
    if (nextActive === vegaMultispectralDemoActive) return;
    vegaMultispectralDemoActive = nextActive;
    updatePresentation();
    demoPanel?.update();
    if (!nextActive) {
      window.setTimeout(() => {
        if (disposed || isDemoActive()) return;
        if (session.getScreen() === 'workshop' && ghost?.isEnabled()) ghost.refresh();
      }, 0);
    }
  });

  const removeUpdateListener = droneView.addUpdateListener((delta) => {
    if (disposed) return;
    ghost?.update(delta);
    const internalsOpen = Boolean(droneView.internalsOpen);
    const internalsAvailable = Boolean(droneView.internalsAvailable);
    const coverOpen = Boolean(droneView.coverOpen ?? internalsOpen);
    const rgbPreviewOpen = Boolean(droneView.rgbPreviewOpen);
    const rgbPreviewAvailable = Boolean(droneView.rgbPreviewAvailable);
    const cameraTiltAvailable = Boolean(droneView.rgbCameraTiltAvailable);
    const cameraTilt = Math.round(Number(droneView.rgbCameraTilt ?? 0));
    const cameraTiltSweep = Boolean(droneView.rgbCameraTiltSweep);
    if (internalsOpen !== lastInternalsOpen || internalsAvailable !== lastInternalsAvailable
      || coverOpen !== lastCoverOpen || rgbPreviewOpen !== lastRgbPreviewOpen
      || rgbPreviewAvailable !== lastRgbPreviewAvailable
      || cameraTiltAvailable !== lastCameraTiltAvailable
      || cameraTilt !== lastCameraTilt
      || cameraTiltSweep !== lastCameraTiltSweep) {
      update();
    }
    demoRefreshAccumulator += delta;
    if (demoRefreshAccumulator >= 0.12) {
      demoRefreshAccumulator = 0;
      if (session.getScreen() === 'workshop') demoPanel?.update();
    }
  });

  update();

  return {
    session,
    update,
    dispose() {
      disposed = true;
      window.clearTimeout(ghostRefreshTimer);
      unsubscribeStore();
      unsubscribeSession();
      removeUpdateListener();
      fieldDemoUI?.destroy();
      multispectralDemoUI?.destroy();
      demoPanel?.destroy();
      ghost?.dispose();
      workshopEnvironment.dispose();
      workshopUI?.destroy();
      missionSelection?.dispose();
    },
  };
}
