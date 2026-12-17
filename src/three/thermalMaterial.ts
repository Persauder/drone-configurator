import * as THREE from 'three';
import { IRONBOW_LINEAR } from './thermalPalette';

const thermalUniforms = {
  uPalette: { value: IRONBOW_LINEAR },
  uGain: { value: 1 },
  uTime: { value: 0 },
};

/**
 * Shared override material for the simulated thermal pass.
 *
 * It intentionally uses MeshBasicMaterial so Three.js automatically supplies
 * the correct skinning/morph paths for the Sam SkinnedMeshes. The fragment
 * shader replaces only the final colour with an Ironbow mapping of the
 * per-vertex `thermalHeat` field.
 */
export const thermalOverrideMaterial = new THREE.MeshBasicMaterial({
  name: 'SimulatedThermalPass',
  color: 0xffffff,
  toneMapped: false,
  fog: false,
  side: THREE.DoubleSide,
  depthWrite: true,
  depthTest: true,
});

thermalOverrideMaterial.onBeforeCompile = (shader) => {
  shader.uniforms.uPalette = thermalUniforms.uPalette;
  shader.uniforms.uGain = thermalUniforms.uGain;
  shader.uniforms.uTime = thermalUniforms.uTime;

  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
attribute float thermalHeat;
varying float vHeat;
varying vec3 vThermalWorld;
varying vec3 vThermalNormal;`,
    )
    .replace(
      '#include <project_vertex>',
      `#include <project_vertex>
vHeat = thermalHeat;
vThermalWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;`,
    )
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
vThermalNormal = normalize( normalMatrix * normal );`,
    )
    .replace(
      '#include <defaultnormal_vertex>',
      `#include <defaultnormal_vertex>
vThermalNormal = normalize( transformedNormal );`,
    );

  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
varying float vHeat;
varying vec3 vThermalWorld;
varying vec3 vThermalNormal;
uniform vec3 uPalette[ 11 ];
uniform float uGain;
uniform float uTime;

float thermalNoise( vec3 p ) {
  return fract( sin( dot( p, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 );
}

vec3 ironbow( float t ) {
  t = clamp( t, 0.0, 1.0 );
  vec3 c = uPalette[ 0 ];
  c = mix( c, uPalette[ 1 ], smoothstep( 0.00, 0.10, t ) );
  c = mix( c, uPalette[ 2 ], smoothstep( 0.10, 0.20, t ) );
  c = mix( c, uPalette[ 3 ], smoothstep( 0.20, 0.30, t ) );
  c = mix( c, uPalette[ 4 ], smoothstep( 0.30, 0.40, t ) );
  c = mix( c, uPalette[ 5 ], smoothstep( 0.40, 0.50, t ) );
  c = mix( c, uPalette[ 6 ], smoothstep( 0.50, 0.60, t ) );
  c = mix( c, uPalette[ 7 ], smoothstep( 0.60, 0.70, t ) );
  c = mix( c, uPalette[ 8 ], smoothstep( 0.70, 0.82, t ) );
  c = mix( c, uPalette[ 9 ], smoothstep( 0.82, 0.93, t ) );
  c = mix( c, uPalette[ 10 ], smoothstep( 0.93, 1.00, t ) );
  return c;
}`,
    )
    .replace(
      '#include <opaque_fragment>',
      `float thermal = clamp( vHeat * uGain, 0.0, 1.0 );
float form = 0.72 + 0.28 * max( dot( normalize( vThermalNormal ), normalize( vec3( -0.35, 0.8, 0.5 ) ) ), 0.0 );
gl_FragColor = vec4( ironbow( thermal ) * form, diffuseColor.a );`,
    );
};

export function setThermalGain(value: number): void {
  thermalUniforms.uGain.value = THREE.MathUtils.clamp(value, 0, 2);
}

export function setThermalTime(seconds: number): void {
  thermalUniforms.uTime.value = seconds;
}

export function getThermalGain(): number {
  return thermalUniforms.uGain.value;
}
