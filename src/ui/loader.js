// The "Extracting Vedant Setup.exe" window shown while the 3D scene loads.
// It lists the real files as they arrive, runs a small catch-the-lanterns game anyone can play,
// and after a few seconds offers a way out to Classic view, so nobody is ever stuck on it.
// The window is already on screen before this runs (html.preboot, see the boot script in render.js);
// show() takes it over without a visible jump.
import gsap from 'gsap';

const SLOW_AFTER_MS = 4500; // from navigation start, same as the boot script
const BLUE_CHANCE = 0.14; // pale blue lanterns, like the hidden ones in the sky, are worth 5
const BEST_KEY = 'lanternBest';

export function initLoader({ content, reduce, hideOverlay, onClassic }) {
  const L = content.ui.loader;
  const doc = document.documentElement;
  const el = document.getElementById('loader');
  const $ = (s) => el.querySelector(s);
  const fill = $('#loader-fill');
  const bar = $('.bar');
  const pct = $('#loader-pct');
  const files = $('.loader-files');
  const slow = $('.loader-slow');
  const field = $('.lantern-field');
  const game = $('.catch');
  const scoreEl = $('[data-catch-score]');
  const bestEl = $('[data-catch-best]');
  const toast = document.querySelector('.toast');

  let shown = false;
  let slowTimer = 0;
  let spawnTimer = 0;
  let lastV = 0;

  $('[data-loader-classic]').addEventListener('click', () => onClassic());

  // ---------- catch the lanterns ----------
  // The best score is a per-browser nicety only; everything works without storage.
  let score = 0;
  let best = 0;
  try { best = Number(localStorage.getItem(BEST_KEY)) || 0; } catch { /* storage blocked */ }
  bestEl.textContent = best;
  if (reduce) game.hidden = true; // nothing moves with reduced motion, so there is nothing to catch
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) $('.catch-how').textContent = $('.catch-how').dataset.howMouse;

  function bump(points, x, y, blue) {
    score += points;
    scoreEl.textContent = score;
    if (score > best) {
      best = score;
      bestEl.textContent = best;
      try { localStorage.setItem(BEST_KEY, String(best)); } catch { /* storage blocked */ }
    }
    gsap.fromTo(scoreEl, { scale: 1.5 }, { scale: 1, duration: 0.35, ease: 'back.out(2)' });
    const pop = document.createElement('span');
    pop.className = `lf-pop${blue ? ' is-blue' : ''}`;
    pop.textContent = `+${points}`;
    pop.style.left = `${x}px`;
    pop.style.top = `${y}px`;
    pop.addEventListener('animationend', () => pop.remove());
    field.appendChild(pop);
  }

  function spawn() {
    if (field.querySelectorAll('.lf-lantern').length >= 10) return;
    const blue = Math.random() < BLUE_CHANCE;
    const b = document.createElement('span');
    b.className = `lf-lantern${blue ? ' is-blue' : ''}`;
    const size = (blue ? 20 : 24) + Math.random() * 14;
    const time = (blue ? 6 : 8) + Math.random() * 5; // blue ones rise faster
    b.style.cssText = `left:${3 + Math.random() * 90}%;--s:${size.toFixed(0)}px;--t:${time.toFixed(1)}s;--sway:${(Math.random() * 50 - 25).toFixed(0)}px`;
    b.addEventListener('animationend', (e) => { if (e.target === b && !b.classList.contains('is-free')) b.remove(); });
    b.addEventListener('pointerdown', (e) => {
      if (b.classList.contains('is-free')) return;
      e.preventDefault();
      // freeze it where it was caught, then let the catch animation play from there
      const r = b.getBoundingClientRect();
      b.style.animation = 'none';
      b.style.left = `${r.left}px`;
      b.style.top = `${r.top}px`;
      b.style.bottom = 'auto';
      b.style.transform = 'none';
      void b.offsetWidth;
      b.style.animation = '';
      b.classList.add('is-free');
      bump(blue ? 5 : 1, r.left + r.width / 2, r.top, blue);
      setTimeout(() => b.remove(), 700);
    });
    field.appendChild(b);
  }

  // ---------- progress ----------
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
    while (files.childElementCount > 3) files.firstElementChild.remove();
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
      if (doc.classList.contains('preboot')) {
        // Carry on from where the CSS-only bar got to, then hand over from CSS to JS.
        const m = getComputedStyle(fill).transform.match(/matrix\(([^,]+)/);
        const s = m ? Number(m[1]) : 0;
        el.hidden = false;
        doc.classList.remove('preboot');
        gsap.set(fill, { scaleX: s });
        lastV = Math.max(lastV, s);
        showPct();
      }
      el.hidden = false;
      const wait = SLOW_AFTER_MS - performance.now();
      if (wait <= 0) slow.hidden = false;
      else if (slow.hidden) slowTimer = setTimeout(() => { slow.hidden = false; }, wait);
      if (!reduce) {
        spawn();
        spawnTimer = setInterval(spawn, 800);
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
      doc.classList.remove('preboot');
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
