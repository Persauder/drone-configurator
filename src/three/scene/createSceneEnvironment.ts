import * as THREE from 'three';
import { createOrbitControls } from '../controls';

export interface SceneEnvironment {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  controls: ReturnType<typeof createOrbitControls>;
  grid: THREE.GridHelper;
}

export function createSceneEnvironment(container: HTMLElement): SceneEnvironment {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b1018);
  scene.fog = new THREE.Fog(0x0b1018, 10, 24);

  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  camera.position.set(4.5, 3.4, 5.5);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xbfd8ff, 0x202735, 1.8));

  const keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(4, 7, 3);
  keyLight.castShadow = true;
  scene.add(keyLight);

  const grid = new THREE.GridHelper(12, 24, 0x3c82f6, 0x263140);
  grid.position.y = -0.51;
  scene.add(grid);

  const controls = createOrbitControls(camera, renderer);

  return { scene, camera, renderer, controls, grid };
}
