import {
  getVegaFieldRouteSamples,
  sampleVegaFieldRoute,
  VEGA_FIELD_BOUNDARY,
  VEGA_FIELD_LANDING_POINT,
  VEGA_FIELD_NEIGHBOR_PARCELS,
} from '../three/demos/vegaFieldDemoData';
import {
  VEGETATION_CONDITION_SCAN_BANDS,
  VEGETATION_PROBLEM_REGIONS,
  getVegetationConditionCanvas,
} from '../three/demos/vegetationConditionMap';

export type MinimapPoint = readonly [number, number];
export type MinimapProjector = (x: number, z: number) => [number, number];

export const VEGA_FIELD_MINIMAP_WIDTH = 480;
export const VEGA_FIELD_MINIMAP_HEIGHT = 320;

const MINIMAP_ROUTE = getVegaFieldRouteSamples();

export function createVegaFieldMinimapProject(
  width: number,
  height: number,
  padding: number,
): MinimapProjector {
  const allPoints: MinimapPoint[] = [
    ...VEGA_FIELD_BOUNDARY,
    [VEGA_FIELD_LANDING_POINT.x, VEGA_FIELD_LANDING_POINT.z],
  ];
  const minX = Math.min(...allPoints.map((point) => point[0])) - 3.2;
  const maxX = Math.max(...allPoints.map((point) => point[0])) + 3.2;
  const minZ = Math.min(...allPoints.map((point) => point[1])) - 3.2;
  const maxZ = Math.max(...allPoints.map((point) => point[1])) + 3.2;
  const scale = Math.min(
    (width - padding * 2) / (maxX - minX),
    (height - padding * 2) / (maxZ - minZ),
  );
  return (x, z) => [
    width / 2 + (x - (minX + maxX) / 2) * scale,
    height / 2 - (z - (minZ + maxZ) / 2) * scale,
  ];
}

export function drawVegaFieldMinimapBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  project: MinimapProjector,
): void {
  ctx.clearRect(0, 0, width, height);
  const background = ctx.createLinearGradient(0, 0, 0, height);
  background.addColorStop(0, '#10261b');
  background.addColorStop(1, '#0a1711');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = 'rgba(137, 190, 153, 0.11)';
  ctx.lineWidth = 1;
  for (let x = 40; x < width; x += 60) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 30; y < height; y += 60) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  for (const parcel of VEGA_FIELD_NEIGHBOR_PARCELS) {
    ctx.beginPath();
    parcel.forEach(([x, z], index) => {
      const [px, py] = project(x, z);
      if (index === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.fillStyle = 'rgba(112, 151, 92, 0.10)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(158, 186, 136, 0.28)';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 7]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function boundaryPoints(project: MinimapProjector): Array<[number, number]> {
  return VEGA_FIELD_BOUNDARY.map(([x, z]) => project(x, z));
}

export function drawVegaFieldMinimapField(
  ctx: CanvasRenderingContext2D,
  project: MinimapProjector,
  boundaryReveal: number,
): void {
  const points = boundaryPoints(project);
  ctx.beginPath();
  points.forEach(([px, py], index) => {
    if (index === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.fillStyle = `rgba(88, 207, 140, ${0.025 + boundaryReveal * 0.055})`;
  ctx.fill();

  if (boundaryReveal <= 0.001) return;
  const perimeter = VEGA_FIELD_BOUNDARY.map((point, index) => {
    const next = VEGA_FIELD_BOUNDARY[(index + 1) % VEGA_FIELD_BOUNDARY.length];
    return Math.hypot(next[0] - point[0], next[1] - point[1]);
  });
  let remaining = perimeter.reduce((sum, value) => sum + value, 0) * boundaryReveal;
  ctx.beginPath();
  let started = false;
  for (let index = 0; index < VEGA_FIELD_BOUNDARY.length && remaining > 0; index++) {
    const [ax, ay] = points[index];
    const [bx, by] = points[(index + 1) % points.length];
    const length = perimeter[index];
    const fraction = Math.min(1, remaining / Math.max(length, 1e-6));
    const ex = ax + (bx - ax) * fraction;
    const ey = ay + (by - ay) * fraction;
    if (!started) {
      ctx.moveTo(ax, ay);
      started = true;
    }
    ctx.lineTo(ex, ey);
    remaining -= length;
  }
  ctx.strokeStyle = 'rgba(126, 222, 164, 0.92)';
  ctx.lineWidth = 2.2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(111, 224, 160, 0.35)';
  ctx.shadowBlur = 4;
  ctx.stroke();
  ctx.shadowBlur = 0;

  const indicatorReveal = Math.min(1, boundaryReveal * 1.4);
  for (const [px, py] of points) {
    ctx.beginPath();
    ctx.arc(px, py, 3.2, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(170, 240, 198, ${0.65 * indicatorReveal})`;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
}

export function drawVegaFieldMinimapRoute(
  ctx: CanvasRenderingContext2D,
  project: MinimapProjector,
  routeReveal: number,
): void {
  if (routeReveal <= 0.001) return;
  const totalSegments = MINIMAP_ROUTE.length - 1;
  const revealedSegments = totalSegments * routeReveal;
  ctx.beginPath();
  const pointsToDraw = Math.max(2, Math.ceil(revealedSegments) + 1);
  for (let index = 0; index < pointsToDraw && index < MINIMAP_ROUTE.length; index++) {
    const [x, z] = MINIMAP_ROUTE[index];
    const [px, py] = project(x, z);
    if (index === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = 'rgba(155, 215, 232, 0.5)';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([5, 5]);
  ctx.stroke();
  ctx.setLineDash([]);
}

export function drawVegaFieldMinimapCoverage(
  ctx: CanvasRenderingContext2D,
  project: MinimapProjector,
  coverageProgress: number,
): void {
  if (coverageProgress <= 0.001) return;
  const steps = Math.max(3, Math.ceil(coverageProgress * 140));
  ctx.beginPath();
  for (let index = 0; index <= steps; index++) {
    const routeProgress = (index / steps) * coverageProgress;
    const sample = sampleVegaFieldRoute(routeProgress);
    const [px, py] = project(sample.x, sample.z);
    if (index === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = 'rgba(80, 207, 136, 0.12)';
  ctx.lineWidth = 11;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.strokeStyle = 'rgba(137, 230, 174, 0.62)';
  ctx.lineWidth = 1.8;
  ctx.stroke();
}

function vegaFieldMinimapRect(project: MinimapProjector): {
  left: number; top: number; width: number; height: number;
} {
  const xs = VEGA_FIELD_BOUNDARY.map((point) => point[0]);
  const zs = VEGA_FIELD_BOUNDARY.map((point) => point[1]);
  const [left, top] = project(Math.min(...xs), Math.max(...zs));
  const [right, bottom] = project(Math.max(...xs), Math.min(...zs));
  return { left, top, width: right - left, height: bottom - top };
}

/**
 * Draw the cached simulated vegetation condition map clipped to the scanned
 * raster region. Scan bands are south-to-north with alternating west/east
 * sweep, matching the field overlay shader.
 */
export function drawVegaFieldMinimapScan(
  ctx: CanvasRenderingContext2D,
  project: MinimapProjector,
  scanProgress: number,
  alpha: number,
): void {
  if (scanProgress <= 0.001 || alpha <= 0.002) return;
  const cached = getVegetationConditionCanvas(192);
  if (!cached) return;
  const rect = vegaFieldMinimapRect(project);
  const scaled = Math.max(0, Math.min(1, scanProgress)) * VEGETATION_CONDITION_SCAN_BANDS;
  const fullBands = Math.min(VEGETATION_CONDITION_SCAN_BANDS, Math.floor(scaled));
  const fraction = Math.max(0, Math.min(1, scaled - fullBands));
  const bandHeight = rect.height / VEGETATION_CONDITION_SCAN_BANDS;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha)) * 0.88;
  // Full bands from south (canvas bottom) upward.
  for (let band = 0; band < fullBands; band++) {
    const clipTop = rect.top + rect.height - (band + 1) * bandHeight;
    ctx.save();
    ctx.beginPath();
    ctx.rect(rect.left, clipTop, rect.width, bandHeight + 0.5);
    ctx.clip();
    ctx.drawImage(cached.canvas, rect.left, rect.top, rect.width, rect.height);
    ctx.restore();
  }
  if (fraction > 0 && fullBands < VEGETATION_CONDITION_SCAN_BANDS) {
    const band = fullBands;
    const clipTop = rect.top + rect.height - (band + 1) * bandHeight;
    const width = rect.width * fraction;
    const clipLeft = band % 2 === 0 ? rect.left : rect.left + rect.width - width;
    ctx.save();
    ctx.beginPath();
    ctx.rect(clipLeft, clipTop, width, bandHeight + 0.5);
    ctx.clip();
    ctx.drawImage(cached.canvas, rect.left, rect.top, rect.width, rect.height);
    ctx.restore();
  }
  // Subtle field boundary over the scanned colors.
  ctx.beginPath();
  const corners = boundaryPoints(project);
  corners.forEach(([px, py], index) => {
    if (index === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.strokeStyle = 'rgba(190, 230, 205, 0.28)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

export function drawVegaFieldMinimapProblemMarkers(
  ctx: CanvasRenderingContext2D,
  project: MinimapProjector,
  problemReveal: number,
): void {
  if (problemReveal <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, problemReveal));
  for (const region of VEGETATION_PROBLEM_REGIONS) {
    const [px, py] = project(region.x, region.z);
    const radius = Math.max(3.2, region.radiusMeters * 0.55);
    ctx.beginPath();
    ctx.arc(px, py, radius, 0, Math.PI * 2);
    ctx.strokeStyle = region.colorHex;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(px, py, 2.0, 0, Math.PI * 2);
    ctx.fillStyle = region.colorHex;
    ctx.fill();
  }
  ctx.restore();
}

export function drawVegaFieldMinimapDrone(
  ctx: CanvasRenderingContext2D,
  project: MinimapProjector,
  state: {
    droneFieldPosition: readonly [number, number, number];
    droneHeading: number;
    paused?: boolean;
    completed?: boolean;
    completeLabel?: string;
  },
): void {
  const [dx, dy] = project(state.droneFieldPosition[0], state.droneFieldPosition[2]);
  const heading = state.droneHeading;
  const dirX = Math.sin(heading);
  const dirY = -Math.cos(heading);
  const perpX = -dirY;
  const perpY = dirX;
  ctx.beginPath();
  ctx.arc(dx, dy, 8 + (state.paused ? 0 : 1.6), 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(111, 208, 255, 0.18)';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(dx + dirX * 11, dy + dirY * 11);
  ctx.lineTo(dx - dirX * 7 + perpX * 5.5, dy - dirY * 7 + perpY * 5.5);
  ctx.lineTo(dx - dirX * 7 - perpX * 5.5, dy - dirY * 7 - perpY * 5.5);
  ctx.closePath();
  ctx.fillStyle = '#d6f4ff';
  ctx.strokeStyle = '#32a8ff';
  ctx.lineWidth = 2;
  ctx.fill();
  ctx.stroke();
  if (state.completed) {
    const width = 480;
    const height = 320;
    ctx.fillStyle = 'rgba(9, 23, 16, 0.72)';
    ctx.fillRect(12, height - 42, 210, 28);
    ctx.strokeStyle = 'rgba(84, 255, 155, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(12, height - 42, 210, 28);
    ctx.fillStyle = '#a6ffc9';
    ctx.font = '700 16px Segoe UI, Arial, sans-serif';
    ctx.fillText(state.completeLabel ?? 'SIMULATED MAP — COMPLETE', 21, height - 22);
    void width;
  }
}
