import * as THREE from 'three';
import {
  VEGA_FIELD_BOUNDARY,
  VEGA_FIELD_COVERAGE_WIDTH,
  getVegaFieldRouteSamples,
} from './vegaFieldDemoData';

type XZPoint = readonly [number, number];

export interface VegaFieldOverlayProgress {
  boundaryReveal: number;
  routeReveal: number;
  coverageProgress: number;
  elapsed: number;
}

export interface VegaFieldOverlays {
  readonly root: THREE.Group;
  readonly boundaryFill: THREE.Mesh;
  readonly boundaryOutline: THREE.Mesh;
  readonly routePattern: THREE.Mesh;
  readonly coverageHighlight: THREE.Mesh;
  readonly recognitionIndicators: THREE.Group;
  setState(progress: VegaFieldOverlayProgress): void;
  dispose(): void;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
}

function smooth(value: number): number {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
}

function subdividePath(
  points: readonly XZPoint[],
  maxStep: number,
  closed: boolean,
): XZPoint[] {
  const source = closed ? [...points, points[0]] : [...points];
  if (source.length < 2) return source;
  const result: XZPoint[] = [source[0]];
  for (let index = 1; index < source.length; index++) {
    const [x0, z0] = source[index - 1];
    const [x1, z1] = source[index];
    const length = Math.hypot(x1 - x0, z1 - z0);
    const steps = Math.max(1, Math.ceil(length / maxStep));
    for (let step = 1; step <= steps; step++) {
      const t = step / steps;
      result.push([x0 + (x1 - x0) * t, z0 + (z1 - z0) * t]);
    }
  }
  return result;
}

function createRibbonGeometry(
  path: readonly XZPoint[],
  width: number,
  y: number,
): { geometry: THREE.BufferGeometry; segments: number } {
  const positions: number[] = [];
  const indices: number[] = [];
  const half = width / 2;
  for (let index = 0; index < path.length; index++) {
    const current = path[index];
    const previous = index > 0 ? path[index - 1] : current;
    const next = index < path.length - 1 ? path[index + 1] : current;
    let dx = next[0] - previous[0];
    let dz = next[1] - previous[1];
    const length = Math.hypot(dx, dz);
    if (length > 1e-8) {
      dx /= length;
      dz /= length;
    } else {
      dx = 0;
      dz = 1;
    }
    const nx = -dz * half;
    const nz = dx * half;
    positions.push(
      current[0] + nx, y, current[1] + nz,
      current[0] - nx, y, current[1] - nz,
    );
    if (index < path.length - 1) {
      const base = index * 2;
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return { geometry, segments: Math.max(0, path.length - 1) };
}

function createBoundaryFillGeometry(polygon: readonly XZPoint[], y: number): THREE.BufferGeometry {
  const contour = polygon.map(([x, z]) => new THREE.Vector2(x, z));
  const triangles = THREE.ShapeUtils.triangulateShape(contour, []);
  const positions: number[] = [];
  for (const [x, z] of polygon) positions.push(x, y, z);
  const indices: number[] = [];
  for (const triangle of triangles) {
    indices.push(triangle[0], triangle[2], triangle[1]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

export function createVegaFieldOverlays(): VegaFieldOverlays {
  const root = new THREE.Group();
  root.name = 'VegaFieldOverlays';
  root.userData.simulatedFieldOverlay = true;

  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();

  // Very subtle translucent field highlight so terrain/crops stay readable.
  const fillGeometry = createBoundaryFillGeometry(VEGA_FIELD_BOUNDARY, 0.095);
  geometries.add(fillGeometry);
  const fillMaterial = new THREE.MeshBasicMaterial({
    name: 'VegaFieldBoundaryHighlightFillMaterial',
    color: 0x4fd68c,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  materials.add(fillMaterial);
  const boundaryFill = new THREE.Mesh(fillGeometry, fillMaterial);
  boundaryFill.name = 'VegaFieldBoundaryHighlightFill';
  boundaryFill.renderOrder = 3;
  boundaryFill.visible = false;
  boundaryFill.userData.role = 'simulated-subtle-field-highlight';
  root.add(boundaryFill);

  // Thin green field boundary outline (adapted to remain visible at the
  // enlarged 85 m field scale while preserving the subtle overlay language).
  const boundaryPath = subdividePath(VEGA_FIELD_BOUNDARY, 0.45, true);
  const boundaryRibbon = createRibbonGeometry(boundaryPath, 0.3, 0.145);
  geometries.add(boundaryRibbon.geometry);
  const boundaryMaterial = new THREE.MeshBasicMaterial({
    name: 'VegaFieldBoundaryOutlineMaterial',
    color: 0x66dd97,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  materials.add(boundaryMaterial);
  const boundaryOutline = new THREE.Mesh(boundaryRibbon.geometry, boundaryMaterial);
  boundaryOutline.name = 'VegaFieldBoundaryOutline';
  boundaryOutline.renderOrder = 6;
  boundaryOutline.visible = false;
  boundaryOutline.userData.role = 'simulated-green-field-boundary';
  root.add(boundaryOutline);

  // Thin illustrative route line (pre-authored coverage pattern).
  const routePath = getVegaFieldRouteSamples();
  const routeRibbon = createRibbonGeometry(routePath, 0.18, 0.135);
  geometries.add(routeRibbon.geometry);
  const routeMaterial = new THREE.MeshBasicMaterial({
    name: 'VegaFieldRoutePatternMaterial',
    color: 0x9bd7e8,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  materials.add(routeMaterial);
  const routePattern = new THREE.Mesh(routeRibbon.geometry, routeMaterial);
  routePattern.name = 'VegaFieldRoutePattern';
  routePattern.renderOrder = 5;
  routePattern.visible = false;
  routePattern.userData.role = 'illustrative-coverage-pattern';
  root.add(routePattern);

  // Gentle gradual coverage visualization with the terrain still visible.
  const coverageRibbon = createRibbonGeometry(routePath, VEGA_FIELD_COVERAGE_WIDTH, 0.12);
  geometries.add(coverageRibbon.geometry);
  const coverageMaterial = new THREE.MeshBasicMaterial({
    name: 'VegaFieldCoverageHighlightMaterial',
    color: 0x50cf88,
    transparent: true,
    opacity: 0.11,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  materials.add(coverageMaterial);
  const coverageHighlight = new THREE.Mesh(coverageRibbon.geometry, coverageMaterial);
  coverageHighlight.name = 'VegaFieldCoverageHighlight';
  coverageHighlight.renderOrder = 4;
  coverageHighlight.visible = false;
  coverageHighlight.userData.role = 'simulated-visited-coverage';
  root.add(coverageHighlight);

  // Small unobtrusive recognition indicators at boundary corners.
  const recognitionIndicators = new THREE.Group();
  recognitionIndicators.name = 'VegaFieldRecognitionIndicators';
  recognitionIndicators.userData.role = 'simulated-recognition-indicators';
  const indicatorGeometry = new THREE.RingGeometry(0.2, 0.34, 18);
  indicatorGeometry.rotateX(-Math.PI / 2);
  geometries.add(indicatorGeometry);
  const indicatorMaterial = new THREE.MeshBasicMaterial({
    name: 'VegaFieldRecognitionIndicatorMaterial',
    color: 0xa5efc0,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  materials.add(indicatorMaterial);
  const indicators: THREE.Mesh[] = [];
  VEGA_FIELD_BOUNDARY.forEach(([x, z], index) => {
    const indicator = new THREE.Mesh(indicatorGeometry, indicatorMaterial);
    indicator.name = `VegaFieldRecognitionIndicator_${String(index + 1).padStart(2, '0')}`;
    indicator.position.set(x, 0.162, z);
    indicator.renderOrder = 7;
    indicator.visible = false;
    indicator.scale.setScalar(0.01);
    recognitionIndicators.add(indicator);
    indicators.push(indicator);
  });
  recognitionIndicators.visible = false;
  root.add(recognitionIndicators);

  let disposed = false;

  const setState = (progress: VegaFieldOverlayProgress): void => {
    if (disposed) return;
    const boundaryReveal = clamp01(progress.boundaryReveal);
    const routeReveal = clamp01(progress.routeReveal);
    const coverageProgress = clamp01(progress.coverageProgress);
    const elapsed = Number.isFinite(progress.elapsed) ? progress.elapsed : 0;

    boundaryOutline.visible = boundaryReveal > 0.001;
    const boundarySegments = Math.floor(boundaryRibbon.segments * boundaryReveal);
    boundaryOutline.geometry.setDrawRange(0, boundaryReveal >= 0.999
      ? boundaryRibbon.segments * 6
      : Math.max(0, boundarySegments) * 6);
    boundaryMaterial.opacity = boundaryOutline.visible
      ? (0.58 + 0.055 * (0.5 + 0.5 * Math.sin(elapsed * 2.6)))
        * smooth(boundaryReveal * 1.8 + 0.2)
      : 0;

    boundaryFill.visible = boundaryReveal > 0.001;
    fillMaterial.opacity = boundaryFill.visible
      ? 0.052 * smooth((boundaryReveal - 0.1) / 0.9)
        + 0.008 * (0.5 + 0.5 * Math.sin(elapsed * 1.7))
      : 0;

    routePattern.visible = routeReveal > 0.001;
    const routeSegments = Math.floor(routeRibbon.segments * routeReveal);
    routePattern.geometry.setDrawRange(0, routeReveal >= 0.999
      ? routeRibbon.segments * 6
      : Math.max(0, routeSegments) * 6);
    routeMaterial.opacity = routePattern.visible
      ? 0.46 + 0.05 * (0.5 + 0.5 * Math.sin(elapsed * 2.2))
      : 0;

    coverageHighlight.visible = coverageProgress > 0.001;
    const coverageSegments = Math.floor(coverageRibbon.segments * coverageProgress);
    coverageHighlight.geometry.setDrawRange(0, coverageProgress >= 0.999
      ? coverageRibbon.segments * 6
      : Math.max(0, coverageSegments) * 6);
    coverageMaterial.opacity = coverageHighlight.visible
      ? 0.105 + 0.015 * (0.5 + 0.5 * Math.sin(elapsed * 2.0))
      : 0;

    recognitionIndicators.visible = boundaryReveal > 0.04;
    indicatorMaterial.opacity = recognitionIndicators.visible
      ? (0.44 + 0.06 * (0.5 + 0.5 * Math.sin(elapsed * 3.0))) * smooth(boundaryReveal * 1.4)
      : 0;
    indicators.forEach((indicator, index) => {
      const delayed = clamp01((boundaryReveal - index * 0.025) / 0.28);
      const reveal = smooth(delayed);
      indicator.visible = recognitionIndicators.visible && reveal > 0.01;
      indicator.scale.setScalar(0.55 + reveal * 0.65);
    });
  };

  setState({ boundaryReveal: 0, routeReveal: 0, coverageProgress: 0, elapsed: 0 });

  return {
    root,
    boundaryFill,
    boundaryOutline,
    routePattern,
    coverageHighlight,
    recognitionIndicators,
    setState,
    dispose() {
      if (disposed) return;
      disposed = true;
      root.removeFromParent();
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
      geometries.clear();
      materials.clear();
    },
  };
}
