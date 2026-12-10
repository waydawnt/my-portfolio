// Rice growing on the near paddies: one instanced mesh of small tufts, swayed in the vertex shader by
// wind gusts that roll across the fields. Bent blades catch the light and turn paler, the way wind
// shows up on a summer rice field.
import * as THREE from 'three';

// A clump of rice drawn once on a canvas: a dozen curved, tapering blades, dark at the root and
// bright at the tip, with transparency around them. Crossed quads then carry it into the field.
function tuftTexture() {
  const W = 256, H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const r = (a, b) => a + Math.random() * (b - a);
  const blades = [];
  for (let i = 0; i < 17; i++) blades.push({ a: r(-0.75, 0.75), h: r(150, 244), w: r(5, 9), x: 128 + r(-30, 30), hue: r(0, 1) });
  blades.sort((p, q) => p.h - q.h);
  for (const b of blades) {
    const by = 252;
    const tipx = b.x + Math.sin(b.a) * b.h * 0.62 + b.a * 26;
    const tipy = by - Math.cos(b.a * 0.6) * b.h;
    const cx = b.x + Math.sin(b.a) * b.h * 0.18;
    const cy = by - b.h * 0.62;
    const grd = g.createLinearGradient(b.x, by, tipx, tipy);
    grd.addColorStop(0, '#2c5714');
    grd.addColorStop(0.45, b.hue > 0.7 ? '#6a9a26' : '#5c8f22');
    grd.addColorStop(1, b.hue > 0.5 ? '#c3e060' : '#a4d44a');
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(b.x - b.w, by);
    g.quadraticCurveTo(cx - b.w * 0.7, cy, tipx, tipy);
    g.quadraticCurveTo(cx + b.w * 0.7, cy, b.x + b.w, by);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(235,255,150,0.45)';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(b.x, by);
    g.quadraticCurveTo(cx, cy, tipx, tipy);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function tuftGeometry() {
  // three crossed quads, 0.62 m tall, with one bend in the middle. There are tens of thousands of
  // these, so every extra row costs hundreds of thousands of triangles
  const parts = [];
  for (let k = 0; k < 3; k++) {
    const q = new THREE.PlaneGeometry(0.7, 0.62, 1, 2);
    q.translate(0, 0.31, 0);
    q.rotateY((k * Math.PI) / 3);
    parts.push(q);
  }
  const pos = [], uv = [], idx = [];
  let base = 0;
  for (const q of parts) {
    pos.push(...q.attributes.position.array);
    uv.push(...q.attributes.uv.array);
    for (const i of q.index.array) idx.push(i + base);
    base += q.attributes.position.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const nrm = new Float32Array(pos.length);
  for (let i = 1; i < nrm.length; i += 3) nrm[i] = 1; // lit from above, like a soft mound
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setIndex(idx);
  return g;
}

export function createRice(scene, paddies, { count = 14000, maxDist = 60, gradientMap } = {}) {
  // only plots that are near enough to read; the far ones stay as painted flats
  const plots = paddies.filter(([x, z, w, d]) => -z - d < maxDist && Math.abs(x + w / 2) < 60);
  const area = plots.reduce((s, p) => s + p[2] * p[3], 0);
  const geo = tuftGeometry();
  const mat = new THREE.MeshToonMaterial({ map: tuftTexture(), alphaTest: 0.45, gradientMap, side: THREE.DoubleSide });
  const uniforms = { uTime: { value: 0 }, uWind: { value: 1 } };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime; uniform float uWind; varying float vBend;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 ip = vec3(instanceMatrix[3][0], 0.0, instanceMatrix[3][2]);
        float wave = sin(dot(ip.xz, vec2(0.16, 0.05)) - uTime * 1.3);
        float gust = smoothstep(0.35, 1.0, sin(dot(ip.xz, vec2(0.045, 0.02)) - uTime * 0.55) * 0.5 + 0.5);
        float bend = (0.25 + 0.75 * gust) * (0.55 + 0.45 * wave) * uWind;
        float k = position.y * position.y * 1.6;
        transformed.x += bend * k * 0.55;
        transformed.z += bend * k * 0.18;
        transformed.y -= bend * k * 0.12;
        vBend = bend * step(0.3, position.y);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vBend;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.35, 1.3, 1.05) + vec3(0.05, 0.06, 0.0), clamp(vBend, 0.0, 1.0));`);
  };

  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const tint = new THREE.Color();
  let n = 0;
  for (const [x, z, w, d] of plots) {
    const k = Math.round((w * d * count) / area);
    // planted in rows, like a real paddy, with a little jitter
    const cols = Math.max(1, Math.round(Math.sqrt((k * w) / d)));
    const rows = Math.max(1, Math.round(k / cols));
    for (let r = 0; r < rows && n < count; r++) {
      for (let c = 0; c < cols && n < count; c++) {
        p.set(x + ((c + 0.5) / cols) * w + (Math.random() - 0.5) * 0.12, 0.02, z + ((r + 0.5) / rows) * d + (Math.random() - 0.5) * 0.12);
        q.setFromAxisAngle(up, Math.random() * Math.PI);
        const sc = 0.8 + Math.random() * 0.45;
        s.set(sc, sc * (0.85 + Math.random() * 0.3), sc);
        m.compose(p, q, s);
        mesh.setMatrixAt(n, m);
        const v = 0.9 + Math.random() * 0.3;
        tint.setRGB(v * (0.95 + Math.random() * 0.15), v, v * (0.8 + Math.random() * 0.3));
        mesh.setColorAt(n, tint);
        n++;
      }
    }
  }
  mesh.count = n;
  mesh.instanceMatrix.needsUpdate = true;
  mesh.receiveShadow = false;
  mesh.castShadow = false;
  mesh.frustumCulled = false;
  scene.add(mesh);
  return {
    mesh,
    update(time, wind) {
      uniforms.uTime.value = time;
      uniforms.uWind.value = wind;
    },
  };
}
