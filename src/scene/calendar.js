// The wall calendar, painted on a canvas: a summer picture on top, August below, in the style of the
// month-by-month hanging calendars found in Japanese homes. Drawn once.
import * as THREE from 'three';

const DOW = ['日', '月', '火', '水', '木', '金', '土'];

export function createCalendarTexture() {
  const W = 512, H = 720;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#fbf6e8';
  g.fillRect(0, 0, W, H);

  // picture: sky, far hills, a rice field, a big sun, a cloud and a swallow
  const PH = 330;
  const sky = g.createLinearGradient(0, 0, 0, PH);
  sky.addColorStop(0, '#5aa8f2');
  sky.addColorStop(1, '#d6f0fb');
  g.fillStyle = sky;
  g.fillRect(14, 14, W - 28, PH);
  g.save();
  g.beginPath();
  g.rect(14, 14, W - 28, PH);
  g.clip();
  g.fillStyle = '#ffe9a8';
  g.beginPath();
  g.arc(370, 110, 52, 0, 7);
  g.fill();
  g.fillStyle = '#ffffff';
  for (const [x, y, r] of [[120, 100, 30], [155, 90, 38], [195, 104, 28], [140, 118, 30], [180, 120, 26]]) {
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  }
  g.fillStyle = '#8fbfbf';
  g.beginPath();
  g.moveTo(0, 250);
  for (let x = 0; x <= W; x += 20) g.lineTo(x, 215 + Math.sin(x * 0.02) * 22 + Math.sin(x * 0.05) * 8);
  g.lineTo(W, PH);
  g.lineTo(0, PH);
  g.fill();
  g.fillStyle = '#4f9448';
  g.beginPath();
  g.moveTo(0, 270);
  for (let x = 0; x <= W; x += 20) g.lineTo(x, 255 + Math.sin(x * 0.03 + 2) * 18);
  g.lineTo(W, PH);
  g.lineTo(0, PH);
  g.fill();
  for (let i = 0; i < 9; i++) {
    g.fillStyle = i % 2 ? '#9fd24a' : '#86c03c';
    g.beginPath();
    g.moveTo(14, 300 + i * 4);
    g.lineTo(W - 14, 296 + i * 4);
    g.lineTo(W - 14, PH + 14);
    g.lineTo(14, PH + 14);
    g.fill();
  }
  g.strokeStyle = '#243044';
  g.lineWidth = 3;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(300, 150);
  g.quadraticCurveTo(312, 138, 326, 150);
  g.quadraticCurveTo(340, 138, 352, 152);
  g.stroke();
  // sunflowers in the corner
  for (const [x, y, s] of [[60, 300, 1], [100, 310, 0.8]]) {
    g.strokeStyle = '#4f8a2f';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(x, y + 60);
    g.lineTo(x, y);
    g.stroke();
    g.fillStyle = '#ffcc1f';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.beginPath();
      g.ellipse(x + Math.cos(a) * 20 * s, y + Math.sin(a) * 20 * s, 11 * s, 6 * s, a, 0, 7);
      g.fill();
    }
    g.fillStyle = '#5b3216';
    g.beginPath();
    g.arc(x, y, 12 * s, 0, 7);
    g.fill();
  }
  g.restore();
  g.strokeStyle = '#d7c9a6';
  g.lineWidth = 2;
  g.strokeRect(14, 14, W - 28, PH);

  // month header
  g.fillStyle = '#d6304a';
  g.fillRect(14, PH + 28, W - 28, 74);
  g.fillStyle = '#ffffff';
  g.font = 'bold 56px "Zen Maru Gothic", "Hiragino Maru Gothic ProN", "Yu Gothic", sans-serif';
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.fillText('8月', 34, PH + 66);
  g.font = 'bold 22px "Zen Maru Gothic", system-ui, sans-serif';
  g.textAlign = 'right';
  g.fillText('AUGUST', W - 34, PH + 56);
  g.font = '15px "Zen Maru Gothic", system-ui, sans-serif';
  g.fillText('葉月  はづき', W - 34, PH + 82);

  // grid: August 2026 starts on a Saturday
  const x0 = 24, y0 = PH + 118, cw = (W - 48) / 7, ch = 44;
  g.textAlign = 'center';
  g.font = 'bold 20px "Zen Maru Gothic", "Yu Gothic", sans-serif';
  DOW.forEach((d, i) => {
    g.fillStyle = i === 0 ? '#d6304a' : i === 6 ? '#3f7fd0' : '#3a3a40';
    g.fillText(d, x0 + cw * (i + 0.5), y0 + 12);
  });
  g.font = 'bold 24px "Zen Maru Gothic", system-ui, sans-serif';
  const first = 6;
  for (let d = 1; d <= 31; d++) {
    const idx = first + d - 1;
    const col = idx % 7, row = Math.floor(idx / 7);
    const cx = x0 + cw * (col + 0.5), cy = y0 + 46 + row * ch;
    if (d === 11 || d === 15) {
      // 山の日 and the Obon holiday week, circled in red
      g.strokeStyle = '#d6304a';
      g.lineWidth = 2.5;
      g.beginPath();
      g.arc(cx, cy, 17, 0, 7);
      g.stroke();
    }
    g.fillStyle = col === 0 || d === 11 ? '#d6304a' : col === 6 ? '#3f7fd0' : '#3a3a40';
    g.fillText(String(d), cx, cy);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// The wall clock's dial: cream face, black numerals, minute ticks and a little vintage lettering.
export function createClockFaceTexture() {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const R = S / 2;
  g.fillStyle = '#f6f0dc';
  g.beginPath();
  g.arc(R, R, R - 2, 0, 7);
  g.fill();
  const rim = g.createRadialGradient(R, R, R * 0.8, R, R, R);
  rim.addColorStop(0, 'rgba(120,90,40,0)');
  rim.addColorStop(1, 'rgba(120,90,40,0.28)');
  g.fillStyle = rim;
  g.beginPath();
  g.arc(R, R, R - 2, 0, 7);
  g.fill();
  g.strokeStyle = '#3a3a40';
  g.lineCap = 'round';
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const major = i % 5 === 0;
    g.lineWidth = major ? 6 : 2.5;
    g.beginPath();
    g.moveTo(R + Math.sin(a) * (R - 18), R - Math.cos(a) * (R - 18));
    g.lineTo(R + Math.sin(a) * (R - (major ? 44 : 32)), R - Math.cos(a) * (R - (major ? 44 : 32)));
    g.stroke();
  }
  g.fillStyle = '#2a2a30';
  g.font = 'bold 54px Georgia, "Times New Roman", serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let h = 1; h <= 12; h++) {
    const a = (h / 12) * Math.PI * 2;
    g.fillText(String(h), R + Math.sin(a) * (R - 84), R - Math.cos(a) * (R - 84));
  }
  g.font = 'italic 22px Georgia, serif';
  g.fillStyle = '#6a5a3a';
  g.fillText('Made in Japan', R, R + 128);
  g.font = 'bold 20px Georgia, serif';
  g.fillText('SUNRISE', R, R - 118 + 40);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
