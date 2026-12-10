// The summer room: loads room.glb, lights it for any time of day, and runs everything that moves.
// Coordinates: three.js world space. Blender (x, y, z) arrives as (x, z, -y): out of the room is -Z.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createSky } from './sky.js';
import { createRice } from './rice.js';
import { createScreens } from './screens.js';
import { createLife } from './life.js';
import { createWind } from './wind.js';
import { createSway } from './sway.js';
import { createCalendarTexture, createClockFaceTexture } from './calendar.js';
import { createFanRibbons } from './ribbons.js';

const BASE = import.meta.env.BASE_URL;

// ---------------------------------------------------------------- time of day keys (day, golden hour, night)
const COLS = {
  skyTop: ['#1d6be0', '#3c4a9e', '#050a24'],
  skyMid: ['#56a6f2', '#d48a9c', '#121a48'],
  skyHor: ['#d6f0fb', '#ffb877', '#2a2e66'],
  fog: ['#cde7f4', '#f2b48e', '#1a2150'],
  sun: ['#fff0d4', '#ffa85c', '#a9bcff'],
  sunGlowCol: ['#fff5dc', '#ffb070', '#000000'],
  hemiSky: ['#d2e7ff', '#ffcaa8', '#3f4f94'],
  hemiGround: ['#b39a66', '#7f5450', '#161c3a'],
  cloud: ['#ffffff', '#ffc4a4', '#2f3768'],
  trainWin: ['#3e5566', '#ffd08a', '#ffd89a'],
  fillCol: ['#fff1dc', '#ffc9a0', '#ffb070'],
};
const NUMS = {
  sunI: [2.6, 2.0, 0.55],
  hemiI: [1.7, 1.15, 0.7],
  sunGlow: [1, 1.3, 0],
  sunDisc: [1, 1, 0],
  exposure: [1.0, 0.97, 1.0],
  glow: [0.0, 0.35, 1.0],
  stars: [0, 0.05, 1],
  night: [0, 0.1, 1],
  lamp: [0, 0.35, 1],
  wind: [1, 0.75, 0.55],
  trainWinI: [1, 1.4, 1.9],
  fillI: [1.0, 0.65, 0.3],
};
const SUN_DIRS = [new THREE.Vector3(-0.5, 0.6, -0.62), new THREE.Vector3(-0.8, 0.16, -0.58), new THREE.Vector3(0.38, 0.8, -0.46)];

const cache = {};
function col(key, i) {
  return (cache[key + i] ??= new THREE.Color(COLS[key][i]));
}
function sample(t) {
  const seg = t < 0.5 ? 0 : 1;
  const k = THREE.MathUtils.smoothstep(seg === 0 ? t * 2 : t * 2 - 1, 0, 1);
  const p = {};
  for (const key in COLS) p[key] = col(key, seg).clone().lerp(col(key, seg + 1), k);
  for (const key in NUMS) p[key] = THREE.MathUtils.lerp(NUMS[key][seg], NUMS[key][seg + 1], k);
  p.sunDir = SUN_DIRS[seg].clone().lerp(SUN_DIRS[seg + 1], k).normalize();
  p.sunGlowCol = p.sunGlowCol.clone();
  p.skyMid = p.skyMid;
  return p;
}

// ---------------------------------------------------------------- toon gradient: soft cel shading
function gradientMap() {
  const tones = [0.5, 0.66, 0.82, 0.94, 1.0];
  const data = new Uint8Array(tones.length * 4);
  tones.forEach((v, i) => data.set([v * 255, v * 255, v * 255, 255], i * 4));
  const tex = new THREE.DataTexture(data, tones.length, 1, THREE.RGBAFormat);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function isLowTier() {
  const n = navigator;
  const weak = (n.hardwareConcurrency && n.hardwareConcurrency <= 4) || (n.deviceMemory && n.deviceMemory <= 4);
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(n.userAgent) || (n.maxTouchPoints > 1 && matchMedia('(pointer: coarse)').matches);
  return { mobile, low: Boolean(weak || n.connection?.saveData || /[?&]low\b/.test(location.search)) };
}

export async function createWorld({ canvas, hotspots, onProgress = () => {}, reduce = false, night = false }) {
  const tier = isLowTier();
  const lite = tier.low || tier.mobile;

  // ---------------------------------------------------------------- renderer
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !lite, powerPreference: 'high-performance' });
  let maxDpr = lite ? 1.5 : 1.75;
  renderer.setPixelRatio(Math.min(devicePixelRatio, maxDpr));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false; // redrawn every other frame in the loop: moving shadows are soft and slow enough
  renderer.shadowMap.needsUpdate = true;
  let frameNo = 0;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#cde7f4', 45, 640);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 4000);

  // ---------------------------------------------------------------- load
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const [gltf, paddies, trees] = await Promise.all([
    loader.loadAsync(`${BASE}models/room.glb`, (e) => e.total && onProgress(e.loaded / e.total)),
    fetch(`${BASE}models/paddies.json`).then((r) => r.json()),
    fetch(`${BASE}models/trees.json`).then((r) => r.json()),
  ]);
  const root = gltf.scene;
  scene.add(root);

  // ---------------------------------------------------------------- materials
  const grad = gradientMap();
  // one toon material per glTF material: flat vertex colours ("Palette") or a Poly Haven texture
  // tinted (and ambient-occluded) by the vertex colours
  const toonFor = new Map();
  const toon = (src) => {
    const key = src?.name || 'Palette';
    if (!toonFor.has(key)) {
      const map = src?.map || null;
      if (map) {
        map.colorSpace = THREE.SRGBColorSpace;
        map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      }
      toonFor.set(key, new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: grad, map, name: key }));
    }
    return toonFor.get(key);
  };
  const sway = createSway();
  const swayMats = new Map();
  const swayMat = (top, src) => {
    const key = `${top}:${src?.name}`;
    if (!swayMats.has(key)) {
      const m = toon(src).clone();
      sway.apply(m, top === 'Sunflowers' ? { amp: 0.14, range: 2.0 } : { amp: 0.12, range: 1.6 });
      swayMats.set(key, m);
    }
    return swayMats.get(key);
  };
  const glowMats = { clouds: null, decor: null, train: null, generic: null };
  const mk = (opts) => new THREE.MeshBasicMaterial({ vertexColors: true, ...opts });
  glowMats.clouds = mk({ fog: false });
  glowMats.decor = mk({ toneMapped: false, side: THREE.DoubleSide });
  glowMats.train = mk({ toneMapped: false });
  glowMats.generic = mk({ toneMapped: false });

  const hotRoots = new Map(); // node name -> hotspot id
  for (const h of hotspots) hotRoots.set(h.node, h.id);
  const hotMats = new Map(); // id -> [materials]
  const nearShadow = /^(Room|Engawa|Furin|Garden|Foliage|Decor|Hot_|Fan_|Pendant|Sudare|Sunflowers|Street|Pull_)/;

  const ownerOf = (o) => {
    for (let n = o; n; n = n.parent) if (hotRoots.has(n.name)) return n;
    return null;
  };

  root.traverse((o) => {
    if (!o.isMesh) return;
    const name = o.material?.name || '';
    const top = (() => {
      let n = o;
      while (n.parent && n.parent !== root) n = n.parent;
      return n.name;
    })();
    if (/Glow/.test(name)) {
      if (top === 'Clouds') o.material = glowMats.clouds;
      else if (top === 'Decor_Glow' || top === 'Pendant_Glow') o.material = glowMats.decor;
      else if (top === 'Train') o.material = glowMats.train;
      else o.material = glowMats.generic;
      o.castShadow = false;
    } else {
      const owner = ownerOf(o);
      if (owner) {
        const id = hotRoots.get(owner.name);
        const m = toon(o.material).clone();
        m.emissive = new THREE.Color(0, 0, 0);
        o.material = m;
        if (!hotMats.has(id)) hotMats.set(id, []);
        hotMats.get(id).push(m);
      } else {
        o.material = top === 'Sunflowers' || top === 'Foliage' ? swayMat(top, o.material) : toon(o.material);
      }
      o.castShadow = nearShadow.test(top);
      o.receiveShadow = nearShadow.test(top) || top === 'Fields' || top === 'Railway';
    }
    o.frustumCulled = top !== 'Clouds';
  });

  const node = (n) => root.getObjectByName(n);
  const train = node('Train');
  const furin = node('Furin');
  const fan = node('Fan_Blades');
  const lid = node('Hot_skills_Lid');
  const skillItems = [];
  for (let i = 0; i < 9; i++) {
    const o = node('Skill_' + i);
    if (o) skillItems.push({ o, y0: o.position.y });
  }
  const clouds = node('Clouds');
  const sudare = node('Sudare');

  // cedar forest: one model in the file, drawn hundreds of times
  const treeTpl = node('Tree_Cedar');
  if (treeTpl) {
    treeTpl.parent.remove(treeTpl);
    treeTpl.position.set(0, 0, 0);
    treeTpl.updateMatrixWorld(true);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const Y = new THREE.Vector3(0, 1, 0);
    treeTpl.traverse((o) => {
      if (!o.isMesh) return;
      const tm = o.material.clone();
      sway.apply(tm, { amp: 0.32, range: 8 });
      const inst = new THREE.InstancedMesh(o.geometry, tm, trees.length);
      trees.forEach(([x, y, z, sc], i) => {
        q.setFromAxisAngle(Y, (i * 2.399) % (Math.PI * 2));
        m4.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sc, sc * (0.9 + ((i * 7) % 5) * 0.06), sc));
        inst.setMatrixAt(i, m4.multiply(o.matrixWorld));
      });
      inst.computeBoundingSphere();
      scene.add(inst);
    });
  }

  // bamboo blind: slats of split bamboo with gaps you can see through, drawn on a canvas
  if (sudare) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const g = c.getContext('2d');
    for (let y = 0; y < 256; y += 8) {
      const v = 180 + Math.floor(Math.random() * 40);
      g.fillStyle = `rgb(${v + 30},${v + 14},${v - 50})`;
      g.fillRect(0, y, 256, 5);
      g.fillStyle = 'rgba(120,90,40,0.35)';
      for (let k = 0; k < 6; k++) g.fillRect(Math.random() * 256, y, 6, 5); // nodes in the bamboo
    }
    g.fillStyle = '#6b4a2a';
    for (const x of [40, 128, 216]) g.fillRect(x, 0, 3, 256); // the threads that tie the slats
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1, 1.6);
    tex.generateMipmaps = false; // mipmaps would blur the gaps shut
    tex.minFilter = THREE.LinearFilter;
    const mat = new THREE.MeshToonMaterial({ map: tex, gradientMap: grad, alphaTest: 0.5, side: THREE.DoubleSide });
    sudare.traverse((o) => {
      if (!o.isMesh) return;
      if (o.geometry.attributes.position.count === 4) {
        // planar UVs across the quad (the exporter drops UVs no glTF material uses)
        const pos = o.geometry.attributes.position;
        o.geometry.computeBoundingBox();
        const bb = o.geometry.boundingBox;
        const uv = new Float32Array(pos.count * 2);
        for (let i = 0; i < pos.count; i++) {
          uv[i * 2] = (pos.getX(i) - bb.min.x) / (bb.max.x - bb.min.x);
          uv[i * 2 + 1] = (pos.getY(i) - bb.min.y) / (bb.max.y - bb.min.y);
        }
        o.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        o.material = mat;
        o.customDepthMaterial = new THREE.MeshDepthMaterial({ map: tex, alphaTest: 0.5, depthPacking: THREE.RGBADepthPacking });
      }
      o.castShadow = true;
    });
  }

  // painted flat things on the wall (UVs made here, from the quad's own shape; the wall faces -x)
  const paintQuad = (name, texture, alphaTest = 0) => {
    const n = node(name);
    if (!n) return;
    n.traverse((o) => {
      if (!o.isMesh) return;
      const pos = o.geometry.attributes.position;
      o.geometry.computeBoundingBox();
      const bb = o.geometry.boundingBox;
      const uv = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) {
        uv[i * 2] = (pos.getZ(i) - bb.min.z) / (bb.max.z - bb.min.z);
        uv[i * 2 + 1] = (pos.getY(i) - bb.min.y) / (bb.max.y - bb.min.y);
      }
      o.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      o.material = new THREE.MeshToonMaterial({ map: texture, gradientMap: grad, alphaTest });
      o.castShadow = false;
      o.receiveShadow = true;
    });
  };
  paintQuad('Calendar', createCalendarTexture());
  paintQuad('Clock_Face', createClockFaceTexture(), 0.5);
  const clock = { hour: node('Clock_Hour'), minute: node('Clock_Minute'), second: node('Clock_Second'), pend: node('Clock_Pendulum') };

  // the lamp's pull string is a switch: a bigger invisible shape around it makes it easy to hit
  const cord = node('Pull_cord');
  let cordProxy = null;
  const cordBaseY = cord ? cord.position.y : 0;
  const cordMats = [];
  if (cord) {
    cordProxy = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.6, 8), new THREE.MeshBasicMaterial({ visible: false }));
    cordProxy.position.y = -0.33;
    cord.add(cordProxy);
    // at night the string and knob pick up a warm glow from the lamp so they stay visible
    cord.traverse((o) => {
      if (o.isMesh) {
        o.material = o.material.clone();
        o.material.emissive = new THREE.Color(0, 0, 0);
        cordMats.push(o.material);
      }
    });
  }

  // the fan is a switch too: click it any time, and it turns itself off for the night
  let fanOn = !night;
  let fanPower = night ? 0 : 1;
  let fanProxy = null;
  const fanAt = new THREE.Vector3();
  if (fan) {
    fan.getWorldPosition(fanAt);
    fanProxy = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), new THREE.MeshBasicMaterial({ visible: false }));
    fanProxy.position.copy(fanAt);
    scene.add(fanProxy);
  }
  // airflow streamers on the fan
  const ribbons = fan ? createFanRibbons(scene, fan) : null;

  // ---------------------------------------------------------------- lights
  // fill from behind the camera: the soft bounce that keeps an anime room bright and warm
  const fill = new THREE.DirectionalLight('#fff1dc', 0.7);
  fill.position.set(0.5, 2.2, 4);
  fill.target.position.set(0, 0.6, -2);
  scene.add(fill, fill.target);
  const hemi = new THREE.HemisphereLight('#d2e7ff', '#b39a66', 1.2);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff0d4', 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(lite ? 1024 : 2048, lite ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 90 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  sun.target.position.set(0, 0, -3);
  scene.add(sun, sun.target);
  const lamp = new THREE.PointLight('#ffb36a', 0, 7, 1.6);
  lamp.position.set(-1.5, 0.85, 0.25);
  // a monitor and a TV light what is in front of them: soft cones, not points
  const spill = (name, color, aim) => {
    const n = node(name);
    const pos = n ? n.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3();
    const l = new THREE.SpotLight(color, 0, 3.4, 1.0, 1, 1.6);
    l.position.copy(pos).z += 0.02;
    l.target.position.copy(pos).add(aim);
    scene.add(l, l.target);
    return { l, pos };
  };
  const pcSpill = spill('Hot_work_Screen', '#9fd0ff', new THREE.Vector3(-0.1, -0.5, 1.4));
  const tvSpill = spill('Hot_games_Screen', '#ff9aa8', new THREE.Vector3(0.2, -0.45, 1.4));
  const deskGlow = pcSpill.l;
  const tvGlow = tvSpill.l;
  const vendLight = new THREE.PointLight('#cfe9ff', 0, 7, 1.8);
  vendLight.position.set(-2.4, 1.2, -9.6);
  // the Showa ceiling lamp lights the whole room at night
  const ceilLight = new THREE.PointLight('#ffe2b0', 0, 6, 2);
  ceilLight.position.set(0, 2.05, -0.25);
  scene.add(lamp, vendLight, ceilLight);

  const sky = createSky(scene);
  const rice = createRice(scene, paddies, { count: lite ? 12000 : 34000, gradientMap: grad });
  const screens = createScreens(root);
  const life = createLife(scene, { reduce });
  const smokeNode = node('Smoke_Source');
  if (smokeNode) life.setSource(smokeNode.getWorldPosition(new THREE.Vector3()));
  const wind = createWind(scene, { reduce });

  // soft glow sprites for the things that light up at night (no post-processing: it is not
  // reliable on every GPU, and sprites are cheap)
  const halo = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,0.9)');
    grd.addColorStop(0.3, 'rgba(255,255,255,0.35)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  // soft rectangle for the screens (so the glow has the screen's shape)
  const rectHalo = (() => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 96;
    const g = c.getContext('2d');
    g.shadowColor = '#fff';
    g.shadowBlur = 26;
    g.shadowOffsetX = 1000;
    g.fillStyle = '#fff';
    g.fillRect(34 - 1000, 28, 60, 40);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const mkGlow = (map, p, w, h, c, op = 0.85) => {
    // depthTest off: a glow cut by the monitor's own body draws a hard diagonal edge
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: c, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    sp.position.copy(p);
    sp.scale.set(w, h, 1);
    sp.renderOrder = 8;
    sp.userData.op = op;
    scene.add(sp);
    return sp;
  };
  const glows = [
    mkGlow(halo, new THREE.Vector3(-1.5, 0.79, -0.3), 1.1, 1.1, '#ffb36a'),      // paper lamp
    mkGlow(halo, new THREE.Vector3(-2.5, 1.2, -9.8), 2.6, 2.6, '#cfe9ff'),       // vending machine
    mkGlow(rectHalo, pcSpill.pos.clone().add(new THREE.Vector3(0, 0, 0.03)), 0.62, 0.47, '#8fc8ff', 0.7),  // PC screen
    mkGlow(rectHalo, tvSpill.pos.clone().add(new THREE.Vector3(0, 0, 0.03)), 0.8, 0.6, '#ff8fa0', 0.7),    // TV screen
  ];
  const lampGlow = mkGlow(halo, new THREE.Vector3(0, 2.2, -0.25), 1.5, 1.5, '#ffd9a0', 0.6); // ceiling lamp
  glows.push(lampGlow);

  // ---------------------------------------------------------------- time of day
  let tod = night ? 1 : 0;
  let todFrom = tod, todTo = tod, todStart = 0, todDur = 1;
  function applyTime(t) {
    const p = sample(t);
    sky.set(p);
    scene.fog.color.copy(p.fog);
    renderer.toneMappingExposure = p.exposure;
    hemi.color.copy(p.hemiSky);
    hemi.groundColor.copy(p.hemiGround);
    hemi.intensity = p.hemiI;
    sun.color.copy(p.sun);
    sun.intensity = p.sunI;
    sun.position.copy(sun.target.position).addScaledVector(p.sunDir, 40);
    glowMats.clouds.color.copy(p.cloud);
    glowMats.decor.color.setScalar(0.75 + p.glow * 0.9);
    glowMats.train.color.copy(p.trainWin).multiplyScalar(p.trainWinI);
    fill.intensity = p.fillI;
    fill.color.copy(p.fillCol);
    lamp.intensity = p.lamp * 2.4;
    for (const m of cordMats) m.emissive.setRGB(0.55, 0.38, 0.2).multiplyScalar(p.lamp);
    ceilLight.intensity = p.lamp * 0.9;
    deskGlow.intensity = p.lamp * 2.0;
    tvGlow.intensity = p.lamp * 1.8;
    vendLight.intensity = p.lamp * 5;
    for (const g of glows) g.material.opacity = p.lamp * g.userData.op;
    life.setTime(p);
    current = p;
  }
  let current = null;
  applyTime(tod);

  // ---------------------------------------------------------------- camera rig
  const BASE_POS = new THREE.Vector3(0, 1.37, 1.6);
  const BASE_LOOK = new THREE.Vector3(0, 1.22, -10);
  const camPos = BASE_POS.clone();
  const camLook = BASE_LOOK.clone();
  const goalPos = BASE_POS.clone();
  const goalLook = BASE_LOOK.clone();
  let yaw = 0, yawGoal = 0; // drag to look around (touch)
  const pointer = new THREE.Vector2(0, 0);
  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  const pointerSmooth = new THREE.Vector2(0, 0);
  let focusId = null;

  // anchors for markers / focus: the top centre of each hot object's bounds
  const anchors = new Map();
  const box = new THREE.Box3();
  for (const [name, id] of hotRoots) {
    const n = node(name);
    if (!n || name === 'Train') continue;
    box.setFromObject(n);
    anchors.set(id, new THREE.Vector3((box.min.x + box.max.x) / 2, box.max.y + 0.06, (box.min.z + box.max.z) / 2));
  }
  const bounds = new Map();
  for (const [name, id] of hotRoots) {
    const n = node(name);
    if (!n || name === 'Train') continue;
    box.setFromObject(n);
    bounds.set(id, box.getBoundingSphere(new THREE.Sphere()));
    // the desk set is wide; frame the monitor itself
    const screen = id === 'work' && node('Hot_work_Screen');
    if (screen) bounds.set(id, new THREE.Sphere(box.setFromObject(screen).getCenter(new THREE.Vector3()), 0.3));
  }
  let shift = 0;
  // where the desktop camera aims: the thing itself, not the top of its bounds (the TV's antenna tips
  // would put the set at the bottom edge of the screen)
  const aims = new Map();
  for (const [name, id] of hotRoots) {
    const target = node(name + '_Screen') || node(name);
    if (!target || name === 'Train') continue;
    aims.set(id, box.setFromObject(target).getCenter(new THREE.Vector3()));
  }
  // the part of a phone screen between the top buttons and the card sheet
  const freeArea = () => {
    const top = 70;
    const sheetTop = canvas.clientHeight * (1 - 0.54);
    return { h: sheetTop - top, mid: (top + sheetTop) / 2 };
  };
  const trainAnchor = new THREE.Vector3();
  const lanternAnchor = new THREE.Vector3(-14, 16, -120);
  const anchorOf = (id) => {
    if (id === 'journey') return trainAnchor.set(THREE.MathUtils.clamp(train.position.x, -10, 10), 4.5, train.position.z);
    if (id === 'wishes') return lanternAnchor;
    return anchors.get(id);
  };

  function resize() {
    const w = canvas.clientWidth || innerWidth;
    const h = canvas.clientHeight || innerHeight;
    renderer.setSize(w, h, false);
    const aspect = w / h;
    camera.aspect = aspect;
    const hf = THREE.MathUtils.degToRad(80);
    let vf = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(hf / 2) / aspect));
    camera.fov = THREE.MathUtils.clamp(vf, 42, aspect < 1 ? 78 : 70);
    camera.updateProjectionMatrix();
    pxScale = renderer.getPixelRatio() * (h / 900);
  }
  let pxScale = 1;
  resize();
  addEventListener('resize', resize);

  // ---------------------------------------------------------------- picking
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const pickables = [...hotRoots.keys()].map(node).filter(Boolean);
  pickables.push(life.lanterns);
  if (cordProxy) pickables.push(cordProxy);
  if (fanProxy) pickables.push(fanProxy);
  const listeners = { hover: [], pick: [], frame: [], chime: [], train: [], gust: [] };
  const emit = (e, ...a) => listeners[e].forEach((f) => f(...a));

  function pickAt(x, y) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects(pickables, true);
    for (const h of hits) {
      if (h.object === cordProxy) return 'cord';
      if (h.object === fanProxy) return 'fan';
      if (h.object === life.lanterns) {
        if (current.night > 0.5) return 'wishes';
        continue;
      }
      const owner = ownerOf(h.object);
      if (owner) return hotRoots.get(owner.name);
    }
    return null;
  }

  let hoverId = null;
  let down = null;
  let lastMove = null;
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') {
      pointer.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
      lastMove = e;
    }
    if (down && e.pointerType !== 'mouse') {
      const dx = (e.clientX - down.x) / innerWidth;
      yawGoal = THREE.MathUtils.clamp(down.yaw - dx * 1.6, -0.55, 0.55); // drag the room: the view turns the opposite way
      if (Math.abs(e.clientX - down.x) > 8) down.moved = true;
    }
  });
  canvas.addEventListener('pointerdown', (e) => {
    down = { x: e.clientX, y: e.clientY, yaw: yawGoal, moved: false };
  });
  canvas.addEventListener('pointerup', (e) => {
    if (down && !down.moved && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 10) {
      const id = pickAt(e.clientX, e.clientY);
      if (id === 'cord') cordPull = 0.0001;
      if (id === 'fan') fanOn = !fanOn;
      emit('pick', id);
    }
    down = null;
  });
  canvas.addEventListener('pointerleave', () => {
    lastMove = null;
    if (hoverId) {
      hoverId = null;
      emit('hover', null);
    }
  });

  // ---------------------------------------------------------------- animation state
  const TRAIN_SPEED = 12;
  const trainState = { x: -150, dir: 1, wait: 2.5 };
  train.position.x = trainState.x;
  let lidGoal = 0;
  const hoverGlow = new Map();
  let swingPos = 0, swingVel = 0;
  let cordPull = 0;

  const proj = new THREE.Vector3();
  const markerOut = [];
  let raf = 0;
  let last = performance.now();
  let t0 = last;
  let slowFrames = 0;
  let running = true;

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!running) return;
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    const t = Math.max(0, now - t0) / 1000;

    // time of day tween
    if (tod !== todTo) {
      const k = Math.min((now - todStart) / todDur, 1);
      tod = THREE.MathUtils.lerp(todFrom, todTo, k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
      if (k >= 1) tod = todTo;
      applyTime(tod);
    }

    // wind: mostly calm, with a gust now and then. The chime only rings inside a gust.
    const gust = wind.update(dt, current.night, (peak, dur) => emit('gust', peak, dur), (st) => emit('chime', st));
    const gustK = Math.max(0, gust - 0.12);
    rice.update(t, current.wind * (0.55 + gust * 1.5) * (reduce ? 0.4 : 1));
    sway.update(t, reduce ? gustK * 0.3 : gustK);
    life.setWind(gust);
    fanPower += ((fanOn ? 1 : 0) - fanPower) * Math.min(1, dt * 1.2); // spins up and coasts down
    ribbons?.update(t, gustK, 1 - current.night * 0.65, fanPower);
    if (cord) {
      if (cordPull > 0) {
        cordPull += dt;
        const k = Math.min(cordPull / 0.5, 1);
        cord.scale.y = 1 + Math.sin(k * Math.PI) * 0.16;
        if (k >= 1) {
          cordPull = 0;
          cord.scale.y = 1;
        }
      }
      cord.rotation.z = Math.sin(t * 1.1) * 0.012 + gustK * Math.sin(t * 3.3) * 0.06;
      cord.rotation.x = gustK * Math.cos(t * 2.7) * 0.04;
    }
    if (furin) {
      const amp = (0.015 + gust * 0.16) * (reduce ? 0.3 : 1);
      swingVel += (-swingPos * 9 - swingVel * 1.2) * dt + Math.sin(t * 3.1) * amp * dt * 9;
      swingPos += swingVel * dt;
      furin.rotation.z = swingPos + Math.sin(t * 1.7) * amp * 0.3;
      furin.rotation.x = swingPos * 0.6;
    }
    if (sudare) sudare.rotation.x = -(gust - 0.12) * 0.22 * (reduce ? 0.3 : 1) - Math.sin(t * 2.3) * gust * 0.04;
    if (fan) fan.rotation.z -= dt * (reduce ? 3 : 14) * fanPower;
    if (clouds) clouds.position.x = ((t * 0.9 + 200) % 400) - 200;

    // train: crosses, waits, crosses back
    if (trainState.wait > 0) {
      trainState.wait -= dt;
    } else {
      trainState.x += trainState.dir * TRAIN_SPEED * dt;
      if (Math.abs(trainState.x) > 150) {
        trainState.x = 150 * Math.sign(trainState.x);
        trainState.dir *= -1;
        trainState.wait = 10 + Math.random() * 14;
      }
    }
    train.position.x = trainState.x;
    emit('train', Math.max(0, 1 - Math.abs(trainState.x) / 110), trainState.wait <= 0);

    // the wall clock keeps the visitor's own time
    if (clock.minute) {
      const d = new Date();
      const sec = d.getSeconds() + d.getMilliseconds() / 1000;
      const min = d.getMinutes() + sec / 60;
      const hr = (d.getHours() % 12) + min / 60;
      clock.hour.rotation.x = (hr / 12) * Math.PI * 2;
      clock.minute.rotation.x = (min / 60) * Math.PI * 2;
      const tick = Math.floor(sec) + Math.min(1, (sec % 1) * 8) * 0.9; // a quick step, then a pause
      clock.second.rotation.x = (tick / 60) * Math.PI * 2;
      if (clock.pend) clock.pend.rotation.x = Math.sin(t * Math.PI) * 0.34;
    }

    // the little skill models in the box bob and turn, more once the lid is open
    const lidK = Math.min(1, Math.abs(lid ? lid.rotation.x : 0) / 1.95);
    for (let i = 0; i < skillItems.length; i++) {
      const it = skillItems[i];
      it.o.position.y = it.y0 + lidK * (0.045 + Math.sin(t * 1.6 + i * 1.3) * 0.012);
      it.o.rotation.y = lidK * (Math.sin(t * 0.7 + i) * 0.5);
    }

    // box lid
    if (lid) lid.rotation.x += (lidGoal - lid.rotation.x) * Math.min(1, dt * 6);

    // hover glow on hot objects
    for (const [id, mats] of hotMats) {
      const g = hoverGlow.get(id) ?? 0;
      const goal = id === hoverId || id === focusId ? 1 : 0;
      const v = g + (goal - g) * Math.min(1, dt * 8);
      hoverGlow.set(id, v);
      const pulse = v * (0.16 + Math.sin(t * 5) * 0.04);
      for (const m of mats) m.emissive.setRGB(pulse * 1.0, pulse * 0.75, pulse * 0.35);
    }

    // camera: base pose + pointer parallax + drag yaw, or a focus pose
    pointerSmooth.lerp(pointer, Math.min(1, dt * 3));
    yaw += (yawGoal - yaw) * Math.min(1, dt * 5);
    if (focusId) {
      const a = anchorOf(focusId);
      const far = focusId === 'journey' || focusId === 'wishes' || focusId === 'contact';
      if (far) goalPos.set(BASE_POS.x + a.x * 0.02, BASE_POS.y + 0.05, BASE_POS.z - 0.6);
      const aim = (!far && camera.aspect >= 1 && aims.get(focusId)) || a;
      if (!far) goalPos.copy(BASE_POS).lerp(aim, 0.42).setY(Math.max(aim.y + 0.35, 1.0));
      // keep the object in the part of the screen the card leaves free: left of the side card on
      // wide screens, above the bottom sheet on phones
      const dist = goalPos.distanceTo(aim);
      const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * dist;
      fwd.subVectors(aim, goalPos).normalize();
      right.crossVectors(fwd, UP).normalize();
      goalLook.copy(aim);
      if (camera.aspect >= 1) goalLook.addScaledVector(right, halfH * camera.aspect * 0.32);
      else {
        // phones: back off until the whole object fits above the sheet, and aim at its middle
        const b = bounds.get(focusId);
        if (b && !far) {
          const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
          const fit = Math.min(tanV * camera.aspect, tanV * freeArea().h / canvas.clientHeight);
          const d = THREE.MathUtils.clamp((b.radius * 0.95) / fit, 0.7, 3);
          fwd.subVectors(BASE_POS, b.center).normalize();
          fwd.y = Math.max(fwd.y, 0.3);
          goalPos.copy(b.center).addScaledVector(fwd.normalize(), d);
          goalPos.z = Math.min(goalPos.z, 1.7);
          goalLook.copy(b.center);
        }
      }
    } else {
      goalPos.set(BASE_POS.x + pointerSmooth.x * 0.08, BASE_POS.y - pointerSmooth.y * 0.04, BASE_POS.z);
      const lx = Math.sin(yaw) * 11.2;
      goalLook.set(BASE_LOOK.x + lx + pointerSmooth.x * 0.9, BASE_LOOK.y - pointerSmooth.y * 0.6, BASE_LOOK.z + (1 - Math.cos(yaw)) * 11.2);
    }
    const k = 1 - Math.exp(-dt * (reduce ? 10 : 2.6));
    camPos.lerp(goalPos, k);
    camLook.lerp(goalLook, k);
    camera.position.copy(camPos);
    camera.lookAt(camLook);

    // on phones, slide the picture up so its centre sits in the space above the sheet
    const wantShift = focusId && camera.aspect < 1 ? canvas.clientHeight / 2 - freeArea().mid : 0;
    shift += (wantShift - shift) * k;
    if (Math.abs(shift) > 0.5) camera.setViewOffset(canvas.clientWidth, canvas.clientHeight, 0, shift, canvas.clientWidth, canvas.clientHeight);
    else if (camera.view?.enabled) camera.clearViewOffset();

    // hover picking (mouse only), at most once a frame
    if (lastMove && !focusId) {
      const id = pickAt(lastMove.clientX, lastMove.clientY);
      if (id !== hoverId) {
        hoverId = id;
        emit('hover', id, lastMove.clientX, lastMove.clientY);
      } else if (id) emit('hover', id, lastMove.clientX, lastMove.clientY);
      lastMove = null;
    }

    screens.update(t);
    life.update(t, dt, pxScale);
    sky.update(t, pxScale);

    // markers in screen space
    markerOut.length = 0;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    for (const hs of hotspots) {
      const a = anchorOf(hs.id);
      if (!a) continue;
      proj.copy(a).project(camera);
      let vis = proj.z < 1 && Math.abs(proj.x) < 1.05 && Math.abs(proj.y) < 1.05;
      if (hs.id === 'wishes') vis = vis && current.night > 0.5;
      if (hs.id === 'journey') vis = vis && Math.abs(train.position.x) < 30;
      markerOut.push({ id: hs.id, x: (proj.x * 0.5 + 0.5) * w, y: (-proj.y * 0.5 + 0.5) * h, vis });
    }
    if (fan && !focusId) {
      proj.copy(fanAt).project(camera);
      markerOut.push({ id: 'fan', x: (proj.x * 0.5 + 0.5) * w, y: (-proj.y * 0.5 + 0.5) * h, vis: proj.z < 1 && Math.abs(proj.x) < 0.95 && Math.abs(proj.y) < 1 });
    } else if (fan) markerOut.push({ id: 'fan', x: 0, y: 0, vis: false });
    if (cord && !focusId) {
      proj.set(cord.position.x, cordBaseY - 0.6, cord.position.z).project(camera);
      markerOut.push({ id: 'cord', x: (proj.x * 0.5 + 0.5) * w, y: (-proj.y * 0.5 + 0.5) * h, vis: proj.z < 1 && Math.abs(proj.x) < 1 && Math.abs(proj.y) < 1 });
    }
    emit('frame', markerOut);

    if (frameNo++ % 2 === 0) renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);

    // adaptive quality: if frames stay slow, lower the resolution step by step
    if (dt > 0.034) slowFrames++;
    else slowFrames = Math.max(0, slowFrames - 1);
    if (slowFrames > 90) {
      slowFrames = 0;
      if (maxDpr > 1) {
        maxDpr = Math.max(1, maxDpr - 0.25);
        renderer.setPixelRatio(Math.min(devicePixelRatio, maxDpr));
        resize();
      }
    }
  }

  // compile everything before the first visible frame, so there is no hitch
  renderer.compile(scene, camera);
  raf = requestAnimationFrame(frame);
  document.addEventListener('visibilitychange', () => {
    running = !document.hidden;
    last = performance.now();
  });

  return {
    on(e, f) {
      listeners[e].push(f);
    },
    isNight: () => todTo > 0.5,
    setNight(n, animate = true) {
      fanOn = !n;
      if (!animate) fanPower = fanOn ? 1 : 0;
      todFrom = tod;
      todTo = n ? 1 : 0;
      todStart = performance.now();
      todDur = animate && !reduce ? 4200 : 1;
    },
    isFanOn: () => fanOn,
    playChannel: (src) => screens.play(src),
    focus(id) {
      focusId = id;
      // asking about the journey calls the train: if it is waiting off-screen, it sets off now
      if (id === 'journey' && (trainState.wait > 0 || Math.abs(trainState.x) > 60)) {
        trainState.wait = 0;
        trainState.x = -trainState.dir * 60;
      }
      lidGoal = id === 'skills' ? -1.95 : 0;
    },
    unfocus() {
      focusId = null;
      lidGoal = 0;
    },
    resetYaw() {
      yawGoal = 0;
    },
    dispose() {
      cancelAnimationFrame(raf);
      removeEventListener('resize', resize);
      renderer.dispose();
    },
  };
}
