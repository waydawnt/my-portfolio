// Wind gusts you can see: now and then a gust rolls in from the left. Anime-style wind streaks slide
// across the garden, the rice bends, the bamboo blind and the wind chime swing. Between gusts the air
// is almost still. The world reads `level` (0 calm .. ~1 strong) every frame.
import * as THREE from 'three';

function streakMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uHead: { value: 0 }, uOpacity: { value: 0 }, uColor: { value: new THREE.Color('#ffffff') } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uHead; uniform float uOpacity; uniform vec3 uColor; varying vec2 vUv;
      void main(){
        float d = uHead - vUv.x;                       // the streak trails behind its head
        float body = smoothstep(0.0, 0.03, d) * (1.0 - smoothstep(0.03, 0.42, d));
        float across = 1.0 - abs(vUv.y * 2.0 - 1.0);
        float a = body * across * uOpacity;
        if (a < 0.003) discard;
        gl_FragColor = vec4(uColor * a, a);
      }`,
  });
}

export function createWind(scene, { reduce = false } = {}) {
  const streaks = [];
  if (!reduce) {
    for (let i = 0; i < 6; i++) {
      // a long thin ribbon with a lazy S-curve, lying across the garden
      const len = 7 + Math.random() * 5;
      const g = new THREE.PlaneGeometry(len, 0.085, 48, 1);
      const pos = g.attributes.position;
      const ph = Math.random() * 6;
      for (let k = 0; k < pos.count; k++) {
        const x = pos.getX(k);
        pos.setY(k, pos.getY(k) + Math.sin(x * 0.55 + ph) * 0.28);
        pos.setZ(k, Math.cos(x * 0.4 + ph) * 0.35);
      }
      const m = new THREE.Mesh(g, streakMaterial());
      m.renderOrder = 5;
      m.frustumCulled = false;
      m.visible = false;
      scene.add(m);
      streaks.push({ m, len, delay: 0, speed: 0 });
    }
  }

  // a few leaves that tumble past on each gust
  const leaves = [];
  if (!reduce) {
    const lg = new THREE.PlaneGeometry(0.07, 0.04);
    const cols = ['#5fa83a', '#7cc04a', '#4f8f30', '#a7c84a'];
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(lg, new THREE.MeshBasicMaterial({ color: cols[i % 4], side: THREE.DoubleSide, fog: true }));
      m.visible = false;
      scene.add(m);
      leaves.push({ m, v: new THREE.Vector3(), spin: new THREE.Vector3(), delay: 0 });
    }
  }

  const st = { next: 2.5 + Math.random() * 2, t: -1, dur: 0, peak: 0, rings: [] };
  const api = {
    level: 0.12,
    /** called every frame; onGust(peak, dur) when a gust starts, onRing(strength) for chime strikes */
    update(dt, nightK, onGust, onRing) {
      if (st.t < 0) {
        st.next -= dt;
        if (st.next <= 0) {
          st.t = 0;
          st.dur = 4.5 + Math.random() * 3.5;
          st.peak = 0.65 + Math.random() * 0.35;
          // one to three soft rings, in the strongest part of the gust
          const n = 1 + Math.floor(Math.random() * 3);
          st.rings = Array.from({ length: n }, () => st.dur * (0.25 + Math.random() * 0.5)).sort((a, b) => a - b);
          onGust?.(st.peak, st.dur);
          streaks.forEach((s, i) => {
            s.delay = i * 0.35 + Math.random() * 0.6;
            s.speed = 0.28 + Math.random() * 0.12;
            const p = s.m.position;
            p.set(-1.5 + Math.random() * 3, 0.5 + Math.random() * 1.9, -3.6 - Math.random() * 5);
            s.m.rotation.set(0, (Math.random() - 0.5) * 0.25, (Math.random() - 0.5) * 0.12);
          });
          leaves.forEach((l) => {
            l.delay = Math.random() * st.dur * 0.5;
            l.m.position.set(-6 - Math.random() * 3, 0.4 + Math.random() * 2.2, -2.8 - Math.random() * 6);
            l.v.set(2.2 + Math.random() * 1.6, 0.3 + Math.random() * 0.5, (Math.random() - 0.5) * 0.6);
            l.spin.set(Math.random() * 8, Math.random() * 8, Math.random() * 8);
          });
        }
      }
      let env = 0;
      if (st.t >= 0) {
        st.t += dt;
        const k = st.t / st.dur;
        env = Math.sin(Math.PI * Math.min(k, 1)) ** 1.5;
        while (st.rings.length && st.t >= st.rings[0]) {
          st.rings.shift();
          onRing?.(st.peak * (0.5 + Math.random() * 0.3));
        }
        if (k >= 1) {
          st.t = -1;
          st.next = 10 + Math.random() * 18;
        }
      }
      api.level = 0.12 + env * st.peak;
      // streaks: each sweeps once along its length while the gust lasts (fainter at night)
      for (const s of streaks) {
        const local = st.t - s.delay;
        const on = st.t >= 0 && local > 0;
        s.m.visible = on;
        if (!on) continue;
        const u = s.m.material.uniforms;
        u.uHead.value = local * s.speed;
        u.uOpacity.value = env * 0.9 * (1 - nightK * 0.6);
      }
      for (const l of leaves) {
        const on = st.t >= 0 && st.t > l.delay && l.m.position.x < 8;
        l.m.visible = on;
        if (!on) continue;
        const k = 0.4 + env;
        l.m.position.addScaledVector(l.v, dt * k);
        l.m.position.y += Math.sin(st.t * 3 + l.delay * 5) * dt * 0.4 - dt * 0.15;
        l.m.rotation.x += l.spin.x * dt;
        l.m.rotation.y += l.spin.y * dt;
        l.m.rotation.z += l.spin.z * dt;
      }
      return api.level;
    },
  };
  return api;
}
