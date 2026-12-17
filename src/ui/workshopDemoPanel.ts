import type { FlightDemoState, FlightDemoType } from '../three/flightDemos';
import type { VegaFieldDemoState } from '../three/demos/vegaFieldRecognitionDemo';
import type { MultispectralDemoState } from '../three/demos/multispectralDemoController';

export interface WorkshopDemoScene {
  readonly flightDemoActive: boolean;
  readonly vegaFieldDemoActive?: boolean;
  readonly vegaFieldDemoState?: VegaFieldDemoState;
  readonly vegaMultispectralDemoActive?: boolean;
  readonly vegaMultispectralDemoState?: MultispectralDemoState;
  getFlightDemoAvailability(): Record<FlightDemoType, { available: boolean; reason?: string }>;
  getVegaFieldDemoAvailability?(): { available: boolean; reason?: string };
  getVegaMultispectralDemoAvailability?(): { available: boolean; reason?: string };
  startFlightDemo(type: FlightDemoType): boolean;
  startVegaFieldDemo?(): boolean;
  startVegaMultispectralDemo?(): boolean;
  cancelFlightDemo(): void;
  onFlightDemoStateChange(listener: (state: FlightDemoState) => void): void;
  onVegaFieldDemoStateChange?(listener: (state: VegaFieldDemoState) => void): void;
  onVegaMultispectralDemoStateChange?(listener: (state: MultispectralDemoState) => void): void;
}

export interface WorkshopDemoPanel {
  update(): void;
  destroy(): void;
}

interface DemoDefinition {
  type: FlightDemoType;
  label: string;
  icon: string;
}

// Icons from Lucide (https://lucide.dev, ISC license), inlined at 16 px.
const DEMO_CAMERA_ICON = `
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4z"/>
    <circle cx="12" cy="13" r="3"/>
  </svg>`;
const DEMO_GIMBAL_ICON = `
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="m15.194 13.707 3.814 1.86-1.86 3.814"/>
    <path d="M16.472 7.528A5 10 0 1 0 13 21.798"/>
    <path d="M21.798 11A10 5 0 1 0 19 15.57"/>
  </svg>`;
const DEMO_THERMAL_ICON = `
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0"/>
  </svg>`;
const DEMO_LIDAR_ICON = `
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M19.07 4.93A10 10 0 0 0 6.99 3.34"/>
    <path d="M4 6h.01"/>
    <path d="M2.29 9.62a10 10 0 1 0 19.02-1.27"/>
    <path d="M16.24 7.76a6 6 0 1 0-8.01 8.91"/>
    <path d="M12 18h.01"/>
    <path d="M17.99 11.66a6 6 0 0 1-2.22 5.01"/>
    <circle cx="12" cy="12" r="2"/>
    <path d="m13.41 10.59 5.66-5.66"/>
  </svg>`;
const DEMO_MULTISPECTRAL_ICON = `
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M4 20c0-7 4-13 16-16 0 10-5 16-16 16Z"/>
    <path d="M4 20c3-5 6-8 11-11"/>
    <path d="M19 19h2M19 22h4M2 4h4"/>
  </svg>`;
const DEMO_LIDAR_COURSE_ICON = `
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M9 5h8.5a1 1 0 0 1 0 7h-11a1 1 0 0 0 0 7H15"/>
    <circle cx="18" cy="19" r="3"/>
    <circle cx="6" cy="5" r="3"/>
  </svg>`;

const DEMOS: readonly DemoDefinition[] = [
  { type: 'camera', label: 'RGB Camera', icon: DEMO_CAMERA_ICON },
  { type: 'gimbal', label: 'Gimbal Demo', icon: DEMO_GIMBAL_ICON },
  { type: 'thermal', label: 'Thermal Demo', icon: DEMO_THERMAL_ICON },
  { type: 'lidar', label: 'LiDAR Quick Scan', icon: DEMO_LIDAR_ICON },
  { type: 'lidar-course', label: 'LiDAR Obstacle Course', icon: DEMO_LIDAR_COURSE_ICON },
];

const ACTIVE_IDLE_STATE: FlightDemoState = {
  active: false,
  phase: 'idle',
  elapsed: 0,
  duration: 0,
  canExit: false,
};

export function createWorkshopDemoPanel(
  host: HTMLElement,
  scene: WorkshopDemoScene,
): WorkshopDemoPanel {
  const root = document.createElement('section');
  root.className = 'workshop-demo-panel';
  root.setAttribute('aria-label', 'Functional Demonstrations');
  root.innerHTML = `
    <button type="button" class="workshop-demo-toggle" aria-expanded="true" aria-controls="workshop-demo-body">
      <span class="workshop-demo-heading">
        <span class="workshop-demo-indicator" aria-hidden="true"></span>
        <span>Functional Demonstrations</span>
      </span>
      <svg class="workshop-demo-chevron" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="m6 9 6 6 6-6"/>
      </svg>
    </button>
    <div id="workshop-demo-body" class="workshop-demo-body">
      <div class="workshop-demo-list" role="group" aria-label="Available demonstrations">
        <button type="button" class="workshop-demo-button workshop-demo-button--field" data-vega-field-demo aria-pressed="false" hidden>
          <span class="workshop-demo-icon" aria-hidden="true">${DEMO_CAMERA_ICON}</span>
          <span class="workshop-demo-copy">
            <span class="workshop-demo-label">Agricultural Field Demo · VEGA</span>
          </span>
        </button>
        <button type="button" class="workshop-demo-button workshop-demo-button--multispectral" data-vega-multispectral-demo aria-pressed="false" hidden>
          <span class="workshop-demo-icon" aria-hidden="true">${DEMO_MULTISPECTRAL_ICON}</span>
          <span class="workshop-demo-copy">
            <span class="workshop-demo-label">Multispectral Vegetation Demo · VEGA</span>
          </span>
        </button>
        ${DEMOS.map((demo) => `
          <button type="button" class="workshop-demo-button" data-workshop-demo="${demo.type}" aria-pressed="false" hidden>
            <span class="workshop-demo-icon" aria-hidden="true">${demo.icon}</span>
            <span class="workshop-demo-copy">
              <span class="workshop-demo-label">${demo.label}</span>
            </span>
          </button>`).join('')}
      </div>
      <p class="workshop-demo-empty">Install a Camera, Gimbal, Thermal Camera or LiDAR module to unlock demonstrations.</p>
      <button type="button" class="workshop-demo-exit" hidden>
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>
        </svg>
        <span>Exit Demo</span>
      </button>
    </div>
  `;
  host.replaceChildren(root);

  const toggle = root.querySelector<HTMLButtonElement>('.workshop-demo-toggle')!;
  const body = root.querySelector<HTMLElement>('#workshop-demo-body')!;
  const exit = root.querySelector<HTMLButtonElement>('.workshop-demo-exit')!;
  const empty = root.querySelector<HTMLElement>('.workshop-demo-empty')!;
  const fieldButton = root.querySelector<HTMLButtonElement>('[data-vega-field-demo]')!;
  const multispectralButton = root.querySelector<HTMLButtonElement>('[data-vega-multispectral-demo]')!;
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-workshop-demo]')];
  const overlay = document.querySelector<HTMLElement>('#flight-demo-overlay');
  const overlayLabel = document.querySelector<HTMLElement>('#flight-demo-label');
  const overlayExit = document.querySelector<HTMLButtonElement>('#flight-demo-exit');
  const uiRoot = host.closest('.workshop-ui') as HTMLElement | null;

  let collapsed = false;
  let disposed = false;
  let currentState: FlightDemoState = { ...ACTIVE_IDLE_STATE };
  let currentFieldState: VegaFieldDemoState | undefined = scene.vegaFieldDemoState;
  let currentMultispectralState: MultispectralDemoState | undefined = scene.vegaMultispectralDemoState;

  const update = (): void => {
    if (disposed) return;
    const availability = scene.getFlightDemoAvailability();
    const active = currentState.active;
    const activeType = currentState.type;
    const fieldActive = Boolean(currentFieldState?.active);
    const multispectralActive = Boolean(currentMultispectralState?.active);
    const fieldInfo = scene.getVegaFieldDemoAvailability?.()
      ?? { available: false, reason: 'Agricultural field demo is unavailable.' };
    const multispectralInfo = scene.getVegaMultispectralDemoAvailability?.()
      ?? { available: false, reason: 'Multispectral demo is unavailable.' };

    root.classList.toggle('is-active', active || fieldActive || multispectralActive);
    root.classList.toggle('is-collapsed', collapsed);
    body.hidden = collapsed;
    toggle.setAttribute('aria-expanded', String(!collapsed));

    let availableCount = 0;
    const fieldEnabled = Boolean(fieldInfo.available) || fieldActive;
    fieldButton.hidden = !fieldEnabled;
    fieldButton.disabled = !fieldEnabled;
    fieldButton.classList.toggle('is-active', fieldActive);
    fieldButton.setAttribute('aria-pressed', String(fieldActive));
    fieldButton.dataset.state = fieldActive ? 'active' : fieldEnabled ? 'available' : 'hidden';
    if (fieldEnabled) {
      availableCount += 1;
      fieldButton.title = fieldActive
        ? 'Agricultural field demonstration active. Use Exit Demo to return to the workshop.'
        : 'Start the VEGA agricultural RGB field recognition demo (educational simulation).';
    } else {
      fieldButton.title = '';
    }
    const multispectralEnabled = Boolean(multispectralInfo.available) || multispectralActive;
    multispectralButton.hidden = !multispectralEnabled;
    multispectralButton.disabled = !multispectralEnabled;
    multispectralButton.classList.toggle('is-active', multispectralActive);
    multispectralButton.setAttribute('aria-pressed', String(multispectralActive));
    multispectralButton.dataset.state = multispectralActive
      ? 'active' : multispectralEnabled ? 'available' : 'hidden';
    if (multispectralEnabled) {
      availableCount += 1;
      multispectralButton.title = multispectralActive
        ? 'Multispectral demonstration active. Use Exit Demo to return to the workshop.'
        : 'Start the VEGA multispectral vegetation analysis demo (educational simulation).';
    } else {
      multispectralButton.title = '';
    }
    for (const button of buttons) {
      const type = button.dataset.workshopDemo as FlightDemoType;
      const definition = DEMOS.find((item) => item.type === type);
      const info = availability[type];
      const isActive = active && activeType === type;
      const enabled = Boolean(info?.available) || isActive;
      button.hidden = !enabled;
      button.disabled = !enabled;
      button.classList.toggle('is-active', isActive);
      button.setAttribute('aria-pressed', String(isActive));
      button.dataset.state = isActive ? 'active' : enabled ? 'available' : 'hidden';
      if (enabled) {
        availableCount += 1;
        button.title = isActive
          ? 'Demonstration active. Use Exit Demo to return to the workshop.'
          : `Start ${definition?.label ?? 'demonstration'}.`;
      } else {
        button.title = '';
      }
    }
    empty.hidden = availableCount > 0;
    if (availableCount === 0) {
      const reason = DEMOS
        .map((demo) => availability[demo.type]?.reason)
        .find((item): item is string => Boolean(item));
      empty.textContent = reason
        ?? fieldInfo.reason
        ?? multispectralInfo.reason
        ?? 'Install a Camera, Gimbal, Thermal Camera or LiDAR module to unlock demonstrations.';
    }

    exit.hidden = !active;
    if (overlay) overlay.hidden = !active;
    if (active && overlayLabel) overlayLabel.textContent = currentState.label ?? 'Flight demo';
    uiRoot?.classList.toggle('is-demo-active', active || fieldActive || multispectralActive);
    uiRoot?.classList.toggle('is-vega-field-demo-active', fieldActive || multispectralActive);
  };

  toggle.addEventListener('click', () => {
    collapsed = !collapsed;
    update();
  });

  for (const button of buttons) {
    button.addEventListener('click', () => {
      const type = button.dataset.workshopDemo as FlightDemoType;
      if (button.disabled) return;
      if (currentState.active && currentState.type === type) return;
      scene.startFlightDemo(type);
      update();
    });
  }

  fieldButton.addEventListener('click', () => {
    if (fieldButton.disabled || currentFieldState?.active) return;
    scene.startVegaFieldDemo?.();
    update();
  });

  multispectralButton.addEventListener('click', () => {
    if (multispectralButton.disabled || currentMultispectralState?.active) return;
    scene.startVegaMultispectralDemo?.();
    update();
  });

  const cancelDemo = (): void => {
    scene.cancelFlightDemo();
    update();
  };
  exit.addEventListener('click', cancelDemo);
  overlayExit?.addEventListener('click', cancelDemo);

  scene.onFlightDemoStateChange((state) => {
    if (disposed) return;
    const changed = currentState.active !== state.active
      || currentState.type !== state.type
      || currentState.label !== state.label;
    currentState = state;
    if (changed) update();
  });
  scene.onVegaFieldDemoStateChange?.((state) => {
    if (disposed) return;
    const changed = currentFieldState?.active !== state.active
      || currentFieldState?.stageIndex !== state.stageIndex
      || currentFieldState?.completed !== state.completed;
    currentFieldState = state;
    if (changed) update();
  });

  scene.onVegaMultispectralDemoStateChange?.((state) => {
    if (disposed) return;
    const changed = currentMultispectralState?.active !== state.active
      || currentMultispectralState?.stageIndex !== state.stageIndex
      || currentMultispectralState?.completed !== state.completed;
    currentMultispectralState = state;
    if (changed) update();
  });

  update();

  return {
    update,
    destroy() {
      if (disposed) return;
      disposed = true;
      exit.removeEventListener('click', cancelDemo);
      overlayExit?.removeEventListener('click', cancelDemo);
      uiRoot?.classList.remove('is-demo-active');
      uiRoot?.classList.remove('is-vega-field-demo-active');
      if (overlay) overlay.hidden = true;
      root.remove();
    },
  };
}
