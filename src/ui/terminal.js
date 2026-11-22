// A pretend PowerShell terminal opened from the retro monitor.
// Commands come from a fixed lookup table. Typed text is only ever compared against that
// table and echoed with textContent: nothing is evaluated and nothing is parsed as HTML.
const $ = (s, r = document) => r.querySelector(s);

export function initTerminal({ content, links, onClose }) {
  const T = content.terminal;
  const S = content.steps;
  const el = $('#terminal');
  const log = $('.term-log', el);
  const form = $('.term-form', el);
  const input = $('#term-input', el);
  const sugg = $('.term-sugg', el);
  const coarse = matchMedia('(pointer: coarse)').matches;
  const history = [];
  let hIndex = 0;
  let opener = null;

  // ---------- output helpers (text nodes only) ----------
  function line(text, { cls = '', href = null, label = null } = {}) {
    const row = document.createElement('div');
    row.className = `term-line ${cls}`.trim();
    row.textContent = text;
    if (href) {
      if (text) row.append(' ');
      const a = document.createElement('a');
      a.href = href;
      a.textContent = label || href;
      if (/^https?:/.test(href)) {
        a.target = '_blank';
        a.rel = 'noopener';
      }
      row.append(a);
    }
    log.append(row);
    while (log.childElementCount > 220) log.firstElementChild.remove();
  }
  const blank = () => line(' ');
  const pad = (s, n) => s + ' '.repeat(Math.max(1, n - s.length));

  // ---------- Get-Quiz: one application packaging question at a time ----------
  const Q = T.quiz;
  const letters = ['a', 'b', 'c', 'd'];
  let order = [];
  let pos = 0;
  let pending = null; // { item, row } while a question waits for an answer
  let right = 0;
  let asked = 0;

  function ask() {
    if (pos >= order.length) {
      order = Q.questions.map((_, i) => i);
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      pos = 0;
    }
    const item = Q.questions[order[pos++]];
    if (!asked && !pending) line(Q.intro, { cls: 'term-dim' });
    if (pending) pending.row.querySelectorAll('button').forEach((b) => (b.disabled = true));
    line(item.q, { cls: 'term-strong' });
    item.options.forEach((o, i) => line(`  ${letters[i].toUpperCase()}) ${o}`));
    // answer buttons, for touch screens (the same as typing the letter)
    const row = document.createElement('div');
    row.className = 'term-line term-answers';
    item.options.forEach((_, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'term-chip';
      b.dataset.cmd = letters[i].toUpperCase();
      b.textContent = letters[i].toUpperCase();
      row.append(b);
    });
    log.append(row);
    pending = { item, row };
  }

  function answer(letter) {
    if (!pending) return line(Q.noQuestion, { cls: 'term-error' });
    const { item, row } = pending;
    pending = null;
    row.querySelectorAll('button').forEach((b) => (b.disabled = true));
    const ok = letters.indexOf(letter) === item.answer;
    asked++;
    if (ok) right++;
    const correct = `${letters[item.answer].toUpperCase()}) ${item.options[item.answer]}`;
    line(ok ? Q.correct : Q.wrong.replace('{answer}', correct), { cls: ok ? 'term-ok' : 'term-error' });
    line(item.why);
    line(Q.score.replace('{n}', right).replace('{total}', asked), { cls: 'term-dim' });
  }

  // ---------- the commands ----------
  const commands = new Map([
    ['get-help', () => {
      line(T.helpIntro);
      T.commands.forEach((c) => line(`  ${pad(c.name, 30)}${c.about}`));
    }],
    ['get-skills', () => {
      S.components.groups.forEach((g) => line(`${pad(g.title, 14)}: ${g.skills.join(', ')}`));
    }],
    ['get-projects', () => {
      S.programs.items.forEach((p) => {
        line(p.title, { cls: 'term-strong' });
        line(`  ${p.type} · ${p.tech}`);
        const l = p.links[0];
        if (l && links[l.link]) line('  ', { href: links[l.link], label: l.label });
      });
    }],
    ['get-experience', () => {
      S.installing.stages.forEach((st) => {
        line(st.title, { cls: 'term-strong' });
        line(`  ${st.meta}`);
      });
      line(S.installing.earlier, { cls: 'term-dim' });
    }],
    ['get-contact', () => {
      S.finish.contacts.forEach((k) => {
        if (links[k.link]) line(`${pad(k.label, 11)}:`, { href: links[k.link], label: k.text });
      });
    }],
    ['start-process globalwishes', () => {
      line(T.starting);
      line('', { href: links.globalWishes, label: T.startLink });
      // runs inside the click / Enter handler, so browsers treat it as a user-opened tab
      try { window.open(links.globalWishes, '_blank', 'noopener'); } catch { /* the link above still works */ }
    }],
    ['get-quiz', ask],
    ['clear-host', () => { pending = null; log.replaceChildren(); }],
  ]);
  const aliases = new Map([['help', 'get-help'], ['cls', 'clear-host'], ['clear', 'clear-host'], ['start-process globalwishes.in', 'start-process globalwishes']]);

  function run(raw) {
    const typed = String(raw).slice(0, 80).trim();
    line(`${T.prompt} ${typed}`, { cls: 'term-cmd' });
    if (!typed) return;
    const key = typed.toLowerCase().replace(/\s+/g, ' ');
    if (key === 'exit') return close(true);
    const fn = commands.get(aliases.get(key) || key);
    if (fn) fn();
    else if (/^[a-d]\)?$/.test(key) && (pending || asked)) answer(key[0]);
    else if (key.startsWith('start-process')) line(T.startUsage, { cls: 'term-error' });
    else T.unknown.forEach((u) => line(u.split('{cmd}').join(typed.split(' ')[0]), { cls: 'term-error' }));
    blank();
    log.scrollTop = log.scrollHeight;
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = input.value;
    if (v.trim()) { history.push(v); hIndex = history.length; }
    input.value = '';
    run(v);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    if (!history.length) return;
    e.preventDefault();
    hIndex = Math.max(0, Math.min(history.length, hIndex + (e.key === 'ArrowUp' ? -1 : 1)));
    input.value = history[hIndex] || '';
  });
  const onCmdClick = (e) => {
    const b = e.target.closest('[data-cmd]');
    if (b && !b.disabled) run(b.dataset.cmd);
  };
  sugg.addEventListener('click', onCmdClick);
  log.addEventListener('click', onCmdClick); // quiz answer buttons
  $('.term-close', el).addEventListener('click', () => close(true));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !el.hidden) close(true);
  });

  function open(from = null) {
    opener = from;
    if (!el.hidden) return;
    el.hidden = false;
    if (!log.childElementCount) {
      T.banner.forEach((b) => line(b, { cls: 'term-dim' }));
      blank();
    }
    // on touch screens, focusing the field would pop the keyboard over the scene
    (coarse ? $('[data-cmd]', sugg) : input).focus({ preventScroll: true });
  }

  function close(restoreFocus = false) {
    if (el.hidden) return;
    el.hidden = true;
    const o = opener;
    opener = null;
    if (restoreFocus) onClose?.(o);
  }

  return { open, close, isOpen: () => !el.hidden };
}
