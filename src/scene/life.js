// Small living things: fireflies and sky lanterns at night, dragonflies by day, and the thin smoke
// curling up from the mosquito-coil pig. Coordinates are three.js world space (x right, y up, -z out).
import * as THREE from 'three';

function softDot(size = 64, inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const r = size / 2;
  const grd = g.createRadialGradient(r, r, 0, r, r, r);
  grd.addColorStop(0, inner);
  grd.addColorStop(0.25, inner);
  grd.addColorStop(1, outer);
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const pointsVert = /* glsl */ `
  attribute float seed; attribute float size;
  uniform float uTime; uniform float uScale;
  varying float vSeed;
  void main(){
    vSeed = seed;
    vec3 p = position;
    p.x += sin(uTime*0.6 + seed*30.0) * 0.5;
    p.y += sin(uTime*0.9 + seed*17.0) * 0.25;
    p.z += cos(uTime*0.5 + seed*23.0) * 0.5;
    vec4 mv = modelViewMatrix * vec4(p,1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = size * uScale / -mv.z;
  }`;

export function createLife(scene, { reduce = false } = {}) {
  const dot = softDot();

  // ---------------------------------------------------------------- fireflies
  const FN = 70;
  const fp = new Float32Array(FN * 3), fs = new Float32Array(FN), fz = new Float32Array(FN);
  for (let i = 0; i < FN; i++) {
    fp[i * 3] = (Math.random() - 0.5) * 22;
    fp[i * 3 + 1] = 0.3 + Math.random() * 1.8;
    fp[i * 3 + 2] = -4 - Math.random() * 22;
    fs[i] = Math.random();
    fz[i] = 30 + Math.random() * 30;
  }
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.BufferAttribute(fp, 3));
  fg.setAttribute('seed', new THREE.BufferAttribute(fs, 1));
  fg.setAttribute('size', new THREE.BufferAttribute(fz, 1));
  const fmat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uScale: { value: 1 }, uAlpha: { value: 0 }, uMap: { value: dot } },
    vertexShader: pointsVert,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; uniform float uAlpha; uniform float uTime; varying float vSeed;
      void main(){
        float blink = smoothstep(0.2, 1.0, sin(uTime*(1.4+vSeed) + vSeed*50.0)*0.5+0.5);
        vec4 t = texture2D(uMap, gl_PointCoord);
        gl_FragColor = vec4(vec3(0.85,1.0,0.45)*1.6, t.a*blink*uAlpha);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const fireflies = new THREE.Points(fg, fmat);
  fireflies.frustumCulled = false;
  scene.add(fireflies);

  // ---------------------------------------------------------------- sky lanterns (Global Wishes)
  const LN = 46;
  const lgeo = new THREE.CylinderGeometry(0.45, 0.32, 1.0, 6);
  const lmat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.75, 0.3), toneMapped: false, transparent: true });
  const lanterns = new THREE.InstancedMesh(lgeo, lmat, LN);
  lanterns.name = 'Lanterns';
  lanterns.frustumCulled = false;
  const L = [];
  for (let i = 0; i < LN; i++) {
    L.push({
      x: (Math.random() - 0.5) * 160,
      z: -70 - Math.random() * 170,
      y: Math.random() * 90,
      v: 0.8 + Math.random() * 0.9,
      s: 0.8 + Math.random() * 0.7,
      ph: Math.random() * 10,
    });
  }
  scene.add(lanterns);
  // halos, so the lanterns glow even without bloom
  const hp = new Float32Array(LN * 3), hs = new Float32Array(LN), hz = new Float32Array(LN);
  for (let i = 0; i < LN; i++) { hs[i] = 0; hz[i] = 900 * L[i].s; }
  const hg = new THREE.BufferGeometry();
  hg.setAttribute('position', new THREE.BufferAttribute(hp, 3));
  hg.setAttribute('seed', new THREE.BufferAttribute(hs, 1));
  hg.setAttribute('size', new THREE.BufferAttribute(hz, 1));
  const hmat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uScale: { value: 1 }, uAlpha: { value: 0 }, uMap: { value: dot } },
    vertexShader: /* glsl */ `
      attribute float size; uniform float uScale;
      void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix*mv;
        gl_PointSize = size * uScale / -mv.z; }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; uniform float uAlpha;
      void main(){ vec4 t = texture2D(uMap, gl_PointCoord); gl_FragColor = vec4(1.0,0.62,0.25, t.a*0.55*uAlpha); }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const halos = new THREE.Points(hg, hmat);
  halos.frustumCulled = false;
  scene.add(halos);

  // ---------------------------------------------------------------- dragonflies (tonbo), daytime
  const flies = [];
  const bodyMat = new THREE.MeshLambertMaterial({ color: '#c8402a' });
  const wingMat = new THREE.MeshBasicMaterial({ color: '#e8f4ff', transparent: true, opacity: 0.55, side: THREE.DoubleSide });
  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.014, 0.15), bodyMat);
    g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), bodyMat);
    head.position.z = 0.085;
    g.add(head);
    const wings = [];
    for (const [side, z] of [[-1, -0.012], [1, -0.012], [-1, 0.022], [1, 0.022]]) {
      // each wing hinges at the body, so it flaps up and down instead of spinning on the spot
      const hinge = new THREE.Group();
      hinge.position.set(0, 0.008, z);
      const wg = new THREE.PlaneGeometry(0.11, 0.026);
      wg.rotateX(-Math.PI / 2);
      wg.translate(side * 0.055, 0, 0);
      hinge.add(new THREE.Mesh(wg, wingMat));
      g.add(hinge);
      wings.push({ hinge, side });
    }
    g.userData = { wings, c: new THREE.Vector3(-1 + i * 1.6, 1.1 + i * 0.2, -4.5 - i * 1.5), ph: i * 2.1, r: 0.9 + i * 0.4, k: i * 2.1, yaw: 0, dart: 0, next: 2 + i * 1.5 };
    scene.add(g);
    flies.push(g);
  }

  // ---------------------------------------------------------------- mosquito-coil smoke
  const SN = 34;
  const smokeTex = (() => {
    // a wispy puff: a soft disc broken up by a few darker lobes, so it does not read as a circle
    const c = document.createElement('canvas');
    c.width = c.height = 96;
    const g = c.getContext('2d');
    for (let i = 0; i < 7; i++) {
      const x = 48 + (Math.random() - 0.5) * 30, y = 48 + (Math.random() - 0.5) * 30, r = 18 + Math.random() * 16;
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, 'rgba(240,240,244,0.5)');
      grd.addColorStop(1, 'rgba(240,240,244,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, 96, 96);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const smoke = [];
  for (let i = 0; i < SN; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0, rotation: Math.random() * 6 }));
    sp.userData = { t: i / SN, ph: Math.random() * 6.28, rot: (Math.random() - 0.5) * 0.4 };
    scene.add(sp);
    smoke.push(sp);
  }
  const smokeFrom = new THREE.Vector3(0.157, 0.58, -2.024);
  const ember = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: '#ff8a3a', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
  ember.scale.setScalar(0.055);
  scene.add(ember);
  let wind = 0.12;

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  let night = 0;
  let smokeK = 1;
  let smokeShade = 1;

  return {
    setWind(w) {
      wind = w;
    },
    setSource(v) {
      smokeFrom.copy(v);
    },
    lanterns,
    update(t, dt, pxScale) {
      const speed = reduce ? 0.3 : 1;
      fmat.uniforms.uTime.value = t * speed;
      fmat.uniforms.uScale.value = pxScale;
      hmat.uniforms.uScale.value = pxScale;
      // lanterns rise slowly, sway, and come back from below
      if (night > 0.01) {
        for (let i = 0; i < LN; i++) {
          const l = L[i];
          l.y += dt * l.v * speed;
          if (l.y > 95) {
            l.y = 0;
            l.x = (Math.random() - 0.5) * 160;
          }
          p.set(l.x + Math.sin(t * 0.3 + l.ph) * 1.5, 2 + l.y, l.z);
          q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.sin(t * 0.7 + l.ph) * 0.08);
          s.setScalar(l.s);
          m.compose(p, q, s);
          lanterns.setMatrixAt(i, m);
          hp[i * 3] = p.x;
          hp[i * 3 + 1] = p.y;
          hp[i * 3 + 2] = p.z;
        }
        lanterns.instanceMatrix.needsUpdate = true;
        hg.attributes.position.needsUpdate = true;
      }
      // dragonflies: a smooth lazy loop; now and then they speed up (never jump), always facing where they go
      for (const f of flies) {
        const u = f.userData;
        u.next -= dt;
        if (u.next <= 0) {
          u.dart = 1;
          u.next = 3 + Math.random() * 4;
        }
        u.dart = Math.max(0, u.dart - dt * 0.9);
        u.k += dt * 0.45 * speed * (1 + 1.6 * Math.sin(Math.PI * Math.min(1, u.dart)) ** 2 * (u.dart > 0 ? 1 : 0));
        const k = u.k;
        f.position.set(u.c.x + Math.cos(k) * u.r, u.c.y + Math.sin(k * 1.7) * 0.2, u.c.z + Math.sin(k) * u.r * 0.6);
        const vx = -Math.sin(k) * u.r;
        const vz = Math.cos(k) * u.r * 0.6;
        const goal = Math.atan2(vx, vz);
        let d = goal - u.yaw;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        u.yaw += d * Math.min(1, dt * 6);
        f.rotation.y = u.yaw;
        f.rotation.z = -d * 0.8;
        const flap = Math.sin(t * 34 + u.ph) * 0.5;
        for (const w of u.wings) w.hinge.rotation.z = w.side * flap;
      }
      // smoke: wisps leave the snout, curl as they climb, lean with the wind, thin out and fade
      for (const sp of smoke) {
        const u = sp.userData;
        const a = (u.t + t * 0.13 * speed) % 1;
        const curl = Math.sin(a * 7 + u.ph + t * 0.9) * (0.012 + a * 0.05);
        sp.position.set(
          smokeFrom.x + curl + a * 0.05 - wind * 0.7 * a * a * 1.2 * -1,
          smokeFrom.y + a * 0.85 + a * a * 0.25,
          smokeFrom.z + Math.cos(a * 5 + u.ph) * (0.01 + a * 0.03) + 0.02 * a
        );
        sp.scale.setScalar(0.035 + a * 0.3);
        sp.material.rotation += u.rot * dt;
        sp.material.opacity = Math.sin(Math.min(1, a * 1.15) * Math.PI) ** 0.9 * 0.26 * smokeK;
        sp.material.color.setScalar(smokeShade);
      }
      ember.position.copy(smokeFrom);
      ember.material.opacity = (0.25 + night * 0.65) * (0.75 + Math.sin(t * 6.1) * 0.15 + Math.sin(t * 2.3) * 0.1);
    },
    setTime(p) {
      night = p.night;
      smokeShade = 1 - p.night * 0.65;
      fmat.uniforms.uAlpha.value = p.night;
      hmat.uniforms.uAlpha.value = p.night;
      lmat.opacity = p.night;
      fireflies.visible = halos.visible = lanterns.visible = p.night > 0.01;
      for (const f of flies) f.visible = p.night < 0.5;
    },
  };
}
