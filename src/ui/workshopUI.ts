import { getDisplayResults } from '../configurator/configurationStatus';
import type { DroneConfiguration } from '../configurator/types';
import {
  resolveFrameLayoutProfileForConfiguration,
  resolveFrameSpecificationForConfiguration,
} from '../configurator/frameLayoutProfiles';
import { getMissionProfile } from '../configurator/missionProfiles';
import {
  getPropulsionArchitecture,
  getPropulsionConfigurationLabel,
  isCoaxialConcept,
} from '../configurator/propulsionArchitecture';
import {
  renderContextualCatalogue,
  type CatalogueCategory,
} from './contextualCatalogue';
import { VEGA_FRONT_CAMERA_TILT } from '../three/vegaInternalModels';
import { createPayloadControl, type PayloadControl } from './payloadControl';
import { renderMassBreakdownContent } from './massBreakdownView';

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

const COMPONENT_KEYS = ['frame', 'rotorCount', 'motor', 'propeller', 'esc', 'battery'] as const;

function presentKey(configuration: Readonly<DroneConfiguration>, key: string): boolean {
  switch (key) {
    case 'frame': return Boolean(configuration.frame);
    case 'rotorCount': return resolveFrameLayoutProfileForConfiguration(configuration) !== undefined;
    case 'motor': return Boolean(configuration.motor);
    case 'propeller': return Boolean(configuration.propeller);
    case 'esc': return Boolean(configuration.esc);
    case 'battery': return Boolean(configuration.battery);
    default: return false;
  }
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
    <section class="workshop-info-card" aria-label="Build information">
      <div class="workshop-info-topline">
        <span class="eyebrow">Assembly workshop</span>
        <button type="button" class="workshop-link-button" data-workshop="back">← Missions</button>
      </div>
      <h2 id="workshop-mission-title">Choose a mission</h2>
      <dl class="workshop-info-list">
        <div><dt>Mission</dt><dd id="workshop-mission-name">—</dd></div>
        <div><dt>Frame</dt><dd id="workshop-frame-name">No frame installed</dd></div>
        <div><dt>Propulsion</dt><dd id="workshop-propulsion-label">Standard single-motor</dd></div>
        <div><dt>Build progress</dt><dd id="workshop-progress-label">0 / 6</dd></div>
        <div><dt>Total mass</dt><dd id="workshop-mass">--</dd></div>
        <div id="workshop-mtow-row" hidden><dt>Mass / MTOW</dt><dd id="workshop-mtow"></dd></div>
        <div><dt>Flight time</dt><dd id="workshop-flight-time">--</dd></div>
        <div id="workshop-performance-provenance-row" hidden><dt>Performance basis</dt><dd id="workshop-performance-provenance">--</dd></div>
      </dl>
      <details id="workshop-mass-breakdown" class="workshop-mass-breakdown">
        <summary>Mass breakdown</summary>
        <div id="workshop-mass-breakdown-content" class="workshop-mass-breakdown-content"></div>
      </details>
      <div class="workshop-progress-track" role="progressbar" aria-label="Build progress" aria-valuemin="0" aria-valuemax="6" aria-valuenow="0">
        <span id="workshop-progress-fill"></span>
      </div>
      <div id="workshop-payload-control" class="workshop-payload-control"></div>
      <p id="workshop-status-line" class="workshop-status-line">Select the frame ghost or open the catalogue to begin.</p>
      <div class="workshop-info-actions">
        <button type="button" class="workshop-action-button" data-workshop="catalogue" aria-expanded="false">Component catalogue</button>
      </div>
    </section>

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

  const infoCard = root.querySelector<HTMLElement>('.workshop-info-card')!;
  infoCard.style.maxHeight = 'calc(100% - 32px)';
  infoCard.style.overflowY = 'auto';
  const missionTitle = root.querySelector<HTMLElement>('#workshop-mission-title')!;
  const missionName = root.querySelector<HTMLElement>('#workshop-mission-name')!;
  const frameName = root.querySelector<HTMLElement>('#workshop-frame-name')!;
  const propulsionLabel = root.querySelector<HTMLElement>('#workshop-propulsion-label')!;
  const progressLabel = root.querySelector<HTMLElement>('#workshop-progress-label')!;
  const progressFill = root.querySelector<HTMLElement>('#workshop-progress-fill')!;
  const progressTrack = root.querySelector<HTMLElement>('.workshop-progress-track')!;
  const mass = root.querySelector<HTMLElement>('#workshop-mass')!;
  const mtowRow = root.querySelector<HTMLElement>('#workshop-mtow-row')!;
  const mtow = root.querySelector<HTMLElement>('#workshop-mtow')!;
  const flightTime = root.querySelector<HTMLElement>('#workshop-flight-time')!;
  const performanceProvenanceRow = root.querySelector<HTMLElement>('#workshop-performance-provenance-row')!;
  const performanceProvenanceStatus = root.querySelector<HTMLElement>('#workshop-performance-provenance')!;
  const payloadHost = root.querySelector<HTMLElement>('#workshop-payload-control')!;
  const massBreakdownHost = root.querySelector<HTMLElement>('#workshop-mass-breakdown-content')!;
  const statusLine = root.querySelector<HTMLElement>('#workshop-status-line')!;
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
    const profile = getMissionProfile(configuration.mission);
    missionTitle.textContent = missionSelected ? profile.name : 'Choose a mission';
    missionName.textContent = missionSelected ? profile.name : '—';
    frameName.textContent = configuration.frame?.name ?? 'No frame installed';
    const architecture = getPropulsionArchitecture(configuration);
    const coaxial = isCoaxialConcept(configuration);
    root.dataset.propulsionArchitecture = architecture;
    propulsionLabel.textContent = coaxial
      ? `${getPropulsionConfigurationLabel(configuration)} · non-operational concept`
      : getPropulsionConfigurationLabel(configuration);
    const selectedCount = COMPONENT_KEYS.filter((key) => presentKey(configuration, key)).length;
    progressLabel.textContent = `${selectedCount} / ${COMPONENT_KEYS.length}`;
    progressFill.style.width = `${selectedCount / COMPONENT_KEYS.length * 100}%`;
    progressTrack.setAttribute('aria-valuenow', String(selectedCount));

    const { status, summary, massAccounting, performanceProvenance } = getDisplayResults(configuration);
    mass.textContent = configuration.frame && summary.totalMassKg !== undefined
      ? `${summary.totalMassKg.toFixed(2)} kg${massAccounting.complete ? '' : ' (incomplete)'}`
      : '--';
    mass.title = massAccounting.complete
      ? (massAccounting.estimated.length > 0
        ? `Includes simulated estimates: ${massAccounting.estimated.join(', ')}`
        : '')
      : `Mass accounting incomplete - missing: ${massAccounting.missing.join(', ')}`;
    renderMassBreakdownContent(massBreakdownHost, configuration);
    const performanceAvailable = Boolean(configuration.motor || configuration.propeller);
    performanceProvenanceRow.style.display = performanceAvailable ? 'flex' : 'none';
    performanceProvenanceRow.hidden = !performanceAvailable;
    if (performanceAvailable) {
      performanceProvenanceStatus.textContent = performanceProvenance.estimated
        ? 'Catalogue rating (estimated)'
        : performanceProvenance.performanceDataAvailable && performanceProvenance.manufacturerVerified
          ? 'Documented'
          : 'Unavailable';
      performanceProvenanceStatus.title = performanceProvenance.note;
      performanceProvenanceStatus.dataset.provenance = performanceProvenance.estimated
        ? 'estimated'
        : performanceProvenance.unavailable ? 'unavailable' : 'documented';
    }
    flightTime.textContent = summary.estimatedFlightTimeMinutes !== undefined
      ? `${performanceProvenance.estimated ? '~' : ''}${summary.estimatedFlightTimeMinutes.toFixed(1)} min`
      : '--';
    flightTime.title = summary.estimatedFlightTimeMinutes !== undefined && performanceProvenance.estimated
      ? performanceProvenance.note
      : '';
    const limit = resolveFrameSpecificationForConfiguration(configuration)?.maxTakeoffWeightKg;
    mtowRow.style.display = configuration.frame && !status.missing.length ? 'flex' : 'none';
    mtowRow.hidden = mtowRow.style.display === 'none';
    const ratio = summary.totalMassKg !== undefined && limit && limit > 0
      ? (100 * summary.totalMassKg / limit).toFixed(1) + '%' : undefined;
    mtow.textContent = limit === undefined ? '' : ratio === undefined
      ? `Unknown / ${limit} kg`
      : `${massAccounting.complete ? '' : 'Subtotal '}${ratio} of ${limit} kg`;
    const messages = status.messages
      .filter(item => item.code !== 'frame-payload-exceeded' && item.code !== 'tank-capacity-exceeded')
      .sort((a, b) => Number(b.level === 'error') - Number(a.level === 'error'));
    statusLine.replaceChildren();
    if (status.state === 'valid') {
      statusLine.textContent = 'Configuration complete and valid.';
    } else if (status.state === 'incomplete' && !configuration.frame) {
      statusLine.textContent = 'Select the frame ghost or open the catalogue to install a frame.';
    } else {
      for (const item of messages) {
        const row = document.createElement('span');
        row.style.display = 'block';
        row.style.marginBottom = '4px';
        row.style.color = item.level === 'error' ? '#ffa6a1' : '#f1d594';
        row.textContent = item.message;
        statusLine.append(row);
      }
    }
    statusLine.hidden = !statusLine.textContent;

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
