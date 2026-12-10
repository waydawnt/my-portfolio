// UI logic. The page is fully readable without this file (the text version is the base); this adds
// the 3D room, the object cards, day/night, sound and the résumé sheet.
import content from './content.json';
import { createAudio } from './audio.js';

const doc = document.documentElement;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const params = new URLSearchParams(location.search);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const touch = matchMedia('(pointer: coarse)').matches;
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};
const H = content.hotspots;
const byId = Object.fromEntries(H.map((h) => [h.id, h]));

// ---------------------------------------------------------------- quizzes (text version and cards)
function initQuiz(el) {
  if (el.dataset.ready) return;
  el.dataset.ready = '1';
  const qs = JSON.parse($('script', el).textContent);
  let i = Math.floor(Math.random() * qs.length);
  const text = $('.q-text', el), opts = $('.q-opts', el), why = $('.q-why', el);
  const show = () => {
    const q = qs[i % qs.length];
    text.textContent = q.q;
    why.textContent = '';
    opts.replaceChildren(
      ...q.options.map((o, k) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'q-opt';
        b.textContent = o;
        b.addEventListener('click', () => {
          $$('.q-opt', opts).forEach((x, j) => {
            x.disabled = true;
            if (j === q.answer) x.classList.add('right');
          });
          if (k !== q.answer) b.classList.add('wrong');
          why.textContent = `${k === q.answer ? el.dataset.correct : el.dataset.wrong} ${q.why}`;
          const again = document.createElement('button');
          again.type = 'button';
          again.className = 'linkbtn q-again';
          again.textContent = el.dataset.again;
          again.addEventListener('click', () => { i++; show(); });
          why.append(' ', again);
        });
        return b;
      })
    );
  };
  show();
}
$$('[data-quiz]').forEach(initQuiz);

// ---------------------------------------------------------------- loader
const loaderEl = $('#loader');
const bar = $('.ld-bar i');
let shownProgress = 0;
function progress(v) {
  shownProgress = Math.max(shownProgress, v);
  bar.style.transform = `scaleX(${shownProgress.toFixed(3)})`;
}
function hideLoader() {
  clearTimeout(window.__bootTimer);
  doc.classList.remove('preboot');
  loaderEl.classList.add('done');
  setTimeout(() => { if (loaderEl.classList.contains('done')) loaderEl.hidden = true; }, 2200); // after the doors have slid open
}

// ---------------------------------------------------------------- views
const toggle = $('#view-toggle');
let world = null;
let worldPromise = null;
let in3D = false;
const GIVE_UP_MS = 40000;

function setToggle() {
  toggle.textContent = in3D ? toggle.dataset.labelText : toggle.dataset.labelRoom;
}

function enterText(remember = true) {
  in3D = false;
  closeCard(false);
  doc.classList.remove('mode-3d', 'preboot');
  loaderEl.hidden = true;
  if (remember) store.set('view', 'text');
  setToggle();
}

async function enter3D() {
  in3D = true;
  store.set('view', '3d');
  doc.classList.add('mode-3d');
  setToggle();
  if (world) return;
  if (!worldPromise) {
    loaderEl.hidden = false;
    loaderEl.classList.remove('done');
    doc.classList.add('preboot');
    progress(0.08);
    const giveUp = setTimeout(() => {
      if (!world && in3D) {
        console.warn('Room not ready after 40 s, showing the text version.');
        enterText(false);
        showNote(content.ui.gaveUp);
      }
    }, GIVE_UP_MS);
    worldPromise = import('./scene/world.js')
      .then(({ createWorld }) => {
        progress(0.3);
        return createWorld({
          canvas: $('#world'),
          hotspots: H,
          reduce,
          night: doc.classList.contains('is-night'),
          onProgress: (v) => progress(0.3 + v * 0.65),
        });
      })
      .then((w) => {
        clearTimeout(giveUp);
        world = w;
        wireWorld(w);
        progress(1);
        if (in3D) setTimeout(hideLoader, 250);
        return w;
      })
      .catch((err) => {
        clearTimeout(giveUp);
        console.warn('3D room unavailable, using the text version.', err);
        worldPromise = null;
        enterText(false);
      });
  }
}

function showNote(text) {
  const n = document.createElement('p');
  n.className = 'note';
  n.setAttribute('role', 'status');
  n.textContent = text;
  $('#text').prepend(n);
}

toggle.addEventListener('click', () => (in3D ? enterText() : enter3D()));
$('[data-to-text]')?.addEventListener('click', () => {
  closeResume();
  enterText();
  $('#text').focus();
});

// ---------------------------------------------------------------- cards
const card = $('#card');
const cardBody = $('#card-body');
const cardObj = $('#card-obj');
const dots = $$('.card-dots i');
let openId = null;
let lastFocus = null;
let playTV = () => {}; // set once the room is ready

function openCard(id) {
  const h = byId[id];
  const src = $(`#s-${id}`);
  if (!h || !src) return;
  if (!openId) lastFocus = document.activeElement;
  openId = id;
  const clone = src.cloneNode(true);
  $('.hs-obj', clone)?.remove();
  // ids must stay unique: the card heading gets its own id
  $$('[id]', clone).forEach((e) => e.removeAttribute('id'));
  const title = $('.h-title', clone);
  if (title) title.id = 'card-title';
  cardBody.replaceChildren(...clone.childNodes);
  // the copy carries the original's "ready" mark but not its click handlers
  $$('[data-quiz]', cardBody).forEach((q) => delete q.dataset.ready);
  $$('[data-quiz]', cardBody).forEach(initQuiz);
  cardObj.textContent = `${h.icon}  ${h.object}`;
  dots.forEach((d, i) => d.classList.toggle('on', H[i].id === id));
  card.hidden = false;
  card.dataset.id = id;
  requestAnimationFrame(() => card.classList.add('open'));
  cardBody.scrollTop = 0;
  doc.classList.add('card-open');
  world?.focus(id);
  if (id === 'games') playTV();
  $$('.rl-btn').forEach((b) => b.setAttribute('aria-current', b.dataset.open === id ? 'true' : 'false'));
  $('[data-card-close]').focus({ preventScroll: true });
}

function closeCard(restore = true) {
  if (!openId) return;
  openId = null;
  card.classList.remove('open');
  doc.classList.remove('card-open');
  setTimeout(() => { if (!openId) card.hidden = true; }, 350);
  world?.unfocus();
  $$('.rl-btn').forEach((b) => b.setAttribute('aria-current', 'false'));
  if (restore && lastFocus?.focus) lastFocus.focus({ preventScroll: true });
}

function step(d) {
  const i = H.findIndex((h) => h.id === openId);
  openCard(H[(i + d + H.length) % H.length].id);
}

$('[data-card-close]').addEventListener('click', () => closeCard());
$('[data-card-prev]').addEventListener('click', () => step(-1));
$('[data-card-next]').addEventListener('click', () => step(1));
$$('.rl-btn').forEach((b) => b.addEventListener('click', () => (openId === b.dataset.open ? closeCard() : openCard(b.dataset.open))));

// ---------------------------------------------------------------- résumé sheet
const sheet = $('#resume');
let sheetFocus = null;
function openResume() {
  sheetFocus = document.activeElement;
  sheet.hidden = false;
  requestAnimationFrame(() => sheet.classList.add('open'));
  doc.classList.add('sheet-open');
  $('[data-resume-close]').focus();
}
function closeResume() {
  sheet.classList.remove('open');
  doc.classList.remove('sheet-open');
  setTimeout(() => (sheet.hidden = true), 300);
  sheetFocus?.focus?.();
}
$('#btn-resume').addEventListener('click', openResume);
$('[data-resume-close]').addEventListener('click', closeResume);
sheet.addEventListener('click', (e) => { if (e.target === sheet) closeResume(); });
sheet.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab') return;
  const f = $$('a, button', sheet).filter((x) => !x.disabled);
  if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1).focus(); }
  else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); }
});

addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!sheet.hidden) closeResume();
    else closeCard();
  }
  if (openId && sheet.hidden && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
    if (card.contains(document.activeElement) || document.activeElement === document.body) step(e.key === 'ArrowRight' ? 1 : -1);
  }
});

// ---------------------------------------------------------------- day / night and sound
const audio = createAudio();
const tod = $('#tod');
const snd = $('#snd');
function syncTod(n) {
  doc.classList.toggle('is-night', n);
  tod.setAttribute('aria-label', `${tod.dataset.label}: ${n ? tod.dataset.night : tod.dataset.day}`);
  tod.setAttribute('aria-pressed', String(n));
  $('meta[name="theme-color"]')?.setAttribute('content', n ? '#141c4a' : '#5aa8f2');
}
syncTod(doc.classList.contains('is-night'));
function toggleNight() {
  const n = !doc.classList.contains('is-night');
  syncTod(n);
  world?.setNight(n);
  audio.setNight(n ? 1 : 0);
}
tod.addEventListener('click', toggleNight);
// Sound is on by default, but browsers only allow audio after a real tap, click or key press. So the
// button shows "on" only once sound is really playing, and the first gesture anywhere (the button
// included) starts it. A visitor who mutes it stays muted on later visits.
let soundWanted = store.get('sound') !== 'off';
let running = false;
function paintSound(on) {
  snd.setAttribute('aria-pressed', String(on));
  snd.setAttribute('aria-label', on ? snd.dataset.on : snd.dataset.off);
  snd.classList.toggle('on', on);
}
paintSound(false);
const GESTURES = ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click'];
async function startAudio() {
  if (running) return true;
  running = await audio.start();
  if (running) {
    audio.setNight(doc.classList.contains('is-night') ? 1 : 0, 0);
    paintSound(true);
    GESTURES.forEach((ev) => removeEventListener(ev, firstGesture, true));
  }
  return running;
}
function firstGesture(e) {
  if (running || !soundWanted) return;
  if (e.target?.closest?.('#snd')) return; // the button handles itself
  if (!doc.classList.contains('mode-3d')) return;
  startAudio();
}
GESTURES.forEach((ev) => addEventListener(ev, firstGesture, true));
snd.addEventListener('click', async () => {
  if (!running) {
    soundWanted = true;
    store.set('sound', 'on');
    await startAudio();
    return;
  }
  const on = !snd.classList.contains('on');
  if (on) await audio.start();
  else audio.mute();
  soundWanted = on;
  store.set('sound', on ? 'on' : 'off');
  paintSound(on);
});

if (touch) {
  const hint = $('.h-hint');
  if (hint) hint.textContent = hint.dataset.touch;
}

// ---------------------------------------------------------------- world wiring
function wireWorld(w) {
  const markers = $('#markers');
  const tip = $('#tip');
  const dotsById = {};
  for (const h of [...H, { id: 'cord', icon: '💡', label: 'Lamp' }, { id: 'fan', icon: '🌀', label: 'Fan' }]) {
    const m = document.createElement('span');
    m.className = 'marker';
    m.dataset.id = h.id;
    m.innerHTML = `<i></i><b>${h.icon} ${h.label}</b>`;
    markers.append(m);
    dotsById[h.id] = m;
  }
  w.on('frame', (list) => {
    for (const m of list) {
      const el = dotsById[m.id];
      el.style.transform = `translate(${m.x.toFixed(1)}px, ${m.y.toFixed(1)}px)`;
      el.classList.toggle('vis', m.vis);
    }
  });
  w.on('hover', (id, x, y) => {
    $('#world').style.cursor = id ? 'pointer' : '';
    if (!id) {
      tip.classList.remove('on');
      return;
    }
    const h = id === 'cord' ? { icon: '💡', object: 'Lamp string', label: doc.classList.contains('is-night') ? 'Pull for daytime' : 'Pull for night' }
      : id === 'fan' ? { icon: '🌀', object: 'Electric fan', label: w.isFanOn() ? 'Turn off' : 'Turn on' } : byId[id];
    tip.textContent = `${h.icon} ${h.object} · ${h.label}`;
    tip.style.transform = `translate(${x + 16}px, ${y + 14}px)`;
    tip.classList.add('on');
    Object.values(dotsById).forEach((d) => d.classList.toggle('hot', d.dataset.id === id));
  });
  w.on('pick', (id) => {
    if (id === 'cord') {
      audio.pull();
      toggleNight();
      doc.classList.add('explored');
      return;
    }
    if (id === 'fan') {
      audio.pull();
      return;
    }
    if (id) openCard(id);
    else closeCard();
    doc.classList.add('explored');
  });
  // TV channels: the buttons in the Games card pick which clip the TV shows
  // computers start the first clip right away; phones only once the Games card is opened (saves data)
  const current = () => $('#s-games [data-channel][aria-pressed="true"]');
  if (!touch && current()) w.playChannel(current().dataset.src);
  playTV = () => { const c = current(); if (touch && c) w.playChannel(c.dataset.src); playTV = () => {}; };
  if (openId === 'games') playTV();
  cardBody.addEventListener('click', (e) => {
    const b = e.target.closest('[data-channel]');
    if (!b) return;
    w.playChannel(b.dataset.src);
    for (const root of [cardBody, $('#s-games')]) {
      $$('[data-channel]', root).forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.channel === b.dataset.channel)));
      const note = $('.channel-note', root);
      if (note) note.textContent = b.dataset.text;
    }
  });
  // try to start the sound straight away: browsers that already trust this site allow it, the others
  // keep it waiting until the first tap, click or key press
  if (soundWanted) startAudio();
  w.on('chime', (s) => audio.chime(s));
  w.on('gust', (peak, dur) => audio.gust(peak, dur));
  w.on('train', (p, moving) => audio.train(p, moving));
  // the room was opened with an object already chosen (e.g. #contact)
  const hash = location.hash.slice(1);
  if (byId[hash]) setTimeout(() => openCard(hash), 900);
}

// ---------------------------------------------------------------- start
const bootText = window.__bootText;
const wantText = bootText || params.has('classic') || params.has('text') || (store.get('view') === 'text' && !params.has('3d'));
let webgl = false;
try {
  const c = document.createElement('canvas');
  webgl = Boolean(c.getContext('webgl2') || c.getContext('webgl'));
} catch { /* no WebGL */ }

if (wantText || !webgl) {
  enterText(bootText === 'click');
  if (bootText === 'timeout') showNote(content.ui.gaveUp);
} else {
  enter3D();
}
