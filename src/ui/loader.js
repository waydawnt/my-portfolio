// The "Extracting Vedant Setup.exe" window shown while the 3D scene loads.
// It lists the real files as they arrive, runs a short msiexec quiz, lets visitors release lanterns,
// and after a few seconds offers a way out to Classic view, so nobody is ever stuck on it.
// The window is already on screen before this runs (html.preboot, see the boot script in render.js);
// show() takes it over without a visible jump.
import gsap from 'gsap';

const SLOW_AFTER_MS = 4500; // from navigation start, same as the boot script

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
  const released = $('.loader-released');
  const play = $('.loader-play');
  const toast = document.querySelector('.toast');

  let shown = false;
  let slowTimer = 0;
  let spawnTimer = 0;
  let count = 0;
  let lastV = 0;

  $('[data-loader-classic]').addEventListener('click', () => onClassic());

  // ---------- quiz ----------
  {
    const Q = L.quiz;
    const qEl = $('.quiz-q');
    const opts = $('.quiz-opts');
    const why = $('.quiz-why');
    const next = $('[data-quiz-next]');
    const scoreEl = $('.quiz-score');
    let order; // set below; question 0 is already in the HTML
    let pos = 0;
    let right = 0;
    let asked = 0;

    const shuffled = () => {
      const a = Q.questions.map((_, i) => i);
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    };

    function render(qi) {
      const item = Q.questions[qi];
      qEl.textContent = item.q;
      opts.replaceChildren(
        ...item.options.map((o, i) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'quiz-opt';
          b.dataset.i = i;
          b.textContent = o;
          return b;
        })
      );
      why.textContent = '';
      why.className = 'quiz-why';
      next.hidden = true;
    }

    opts.addEventListener('click', (e) => {
      const b = e.target.closest('.quiz-opt');
      if (!b || b.disabled) return;
      const item = Q.questions[order[pos]];
      const ok = Number(b.dataset.i) === item.answer;
      asked++;
      if (ok) right++;
      opts.querySelectorAll('.quiz-opt').forEach((o) => {
        o.disabled = true;
        if (Number(o.dataset.i) === item.answer) o.classList.add('is-right');
      });
      if (!ok) b.classList.add('is-wrong');
      why.className = `quiz-why ${ok ? 'is-right' : 'is-wrong'}`;
      const verdict = document.createElement('strong');
      verdict.textContent = ok ? Q.correct : Q.wrong;
      why.replaceChildren(verdict, ` ${item.why}`);
      scoreEl.textContent = Q.score.replace('{n}', right).replace('{total}', asked);
      next.hidden = false;
      next.focus({ preventScroll: true });
    });

    next.addEventListener('click', () => {
      pos++;
      if (pos >= order.length) {
        // A fresh order each round, never repeating the question just asked.
        const last = order[order.length - 1];
        order = shuffled();
        if (order[0] === last) order.push(order.shift());
        pos = 0;
      }
      render(order[pos]);
      opts.querySelector('.quiz-opt')?.focus({ preventScroll: true });
    });

    // After the first question, continue in a random order.
    order = [0, ...shuffled().filter((i) => i !== 0)];
  }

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
