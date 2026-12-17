/**
 * Shared VEGA white-shell animation controller.
 *
 * The shell is an independent removable cover: open/close/cancel/restore
 * change only the amount passed to the owner through `apply(amount)`. The
 * frame controller keeps chassis, arms and installed electronics untouched.
 */
export interface VegaShellControllerOptions {
  apply(amount: number): void;
  openSeconds?: number;
  closeSeconds?: number;
}

export interface VegaShellAnimationController {
  open(): void;
  close(): void;
  cancel(): void;
  restore(): void;
  update(deltaSeconds: number): boolean;
  /** 0 = seated/closed, 1 = fully open/removed clear of the bay. */
  readonly amount: number;
  readonly targetOpen: boolean;
  readonly isAnimating: boolean;
  readonly duration: number;
}

interface ShellTween {
  from: number;
  to: number;
  elapsed: number;
  duration: number;
}

function easeInOutCubic(value: number): number {
  const t = Math.max(0, Math.min(1, value));
  return t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2;
}

export function createVegaShellController(
  options: VegaShellControllerOptions,
): VegaShellAnimationController {
  const openSeconds = options.openSeconds ?? 0.34;
  const closeSeconds = options.closeSeconds ?? 0.30;
  let amount = 0;
  let targetOpen = false;
  let tween: ShellTween | undefined;
  let duration = 0;

  const notify = (): void => {
    options.apply(amount);
  };

  const startTween = (to: number, baseDuration: number): void => {
    if (Math.abs(amount - to) < 1e-6) {
      tween = undefined;
      duration = 0;
      amount = to;
      targetOpen = to > 0.5;
      notify();
      return;
    }
    // Reverse cleanly from the current position; shortens naturally when only
    // part of the travel remains.
    const remaining = Math.max(0.15, Math.abs(to - amount));
    tween = {
      from: amount,
      to,
      elapsed: 0,
      duration: baseDuration * remaining,
    };
    duration = tween.duration;
    targetOpen = to > 0.5;
    notify();
  };

  return {
    open() {
      if (targetOpen && !tween) return;
      if (tween && tween.to === 1) return;
      startTween(1, openSeconds);
    },
    close() {
      if (!targetOpen && !tween) return;
      if (tween && tween.to === 0) return;
      startTween(0, closeSeconds);
    },
    cancel() {
      if (!tween) return;
      tween = undefined;
      duration = 0;
      targetOpen = amount > 0.5;
    },
    restore() {
      tween = undefined;
      duration = 0;
      amount = 0;
      targetOpen = false;
      notify();
    },
    update(deltaSeconds: number): boolean {
      if (!tween) return false;
      tween.elapsed = Math.min(tween.duration, tween.elapsed + Math.max(0, deltaSeconds));
      const t = tween.duration > 0 ? tween.elapsed / tween.duration : 1;
      amount = tween.from + (tween.to - tween.from) * easeInOutCubic(t);
      if (t >= 1) {
        amount = tween.to;
        targetOpen = tween.to > 0.5;
        tween = undefined;
        duration = 0;
      }
      notify();
      return true;
    },
    get amount() { return amount; },
    get targetOpen() { return targetOpen; },
    get isAnimating() { return tween !== undefined; },
    get duration() { return duration; },
  };
}
