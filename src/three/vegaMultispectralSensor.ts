import * as THREE from 'three';

/**
 * Low-profile integrated multispectral sensor extension for the VEGA front
 * camera. Represented as a compact procedural sensor bar rather than another
 * large physical camera model. Attached only while the optional electronics
 * selection is installed.
 */
export interface VegaMultispectralSensorExtension {
  readonly root: THREE.Group;
  dispose(): void;
}

export function createVegaMultispectralSensorExtension(): VegaMultispectralSensorExtension {
  const root = new THREE.Group();
  root.name = 'VegaMultispectralSensorExtension';
  root.userData.integratedSensorExtension = true;

  const bodyMaterial = new THREE.MeshStandardMaterial({
    name: 'VegaMultispectralSensorBody',
    color: 0x252b2e,
    roughness: 0.52,
    metalness: 0.42,
  });
  const lensMaterial = new THREE.MeshStandardMaterial({
    name: 'VegaMultispectralSensorLens',
    color: 0x0f1b24,
    roughness: 0.25,
    metalness: 0.3,
    emissive: 0x112d3a,
    emissiveIntensity: 0.35,
  });
  const accentMaterial = new THREE.MeshStandardMaterial({
    name: 'VegaMultispectralSensorAccent',
    color: 0x3b6b55,
    roughness: 0.65,
    metalness: 0.15,
  });

  const bodyGeometry = new THREE.BoxGeometry(0.058, 0.016, 0.03);
  const body = new THREE.Mesh(bodyGeometry, bodyMaterial);
  body.name = 'VegaMultispectralSensorExtensionBody';
  body.position.set(0, 0.044, -0.006);
  body.castShadow = true;
  body.receiveShadow = true;
  root.add(body);

  const lensGeometry = new THREE.CylinderGeometry(0.0065, 0.0065, 0.008, 16);
  lensGeometry.rotateX(Math.PI / 2);
  const lensOffsets = [-0.017, 0, 0.017];
  lensOffsets.forEach((x, index) => {
    const lens = new THREE.Mesh(lensGeometry, index === 1 ? lensMaterial : accentMaterial);
    lens.name = `VegaMultispectralSensorAperture_${index + 1}`;
    lens.position.set(x, 0.044, 0.011);
    root.add(lens);
  });

  return {
    root,
    dispose() {
      root.removeFromParent();
      bodyGeometry.dispose();
      lensGeometry.dispose();
      bodyMaterial.dispose();
      lensMaterial.dispose();
      accentMaterial.dispose();
    },
  };
}
