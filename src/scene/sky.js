// Sky dome (vertical gradient + sun glow), stars and the moon. Everything is driven by setTime(t),
// t = 0 midday, 0.5 golden hour, 1 night.
import * as THREE from 'three';

const vert = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * p;
  gl_Position.z = gl_Position.w; // always at the far plane
}`;

const frag = /* glsl */ `
uniform vec3 uTop;
uniform vec3 uMid;
uniform vec3 uHor;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform float uSunGlow;
uniform float uSunDisc;
varying vec3 vDir;
void main() {
  float h = vDir.y;
  float t = clamp(h, 0.0, 1.0);
  vec3 col = mix(uHor, uMid, smoothstep(0.0, 0.22, t));
  col = mix(col, uTop, smoothstep(0.18, 0.75, t));
  // below the horizon: keep the horizon colour (hills cover it anyway)
  col = mix(col, uHor, smoothstep(0.0, -0.05, h));
  float d = max(dot(normalize(vDir), normalize(uSunDir)), 0.0);
  col += uSunCol * (pow(d, 8.0) * 0.35 + pow(d, 64.0) * 0.6) * uSunGlow;
  col += uSunCol * smoothstep(0.9993, 0.9996, d) * uSunDisc * 2.0;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

export function createSky(scene) {
  const uniforms = {
    uTop: { value: new THREE.Color() },
    uMid: { value: new THREE.Color() },
    uHor: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 1, -1) },
    uSunCol: { value: new THREE.Color() },
    uSunGlow: { value: 1 },
    uSunDisc: { value: 1 },
  };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1800, 32, 16),
    new THREE.ShaderMaterial({ uniforms, vertexShader: vert, fragmentShader: frag, side: THREE.BackSide, depthWrite: false, fog: false })
  );
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  scene.add(dome);

  // stars: points on a dome in front of the house, twinkling
  const N = 700;
  const pos = new Float32Array(N * 3);
  const seed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const az = (Math.random() * 1.2 - 0.6) * Math.PI - Math.PI / 2; // mostly in front (-Z)
    const el = Math.asin(Math.pow(Math.random(), 0.7)) * 0.95 + 0.03;
    const r = 1500;
    pos[i * 3] = Math.cos(el) * Math.cos(az) * r;
    pos[i * 3 + 1] = Math.sin(el) * r;
    pos[i * 3 + 2] = Math.cos(el) * Math.sin(az) * r;
    seed[i] = Math.random();
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  sg.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const starMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 }, uScale: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float seed; uniform float uTime; uniform float uScale; varying float vA;
      void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix*mv;
        vA = 0.55 + 0.45*sin(uTime*(1.0+seed*2.0) + seed*40.0);
        gl_PointSize = (1.2 + seed*2.2) * uScale; }`,
    fragmentShader: /* glsl */ `
      uniform float uAlpha; varying float vA;
      void main(){ vec2 c = gl_PointCoord-0.5; float d = length(c); if(d>0.5) discard;
        gl_FragColor = vec4(vec3(1.0,0.97,0.9), (1.0-d*2.0)*vA*uAlpha); }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const stars = new THREE.Points(sg, starMat);
  stars.frustumCulled = false;
  stars.renderOrder = -9;
  scene.add(stars);

  // moon: a soft glowing disc sprite
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,250,230,1)');
  grd.addColorStop(0.28, 'rgba(255,246,220,1)');
  grd.addColorStop(0.32, 'rgba(200,215,255,0.35)');
  grd.addColorStop(1, 'rgba(160,180,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const moonTex = new THREE.CanvasTexture(c);
  moonTex.colorSpace = THREE.SRGBColorSpace;
  const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonTex, transparent: true, depthWrite: false, fog: false, opacity: 0 }));
  moon.position.set(260, 330, -1300);
  moon.scale.setScalar(220);
  moon.renderOrder = -8;
  scene.add(moon);

  return {
    uniforms,
    update(time, pxScale) {
      starMat.uniforms.uTime.value = time;
      starMat.uniforms.uScale.value = pxScale;
    },
    set(p) {
      uniforms.uTop.value.copy(p.skyTop);
      uniforms.uMid.value.copy(p.skyMid);
      uniforms.uHor.value.copy(p.skyHor);
      uniforms.uSunCol.value.copy(p.sunGlowCol);
      uniforms.uSunDir.value.copy(p.sunDir);
      uniforms.uSunGlow.value = p.sunGlow;
      uniforms.uSunDisc.value = p.sunDisc;
      starMat.uniforms.uAlpha.value = p.stars;
      moon.material.opacity = p.stars;
      moon.visible = p.stars > 0.01;
      stars.visible = p.stars > 0.01;
    },
  };
}
