// The "Extracting Vedant Setup.exe" window shown while the 3D scene loads.
// It lists the real files as they arrive, rotates tips, lets visitors release lanterns while they wait,
// and after a few seconds offers a way out to Classic view, so nobody is ever stuck on it.
import gsap from 'gsap';

const SLOW_AFTER_MS = 4500;

export function initLoader({ content, reduce, hideOverlay, onClassic }) {
  const L = content.ui.loader;
  const el = document.getElementById('loader');
  const $ = (s) => el.querySelector(s);
  const fill = $('#loader-fill');
  const bar = $('.bar');
  const pct = $('#loader-pct');
  const files = $('.loader-files');
  const tipText = $('.loader-tip-text');
  const slow = $('.loader-slow');
  const field = $('.lantern-field');
  const released = $('.loader-released');
  const play = $('.loader-play');
  const toast = document.querySelector('.toast');

  let shown = false;
  let slowTimer = 0;
  let spawnTimer = 0;
  let count = 0;
  let tip = 0;
  let lastV = 0;

  // ---------- tips ----------
  $('[data-next-tip]').addEventListener('click', () => {
    tip = (tip + 1) % L.tips.length;
    tipText.textContent = L.tips[tip];
  });

  // ---------- way out ----------
  $('[data-loader-classic]').addEventListener('click', () => onClassic());

  // ---------- lanterns to release while waiting ----------
  if (reduce) play.hidden = true;
  function spawn() {
    if (field.childElementCount >= 9) return;
    const b = document.createElement('span');
    b.className = 'lf-lantern';
    const size = 18 + Math.random() * 16;
    b.style.cssText = `left:${4 + Math.random() * 92}%;--s:${size.toFixed(0)}px;--t:${(9 + Math.random() * 7).toFixed(1)}s;--sway:${(Math.random() * 40 - 20).toFixed(0)}px`;
    b.addEventListener('animationend', (e) => { if (e.target === b) b.remove(); });
    b.addEventListener('pointerdown', () => {
      if (b.classList.contains('is-free')) return;
      b.classList.add('is-free');
      count++;
      released.textContent = L.released.replace('{n}', count);
      setTimeout(() => b.remove(), 1200);
    }, { once: true });
    field.appendChild(b);
  }

  function setProgress(v, { duration = 0.35 } = {}) {
    v = Math.max(lastV, v); // never go backwards
    lastV = v;
    gsap.to(fill, {
      scaleX: v,
      duration: reduce ? 0 : duration,
      ease: duration > 1 ? 'power2.out' : 'power1.out',
      overwrite: true,
      onUpdate: showPct,
      onComplete: showPct,
    });
  }
  // The number follows the bar as it animates, so a slow creep reads as movement, not a frozen 3%.
  function showPct() {
    const p = Math.round(gsap.getProperty(fill, 'scaleX') * 100);
    pct.textContent = `${p}%`;
    bar.setAttribute('aria-valuenow', p);
  }

  function addFile(name) {
    const li = document.createElement('li');
    li.textContent = name;
    files.appendChild(li);
    while (files.childElementCount > 4) files.firstElementChild.remove();
  }

  function stop() {
    clearTimeout(slowTimer);
    clearInterval(spawnTimer);
    gsap.killTweensOf(fill);
  }

  return {
    show() {
      if (shown) return;
      shown = true;
      el.hidden = false;
      slow.hidden = true;
      if (!files.childElementCount) addFile(L.firstFile);
      slowTimer = setTimeout(() => { slow.hidden = false; }, SLOW_AFTER_MS);
      if (!reduce) {
        spawn();
        spawnTimer = setInterval(spawn, 1100);
      }
    },
    /** v in 0..1; `file` adds a line to the extracted-files list. */
    progress(v, file, opts) {
      setProgress(v, opts);
      if (file) addFile(file);
    },
    engineLoaded() { addFile(L.engineFile); },
    async hide() {
      stop();
      shown = false;
      await hideOverlay(el);
      field.replaceChildren();
    },
    /** Instant hide (switching to Classic view). */
    reset() {
      stop();
      shown = false;
      el.hidden = true;
      field.replaceChildren();
    },
    /** A short message that the 3D view gave up and Classic view is showing. */
    notifyGaveUp() {
      toast.textContent = L.gaveUp;
      toast.hidden = false;
      setTimeout(() => { toast.hidden = true; }, 9000);
    },
  };
}
