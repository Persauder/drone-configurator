import type { AssemblyStatus } from '../three/scene';
import type { FlightDemoState, FlightDemoType } from '../three/flightDemos';

interface FlightDemoScene {
  readonly flightDemoActive: boolean;
  getFlightDemoAvailability(): Record<FlightDemoType, { available: boolean; reason?: string }>;
  startFlightDemo(type: FlightDemoType): boolean;
  cancelFlightDemo(): void;
  onFlightDemoStateChange(listener: (state: FlightDemoState) => void): void;
  readonly modelReady: Promise<unknown>;
}

interface AssemblyScene {
  readonly assemblyStatus: AssemblyStatus;
  onAssemblyStatusChange(listener: (status: AssemblyStatus) => void): void;
  enterAssembly(): void;
  pauseAssembly(): void;
  resumeAssembly(): void;
  restartAssembly(): void;
  exitAssembly(): void;
}

const flightDemoTypes: readonly FlightDemoType[] = ['gimbal', 'thermal', 'camera', 'lidar', 'lidar-course'];

export function createFlightDemoControls(
  droneView: FlightDemoScene,
  configurationForm: HTMLFormElement,
): () => void {
  const overlay = document.querySelector<HTMLElement>('#flight-demo-overlay');
  const label = document.querySelector<HTMLElement>('#flight-demo-label');
  const exit = document.querySelector<HTMLButtonElement>('#flight-demo-exit');
  const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-flight-demo]')];
  const hint = document.querySelector<HTMLElement>('#flight-demo-hint');

  if (!overlay || !label || !exit || !hint) {
    throw new Error('Flight demo controls were not found.');
  }

  const update = (): void => {
    const availability = droneView.getFlightDemoAvailability();
    for (const button of buttons) {
      const type = button.dataset.flightDemo as FlightDemoType;
      const info = availability[type];
      button.disabled = !info.available;
      button.title = info.reason
        ?? (droneView.flightDemoActive ? 'Replaces the running flight demo.' : 'Play this flight demo.');
    }
    const entries = flightDemoTypes.map((type) => availability[type]);
    const anyAvailable = entries.some((info) => info.available);
    const reason = entries.find((info) => info.reason)?.reason;
    hint.textContent = droneView.flightDemoActive
      ? 'Demo playing. Exit demo restores the configurator.'
      : anyAvailable
        ? 'Ready. Choose a capability to fly.'
        : reason ?? 'Select the required components to fly a demo.';
  };

  for (const button of buttons) {
    button.addEventListener('click', () => {
      droneView.startFlightDemo(button.dataset.flightDemo as FlightDemoType);
      update();
    });
  }

  exit.addEventListener('click', () => {
    droneView.cancelFlightDemo();
    update();
  });

  droneView.onFlightDemoStateChange((state) => {
    overlay.hidden = !state.active;
    if (state.active) label.textContent = state.label ?? 'Flight demo';
    update();
  });

  configurationForm.addEventListener('change', () => {
    window.setTimeout(update, 120);
  });
  void droneView.modelReady.then(update);
  window.setInterval(update, 500);
  update();

  return update;
}

export function createAssemblyControls(
  droneView: AssemblyScene,
  isAvailable: () => boolean,
): () => void {
  const actions = document.querySelector<HTMLElement>('#assembly-actions');
  const open = document.querySelector<HTMLButtonElement>('#assembly-open');
  const playback = document.querySelector<HTMLElement>('#assembly-playback');
  const pause = document.querySelector<HTMLButtonElement>('#assembly-pause');
  const restart = document.querySelector<HTMLButtonElement>('#assembly-restart');
  const exit = document.querySelector<HTMLButtonElement>('#assembly-exit');
  const status = document.querySelector<HTMLElement>('#assembly-status');

  if (!actions || !open || !playback || !pause || !restart || !exit || !status) {
    throw new Error('Assembly viewer controls were not found.');
  }

  const update = (): void => {
    const available = isAvailable();
    actions.hidden = !available;
    if (!available) return;
    const assemblyStatus = droneView.assemblyStatus;
    const active = assemblyStatus === 'loading' || assemblyStatus === 'playing'
      || assemblyStatus === 'paused' || assemblyStatus === 'complete';
    open.hidden = active;
    playback.hidden = !active;
    pause.hidden = assemblyStatus === 'complete';
    pause.disabled = assemblyStatus === 'loading';
    pause.textContent = assemblyStatus === 'paused' ? 'Resume' : 'Pause';
    restart.disabled = assemblyStatus === 'loading';
    restart.textContent = assemblyStatus === 'complete' ? 'Replay' : 'Restart';
    exit.disabled = assemblyStatus === 'loading';
    status.textContent = {
      idle: '', loading: 'Loading assembly…', playing: 'Aster 450 — Assembly',
      paused: 'Assembly paused', complete: 'Assembly complete',
      error: 'Assembly could not load. Try again.',
    }[assemblyStatus];
  };

  droneView.onAssemblyStatusChange(update);
  open.addEventListener('click', () => { void droneView.enterAssembly(); });
  pause.addEventListener('click', () => {
    if (droneView.assemblyStatus === 'paused') droneView.resumeAssembly();
    else droneView.pauseAssembly();
  });
  restart.addEventListener('click', droneView.restartAssembly);
  exit.addEventListener('click', droneView.exitAssembly);
  update();

  return update;
}
