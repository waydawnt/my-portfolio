// Live screens drawn on small canvases: the PC runs a packaging job in PowerShell, the TV plays a
// little pixel platformer, the phone plays Japanese radio. Redrawn ~12 times a second.
import * as THREE from 'three';

function makeTex(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false; // glTF UVs have their origin at the top left
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  return { c, g: c.getContext('2d'), tex };
}

// ---------------------------------------------------------------- PC: PowerShell packaging job
const JOBS = [
  ['PS C:\\Packages> .\\Build-Package.ps1 -App "Notepad++"', 'Capturing installer...      done', 'Creating transform (.mst)... done', 'Wrapping: PSAppDeployToolkit done', 'Testing silent install /qn  exit 0', 'Upload to Intune -Ring UAT  ok'],
  ['PS C:\\Packages> Get-Request -Queue Exchange', 'REQ0042  Shared mailbox    new', 'Connect-ExchangeOnline      ok', 'Add-MailboxPermission       ok', 'Update ticket, close        DONE', ''],
  ['PS C:\\Packages> msiexec /i app.msi /qn /l*v log.txt', 'Installing...', 'Return value 3010', '> success, restart required', 'Deploy-Ring -Name Pilot     ok', ''],
];

function drawPC(s, t) {
  const { g, c } = s;
  const W = c.width, H = c.height;
  g.fillStyle = '#0c2a4a';
  g.fillRect(0, 0, W, H);
  g.font = 'bold 15px ui-monospace, Consolas, monospace';
  const job = JOBS[Math.floor(t / 9) % JOBS.length];
  const local = t % 9;
  const shown = Math.min(job.length, Math.floor(local / 1.0) + 1);
  for (let i = 0; i < shown; i++) {
    let line = job[i];
    if (i === shown - 1 && i === 0) line = line.slice(0, Math.floor((local % 1) * line.length * 1.6));
    g.fillStyle = i === 0 ? '#f3f3f3' : /done|ok|DONE|exit 0|success/.test(line) ? '#8dffb0' : '#cfe9ff';
    g.fillText(line, 10, 26 + i * 22);
  }
  if (Math.floor(t * 2) % 2 === 0) {
    g.fillStyle = '#f3f3f3';
    g.fillRect(10, 26 + shown * 22 - 13, 9, 15);
  }
  // scanlines and a soft vignette, for the CRT feel
  g.fillStyle = 'rgba(0,0,0,0.12)';
  for (let y = 0; y < H; y += 3) g.fillRect(0, y, W, 1);
  const v = g.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.8);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,0.45)');
  g.fillStyle = v;
  g.fillRect(0, 0, W, H);
}

// ---------------------------------------------------------------- TV: tiny dusk platformer
function drawTV(s, t) {
  const { g, c } = s;
  const W = c.width, H = c.height;
  const px = 4; // chunky pixels
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#2a1d5c');
  sky.addColorStop(0.6, '#d9546a');
  sky.addColorStop(1, '#ffb36b');
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#ffe9a8';
  g.beginPath();
  g.arc(W * 0.72, H * 0.52, 26, 0, Math.PI * 2);
  g.fill();
  const scroll = t * 40;
  // ruined city skyline, two parallax layers
  for (const [col, speed, base, seed] of [['#4a2f6a', 0.3, 0.58, 3], ['#2b1d44', 0.6, 0.7, 7]]) {
    g.fillStyle = col;
    for (let i = -1; i < 12; i++) {
      const x = ((i * 48 - scroll * speed) % (W + 96) + W + 96) % (W + 96) - 48;
      const hgt = (((i * 37 + seed * 11) % 7) + 3) * 12;
      g.fillRect(Math.round(x / px) * px, H * base - hgt, 40, hgt + H);
    }
  }
  // ground with gaps
  const gy = H - 40;
  g.fillStyle = '#1a1230';
  for (let i = -1; i < 10; i++) {
    const x = ((i * 64 - scroll) % (W + 128) + W + 128) % (W + 128) - 64;
    g.fillRect(Math.round(x / px) * px, gy, i % 4 === 0 ? 36 : 64, 40);
  }
  // the runner: jumps on a loop
  const ph = (t * 1.1) % 1;
  const jump = Math.max(0, Math.sin(ph * Math.PI * 2)) * 46;
  const rx = 90, ry = gy - 24 - jump;
  g.fillStyle = '#f3f3f3';
  g.fillRect(rx, ry, 12, 16);
  g.fillStyle = '#ffb36b';
  g.fillRect(rx + 2, ry - 8, 8, 8);
  g.fillStyle = '#f3f3f3';
  const leg = Math.floor(t * 10) % 2 ? 4 : 0;
  g.fillRect(rx + leg, ry + 16, 4, 8);
  g.fillRect(rx + 8 - leg, ry + 16, 4, 8);
  // scarf
  g.fillStyle = '#d6304a';
  g.fillRect(rx - 8 - (Math.floor(t * 8) % 2) * 2, ry + 2, 10, 4);
  // HUD
  g.fillStyle = '#ffffff';
  g.font = 'bold 14px ui-monospace, Consolas, monospace';
  g.fillText('THE VOID', 12, 22);
  g.fillText(String(Math.floor(t * 7) % 10000).padStart(5, '0'), W - 64, 22);
  g.fillStyle = 'rgba(0,0,0,0.16)';
  for (let y = 0; y < H; y += 3) g.fillRect(0, y, W, 1);
}

// ---------------------------------------------------------------- phone: J-Station radio
function drawPhone(s, t) {
  const { g, c } = s;
  const W = c.width, H = c.height;
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#e9f4f3');
  bg.addColorStop(1, '#cfe7e4');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#2f8478';
  g.font = 'bold 18px system-ui, sans-serif';
  g.fillText('J-Station', 12, 30);
  g.fillStyle = '#5b6b6a';
  g.font = '11px system-ui, sans-serif';
  g.fillText('Now playing · Tokyo', 12, 48);
  // album disc
  g.save();
  g.translate(W / 2, 112);
  g.rotate(t * 0.8);
  g.fillStyle = '#2b3140';
  g.beginPath();
  g.arc(0, 0, 44, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#f2b441';
  g.beginPath();
  g.arc(0, 0, 14, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#d6304a';
  g.fillRect(-2, -40, 4, 18);
  g.restore();
  // equaliser
  for (let i = 0; i < 12; i++) {
    const h = 6 + (Math.sin(t * 6 + i * 1.7) * 0.5 + 0.5) * (Math.sin(t * 2.3 + i) * 0.5 + 0.5) * 34;
    g.fillStyle = i % 2 ? '#2f8478' : '#3fb7b0';
    g.fillRect(14 + i * 8.5, 200 - h, 6, h);
  }
  // mini player bar
  g.fillStyle = '#ffffff';
  g.fillRect(8, H - 40, W - 16, 30);
  g.fillStyle = '#2f8478';
  g.beginPath();
  g.moveTo(20, H - 32);
  g.lineTo(20, H - 18);
  g.lineTo(31, H - 25);
  g.fill();
  g.fillStyle = '#9aa';
  g.fillRect(40, H - 26, W - 60, 3);
  g.fillStyle = '#2f8478';
  g.fillRect(40, H - 26, ((t * 0.05) % 1) * (W - 60), 3);
}

// Lays the canvas flat across each screen quad, top-left to bottom-right as seen from the front,
// from the quad's own corners (robust to however the exporter stored its UVs).
function fitUVs(mesh) {
  const g = mesh.geometry;
  const pos = g.attributes.position;
  const pts = [];
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) pts.push(v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).clone());
  const n = new THREE.Vector3().crossVectors(pts[1].clone().sub(pts[0]), pts[2].clone().sub(pts[0])).normalize();
  if (n.z < 0) n.negate(); // the screens all face into the room (+Z)
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), n).normalize();
  const up = new THREE.Vector3().crossVectors(n, right).normalize();
  const us = pts.map((p) => p.dot(right));
  const vs = pts.map((p) => p.dot(up));
  const u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs);
  const uv = new Float32Array(pos.count * 2);
  pts.forEach((p, i) => {
    uv[i * 2] = (us[i] - u0) / (u1 - u0);
    uv[i * 2 + 1] = (v1 - vs[i]) / (v1 - v0);
  });
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

export function createScreens(root) {
  const defs = [
    { node: 'Hot_work_Screen', w: 400, h: 300, draw: drawPC },
    { node: 'Hot_games_Screen', w: 320, h: 240, draw: drawTV },
    { node: 'Hot_apps_Screen', w: 128, h: 256, draw: drawPhone },
  ];
  const live = [];
  for (const d of defs) {
    const node = root.getObjectByName(d.node);
    if (!node) continue;
    const s = makeTex(d.w, d.h);
    const mat = new THREE.MeshBasicMaterial({ map: s.tex, toneMapped: false });
    node.updateWorldMatrix(true, true);
    node.traverse((o) => {
      if (!o.isMesh) return;
      o.material = mat;
      fitUVs(o);
    });
    live.push({ ...d, ...s, mat });
  }
  // the TV can show real game footage: muted looping clips; the drawn game stays until one plays
  const tv = live.find((s) => s.node === 'Hot_games_Screen');
  let video = null;
  let videoTex = null;
  function play(src) {
    if (!tv || !src) return;
    if (!video) {
      video = document.createElement('video');
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.setAttribute('playsinline', '');
      video.addEventListener('playing', () => {
        videoTex?.dispose();
        videoTex = new THREE.VideoTexture(video);
        videoTex.colorSpace = THREE.SRGBColorSpace;
        videoTex.flipY = false;
        tv.mat.map = videoTex;
        tv.mat.needsUpdate = true;
      });
    }
    video.src = src;
    video.play().catch(() => {});
  }
  let last = -1;
  return {
    play,
    update(t) {
      if (t - last < 1 / 12) return;
      last = t;
      for (const s of live) {
        s.draw(s, t);
        s.tex.needsUpdate = true;
      }
    },
  };
}
