import * as THREE from 'three';
import { VEGA_FIELD_ENVIRONMENT_LAYOUT } from './vegaFieldDemoData';
import {
  VEGETATION_PROBLEM_REGIONS,
  getVegetationConditionTexture,
  type VegetationConditionId,
} from './vegetationConditionMap';

export interface MultispectralOverlayState {
  /** 0 = RGB/natural field, 1 = multispectral false-color field. */
  modeMix: number;
  /** 0..1 progressive scan reveal threshold. */
  scanProgress: number;
  /** 0..1 reveal of stress-region outlines and markers. */
  problemReveal: number;
}

export interface MultispectralOverlay {
  readonly root: THREE.Group;
  readonly fieldPlane: THREE.Mesh;
  readonly problemRoot: THREE.Group;
  setFieldCropTexture(texture: THREE.Texture | undefined): void;
  update(state: MultispectralOverlayState): void;
  dispose(): void;
}

const FIELD_Y = 0.03;
const PROBLEM_Y = 0.075;

function createFieldQuadGeometry(): THREE.BufferGeometry {
  const layout = VEGA_FIELD_ENVIRONMENT_LAYOUT;
  const { fieldMinX: x0, fieldMaxX: x1, fieldMinZ: z0, fieldMaxZ: z1 } = layout;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    x0, FIELD_Y, z0,
    x1, FIELD_Y, z0,
    x1, FIELD_Y, z1,
    x0, FIELD_Y, z1,
  ], 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute([
    0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0,
  ], 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([
    0, 0, 1, 0, 1, 1, 0, 1,
  ], 2));
  geometry.setIndex([0, 3, 1, 1, 3, 2]);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Field-only multispectral visualization overlay. It renders inside the
 * approved agricultural environment coordinate system and appears in both the
 * main viewer and the RGB preview camera because both render the same scene.
 * Vegetation outside the selected field boundary is never tinted.
 */
export function createMultispectralOverlay(): MultispectralOverlay {
  const root = new THREE.Group();
  root.name = 'VegaMultispectralOverlay';
  root.userData.simulatedMultispectralOverlay = true;

  const conditionTexture = getVegetationConditionTexture();
  const fieldMaterial = new THREE.ShaderMaterial({
    name: 'VegaMultispectralFieldMaterial',
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
    uniforms: {
      uConditionMap: { value: conditionTexture },
      uCropRows: { value: null },
      uHasCropRows: { value: 0 },
      uModeMix: { value: 0 },
      uScanProgress: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uConditionMap;
      uniform sampler2D uCropRows;
      uniform float uHasCropRows;
      uniform float uModeMix;
      uniform float uScanProgress;
      varying vec2 vUv;
      void main() {
        vec4 condition = texture2D(uConditionMap, vUv);
        float scanOrder = condition.a;
        float soft = 0.018;
        float revealed = smoothstep(scanOrder - soft, scanOrder + soft, uScanProgress);
        float cropLuminance = 1.0;
        if (uHasCropRows > 0.5) {
          vec3 crop = texture2D(uCropRows, vUv).rgb;
          float lum = dot(crop, vec3(0.299, 0.587, 0.114));
          cropLuminance = clamp(lum / 0.52, 0.58, 1.24);
        }
        // Blend the false-color condition with real crop-row luminance detail
        // so the underlying rows remain recognizable through the overlay.
        vec3 falseColor = condition.rgb * mix(1.0, cropLuminance, 0.8);
        float frontier = smoothstep(scanOrder - 0.026, scanOrder, uScanProgress)
          * (1.0 - smoothstep(scanOrder, scanOrder + 0.026, uScanProgress))
          * (1.0 - smoothstep(0.992, 1.0, uScanProgress));
        falseColor = mix(falseColor, vec3(0.78, 0.96, 1.0), frontier * 0.24);
        float alpha = uModeMix * (revealed * 0.9 + frontier * 0.14);
        alpha = clamp(alpha, 0.0, 0.93);
        gl_FragColor = vec4(falseColor, alpha);
        #include <colorspace_fragment>
      }
    `,
  });
  const fieldGeometry = createFieldQuadGeometry();
  const fieldPlane = new THREE.Mesh(fieldGeometry, fieldMaterial);
  fieldPlane.name = 'VegaMultispectralFieldPlane';
  fieldPlane.renderOrder = 2;
  fieldPlane.frustumCulled = true;
  fieldPlane.userData.role = 'simulated-vegetation-condition-map';
  root.add(fieldPlane);

  const problemRoot = new THREE.Group();
  problemRoot.name = 'VegaMultispectralProblemRegions';
  problemRoot.userData.simulated = true;
  root.add(problemRoot);

  const ringGeometry = new THREE.RingGeometry(0.91, 1.0, 56);
  ringGeometry.rotateX(-Math.PI / 2);
  const dotGeometry = new THREE.CircleGeometry(1, 24);
  dotGeometry.rotateX(-Math.PI / 2);
  const materials = new Map<VegetationConditionId, THREE.MeshBasicMaterial>();
  const materialFor = (category: VegetationConditionId, colorHex: string): THREE.MeshBasicMaterial => {
    let material = materials.get(category);
    if (!material) {
      material = new THREE.MeshBasicMaterial({
        name: `VegaMultispectralProblem_${category}`,
        color: new THREE.Color(colorHex),
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      materials.set(category, material);
    }
    return material;
  };

  VEGETATION_PROBLEM_REGIONS.forEach((region) => {
    const material = materialFor(region.category, region.colorHex);
    const outline = new THREE.Mesh(ringGeometry, material);
    outline.name = `VegaMultispectralProblemOutline_${region.id}`;
    outline.position.set(region.x, PROBLEM_Y, region.z);
    outline.scale.set(region.radiusMeters, 1, region.radiusMeters);
    outline.renderOrder = 4;
    outline.visible = false;
    outline.userData.problemRegionId = region.id;
    outline.userData.conditionCategory = region.category;
    problemRoot.add(outline);
    const marker = new THREE.Mesh(dotGeometry, material);
    marker.name = `VegaMultispectralProblemMarker_${region.id}`;
    marker.position.set(region.x, PROBLEM_Y + 0.002, region.z);
    marker.scale.set(0.42, 1, 0.42);
    marker.renderOrder = 4;
    marker.visible = false;
    marker.userData.problemRegionId = region.id;
    marker.userData.conditionCategory = region.category;
    problemRoot.add(marker);
  });
  problemRoot.visible = false;

  let disposed = false;

  return {
    root,
    fieldPlane,
    problemRoot,
    setFieldCropTexture(texture) {
      if (disposed || !texture) return;
      fieldMaterial.uniforms.uCropRows.value = texture;
      fieldMaterial.uniforms.uHasCropRows.value = 1;
    },
    update(state) {
      if (disposed) return;
      const modeMix = Math.max(0, Math.min(1, Number.isFinite(state.modeMix) ? state.modeMix : 0));
      const scanProgress = Math.max(0, Math.min(1, Number.isFinite(state.scanProgress)
        ? state.scanProgress : 0));
      const problemReveal = Math.max(0, Math.min(1, Number.isFinite(state.problemReveal)
        ? state.problemReveal : 0));
      fieldMaterial.uniforms.uModeMix.value = modeMix;
      fieldMaterial.uniforms.uScanProgress.value = scanProgress;
      fieldPlane.visible = modeMix > 0.002;
      problemRoot.visible = problemReveal > 0.002;
      materials.forEach((material) => {
        material.opacity = 0.58 * problemReveal;
      });
      problemRoot.children.forEach((child) => {
        child.visible = problemRoot.visible;
      });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      root.removeFromParent();
      fieldGeometry.dispose();
      ringGeometry.dispose();
      dotGeometry.dispose();
      fieldMaterial.dispose();
      materials.forEach((material) => material.dispose());
      materials.clear();
    },
  };
}
