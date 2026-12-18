import type { DroneConfiguration } from '../configurator/types';
import {
  renderContextualCatalogue,
  type CatalogueCategory,
} from './contextualCatalogue';
import { VEGA_FRONT_CAMERA_TILT } from '../three/vegaInternalModels';
import { createPayloadControl, type PayloadControl } from './payloadControl';
import { renderMassBreakdownContent } from './massBreakdownView';
import { WORKSHOP_INFO_CARD_MARKUP } from './workshopInfoMarkup';
import { buildWorkshopInfoView } from './workshopInfoView';

export interface WorkshopUIState {
  configuration: Readonly<DroneConfiguration>;
  missionSelected: boolean;
  categories: readonly CatalogueCategory[];
  selectedCategoryId?: string;
  catalogueOpen: boolean;
  internalsAvailable?: boolean;
  internalsOpen?: boolean;
  coverOpen?: boolean;
  rgbPreviewAvailable?: boolean;
  rgbPreviewOpen?: boolean;
  cameraTiltAvailable?: boolean;
  cameraTiltDegrees?: number;
  cameraTiltSweep?: boolean;
}

export interface WorkshopUIHandlers {
  onBackToMission(): void;
  onOpenCatalogue(): void;
  onCloseCatalogue(): void;
  onSelectCategory(categoryId: string): void;
  onHoverCategory(categoryId?: string): void;
  onBackToCatalogue(): void;
  onInstall(categoryId: string, optionId: string): void;
  onRemove(categoryId: string): void;
  onPayloadChange(payloadKg: number): void;
  onCameraAction(action: 'reset' | 'zoom-in' | 'zoom-out' | 'top'): void;
  onToggleInternals?(): void;
  onToggleCover?(): void;
  onToggleRgbPreview?(): void;
  onCameraTiltChange?(degrees: number): void;
  onToggleCameraTiltSweep?(): void;
}

export interface WorkshopUI {
  show(): void;
  hide(): void;
  update(state: WorkshopUIState): void;
  showNotice(message: string, tone?: 'info' | 'warning' | 'error'): void;
  clearNotice(): void;
  destroy(): void;
}

export function createWorkshopUI(
  container: HTMLElement,
  handlers: WorkshopUIHandlers,
): WorkshopUI {
  const root = document.createElement('div');
  root.id = 'workshop-ui';
  root.className = 'workshop-ui';
  root.hidden = true;
  container.append(root);

  root.innerHTML = `
    ${WORKSHOP_INFO_CARD_MARKUP}

    <div class="workshop-camera-controls" role="group" aria-label="Camera controls">
      <button type="button" data-camera="zoom-in" title="Zoom in" aria-label="Zoom in">+</button>
      <button type="button" data-camera="zoom-out" title="Zoom out" aria-label="Zoom out">−</button>
      <button type="button" data-camera="top" title="Top view">Top</button>
      <button type="button" data-camera="reset" title="Reset view">Reset view</button>
      <button type="button" id="workshop-rgb-preview-toggle" data-workshop="rgb-preview" title="Open the virtual front RGB camera preview" aria-pressed="false" hidden>RGB Preview</button>
      <label id="workshop-camera-tilt-control" class="workshop-camera-tilt" title="Tilt the integrated VEGA front RGB camera" hidden>
        <span>Tilt</span>
        <input id="workshop-camera-tilt" data-workshop="camera-tilt" type="range" min="${VEGA_FRONT_CAMERA_TILT.minDegrees}" max="${VEGA_FRONT_CAMERA_TILT.maxDegrees}" step="1" value="${VEGA_FRONT_CAMERA_TILT.defaultDegrees}" aria-label="Front RGB camera tilt in degrees" />
        <output id="workshop-camera-tilt-value" for="workshop-camera-tilt">${VEGA_FRONT_CAMERA_TILT.defaultDegrees}°</output>
      </label>
      <button type="button" id="workshop-rgb-sweep-toggle" data-workshop="rgb-sweep" title="Animate the front RGB camera through its tilt range" aria-pressed="false" hidden>Auto Tilt</button>
      <button type="button" id="workshop-cover-toggle" data-workshop="cover" title="Raise the removable white cover" aria-pressed="false" hidden>Raise Cover</button>
      <button type="button" id="workshop-internals-toggle" data-workshop="internals" title="Show internals" aria-pressed="false" hidden>Show Internals</button>
    </div>

    <div class="workshop-right-rail">
      <div id="workshop-demo-panel-host" class="workshop-demo-host"></div>
      <aside id="workshop-catalogue-panel" class="workshop-catalogue-panel" aria-label="Contextual component catalogue" hidden></aside>
    </div>

    <button type="button" class="workshop-mode-fab" data-workshop="catalogue">Catalogue</button>
    <div id="workshop-notice" class="workshop-notice" role="status" aria-live="polite" hidden></div>
    <p class="workshop-hint">Click a ghost marker or component to configure it · Drag to orbit · Scroll to zoom</p>
  `;

  const missionTitle = root.querySelector<HTMLElement>('#workshop-mission-title')!;
  const missionName = root.querySelector<HTMLElement>('#workshop-mission-name')!;
  const frameName = root.querySelector<HTMLElement>('#workshop-frame-name')!;
  const propulsionLabel = root.querySelector<HTMLElement>('#workshop-propulsion-label')!;
  const progressLabel = root.querySelector<HTMLElement>('#workshop-progress-label')!;
  const progressFill = root.querySelector<HTMLElement>('#workshop-progress-fill')!;
  const progressTrack = root.querySelector<HTMLElement>('.workshop-progress-track')!;
  const mass = root.querySelector<HTMLElement>('#workshop-mass')!;
  const mtow = root.querySelector<HTMLElement>('#workshop-mtow')!;
  const flightTime = root.querySelector<HTMLElement>('#workshop-flight-time')!;
  const thrustToWeight = root.querySelector<HTMLElement>('#workshop-thrust-to-weight')!;
  const performanceProvenanceRow = root.querySelector<HTMLElement>('#workshop-performance-provenance-row')!;
  const performanceProvenanceStatus = root.querySelector<HTMLElement>('#workshop-performance-provenance')!;
  const performanceDetailElements = new Map<string, HTMLElement>([
    ['average-current', root.querySelector<HTMLElement>('#workshop-performance-average-current')!],
    ['maximum-current', root.querySelector<HTMLElement>('#workshop-performance-maximum-current')!],
    ['average-power', root.querySelector<HTMLElement>('#workshop-performance-average-power')!],
    ['total-thrust', root.querySelector<HTMLElement>('#workshop-performance-total-thrust')!],
    ['battery-energy', root.querySelector<HTMLElement>('#workshop-performance-battery-energy')!],
    ['usable-battery-energy', root.querySelector<HTMLElement>('#workshop-performance-usable-battery-energy')!],
    ['required-voltage', root.querySelector<HTMLElement>('#workshop-performance-required-voltage')!],
  ]);
  const payloadHost = root.querySelector<HTMLElement>('#workshop-payload-control')!;
  const massBreakdownHost = root.querySelector<HTMLElement>('#workshop-mass-breakdown-content')!;
  const statusBlock = root.querySelector<HTMLElement>('#workshop-status-block')!;
  const statusBadge = root.querySelector<HTMLElement>('#workshop-status-badge')!;
  const statusLine = root.querySelector<HTMLElement>('#workshop-status-line')!;
  const validationCount = root.querySelector<HTMLElement>('#workshop-validation-count')!;
  const validationMessages = root.querySelector<HTMLUListElement>('#workshop-validation-messages')!;
  const catalogueButton = root.querySelector<HTMLButtonElement>('[data-workshop="catalogue"]')!;
  const rgbPreviewButton = root.querySelector<HTMLButtonElement>('#workshop-rgb-preview-toggle')!;
  const cameraTiltControl = root.querySelector<HTMLElement>('#workshop-camera-tilt-control')!;
  const cameraTiltInput = root.querySelector<HTMLInputElement>('#workshop-camera-tilt')!;
  const cameraTiltOutput = root.querySelector<HTMLOutputElement>('#workshop-camera-tilt-value')!;
  const cameraTiltSweepButton = root.querySelector<HTMLButtonElement>('#workshop-rgb-sweep-toggle')!;
  const coverButton = root.querySelector<HTMLButtonElement>('#workshop-cover-toggle')!;
  const internalsButton = root.querySelector<HTMLButtonElement>('#workshop-internals-toggle')!;
  const cataloguePanel = root.querySelector<HTMLElement>('#workshop-catalogue-panel')!;
  const notice = root.querySelector<HTMLElement>('#workshop-notice')!;

  const back = root.querySelector<HTMLButtonElement>('[data-workshop="back"]')!;
  back.addEventListener('click', handlers.onBackToMission);
  root.querySelectorAll<HTMLButtonElement>('[data-workshop="catalogue"]').forEach((button) => {
    button.addEventListener('click', () => handlers.onOpenCatalogue());
  });
  rgbPreviewButton.addEventListener('click', () => handlers.onToggleRgbPreview?.());
  cameraTiltInput.addEventListener('input', () => {
    if (Number.isFinite(cameraTiltInput.valueAsNumber)) {
      handlers.onCameraTiltChange?.(cameraTiltInput.valueAsNumber);
    }
  });
  cameraTiltSweepButton.addEventListener('click', () => handlers.onToggleCameraTiltSweep?.());
  coverButton.addEventListener('click', () => handlers.onToggleCover?.());
  internalsButton.addEventListener('click', () => handlers.onToggleInternals?.());
  const cameraButtons = [...root.querySelectorAll<HTMLButtonElement>('[data-camera]')];
  for (const button of cameraButtons) {
    button.addEventListener('click', () => {
      handlers.onCameraAction(button.dataset.camera as 'reset' | 'zoom-in' | 'zoom-out' | 'top');
    });
  }
  const payloadControl: PayloadControl = createPayloadControl(payloadHost, {
    onPayloadChange: (payloadKg) => handlers.onPayloadChange(payloadKg),
  });

  let noticeTimer: number | undefined;
  let lastState: WorkshopUIState | undefined;

  const update = (state: WorkshopUIState): void => {
    lastState = state;
    const { configuration, missionSelected } = state;
    const view = buildWorkshopInfoView(configuration, missionSelected);
    root.dataset.propulsionArchitecture = view.propulsionArchitecture;
    missionTitle.textContent = view.missionTitle;
    missionName.textContent = view.missionName;
    frameName.textContent = view.frameName;
    propulsionLabel.textContent = view.propulsionLabel;
    progressLabel.textContent = `${view.selectedCount} / ${view.totalComponents}`;
    progressFill.style.width = `${view.progressPercent}%`;
    progressTrack.setAttribute('aria-valuenow', String(view.selectedCount));

    const applyInfoValue = (
      element: HTMLElement,
      value: { readonly text: string; readonly title: string; readonly estimated: boolean },
    ): void => {
      element.textContent = value.text;
      if (value.title) element.title = value.title;
      else element.removeAttribute('title');
      if (value.estimated) element.dataset.estimated = 'true';
      else delete element.dataset.estimated;
    };
    applyInfoValue(mass, view.totalMass);
    applyInfoValue(mtow, view.massMtow);
    applyInfoValue(flightTime, view.flightTime);
    applyInfoValue(thrustToWeight, view.thrustToWeight);

    renderMassBreakdownContent(massBreakdownHost, configuration);
    performanceProvenanceRow.hidden = !view.performanceAvailable;
    performanceProvenanceRow.style.display = view.performanceAvailable ? '' : 'none';
    for (const row of view.performanceDetails) {
      if (row.id === 'provenance') {
        if (view.performanceAvailable) {
          performanceProvenanceStatus.textContent = row.text;
          performanceProvenanceStatus.title = row.title;
          performanceProvenanceStatus.dataset.provenance = row.provenanceStatus ?? 'unavailable';
          delete performanceProvenanceStatus.dataset.estimated;
        }
        continue;
      }
      const element = performanceDetailElements.get(row.id);
      if (!element) continue;
      element.textContent = row.text;
      if (row.title) element.title = row.title;
      else element.removeAttribute('title');
      if (row.estimated) element.dataset.estimated = 'true';
      else delete element.dataset.estimated;
    }

    statusBlock.dataset.state = view.status.state;
    statusBadge.dataset.state = view.status.state;
    statusBadge.textContent = view.status.label;
    statusLine.textContent = view.status.text;
    if (view.status.title) statusLine.title = view.status.title;
    else statusLine.removeAttribute('title');
    validationCount.hidden = view.validationCount === 0;
    validationCount.textContent = String(view.validationCount);
    validationMessages.replaceChildren();
    for (const item of view.validationItems) {
      const listItem = document.createElement('li');
      listItem.className = `workshop-validation-item is-${item.level}`;
      listItem.dataset.level = item.level;
      listItem.textContent = item.text;
      validationMessages.append(listItem);
    }
    if (view.validationItems.length === 0) {
      const listItem = document.createElement('li');
      listItem.className = 'workshop-validation-item is-valid';
      listItem.dataset.level = 'valid';
      listItem.textContent = 'No validation issues.';
      validationMessages.append(listItem);
    }

    payloadControl.update(configuration);

    catalogueButton.setAttribute('aria-expanded', String(state.catalogueOpen));
    root.querySelectorAll<HTMLButtonElement>('[data-workshop="catalogue"]').forEach((button) => {
      button.setAttribute('aria-expanded', String(state.catalogueOpen));
    });
    const rgbPreviewAvailable = state.rgbPreviewAvailable === true;
    const rgbPreviewOpen = state.rgbPreviewOpen === true;
    rgbPreviewButton.hidden = !rgbPreviewAvailable;
    rgbPreviewButton.textContent = rgbPreviewOpen ? 'Close Preview' : 'RGB Preview';
    rgbPreviewButton.title = rgbPreviewOpen
      ? 'Close the virtual front RGB camera preview'
      : 'Open the virtual front RGB camera preview';
    rgbPreviewButton.setAttribute('aria-pressed', String(rgbPreviewOpen));
    const cameraTiltAvailable = state.cameraTiltAvailable === true;
    const cameraTiltDegrees = Math.round(state.cameraTiltDegrees ?? VEGA_FRONT_CAMERA_TILT.defaultDegrees);
    cameraTiltControl.hidden = !cameraTiltAvailable;
    cameraTiltInput.disabled = !cameraTiltAvailable;
    if (document.activeElement !== cameraTiltInput) {
      cameraTiltInput.value = String(cameraTiltDegrees);
    }
    cameraTiltOutput.textContent = `${cameraTiltDegrees}°`;
    const cameraTiltSweep = state.cameraTiltSweep === true;
    cameraTiltSweepButton.hidden = !cameraTiltAvailable;
    cameraTiltSweepButton.textContent = cameraTiltSweep ? 'Stop Tilt' : 'Auto Tilt';
    cameraTiltSweepButton.title = cameraTiltSweep
      ? 'Stop the front RGB camera tilt sweep'
      : 'Animate the front RGB camera through its tilt range';
    cameraTiltSweepButton.setAttribute('aria-pressed', String(cameraTiltSweep));
    const internalsAvailable = state.internalsAvailable === true;
    const coverOpen = state.coverOpen === true || state.internalsOpen === true;
    coverButton.hidden = !internalsAvailable;
    coverButton.textContent = coverOpen ? 'Lower Cover' : 'Raise Cover';
    coverButton.title = coverOpen
      ? 'Lower the removable white shell cover'
      : 'Raise the removable white shell cover to inspect internal electronics';
    coverButton.setAttribute('aria-pressed', String(coverOpen));
    internalsButton.hidden = !internalsAvailable;
    internalsButton.textContent = state.internalsOpen ? 'Close Cover' : 'Show Internals';
    internalsButton.title = state.internalsOpen
      ? 'Close the removable white cover'
      : 'Open the removable white cover and inspect internal electronics';
    internalsButton.setAttribute('aria-pressed', String(state.internalsOpen === true));
    cataloguePanel.hidden = !state.catalogueOpen;
    if (state.catalogueOpen) {
      renderContextualCatalogue(
        cataloguePanel,
        state.categories,
        state.selectedCategoryId,
        {
          onSelectCategory: handlers.onSelectCategory,
          onHoverCategory: handlers.onHoverCategory,
          onBackToCatalogue: handlers.onBackToCatalogue,
          onInstall: handlers.onInstall,
          onRemove: handlers.onRemove,
          onClose: handlers.onCloseCatalogue,
        },
      );
    }
  };

  const showNotice = (
    message: string,
    tone: 'info' | 'warning' | 'error' = 'info',
  ): void => {
    window.clearTimeout(noticeTimer);
    notice.hidden = false;
    notice.textContent = message;
    notice.dataset.tone = tone;
    noticeTimer = window.setTimeout(() => {
      notice.hidden = true;
    }, 4200);
  };

  const clearNotice = (): void => {
    window.clearTimeout(noticeTimer);
    notice.hidden = true;
    notice.textContent = '';
  };

  return {
    show() {
      if (!root.hidden) return;
      root.hidden = false;
      if (lastState) update(lastState);
    },
    hide() { root.hidden = true; },
    update,
    showNotice,
    clearNotice,
    destroy() {
      window.clearTimeout(noticeTimer);
      payloadControl.destroy();
      root.remove();
    },
  };
}
