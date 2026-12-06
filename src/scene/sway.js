// Plants that move in the wind. One shared clock and gust signal; each material says how far its
// plants may lean. Height above the ground drives it (roots stay put, tips move), and the phase
// comes from where each plant stands, so neighbours do not move in lockstep.
import * as THREE from 'three';

export function createSway() {
  const shared = { uTime: { value: 0 }, uGust: { value: 0 } };
  return {
    shared,
    update(t, gust) {
      shared.uTime.value = t;
      shared.uGust.value = gust;
    },
    apply(mat, { amp = 0.1, range = 2 } = {}) {
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = shared.uTime;
        sh.uniforms.uGust = shared.uGust;
        sh.uniforms.uAmp = { value: amp };
        sh.uniforms.uRange = { value: range };
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', `#include <common>
            uniform float uTime; uniform float uGust; uniform float uAmp; uniform float uRange;`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            #ifdef USE_INSTANCING
              vec3 swp = (instanceMatrix * vec4(position, 1.0)).xyz;
            #else
              vec3 swp = position;
            #endif
            float swh = clamp(position.y / uRange, 0.0, 1.0);
            float swph = swp.x * 0.8 + swp.z * 0.55;
            float osc = sin(uTime * 1.5 + swph) * 0.6 + sin(uTime * 2.7 + swph * 1.9) * 0.4;
            float lean = uGust * (0.55 + 0.45 * sin(uTime * 3.3 + swph * 1.3));
            float swk = uAmp * swh;
            transformed.x += (osc * (0.28 + uGust * 0.9) + lean) * swk;
            transformed.z += cos(uTime * 1.9 + swph * 1.2) * (0.12 + uGust * 0.5) * swk;
            transformed.y -= abs(lean) * swk * 0.15;`);
      };
      mat.customProgramCacheKey = () => `sway${amp}_${range}`;
      mat.needsUpdate = true;
    },
  };
}
