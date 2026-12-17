import * as THREE from 'three';
import { IRONBOW_CSS } from '../thermalPalette';
import { ensureThermalSceneAttributes } from '../thermalField';
import {
  setThermalGain as applyThermalGain,
  setThermalTime,
  thermalOverrideMaterial,
} from '../thermalMaterial';
import type { CameraPreviewMode } from './opticalAnchor';

interface PreviewRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface RendererState {
  renderTarget: THREE.WebGLRenderTarget | null;
  viewport: THREE.Vector4;
  scissor: THREE.Vector4;
  scissorTest: boolean;
  autoClear: boolean;
  clearColor: THREE.Color;
  clearAlpha: number;
}

export interface PreviewPixelSample {
  width: number;
  height: number;
  data: Uint8Array;
}

export interface CameraPreviewState {
  open: boolean;
  mode: CameraPreviewMode;
  expanded: boolean;
  minimized: boolean;
  renderCount: number;
  thermalActive: boolean;
  cameraPosition: [number, number, number];
  targetWidth: number;
  targetHeight: number;
  lastRenderMs: number;
  averageRenderMs: number;
  lastTargetMs: number;
  averageTargetMs: number;
}

export interface CameraPreviewController {
  open(mode: CameraPreviewMode, anchor: THREE.Object3D): void;
  close(): void;
  /** Switch preview presentation mode without closing, expanding or moving the feed. */
  setMode(mode: CameraPreviewMode): void;
  setAnchor(anchor: THREE.Object3D): void;
  setExpanded(expanded: boolean): void;
  toggleExpanded(): boolean;
  setMinimized(minimized: boolean): void;
  /** When enabled, the preview target updates every animation frame even in expanded mode. */
  setSmoothMotion?(enabled: boolean): void;
  setThermalGain(value: number): void;
  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void;
  warmup(renderer: THREE.WebGLRenderer, scene: THREE.Scene): Promise<void>;
  resize(): void;
  samplePixels(): PreviewPixelSample | undefined;
  readonly isOpen: boolean;
  readonly isExpanded: boolean;
  readonly isMinimized: boolean;
  readonly mode: CameraPreviewMode;
  readonly renderCount: number;
  readonly camera: THREE.PerspectiveCamera;
  readonly anchor: THREE.Object3D | undefined;
  readonly root: HTMLElement;
  readonly viewport: HTMLElement;
  readonly targetWidth: number;
  readonly targetHeight: number;
  readonly lastRenderMs: number;
  readonly averageRenderMs: number;
  readonly lastTargetMs: number;
  readonly averageTargetMs: number;
  readonly state: CameraPreviewState;
}

const PIP_TARGET = { width: 640, height: 360 } as const;
const EXPANDED_TARGET = { width: 1920, height: 1080 } as const;
const THERMAL_BACKGROUND = new THREE.Color(0x0a0420);
const PREVIEW_BACKGROUND = new THREE.Color(0x05070c);
const FLIP_Y = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
const FORWARD = new THREE.Vector3();

function modeCopy(mode: CameraPreviewMode): {
  eyebrow: string; status: string; live: string; palette: string; thermal: boolean;
  simulated: boolean;
} {
  if (mode === 'thermal') {
    return {
      eyebrow: 'THERMAL CAMERA',
      status: 'SIMULATED',
      live: 'SIMULATED',
      palette: 'IRONBOW',
      thermal: true,
      simulated: true,
    };
  }
  if (mode === 'multispectral') {
    return {
      eyebrow: 'MULTISPECTRAL CAMERA',
      status: 'SIMULATED',
      live: 'SIMULATED',
      palette: 'FALSE-COLOR VEGETATION',
      thermal: false,
      simulated: true,
    };
  }
  if (mode === 'gimbal') {
    return {
      eyebrow: 'GIMBAL CAMERA',
      status: 'LIVE',
      live: 'LIVE',
      palette: 'STABILIZED OPTICAL',
      thermal: false,
      simulated: false,
    };
  }
  return {
    eyebrow: 'RGB CAMERA',
    status: 'LIVE',
    live: 'LIVE',
    palette: 'OPTICAL FEED',
    thermal: false,
    simulated: false,
  };
}

export function createCameraPreviewController(
  container: HTMLElement,
  renderer: THREE.WebGLRenderer,
  scene?: THREE.Scene,
): CameraPreviewController {
  const root = document.createElement('div');
  root.id = 'camera-preview';
  root.className = 'camera-preview mode-thermal';
  root.hidden = true;
  root.innerHTML = `
    <div class="camera-preview-shade" data-preview-shade="top" hidden></div>
    <div class="camera-preview-shade" data-preview-shade="bottom" hidden></div>
    <div class="camera-preview-shade" data-preview-shade="left" hidden></div>
    <div class="camera-preview-shade" data-preview-shade="right" hidden></div>
    <section class="camera-preview-panel" aria-label="Live camera preview">
      <header class="camera-preview-header">
        <div class="camera-preview-title">
          <span class="camera-preview-eyebrow" data-preview-eyebrow>THERMAL CAMERA</span>
          <span class="camera-preview-status" data-preview-status>
            <i aria-hidden="true"></i><span data-preview-status-text>SIMULATED</span>
          </span>
        </div>
        <div class="camera-preview-actions">
          <button type="button" class="camera-preview-button" data-preview-minimize aria-label="Minimize camera preview">–</button>
          <button type="button" class="camera-preview-button" data-preview-expand aria-label="Expand camera preview">⤢</button>
          <button type="button" class="camera-preview-button camera-preview-button--close" data-preview-close aria-label="Close camera preview">×</button>
        </div>
      </header>
      <div class="camera-preview-viewport" data-preview-viewport>
        <span class="camera-preview-corner camera-preview-corner--tl" aria-hidden="true"></span>
        <span class="camera-preview-corner camera-preview-corner--tr" aria-hidden="true"></span>
        <span class="camera-preview-corner camera-preview-corner--bl" aria-hidden="true"></span>
        <span class="camera-preview-corner camera-preview-corner--br" aria-hidden="true"></span>
        <span class="camera-preview-live" data-preview-live><i aria-hidden="true"></i><span data-preview-live-text>SIMULATED</span></span>
        <button type="button" class="camera-preview-return" data-preview-return>Return to drone view</button>
      </div>
      <footer class="camera-preview-footer">
        <div class="camera-preview-legend" data-preview-legend>
          <span>LOW</span><i aria-hidden="true"></i><span>HIGH</span>
        </div>
        <span class="camera-preview-palette" data-preview-palette>IRONBOW</span>
      </footer>
    </section>
  `;
  container.appendChild(root);

  const panel = root.querySelector<HTMLElement>('.camera-preview-panel')!;
  const viewport = root.querySelector<HTMLElement>('[data-preview-viewport]')!;
  const shades = {
    top: root.querySelector<HTMLElement>('[data-preview-shade="top"]')!,
    bottom: root.querySelector<HTMLElement>('[data-preview-shade="bottom"]')!,
    left: root.querySelector<HTMLElement>('[data-preview-shade="left"]')!,
    right: root.querySelector<HTMLElement>('[data-preview-shade="right"]')!,
  };
  const eyebrow = root.querySelector<HTMLElement>('[data-preview-eyebrow]')!;
  const statusText = root.querySelector<HTMLElement>('[data-preview-status-text]')!;
  const status = root.querySelector<HTMLElement>('[data-preview-status]')!;
  const liveText = root.querySelector<HTMLElement>('[data-preview-live-text]')!;
  const live = root.querySelector<HTMLElement>('[data-preview-live]')!;
  const legend = root.querySelector<HTMLElement>('[data-preview-legend]')!;
  const legendBar = legend.querySelector<HTMLElement>('i')!;
  const palette = root.querySelector<HTMLElement>('[data-preview-palette]')!;
  const minimizeButton = root.querySelector<HTMLButtonElement>('[data-preview-minimize]')!;
  const expandButton = root.querySelector<HTMLButtonElement>('[data-preview-expand]')!;
  const closeButton = root.querySelector<HTMLButtonElement>('[data-preview-close]')!;
  const returnButton = root.querySelector<HTMLButtonElement>('[data-preview-return]')!;

  legendBar.style.background = IRONBOW_CSS;

  let isOpen = false;
  let mode: CameraPreviewMode = 'thermal';
  let expanded = false;
  let minimized = false;
  let anchor: THREE.Object3D | undefined;
  let renderCount = 0;
  let lastRenderer: THREE.WebGLRenderer | undefined = renderer;
  let lastScene: THREE.Scene | undefined = scene;
  let lastRect: PreviewRect | undefined;
  let thermalGain = 1;
  let targetDirty = true;
  let frameCounter = 0;
  let updateEveryFrame = false;
  let previewWarmed = false;
  let previewWarmup: Promise<void> | undefined;
  let targetWidth: number = PIP_TARGET.width;
  let targetHeight: number = PIP_TARGET.height;
  let lastRenderMs = 0;
  let averageRenderMs = 0;
  let renderSamples = 0;
  let lastTargetMs = 0;
  let averageTargetMs = 0;
  let targetSamples = 0;
  const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.025, 80);

  // The preview is rendered at its own resolution, independently of the DOM
  // panel size. The panel shows this texture through a fullscreen quad, so an
  // expanded preview is never an upscaled copy of the small preview.
  const previewTarget = new THREE.WebGLRenderTarget(PIP_TARGET.width, PIP_TARGET.height, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
    depthBuffer: true,
    stencilBuffer: false,
    generateMipmaps: false,
  });
  previewTarget.texture.generateMipmaps = false;
  previewTarget.texture.minFilter = THREE.LinearFilter;
  previewTarget.texture.magFilter = THREE.LinearFilter;
  previewTarget.texture.wrapS = THREE.ClampToEdgeWrapping;
  previewTarget.texture.wrapT = THREE.ClampToEdgeWrapping;

  const overlayScene = new THREE.Scene();
  const overlayCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const overlayMaterial = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: previewTarget.texture } },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      varying vec2 vUv;
      void main() {
        gl_FragColor = texture2D(tDiffuse, vUv);
        #include <colorspace_fragment>
      }
    `,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const overlayQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), overlayMaterial);
  overlayQuad.frustumCulled = false;
  overlayScene.add(overlayQuad);

  function updateChrome(): void {
    const copy = modeCopy(mode);
    root.classList.toggle('mode-thermal', mode === 'thermal');
    root.classList.toggle('mode-rgb', mode === 'rgb');
    root.classList.toggle('mode-gimbal', mode === 'gimbal');
    root.classList.toggle('mode-multispectral', mode === 'multispectral');
    root.classList.toggle('is-expanded', expanded);
    root.classList.toggle('is-minimized', minimized);
    eyebrow.textContent = copy.eyebrow;
    statusText.textContent = copy.status;
    status.classList.toggle('is-simulated', copy.simulated);
    liveText.textContent = copy.live;
    live.classList.toggle('is-simulated', copy.simulated);
    palette.textContent = copy.palette;
    legend.hidden = !copy.thermal;
    returnButton.hidden = !expanded;
    minimizeButton.textContent = minimized ? '□' : '–';
    minimizeButton.setAttribute('aria-label', minimized ? 'Restore camera preview' : 'Minimize camera preview');
    expandButton.hidden = minimized;
    expandButton.textContent = expanded ? '⤡' : '⤢';
    expandButton.setAttribute('aria-label', expanded ? 'Return to picture-in-picture' : 'Expand camera preview');
    for (const shade of Object.values(shades)) shade.hidden = !expanded;
    if (expanded) {
      sizeExpandedViewport();
      positionShades();
    } else {
      viewport.style.width = '';
      viewport.style.height = '';
      viewport.style.aspectRatio = '';
    }
  }

  function sizeExpandedViewport(): void {
    const bounds = container.getBoundingClientRect();
    const maxWidth = Math.max(320, bounds.width * 0.96);
    // Leave room for the header and footer inside the 3D viewer.
    const maxViewportHeight = Math.max(180, bounds.height * 0.9 - 60);
    let width = Math.min(maxWidth, maxViewportHeight * 16 / 9);
    let height = width * 9 / 16;
    if (height > maxViewportHeight) {
      height = maxViewportHeight;
      width = height * 16 / 9;
    }
    viewport.style.width = `${Math.round(width)}px`;
    viewport.style.height = `${Math.round(height)}px`;
    viewport.style.aspectRatio = 'auto';
  }

  function positionShades(): void {
    if (!expanded) {
      for (const shade of Object.values(shades)) shade.hidden = true;
      return;
    }
    const rootRect = root.getBoundingClientRect();
    const panelRect = panel.getBoundingClientRect();
    const top = Math.max(0, panelRect.top - rootRect.top);
    const left = Math.max(0, panelRect.left - rootRect.left);
    const right = Math.max(0, rootRect.right - panelRect.right);
    const bottom = Math.max(0, rootRect.bottom - panelRect.bottom);
    const width = rootRect.width;
    shades.top.style.cssText = `left:0;top:0;width:${width}px;height:${top}px;`;
    shades.bottom.style.cssText = `left:0;top:${top + panelRect.height}px;width:${width}px;height:${bottom}px;`;
    shades.left.style.cssText = `left:0;top:${top}px;width:${left}px;height:${panelRect.height}px;`;
    shades.right.style.cssText = `left:${left + panelRect.width}px;top:${top}px;width:${right}px;height:${panelRect.height}px;`;
    for (const [name, shade] of Object.entries(shades)) {
      shade.hidden = false;
      shade.dataset.side = name;
    }
  }

  function open(nextMode: CameraPreviewMode, nextAnchor: THREE.Object3D): void {
    mode = nextMode;
    anchor = nextAnchor;
    isOpen = true;
    expanded = false;
    minimized = false;
    renderCount = 0;
    thermalGain = 1;
    lastScene = scene;
    lastRect = undefined;
    targetDirty = true;
    frameCounter = 0;
    root.hidden = false;
    updateChrome();
  }

  function setMode(nextMode: CameraPreviewMode): void {
    if (mode === nextMode) return;
    mode = nextMode;
    targetDirty = true;
    updateChrome();
  }

  function close(): void {
    isOpen = false;
    expanded = false;
    minimized = false;
    anchor = undefined;
    root.hidden = true;
    lastRect = undefined;
    targetDirty = true;
    updateChrome();
  }

  function getPreviewRect(): PreviewRect | undefined {
    if (!isOpen || minimized) return undefined;
    const canvasRect = renderer.domElement.getBoundingClientRect();
    const rect = viewport.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8) return undefined;
    const x = rect.left - canvasRect.left;
    const y = canvasRect.bottom - rect.bottom;
    const width = Math.min(rect.width, canvasRect.width - x);
    const height = Math.min(rect.height, canvasRect.height - y);
    if (width < 8 || height < 8) return undefined;
    return { x, y, width, height };
  }

  function updateCamera(aspect: number): boolean {
    if (!anchor) return false;
    anchor.updateWorldMatrix(true, false);
    anchor.getWorldPosition(camera.position);
    anchor.getWorldDirection(FORWARD);
    camera.position.addScaledVector(FORWARD, 0.014);
    anchor.getWorldQuaternion(camera.quaternion);
    camera.quaternion.multiply(FLIP_Y);
    camera.fov = expanded ? 34 : 40;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    return true;
  }

  function captureRendererState(): RendererState {
    const viewportState = new THREE.Vector4();
    const scissorState = new THREE.Vector4();
    renderer.getViewport(viewportState);
    renderer.getScissor(scissorState);
    const clearColor = new THREE.Color();
    renderer.getClearColor(clearColor);
    return {
      renderTarget: renderer.getRenderTarget(),
      viewport: viewportState,
      scissor: scissorState,
      scissorTest: renderer.getScissorTest(),
      autoClear: renderer.autoClear,
      clearColor,
      clearAlpha: renderer.getClearAlpha(),
    };
  }

  function restoreRendererState(state: RendererState): void {
    renderer.setRenderTarget(state.renderTarget);
    renderer.setViewport(state.viewport.x, state.viewport.y, state.viewport.z, state.viewport.w);
    renderer.setScissor(state.scissor.x, state.scissor.y, state.scissor.z, state.scissor.w);
    renderer.setScissorTest(state.scissorTest);
    renderer.autoClear = state.autoClear;
    renderer.setClearColor(state.clearColor, state.clearAlpha);
  }

  function renderTargetScene(
    previewRenderer: THREE.WebGLRenderer,
    targetScene: THREE.Scene,
    width: number,
    height: number,
  ): void {
    if (previewTarget.width !== width || previewTarget.height !== height) {
      previewTarget.setSize(width, height);
      overlayMaterial.uniforms.tDiffuse.value = previewTarget.texture;
      targetWidth = width;
      targetHeight = height;
    }
    if (!updateCamera(width / height)) return;

    previewRenderer.setRenderTarget(previewTarget);
    previewRenderer.setViewport(0, 0, width, height);
    previewRenderer.setScissorTest(false);
    previewRenderer.autoClear = false;
    previewRenderer.setClearColor(
      mode === 'thermal' ? THERMAL_BACKGROUND : PREVIEW_BACKGROUND,
      1,
    );
    previewRenderer.clear(true, true, true);

    if (mode === 'thermal') {
      ensureThermalSceneAttributes(targetScene);
      const previousBackground = targetScene.background;
      const previousFog = targetScene.fog;
      const previousOverride = targetScene.overrideMaterial;
      const hidden: THREE.Object3D[] = [];
      targetScene.traverse((part) => {
        if ((part instanceof THREE.Line || part instanceof THREE.Points) && part.visible) {
          part.visible = false;
          hidden.push(part);
        }
      });
      try {
        targetScene.background = THERMAL_BACKGROUND;
        targetScene.fog = null;
        targetScene.overrideMaterial = thermalOverrideMaterial;
        applyThermalGain(thermalGain);
        setThermalTime(performance.now() / 1000);
        previewRenderer.render(targetScene, camera);
      } finally {
        targetScene.overrideMaterial = previousOverride;
        targetScene.background = previousBackground;
        targetScene.fog = previousFog;
        for (const part of hidden) part.visible = true;
      }
    } else {
      previewRenderer.render(targetScene, camera);
    }
  }

  function drawOverlay(previewRenderer: THREE.WebGLRenderer, rect: PreviewRect): void {
    previewRenderer.setRenderTarget(null);
    previewRenderer.autoClear = false;
    previewRenderer.setScissorTest(true);
    previewRenderer.setViewport(rect.x, rect.y, rect.width, rect.height);
    previewRenderer.setScissor(rect.x, rect.y, rect.width, rect.height);
    previewRenderer.render(overlayScene, overlayCamera);
  }

  function renderFrame(
    previewRenderer: THREE.WebGLRenderer,
    targetScene: THREE.Scene,
    forceTarget = false,
  ): void {
    if (!isOpen || minimized) return;
    lastRenderer = previewRenderer;
    lastScene = targetScene;
    const rect = getPreviewRect();
    if (!rect) return;
    lastRect = rect;

    const started = performance.now();
    const state = captureRendererState();
    const target = expanded ? EXPANDED_TARGET : PIP_TARGET;
    const shouldUpdate = forceTarget || targetDirty || !expanded
      || updateEveryFrame || frameCounter % 2 === 0;
    try {
      if (shouldUpdate) {
        const targetStarted = performance.now();
        renderTargetScene(previewRenderer, targetScene, target.width, target.height);
        const targetElapsed = performance.now() - targetStarted;
        lastTargetMs = targetElapsed;
        averageTargetMs = targetSamples === 0
          ? targetElapsed
          : averageTargetMs * 0.8 + targetElapsed * 0.2;
        targetSamples++;
        targetDirty = false;
        renderCount++;
      }
      drawOverlay(previewRenderer, rect);
    } finally {
      restoreRendererState(state);
    }
    const elapsed = performance.now() - started;
    lastRenderMs = elapsed;
    averageRenderMs = renderSamples === 0
      ? elapsed
      : averageRenderMs * 0.8 + elapsed * 0.2;
    renderSamples++;
    frameCounter++;
  }

  function render(previewRenderer: THREE.WebGLRenderer, targetScene: THREE.Scene): void {
    renderFrame(previewRenderer, targetScene, false);
  }

  /**
   * Compile the preview target's render-target shader variants before the user
   * opens the live feed. The work is offscreen, uses the existing renderer and
   * target, and does not create a second context or requestAnimationFrame loop.
   * It is scheduled by the scene only after camera/gimbal selection is stable.
   */
  function warmup(previewRenderer: THREE.WebGLRenderer, targetScene: THREE.Scene): Promise<void> {
    if (previewWarmed) return Promise.resolve();
    if (previewWarmup) return previewWarmup;
    previewWarmup = (async () => {
      const state = captureRendererState();
      try {
        targetScene.updateMatrixWorld(true);
        previewRenderer.setRenderTarget(previewTarget);
        previewRenderer.setViewport(0, 0, PIP_TARGET.width, PIP_TARGET.height);
        previewRenderer.setScissorTest(false);
        // The preview camera is not anchored yet; compilation is view-independent.
        await previewRenderer.compileAsync(targetScene, camera);
        // The overlay is drawn to the canvas, so compile its canvas variant with
        // the default render target restored.
        previewRenderer.setRenderTarget(null);
        await previewRenderer.compileAsync(overlayScene, overlayCamera);
        previewWarmed = true;
      } catch (error) {
        console.warn('Camera preview shader warm-up was unavailable.', error);
      } finally {
        restoreRendererState(state);
        previewWarmup = undefined;
      }
    })();
    return previewWarmup;
  }

  function samplePixels(): PreviewPixelSample | undefined {
    if (!isOpen || minimized || !lastRenderer || !lastScene) return undefined;
    // Force a fresh target and overlay before reading; this keeps the sample
    // valid even when the browser does not preserve the WebGL back buffer.
    renderFrame(lastRenderer, lastScene, true);
    if (!lastRect) return undefined;
    const gl = lastRenderer.getContext();
    const ratio = lastRenderer.getPixelRatio();
    const x = Math.max(0, Math.round(lastRect.x * ratio));
    const y = Math.max(0, Math.round(lastRect.y * ratio));
    const width = Math.max(1, Math.round(lastRect.width * ratio));
    const height = Math.max(1, Math.round(lastRect.height * ratio));
    const data = new Uint8Array(width * height * 4);
    gl.readPixels(x, y, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
    return { width, height, data };
  }

  function restorePip(): void {
    expanded = false;
    minimized = false;
    targetDirty = true;
    updateChrome();
  }

  function setExpanded(nextExpanded: boolean): void {
    if (!isOpen) return;
    expanded = nextExpanded;
    if (expanded) minimized = false;
    targetDirty = true;
    updateChrome();
  }

  function toggleExpanded(): boolean {
    if (!isOpen) return false;
    setExpanded(!expanded);
    return expanded;
  }

  function setMinimized(nextMinimized: boolean): void {
    if (!isOpen) return;
    minimized = nextMinimized;
    if (minimized) expanded = false;
    targetDirty = true;
    updateChrome();
  }

  minimizeButton.addEventListener('click', () => {
    if (!isOpen) return;
    setMinimized(!minimized);
  });
  expandButton.addEventListener('click', () => {
    if (!isOpen) return;
    toggleExpanded();
  });
  closeButton.addEventListener('click', close);
  returnButton.addEventListener('click', restorePip);
  for (const shade of Object.values(shades)) {
    shade.addEventListener('click', restorePip);
  }

  const resize = (): void => {
    if (expanded) {
      sizeExpandedViewport();
      positionShades();
    }
  };

  return {
    open,
    close,
    setMode,
    setAnchor(nextAnchor) { anchor = nextAnchor; },
    setExpanded,
    toggleExpanded,
    setMinimized,
    setSmoothMotion(enabled) { updateEveryFrame = enabled; },
    setThermalGain(value) {
      thermalGain = THREE.MathUtils.clamp(value, 0, 2);
      applyThermalGain(thermalGain);
    },
    render,
    warmup,
    resize,
    samplePixels,
    get isOpen() { return isOpen; },
    get isExpanded() { return expanded; },
    get isMinimized() { return minimized; },
    get mode() { return mode; },
    get renderCount() { return renderCount; },
    get camera() { return camera; },
    get anchor() { return anchor; },
    get root() { return root; },
    get viewport() { return viewport; },
    get targetWidth() { return targetWidth; },
    get targetHeight() { return targetHeight; },
    get lastRenderMs() { return lastRenderMs; },
    get averageRenderMs() { return averageRenderMs; },
    get lastTargetMs() { return lastTargetMs; },
    get averageTargetMs() { return averageTargetMs; },
    get state(): CameraPreviewState {
      return {
        open: isOpen,
        mode,
        expanded,
        minimized,
        renderCount,
        thermalActive: isOpen && mode === 'thermal' && !minimized,
        cameraPosition: camera.position.toArray() as [number, number, number],
        targetWidth,
        targetHeight,
        lastRenderMs,
        averageRenderMs,
        lastTargetMs,
        averageTargetMs,
      };
    },
  };
}
