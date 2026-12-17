import {
  VEGA_FIELD_BOUNDARY,
  VEGA_FIELD_ROUTE_LENGTH,
} from '../three/demos/vegaFieldDemoData';
import type { VegaFieldDemoState } from '../three/demos/vegaFieldRecognitionDemo';
import {
  VEGA_FIELD_MINIMAP_HEIGHT,
  VEGA_FIELD_MINIMAP_WIDTH,
  createVegaFieldMinimapProject,
  drawVegaFieldMinimapBackground,
  drawVegaFieldMinimapCoverage,
  drawVegaFieldMinimapDrone,
  drawVegaFieldMinimapField,
  drawVegaFieldMinimapRoute,
} from './vegaFieldMinimap';

export interface VegaFieldDemoUIScene {
  readonly vegaFieldDemoState?: VegaFieldDemoState;
  onVegaFieldDemoStateChange?(
    listener: (state: VegaFieldDemoState) => void,
  ): (() => void) | void;
  pauseVegaFieldDemo?(): void;
  resumeVegaFieldDemo?(): void;
  restartVegaFieldDemo?(): void;
  cancelVegaFieldDemo?(): void;
  toggleVegaFieldDemoPreviewExpanded?(): boolean;
}

export interface VegaFieldDemoUI {
  update(state: VegaFieldDemoState): void;
  destroy(): void;
}

const MINIMAP_WIDTH = VEGA_FIELD_MINIMAP_WIDTH;
const MINIMAP_HEIGHT = VEGA_FIELD_MINIMAP_HEIGHT;

export function createVegaFieldDemoUI(
  container: HTMLElement,
  scene: VegaFieldDemoUIScene,
): VegaFieldDemoUI {
  const root = document.createElement('div');
  root.id = 'vega-field-demo-ui';
  root.className = 'vega-field-demo-ui';
  root.hidden = true;
  root.innerHTML = `
    <section class="vfd-stage-panel" aria-live="polite">
      <div class="vfd-eyebrow-row">
        <span class="vfd-eyebrow">VEGA AGRICULTURAL RGB FIELD DEMO</span>
        <span class="vfd-sim-badge">EDUCATIONAL SIMULATION</span>
      </div>
      <h2 id="vfd-stage-title">Stage 1 / 6 — Takeoff</h2>
      <p id="vfd-stage-description"></p>
      <div class="vfd-progress-block">
        <div class="vfd-progress-label">
          <span>Illustrative coverage progress</span>
          <strong id="vfd-coverage-value">0%</strong>
        </div>
        <div class="vfd-progress-track" role="progressbar" aria-label="Illustrative coverage progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
          <span id="vfd-coverage-fill"></span>
        </div>
      </div>
      <div class="vfd-legend" aria-label="Simulated overlay legend">
        <span><i class="vfd-legend-swatch is-boundary"></i>Field boundary overlay (simulated)</span>
        <span><i class="vfd-legend-swatch is-route"></i>Coverage pattern / visited areas (illustrative)</span>
      </div>
      <p class="vfd-disclaimer">Predefined boundaries, scripted motion and illustrative route only. No real computer vision, navigation, tracking or hardware control.</p>
    </section>

    <aside class="vfd-minimap-panel" aria-label="Simulated field minimap">
      <header>
        <span>Field minimap</span>
        <small>SIMULATED</small>
      </header>
      <canvas id="vfd-minimap" width="${MINIMAP_WIDTH}" height="${MINIMAP_HEIGHT}"></canvas>
      <footer>
        <span id="vfd-minimap-stage">Stage 1 — Takeoff</span>
        <span id="vfd-minimap-coverage">Coverage 0%</span>
      </footer>
    </aside>

    <div class="vfd-controls" role="group" aria-label="Agricultural field demo controls">
      <button type="button" id="vfd-pause">Pause</button>
      <button type="button" id="vfd-restart">Restart</button>
      <button type="button" id="vfd-expand-preview">Expand Preview</button>
      <button type="button" id="vfd-exit" class="is-danger">Exit Demo</button>
    </div>

    <section class="vfd-completion" hidden>
      <span class="vfd-completion-eyebrow">STAGE 6 — COMPLETION</span>
      <h3>Illustrative field map complete</h3>
      <p>Simulated boundary recognition and coverage are complete. Results are educational visualizations only.</p>
      <button type="button" id="vfd-return">Return to configurator</button>
    </section>

    <div class="vfd-transition-fade" aria-hidden="true"></div>
  `;
  container.appendChild(root);

  const stageTitle = root.querySelector<HTMLElement>('#vfd-stage-title')!;
  const stageDescription = root.querySelector<HTMLElement>('#vfd-stage-description')!;
  const coverageValue = root.querySelector<HTMLElement>('#vfd-coverage-value')!;
  const coverageFill = root.querySelector<HTMLElement>('#vfd-coverage-fill')!;
  const coverageTrack = root.querySelector<HTMLElement>('.vfd-progress-track')!;
  const minimapStage = root.querySelector<HTMLElement>('#vfd-minimap-stage')!;
  const minimapCoverage = root.querySelector<HTMLElement>('#vfd-minimap-coverage')!;
  const canvas = root.querySelector<HTMLCanvasElement>('#vfd-minimap')!;
  const pauseButton = root.querySelector<HTMLButtonElement>('#vfd-pause')!;
  const restartButton = root.querySelector<HTMLButtonElement>('#vfd-restart')!;
  const expandButton = root.querySelector<HTMLButtonElement>('#vfd-expand-preview')!;
  const exitButton = root.querySelector<HTMLButtonElement>('#vfd-exit')!;
  const completion = root.querySelector<HTMLElement>('.vfd-completion')!;
  const returnButton = root.querySelector<HTMLButtonElement>('#vfd-return')!;
  const transitionFade = root.querySelector<HTMLElement>('.vfd-transition-fade')!;

  let disposed = false;
  let lastState: VegaFieldDemoState | undefined;
  let lastDrawSignature = '';

  const drawMinimap = (state: VegaFieldDemoState): void => {
    const signature = [
      state.stageIndex,
      state.boundaryReveal.toFixed(3),
      state.routeReveal.toFixed(3),
      state.coverageProgress.toFixed(3),
      state.droneFieldPosition.map((value) => value.toFixed(2)).join(','),
      state.droneHeading.toFixed(2),
      state.completed ? '1' : '0',
    ].join('|');
    if (signature === lastDrawSignature) return;
    lastDrawSignature = signature;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const width = canvas.width;
    const height = canvas.height;
    const project = createVegaFieldMinimapProject(width, height, 28);
    drawVegaFieldMinimapBackground(ctx, width, height, project);
    drawVegaFieldMinimapField(ctx, project, state.boundaryReveal);
    drawVegaFieldMinimapRoute(ctx, project, state.routeReveal);
    drawVegaFieldMinimapCoverage(ctx, project, state.coverageProgress);
    drawVegaFieldMinimapDrone(ctx, project, state);
    void VEGA_FIELD_BOUNDARY;
    void VEGA_FIELD_ROUTE_LENGTH;
  };

  const update = (state: VegaFieldDemoState): void => {
    if (disposed) return;
    lastState = state;
    root.hidden = !state.active;
    if (!state.active) {
      lastDrawSignature = '';
      return;
    }
    root.classList.toggle('is-paused', state.paused);
    transitionFade.style.opacity = String(Math.max(0, Math.min(1, state.transitionFlash * 0.94)));
    const showCompletion = state.completed
      || (state.stageIndex >= 6 && state.landingComplete);
    root.classList.toggle('is-complete', showCompletion);
    stageTitle.textContent = state.stageLabel;
    stageDescription.textContent = state.stageDescription;
    const coveragePercent = Math.round(state.coverageProgress * 100);
    coverageValue.textContent = `${coveragePercent}%`;
    coverageFill.style.width = `${coveragePercent}%`;
    coverageTrack.setAttribute('aria-valuenow', String(coveragePercent));
    minimapStage.textContent = `Stage ${state.stageIndex} — ${state.stageLabel.split('— ').pop() ?? state.stageLabel}`;
    minimapCoverage.textContent = `Coverage ${coveragePercent}%`;
    pauseButton.textContent = state.paused ? 'Resume' : 'Pause';
    pauseButton.disabled = state.completed;
    pauseButton.setAttribute('aria-pressed', String(state.paused));
    expandButton.textContent = state.previewExpanded ? 'Restore Preview' : 'Expand Preview';
    expandButton.disabled = !state.previewOpen;
    exitButton.textContent = 'Exit Demo';
    completion.hidden = !showCompletion;
    drawMinimap(state);
  };

  const pauseClick = (): void => {
    if (!lastState?.active) return;
    if (lastState.paused) scene.resumeVegaFieldDemo?.();
    else scene.pauseVegaFieldDemo?.();
  };
  const restartClick = (): void => {
    if (!lastState?.active) return;
    scene.restartVegaFieldDemo?.();
  };
  const expandClick = (): void => {
    if (!lastState?.active) return;
    scene.toggleVegaFieldDemoPreviewExpanded?.();
  };
  const exitClick = (): void => scene.cancelVegaFieldDemo?.();
  const returnClick = (): void => scene.cancelVegaFieldDemo?.();

  pauseButton.addEventListener('click', pauseClick);
  restartButton.addEventListener('click', restartClick);
  expandButton.addEventListener('click', expandClick);
  exitButton.addEventListener('click', exitClick);
  returnButton.addEventListener('click', returnClick);

  const unsubscribe = scene.onVegaFieldDemoStateChange?.((state) => update(state));
  if (scene.vegaFieldDemoState) update(scene.vegaFieldDemoState);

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
      returnButton.removeEventListener('click', returnClick);
      root.remove();
    },
  };
}
