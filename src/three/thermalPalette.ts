import * as THREE from 'three';

/**
 * Ironbow-style palette used only by the simulated thermal camera pass.
 *
 * The source colours are sRGB. Three.js renders in linear space and applies
 * the output colour-space conversion at the end of the fragment shader, so the
 * uniforms are converted to linear here to keep the on-screen palette accurate.
 */
const IRONBOW_HEX = [
  0x010005, // black
  0x12062c, // near-black purple
  0x2c0a4f, // dark violet
  0x560b5d, // violet
  0x8c0d4f, // magenta
  0xc21c35, // deep red
  0xe64a14, // red-orange
  0xf68b0c, // orange
  0xf8c738, // amber
  0xfff4b0, // pale yellow
  0xffffff, // white
] as const;

export const IRONBOW_LINEAR: THREE.Vector3[] = IRONBOW_HEX.map((hex) => {
  const color = new THREE.Color(hex).convertSRGBToLinear();
  return new THREE.Vector3(color.r, color.g, color.b);
});

export const IRONBOW_CSS =
  'linear-gradient(90deg, #010005 0%, #12062c 12%, #2c0a4f 24%, #560b5d 36%, '
  + '#8c0d4f 48%, #c21c35 58%, #e64a14 68%, #f68b0c 78%, #f8c738 88%, '
  + '#fff4b0 96%, #ffffff 100%)';

/** Approximate sRGB equivalent of a 0..1 Ironbow intensity, for tests/QA. */
export function ironbowCss(t: number): string {
  const clamped = THREE.MathUtils.clamp(t, 0, 1);
  const x = clamped * (IRONBOW_HEX.length - 1);
  const index = Math.min(IRONBOW_HEX.length - 2, Math.floor(x));
  const f = x - index;
  const a = new THREE.Color(IRONBOW_HEX[index]);
  const b = new THREE.Color(IRONBOW_HEX[index + 1]);
  return `#${a.lerp(b, f).getHexString()}`;
}
