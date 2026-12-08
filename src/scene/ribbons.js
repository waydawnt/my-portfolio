// Airflow streamers tied to the electric fan: thin paper tapes that show which way the air is going.
// They stream out in front of the cage, flutter all the time, and flap harder in a gust.
import * as THREE from 'three';

const COLORS = ['#e8434f', '#f6f3ea', '#4a8fd8', '#f2c14e'];
const SEG = 12;

export function createFanRibbons(scene, fan) {
  fan.updateWorldMatrix(true, false);
  const hub = new THREE.Vector3();
  fan.getWorldPosition(hub);
  const q = fan.getWorldQuaternion(new THREE.Quaternion()); // before it starts spinning
  const dir = new THREE.Vector3(0, 0, 1).applyQuaternion(q);   // the way the air goes
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
  const up = new THREE.Vector3(0, 1, 0);
  const mat = new THREE.MeshBasicMaterial({ vertexColors: false, side: THREE.DoubleSide, fog: true });
  const items = [];
  [48, 132, 228, 312].forEach((deg, i) => {
    const a = (deg * Math.PI) / 180;
    const anchor = hub.clone().addScaledVector(dir, 0.04).addScaledVector(right, Math.cos(a) * 0.135).addScaledVector(up, Math.sin(a) * 0.135);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SEG + 1) * 2 * 3), 3));
    const idx = [];
    for (let j = 0; j < SEG; j++) {
      const k = j * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
    g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: COLORS[i], side: THREE.DoubleSide, fog: true }));
    m.frustumCulled = false;
    m.castShadow = true;
    scene.add(m);
    items.push({ m, anchor, len: 0.22 + (i % 2) * 0.04, ph: i * 1.7 });
  });
  const p = new THREE.Vector3();
  const w = new THREE.Vector3();
  return {
    update(t, gust, daylight, power = 1) {
      const amp = (0.02 + gust * 0.035) * (0.15 + 0.85 * power);
      for (const it of items) {
        const pos = it.m.geometry.attributes.position;
        for (let j = 0; j <= SEG; j++) {
          const s = j / SEG;
          p.copy(it.anchor)
            .addScaledVector(dir, it.len * s * (0.08 + 0.92 * power))
            .addScaledVector(up, -it.len * s * (1 - power) - 0.1 * s * s * power + Math.sin(t * 5.3 - s * 7 + it.ph) * amp * 0.7 * s)
            .addScaledVector(right, Math.sin(t * 8.5 - s * 9 + it.ph) * amp * s);
          w.copy(up).addScaledVector(right, Math.sin(t * 4 + s * 6 + it.ph) * 0.9).normalize().multiplyScalar(0.0125 * (1 - s * 0.25));
          pos.setXYZ(j * 2, p.x + w.x, p.y + w.y, p.z + w.z);
          pos.setXYZ(j * 2 + 1, p.x - w.x, p.y - w.y, p.z - w.z);
        }
        pos.needsUpdate = true;
        it.m.material.color.setScalar(0).add(new THREE.Color(COLORS[items.indexOf(it)])).multiplyScalar(0.3 + 0.7 * daylight);
      }
    },
  };
}
