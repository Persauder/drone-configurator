import * as THREE from 'three';

/**
 * Presentation-only propeller visual effects for the VEGA agricultural demo.
 *
 * Selected propeller geometry is never duplicated or replaced. The module
 * spins the existing standard or coaxial propeller roots with a smooth
 * startup/shutdown speed curve and adds a transparent radial motion-blur
 * disc at each rotor plane. No motor RPM, thrust or propulsion physics is
 * simulated; the motion is purely illustrative.
 */
export const VEGA_PROP_SPOOL_UP_SECONDS = 1.7;
export const VEGA_PROP_SHUTDOWN_START_SECONDS = 30.4;
export const VEGA_PROP_SHUTDOWN_SECONDS = 1.8;
export const VEGA_PROP_CRUISE_RAD_PER_SEC = 46;
const TIMELINE_LIMIT_SECONDS = 34;
const INTEGRATION_STEP_SECONDS = 0.02;
const MAX_BLUR_OPACITY = 0.34;

export interface VegaPropellerEffectOptions {
  /** Fallback rotor radius when propeller roots are pivot-only objects. */
  fallbackRotorRadius?: number;
  spoolUpSeconds?: number;
  shutdownStartSeconds?: number;
  shutdownSeconds?: number;
  cruiseRadPerSec?: number;
}

export interface VegaPropellerEffectEntry {
  readonly object: THREE.Object3D;
  readonly name: string;
  readonly role: 'single' | 'top' | 'bottom';
  readonly direction: number;
  readonly blurDisc: THREE.Mesh;
}

export interface VegaPropellerEffectState {
  elapsed: number;
  speed: number;
  speedNormalized: number;
  blurOpacity: number;
  angle: number;
  propellerCount: number;
  coaxial: boolean;
}

export interface VegaPropellerVisualEffects {
  readonly propellers: readonly VegaPropellerEffectEntry[];
  readonly blurDiscs: readonly THREE.Mesh[];
  update(elapsed: number): void;
  getState(): VegaPropellerEffectState;
  dispose(): void;
}

export function isVegaPropellerRootName(name: string): boolean {
  return /^VegaPropeller_(?:Quad|Hexa)_\d+$/.test(name)
    || /^VegaCoaxialPropeller_(?:Quad|Hexa)_\d+_(?:Bottom|Top)$/.test(name);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function smoothstep01(value: number): number {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

function createBlurMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'VegaPropellerRadialMotionBlurMaterial',
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uOpacity: { value: 0 },
      uColor: { value: new THREE.Color(0xd8ecff) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv - 0.5;
        float r = length(p) * 2.0;
        if (r > 1.0) discard;
        float angle = atan(p.y, p.x);
        // Soft radial smear with faint blade-sweep banding; the real
        // propeller silhouettes beneath stay visible through the disc.
        float ring = smoothstep(0.16, 0.42, r) * (1.0 - smoothstep(0.86, 1.0, r));
        float streaks = 0.66 + 0.17 * sin(angle * 18.0) + 0.08 * sin(angle * 36.0 + 1.7);
        float hub = smoothstep(0.14, 0.36, r);
        float alpha = uOpacity * ring * streaks * hub;
        vec3 color = mix(uColor, vec3(1.0), 0.18 * (1.0 - r));
        gl_FragColor = vec4(color, alpha);
      }
    `,
  });
}

function measurePropRadius(
  object: THREE.Object3D,
  fallbackRadius: number,
): number {
  object.updateWorldMatrix(true, true);
  const bounds = new THREE.Box3().setFromObject(object);
  if (bounds.isEmpty()) return fallbackRadius;
  const size = bounds.getSize(new THREE.Vector3());
  const measured = Math.max(size.x, size.z) * 0.5;
  if (!Number.isFinite(measured) || measured < 0.025) return fallbackRadius;
  const parent = object.parent;
  if (!parent) return measured;
  const parentScale = parent.getWorldScale(new THREE.Vector3());
  const scale = Math.max(1e-4, Math.abs(parentScale.x), Math.abs(parentScale.z));
  return measured / scale;
}

export function createVegaPropellerVisualEffects(
  frame: THREE.Object3D,
  options: VegaPropellerEffectOptions = {},
): VegaPropellerVisualEffects {
  frame.updateWorldMatrix(true, true);
  const fallbackRadius = Math.max(0.08, options.fallbackRotorRadius ?? 0.3);
  const spoolUp = Math.max(0.1, options.spoolUpSeconds ?? VEGA_PROP_SPOOL_UP_SECONDS);
  const shutdownStart = Math.max(
    0,
    options.shutdownStartSeconds ?? VEGA_PROP_SHUTDOWN_START_SECONDS,
  );
  const shutdownDuration = Math.max(
    0.1,
    options.shutdownSeconds ?? VEGA_PROP_SHUTDOWN_SECONDS,
  );
  const cruiseSpeed = Math.max(
    1,
    options.cruiseRadPerSec ?? VEGA_PROP_CRUISE_RAD_PER_SEC,
  );

  const speedAt = (elapsed: number): number => {
    if (!Number.isFinite(elapsed) || elapsed <= 0) return 0;
    const up = smoothstep01(elapsed / spoolUp);
    const down = smoothstep01((elapsed - shutdownStart) / shutdownDuration);
    return cruiseSpeed * up * (1 - down);
  };

  // Deterministic integrated spin angle so pause/seek/restart are exact.
  const sampleCount = Math.ceil(TIMELINE_LIMIT_SECONDS / INTEGRATION_STEP_SECONDS) + 1;
  const speedTable = new Float32Array(sampleCount);
  const angleTable = new Float32Array(sampleCount);
  for (let index = 0; index < sampleCount; index++) {
    speedTable[index] = speedAt(index * INTEGRATION_STEP_SECONDS);
  }
  for (let index = 1; index < sampleCount; index++) {
    angleTable[index] = angleTable[index - 1]
      + 0.5 * (speedTable[index - 1] + speedTable[index]) * INTEGRATION_STEP_SECONDS;
  }
  const angleAt = (elapsed: number): number => {
    const clamped = clamp(elapsed, 0, TIMELINE_LIMIT_SECONDS);
    const position = clamped / INTEGRATION_STEP_SECONDS;
    const index = Math.min(sampleCount - 2, Math.floor(position));
    const fraction = position - index;
    return angleTable[index] + (angleTable[index + 1] - angleTable[index]) * fraction;
  };

  const roots: THREE.Object3D[] = [];
  frame.traverse((part) => {
    if (isVegaPropellerRootName(part.name)) roots.push(part);
  });

  const discGeometry = new THREE.CircleGeometry(1, 48);
  discGeometry.rotateX(-Math.PI / 2);
  discGeometry.computeBoundingSphere();
  const blurMaterial = createBlurMaterial();
  const propellers: VegaPropellerEffectEntry[] = [];
  const blurDiscs: THREE.Mesh[] = [];
  const baseRotations: number[] = [];

  roots.forEach((object, index) => {
    const coaxialMatch = /^VegaCoaxialPropeller_.*_(Bottom|Top)$/.exec(object.name);
    const role: VegaPropellerEffectEntry['role'] = coaxialMatch
      ? (coaxialMatch[1] === 'Top' ? 'top' : 'bottom')
      : 'single';
    const handedness = object.userData.handedness;
    const direction = handedness === 'ccw'
      ? 1
      : handedness === 'cw'
        ? -1
        : (index % 2 === 0 ? 1 : -1);
    const blurDisc = new THREE.Mesh(discGeometry, blurMaterial);
    blurDisc.name = `VegaPropellerBlurDisc_${String(index + 1).padStart(2, '0')}`;
    blurDisc.userData.visualEffectOnly = true;
    blurDisc.userData.propellerName = object.name;
    blurDisc.userData.coaxialRole = role;
    blurDisc.renderOrder = 6;
    blurDisc.visible = false;
    const radius = measurePropRadius(object, fallbackRadius);
    blurDisc.scale.set(radius, 1, radius);
    const parent = object.parent ?? frame;
    parent.add(blurDisc);
    // Disc sits on the rotor plane but is never spun itself; it is a
    // rotationally symmetric helper, not a duplicate propeller mesh.
    blurDisc.position.copy(object.position);
    baseRotations.push(object.rotation.y);
    propellers.push({
      object,
      name: object.name,
      role,
      direction,
      blurDisc,
    });
    blurDiscs.push(blurDisc);
  });

  let disposed = false;
  let elapsedState = 0;
  let speedState = 0;
  let angleState = 0;
  let opacityState = 0;

  const update = (elapsed: number): void => {
    if (disposed) return;
    const clamped = clamp(Number.isFinite(elapsed) ? elapsed : 0, 0, TIMELINE_LIMIT_SECONDS);
    elapsedState = clamped;
    speedState = speedAt(clamped);
    angleState = angleAt(clamped);
    const normalized = clamp(speedState / cruiseSpeed, 0, 1);
    opacityState = smoothstep01(normalized / 0.78) * MAX_BLUR_OPACITY;
    blurMaterial.uniforms.uOpacity.value = opacityState;
    const discVisible = opacityState > 0.004;
    propellers.forEach((entry, index) => {
      entry.object.rotation.y = baseRotations[index] + entry.direction * angleState;
      entry.blurDisc.visible = discVisible;
    });
  };

  update(0);

  return {
    propellers,
    blurDiscs,
    update,
    getState() {
      return {
        elapsed: elapsedState,
        speed: speedState,
        speedNormalized: speedState / cruiseSpeed,
        blurOpacity: opacityState,
        angle: angleState,
        propellerCount: propellers.length,
        coaxial: propellers.some((entry) => entry.role !== 'single'),
      };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      propellers.forEach((entry, index) => {
        entry.object.rotation.y = baseRotations[index];
        entry.blurDisc.removeFromParent();
      });
      discGeometry.dispose();
      blurMaterial.dispose();
      propellers.length = 0;
      blurDiscs.length = 0;
    },
  };
}
