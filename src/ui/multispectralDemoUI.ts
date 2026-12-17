import type { MultispectralDemoState } from '../three/demos/multispectralDemoController';
import type { MultispectralCameraMode } from '../three/demos/multispectralDemoData';
import {
  VEGETATION_CONDITIONS,
  VEGETATION_PROBLEM_REGIONS,
} from '../three/demos/vegetationConditionMap';
import {
  VEGA_FIELD_MINIMAP_HEIGHT,
  VEGA_FIELD_MINIMAP_WIDTH,
  createVegaFieldMinimapProject,
  drawVegaFieldMinimapBackground,
  drawVegaFieldMinimapDrone,
  drawVegaFieldMinimapField,
  drawVegaFieldMinimapProblemMarkers,
  drawVegaFieldMinimapRoute,
  drawVegaFieldMinimapScan,
} from './vegaFieldMinimap';

export interface MultispectralDemoUIScene {
  readonly vegaMultispectralDemoState?: MultispectralDemoState;
  onVegaMultispectralDemoStateChange?(
    listener: (state: MultispectralDemoState) => void,
  ): (() => void) | void;
  pauseVegaMultispectralDemo?(): void;
  resumeVegaMultispectralDemo?(): void;
  restartVegaMultispectralDemo?(): void;
  cancelVegaMultispectralDemo?(): void;
  toggleVegaMultispectralPreviewExpanded?(): boolean;
  setVegaMultispectralCameraMode?(mode: MultispectralCameraMode): void;
  projectVegaFieldPoint?(x: number, z: number): { x: number; y: number; visible: boolean };
}

export interface MultispectralDemoUI {
  update(state: MultispectralDemoState): void;
  destroy(): void;
}

const MINIMAP_WIDTH = VEGA_FIELD_MINIMAP_WIDTH;
const MINIMAP_HEIGHT = VEGA_FIELD_MINIMAP_HEIGHT;

export function createMultispectralDemoUI(
  container: HTMLElement,
  scene: MultispectralDemoUIScene,
): MultispectralDemoUI {
  const root = document.createElement('div');
  root.id = 'vega-multispectral-demo-ui';
  root.className = 'vega-field-demo-ui multispectral-demo-ui';
  root.hidden = true;
  root.innerHTML = `
    <section class="vfd-stage-panel ms-stage-panel" aria-live="polite">
      <div class="vfd-eyebrow-row">
        <span class="vfd-eyebrow">VEGA MULTISPECTRAL VEGETATION DEMO</span>
        <span class="vfd-sim-badge">EDUCATIONAL SIMULATION</span>
      </div>
      <h2 id="ms-stage-title">Stage 1 / 6 — Takeoff</h2>
      <p id="ms-stage-description"></p>
      <p class="ms-status-line"><i aria-hidden="true"></i><span id="ms-stage-status"></span></p>
      <div class="vfd-progress-block">
        <div class="vfd-progress-label">
          <span>Simulated scan progress</span>
          <strong id="ms-scan-value">0%</strong>
        </div>
        <div class="vfd-progress-track ms-progress-track" role="progressbar" aria-label="Simulated scan progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
          <span id="ms-scan-fill"></span>
        </div>
      </div>
      <div class="ms-legend" aria-label="Simulated vegetation condition legend" hidden>
        ${VEGETATION_CONDITIONS.map((category) => `
          <span class="ms-legend-item">
            <i class="ms-legend-swatch" style="background:${category.colorHex}"></i>
            <span>${category.label}</span>
          </span>`).join('')}
      </div>
      <p class="vfd-disclaimer">Predefined vegetation condition map and scripted motion only. Simulated multispectral visualization — no real NDVI, sensor processing, navigation or hardware control.</p>
    </section>

    <aside class="vfd-minimap-panel ms-minimap-panel" aria-label="Simulated agricultural minimap">
      <header>
        <span>Agricultural minimap</span>
        <small>SIMULATED</small>
      </header>
      <canvas id="ms-minimap" width="${MINIMAP_WIDTH}" height="${MINIMAP_HEIGHT}"></canvas>
      <footer>
        <span id="ms-minimap-stage">Stage 1 — Takeoff</span>
        <span id="ms-minimap-scan">Scan 0%</span>
      </footer>
    </aside>

    <div class="ms-mode-switch" role="group" aria-label="Camera visualization mode">
      <button type="button" data-ms-mode="rgb" aria-pressed="true">RGB</button>
      <button type="button" data-ms-mode="multispectral" aria-pressed="false">Multispectral</button>
    </div>

    <div class="vfd-controls ms-controls" role="group" aria-label="Multispectral demo controls">
      <button type="button" id="ms-pause">Pause</button>
      <button type="button" id="ms-restart">Restart</button>
      <button type="button" id="ms-expand-preview">Expand Preview</button>
      <button type="button" id="ms-exit" class="is-danger">Exit Demo</button>
    </div>

    <div class="ms-problem-markers" aria-hidden="true">
      ${VEGETATION_PROBLEM_REGIONS.map((region) => `
        <span class="ms-problem-marker" data-problem="${region.id}" style="--marker-color:${region.colorHex}" hidden>
          <i></i><span>${region.label}</span>
        </span>`).join('')}
    </div>

    <section class="ms-report" hidden aria-label="Simulated vegetation analysis report">
      <header class="ms-report-header">
        <span class="ms-report-eyebrow">SIMULATED ANALYSIS</span>
        <h3>VEGETATION ANALYSIS</h3>
        <p>Simulated results</p>
      </header>
      <ul class="ms-report-rows">
        ${VEGETATION_CONDITIONS.map((category) => `
          <li data-report-condition="${category.id}">
            <span class="ms-report-swatch" style="background:${category.colorHex}"></span>
            <span class="ms-report-label">${category.label}</span>
            <strong data-report-value="${category.id}">0%</strong>
          </li>`).join('')}
      </ul>
      <dl class="ms-report-meta">
        <div><dt>Scan coverage</dt><dd id="ms-report-scan">0%</dd></div>
        <div><dt>Predefined problem regions</dt><dd id="ms-report-regions">0</dd></div>
        <div><dt>Overall simulated vegetation condition</dt><dd id="ms-report-overall">—</dd></div>
      </dl>
      <p class="ms-report-disclaimer">Simulated educational visualization only. Results are not real agricultural measurements or NDVI.</p>
      <div class="ms-report-actions">
        <button type="button" id="ms-report-replay">Replay Demo</button>
        <button type="button" id="ms-report-compare">RGB / Multispectral comparison</button>
        <button type="button" id="ms-report-return" class="is-primary">Return to Configurator</button>
      </div>
    </section>

    <div class="vfd-transition-fade" aria-hidden="true"></div>
  `;
  container.appendChild(root);

  const stageTitle = root.querySelector<HTMLElement>('#ms-stage-title')!;
  const stageDescription = root.querySelector<HTMLElement>('#ms-stage-description')!;
  const stageStatus = root.querySelector<HTMLElement>('#ms-stage-status')!;
  const scanValue = root.querySelector<HTMLElement>('#ms-scan-value')!;
  const scanFill = root.querySelector<HTMLElement>('#ms-scan-fill')!;
  const scanTrack = root.querySelector<HTMLElement>('.ms-progress-track')!;
  const legend = root.querySelector<HTMLElement>('.ms-legend')!;
  const minimapCanvas = root.querySelector<HTMLCanvasElement>('#ms-minimap')!;
  const minimapStage = root.querySelector<HTMLElement>('#ms-minimap-stage')!;
  const minimapScan = root.querySelector<HTMLElement>('#ms-minimap-scan')!;
  const modeButtons = [...root.querySelectorAll<HTMLButtonElement>('[data-ms-mode]')];
  const pauseButton = root.querySelector<HTMLButtonElement>('#ms-pause')!;
  const restartButton = root.querySelector<HTMLButtonElement>('#ms-restart')!;
  const expandButton = root.querySelector<HTMLButtonElement>('#ms-expand-preview')!;
  const exitButton = root.querySelector<HTMLButtonElement>('#ms-exit')!;
  const problemMarkers = [...root.querySelectorAll<HTMLElement>('.ms-problem-marker')];
  const report = root.querySelector<HTMLElement>('.ms-report')!;
  const reportScan = root.querySelector<HTMLElement>('#ms-report-scan')!;
  const reportRegions = root.querySelector<HTMLElement>('#ms-report-regions')!;
  const reportOverall = root.querySelector<HTMLElement>('#ms-report-overall')!;
  const replayButton = root.querySelector<HTMLButtonElement>('#ms-report-replay')!;
  const compareButton = root.querySelector<HTMLButtonElement>('#ms-report-compare')!;
  const returnButton = root.querySelector<HTMLButtonElement>('#ms-report-return')!;
  const transitionFade = root.querySelector<HTMLElement>('.vfd-transition-fade')!;

  let disposed = false;
  let lastState: MultispectralDemoState | undefined;
  let lastDrawSignature = '';

  const drawMinimap = (state: MultispectralDemoState): void => {
    const signature = [
      state.stageIndex,
      state.boundaryReveal.toFixed(3),
      state.routeReveal.toFixed(3),
      state.scanProgress.toFixed(4),
      state.modeMix.toFixed(3),
      state.problemReveal.toFixed(3),
      state.droneFieldPosition.map((value) => value.toFixed(2)).join(','),
      state.droneHeading.toFixed(2),
      state.completed ? '1' : '0',
    ].join('|');
    if (signature === lastDrawSignature) return;
    lastDrawSignature = signature;
    const ctx = minimapCanvas.getContext('2d');
    if (!ctx) return;
    const width = minimapCanvas.width;
    const height = minimapCanvas.height;
    const project = createVegaFieldMinimapProject(width, height, 28);
    drawVegaFieldMinimapBackground(ctx, width, height, project);
    drawVegaFieldMinimapField(ctx, project, state.boundaryReveal);
    drawVegaFieldMinimapRoute(ctx, project, state.routeReveal);
    drawVegaFieldMinimapScan(ctx, project, state.scanProgress, state.modeMix);
    drawVegaFieldMinimapProblemMarkers(ctx, project, state.problemReveal);
    drawVegaFieldMinimapDrone(ctx, project, {
      droneFieldPosition: state.droneFieldPosition,
      droneHeading: state.droneHeading,
      paused: state.paused,
      completed: state.completed,
      completeLabel: 'SIMULATED ANALYSIS — COMPLETE',
    });
  };

  const updateProblemMarkers = (state: MultispectralDemoState): void => {
    const show = state.stageIndex >= 5 && state.problemReveal > 0.02;
    for (const element of problemMarkers) {
      if (!show) {
        element.hidden = true;
        continue;
      }
      const region = VEGETATION_PROBLEM_REGIONS.find((item) => item.id === element.dataset.problem);
      const projected = region && scene.projectVegaFieldPoint
        ? scene.projectVegaFieldPoint(region.x, region.z)
        : undefined;
      if (!projected || !projected.visible
        || projected.x < 4 || projected.x > 96 || projected.y < 4 || projected.y > 96) {
        element.hidden = true;
        continue;
      }
      element.hidden = false;
      element.style.left = `${projected.x.toFixed(2)}%`;
      element.style.top = `${projected.y.toFixed(2)}%`;
      element.style.opacity = String(Math.min(1, state.problemReveal));
    }
  };

  const update = (state: MultispectralDemoState): void => {
    if (disposed) return;
    lastState = state;
    root.hidden = !state.active;
    if (!state.active) {
      lastDrawSignature = '';
      return;
    }
    root.classList.toggle('is-paused', state.paused);
    root.classList.toggle('is-complete', state.completed || state.stageIndex >= 6);
    root.classList.toggle('is-multispectral-mode', state.cameraMode === 'multispectral');
    transitionFade.style.opacity = String(Math.max(0, Math.min(1, state.transitionFlash * 0.94)));
    stageTitle.textContent = state.stageLabel;
    stageDescription.textContent = state.stageDescription;
    stageStatus.textContent = state.stageStatus;
    const scanPercent = state.scanProgressPercent;
    scanValue.textContent = `${scanPercent}%`;
    scanFill.style.width = `${scanPercent}%`;
    scanTrack.setAttribute('aria-valuenow', String(scanPercent));
    legend.hidden = state.stageIndex < 3;
    minimapStage.textContent = `Stage ${state.stageIndex} — ${state.stageLabel.split('— ').pop() ?? state.stageLabel}`;
    minimapScan.textContent = `Scan ${scanPercent}%`;
    for (const button of modeButtons) {
      const mode = button.dataset.msMode as MultispectralCameraMode;
      const pressed = state.cameraMode === mode;
      button.setAttribute('aria-pressed', String(pressed));
      button.classList.toggle('is-active', pressed);
    }
    pauseButton.textContent = state.paused ? 'Resume' : 'Pause';
    pauseButton.disabled = state.completed;
    pauseButton.setAttribute('aria-pressed', String(state.paused));
    expandButton.textContent = state.previewExpanded ? 'Restore Preview' : 'Expand Preview';
    expandButton.disabled = !state.previewOpen;

    const showReport = state.stageIndex >= 6 && (state.landingComplete || state.completed);
    report.hidden = !showReport;
    if (showReport) {
      for (const row of state.analysisReport.rows) {
        const value = root.querySelector<HTMLElement>(`[data-report-value="${row.id}"]`);
        if (value) value.textContent = `${row.percentage}%`;
      }
      reportScan.textContent = `${state.analysisReport.scanCoveragePercent}%`;
      reportRegions.textContent = String(state.analysisReport.problemRegionCount);
      reportOverall.textContent = state.analysisReport.overallCondition;
      compareButton.textContent = 'RGB / Multispectral comparison';
      compareButton.title = state.cameraMode === 'rgb'
        ? 'Switch to the simulated multispectral comparison view'
        : 'Switch to the natural RGB comparison view';
    }
    updateProblemMarkers(state);
    drawMinimap(state);
  };

  const pauseClick = (): void => {
    if (!lastState?.active) return;
    if (lastState.paused) scene.resumeVegaMultispectralDemo?.();
    else scene.pauseVegaMultispectralDemo?.();
  };
  const restartClick = (): void => {
    if (!lastState?.active) return;
    scene.restartVegaMultispectralDemo?.();
  };
  const expandClick = (): void => {
    if (!lastState?.active) return;
    scene.toggleVegaMultispectralPreviewExpanded?.();
  };
  const exitClick = (): void => scene.cancelVegaMultispectralDemo?.();
  const replayClick = (): void => scene.restartVegaMultispectralDemo?.();
  const returnClick = (): void => scene.cancelVegaMultispectralDemo?.();
  const compareClick = (): void => {
    if (!lastState?.active) return;
    const next: MultispectralCameraMode = lastState.cameraMode === 'rgb' ? 'multispectral' : 'rgb';
    scene.setVegaMultispectralCameraMode?.(next);
  };
  const modeClicks = modeButtons.map((button) => {
    const handler = (): void => {
      if (!lastState?.active) return;
      const mode = button.dataset.msMode as MultispectralCameraMode;
      scene.setVegaMultispectralCameraMode?.(mode);
    };
    button.addEventListener('click', handler);
    return { button, handler };
  });

  pauseButton.addEventListener('click', pauseClick);
  restartButton.addEventListener('click', restartClick);
  expandButton.addEventListener('click', expandClick);
  exitButton.addEventListener('click', exitClick);
  replayButton.addEventListener('click', replayClick);
  compareButton.addEventListener('click', compareClick);
  returnButton.addEventListener('click', returnClick);

  const unsubscribe = scene.onVegaMultispectralDemoStateChange?.((state) => update(state));
  if (scene.vegaMultispectralDemoState) update(scene.vegaMultispectralDemoState);

  return {
    update,
    destroy() {
      if (disposed) return;
      disposed = true;
      if (typeof unsubscribe === 'function') unsubscribe();
      pauseButton.removeEventListener('click', pauseClick);
      restartButton.removeEventListener('click', restartClick);
      expandButton.removeEventListener('click', expandClick);
      exitButton.removeEventListener('click', exitClick);
      replayButton.removeEventListener('click', replayClick);
      compareButton.removeEventListener('click', compareClick);
      returnButton.removeEventListener('click', returnClick);
      for (const { button, handler } of modeClicks) button.removeEventListener('click', handler);
      root.remove();
    },
  };
}
