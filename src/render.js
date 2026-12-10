// Pure string templates shared by the Vite build (static HTML): no DOM access here.
// All text comes from content.json, all URLs from links.json. The text version (<main id="text">)
// is the base page; the 3D room is layered on top by main.js and reuses the same sections as cards.

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const isExternal = (url) => /^https?:/.test(url);

function anchor(c, links, key, label, cls = '') {
  const url = links[key];
  if (!url) return `<span class="${cls}">${esc(label)}</span>`;
  const ext = isExternal(url) ? ` target="_blank" rel="noopener" aria-label="${esc(label)} (${esc(c.ui.newTab)})"` : '';
  const dl = key === 'resume' ? ' download' : '';
  return `<a class="${cls}" href="${esc(url)}"${ext}${dl}>${esc(label)}</a>`;
}

const ICON = {
  sun: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><g stroke-linecap="round"><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></g></svg>',
  moon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/></svg>',
  sound: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path class="wave" d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" fill="none" stroke-linecap="round"/><path class="mute" d="M16 9.5l5 5M21 9.5l-5 5" fill="none" stroke-linecap="round"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke-linecap="round"/></svg>',
  prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

// Runs before the first paint. Picks the view up front so 3D visitors see the loader at once instead
// of a flash of the text version. If main.js never arrives, the escape button and a 40 s timeout still
// lead to the text version; main.js reads window.__bootText and respects it.
const BOOT_SCRIPT = `<script>(function(){var d=document.documentElement,q=location.search,w=window;` +
  `if(/[?&](classic|text)\\b/.test(q)||!w.WebGLRenderingContext)return;` +
  `try{if(localStorage.getItem('view')==='text'&&!/[?&]3d\\b/.test(q))return}catch(e){}` +
  `d.classList.add('mode-3d','preboot');` +
  `var h=new Date().getHours();if(/[?&]night\\b/.test(q)||(!/[?&]day\\b/.test(q)&&(h>=19||h<6)))d.classList.add('is-night');` +
  `function out(why){if(!d.classList.contains('preboot'))return;d.classList.remove('mode-3d','preboot');w.__bootText=why}` +
  `w.__bootTimer=setTimeout(function(){out('timeout')},40000);` +
  `document.addEventListener('click',function(e){var t=e.target;if(t&&t.closest&&t.closest('[data-loader-text]'))out('click')});` +
  `setTimeout(function(){var s=d.classList.contains('preboot')&&document.querySelector('.ld-slow');if(s)s.hidden=false},6000)})()</script>`;

export function renderHead(c, links) {
  const m = c.meta;
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: c.person.name,
    url: links.site,
    email: links.email,
    jobTitle: c.person.role,
    address: { '@type': 'PostalAddress', addressLocality: 'Pune', addressCountry: 'IN' },
    sameAs: [links.linkedin, links.github, links.artstation].filter(Boolean),
  };
  return `${BOOT_SCRIPT}
    <title>${esc(m.title)}</title>
    <meta name="description" content="${esc(m.description)}" />
    <meta name="author" content="${esc(c.person.name)}" />
    <meta name="theme-color" content="${esc(m.themeColor)}" />
    <meta name="color-scheme" content="light" />
    <link rel="canonical" href="${esc(links.site)}" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Zen+Maru+Gothic:wght@500;700;900&display=swap" media="print" onload="this.media='all'" />
    <noscript><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Zen+Maru+Gothic:wght@500;700;900&display=swap" /></noscript>
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="${esc(m.siteName)}" />
    <meta property="og:title" content="${esc(m.title)}" />
    <meta property="og:description" content="${esc(m.description)}" />
    <meta property="og:url" content="${esc(links.site)}" />
    <meta property="og:image" content="${esc(links.ogImage)}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${esc(m.ogAlt)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(m.title)}" />
    <meta name="twitter:description" content="${esc(m.description)}" />
    <meta name="twitter:image" content="${esc(links.ogImage)}" />
    <script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`;
}

/** The body of one hotspot: shared by the text version and the 3D card. */
export function hotspotBody(c, links, h) {
  const out = [];
  out.push(`<p class="kicker">${esc(h.kicker)}</p>`);
  const img = h.image ? `<img class="h-icon" src="/img/icon-${esc(h.image)}.webp" alt="" width="56" height="56" loading="lazy" decoding="async" />` : '';
  out.push(`<h2 class="h-title${img ? ' with-icon' : ''}" id="t-${esc(h.id)}">${img}<span>${esc(h.title)}</span></h2>`);
  if (h.meta) out.push(`<p class="meta">${esc(h.meta)}</p>`);
  if (h.channels?.length) {
    out.push(`<h3>${esc(h.channelsTitle)}</h3><div class="channels">${h.channels.map((ch, i) => `<button type="button" class="chip channel" data-channel="${i}" data-src="${esc(ch.src)}" data-text="${esc(ch.text)}" aria-pressed="${i === 0}">${esc(ch.title)}</button>`).join('')}</div><p class="channel-note" aria-live="polite">${esc(h.channels[0].text)}</p>`);
  }
  (h.body || []).forEach((p) => out.push(`<p>${esc(p)}</p>`));
  if (h.groups) {
    out.push(
      `<div class="groups">${h.groups
        .map((g) => `<div class="group"><h3>${esc(g.title)}</h3><ul class="chips">${g.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></div>`)
        .join('')}</div>`
    );
  }
  if (h.items) {
    out.push(
      `<ul class="items">${h.items
        .map((i) => `<li>${i.icon ? `<img class="i-icon" src="/img/icon-${esc(i.icon)}.webp" alt="" width="48" height="48" loading="lazy" decoding="async" />` : ''}<h3>${esc(i.title)}</h3><p>${esc(i.text)}</p>${anchor(c, links, i.link, i.linkLabel, 'link')}</li>`)
        .join('')}</ul>`
    );
  }
  if (h.levels) {
    out.push(
      `<ul class="levels">${h.levels
        .map((l) => `<li class="${l.done ? 'done' : 'wip'}"><strong>${esc(l.level)}</strong><span>${esc(l.status)}</span></li>`)
        .join('')}</ul>`
    );
  }
  if (h.stops) {
    out.push(
      `<ol class="stops">${h.stops.map((s) => `<li><span class="when">${esc(s.when)}</span><span class="what">${esc(s.what)}</span></li>`).join('')}</ol>`
    );
  }
  if (h.extraTitle) out.push(`<h3 class="sub">${esc(h.extraTitle)}</h3>`);
  (h.extra || []).forEach((p) => out.push(`<p class="small">${esc(p)}</p>`));
  if (h.nightHint) out.push(`<p class="small night-hint">${esc(h.nightHint)}</p>`);
  if (h.contacts) {
    out.push(
      `<ul class="contacts">${h.contacts
        .map((k) => `<li><span class="c-label">${esc(k.label)}</span>${anchor(c, links, k.link, k.text, 'link')}</li>`)
        .join('')}</ul>`
    );
  }
  if (h.quiz) {
    const q = h.quiz;
    out.push(
      `<div class="quiz" data-quiz data-correct="${esc(q.correct)}" data-wrong="${esc(q.wrong)}" data-again="${esc(q.again)}">` +
        `<h3 class="sub">${esc(q.title)}</h3><p class="q-text"></p><div class="q-opts"></div><p class="q-why" aria-live="polite"></p>` +
        `<script type="application/json">${JSON.stringify(q.questions).replace(/</g, '\\u003c')}</script></div>`
    );
  }
  if (h.links?.length) {
    out.push(`<p class="actions">${h.links.map((l, i) => anchor(c, links, l.link, l.label, i === 0 ? 'btn btn-primary' : 'btn')).join('')}</p>`);
  }
  return out.join('\n');
}

function resumeBody(c, links) {
  const R = c.resume;
  const skills = c.hotspots.find((h) => h.groups);
  return `
    <p class="r-summary">${esc(R.summary)}</p>
    <p class="actions">${anchor(c, links, 'resume', R.download, 'btn btn-primary')}${anchor(c, links, 'email', 'Email', 'btn')}${anchor(c, links, 'linkedin', 'LinkedIn', 'btn')}</p>
    <h3 class="sub">${esc(R.experienceTitle)}</h3>
    <ul class="rlist">${R.experience.map((e) => `<li><strong>${esc(e.role)}</strong><span>${esc(e.where)}</span><em>${esc(e.when)}</em></li>`).join('')}</ul>
    <h3 class="sub">${esc(R.skillsTitle)}</h3>
    <div class="groups compact">${skills.groups
      .map((g) => `<div class="group"><h4>${esc(g.title)}</h4><ul class="chips">${g.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></div>`)
      .join('')}</div>
    <h3 class="sub">${esc(R.projectsTitle)}</h3>
    <ul class="rlist">${R.projects.map((p) => `<li><strong>${anchor(c, links, p.link, p.title, 'link')}</strong><span>${esc(p.text)}</span></li>`).join('')}</ul>
    <h3 class="sub">${esc(R.educationTitle)}</h3>
    <ul class="rlist">${R.education.map((e) => `<li><strong>${esc(e.what)}</strong><span>${esc(e.where)}</span><em>${esc(e.note)}</em></li>`).join('')}</ul>`;
}

export function renderApp(c, links) {
  const ui = c.ui;
  const P = c.person;
  const H = c.hotspots;
  return `
  <a class="skip" href="#text">${esc(ui.skip)}</a>

  <div id="stage" aria-hidden="true">
    <canvas id="world"></canvas>
    <div id="markers"></div>
    <div id="tip" class="tip"></div>
    <div class="vignette"></div>
  </div>

  <div id="loader" class="loader" role="status" aria-live="polite">
    <div class="ld-door ld-left" aria-hidden="true"></div>
    <div class="ld-door ld-right" aria-hidden="true"></div>
    <div class="ld-inner">
      <div class="ld-kanji" aria-hidden="true">夏</div>
      <p class="ld-text">${esc(ui.loading)}</p>
      <div class="ld-bar"><i></i></div>
      <p class="ld-slow" hidden>${esc(ui.loadingSlow)} <button type="button" class="linkbtn" data-loader-text>${esc(ui.loadingText)}</button></p>
    </div>
  </div>

  <header class="topbar">
    <a class="brand" href="./" aria-label="${esc(P.name)}"><span class="b-name">${esc(P.name)}</span><span class="b-ja" lang="ja">${esc(P.nameJa)}</span></a>
    <div class="controls">
      <button type="button" id="tod" class="iconbtn room-only" aria-label="${esc(ui.timeLabel)}: ${esc(ui.day)}" data-day="${esc(ui.day)}" data-night="${esc(ui.night)}" data-label="${esc(ui.timeLabel)}">
        <span class="i-sun">${ICON.sun}</span><span class="i-moon">${ICON.moon}</span>
      </button>
      <button type="button" id="snd" class="iconbtn room-only" aria-pressed="false" aria-label="${esc(ui.soundOff)}" data-on="${esc(ui.soundOn)}" data-off="${esc(ui.soundOff)}">${ICON.sound}</button>
      <button type="button" id="btn-resume" class="btn btn-small">${esc(ui.resume)}</button>
      <button type="button" id="view-toggle" class="btn btn-small btn-ghost" data-label-text="${esc(ui.textView)}" data-label-room="${esc(ui.roomView)}">${esc(ui.textView)}</button>
    </div>
  </header>

  <section class="hero room-only" aria-hidden="true">
    <p class="h-name">${esc(P.name)}</p>
    <p class="h-role">${esc(P.role)}</p>
    <p class="h-tag">${esc(P.tagline)}</p>
    <p class="h-hint" data-touch="${esc(ui.hintTouch)}">${esc(ui.hint)}</p>
  </section>

  <nav class="roomlist room-only" aria-label="${esc(ui.roomList)}">
    ${H.map((h) => `<button type="button" class="rl-btn" data-open="${esc(h.id)}" aria-label="${esc(h.object)}: ${esc(h.label)}"><span class="rl-i" aria-hidden="true">${h.icon}</span><span class="rl-l">${esc(h.label)}</span></button>`).join('')}
  </nav>

  <aside id="card" class="card" role="dialog" aria-modal="false" aria-labelledby="card-title" hidden>
    <div class="card-paper">
      <div class="card-top">
        <span class="card-obj" id="card-obj"></span>
        <button type="button" class="iconbtn" data-card-close aria-label="${esc(ui.close)}">${ICON.close}</button>
      </div>
      <div class="card-body" id="card-body"></div>
      <div class="card-nav">
        <button type="button" class="iconbtn" data-card-prev aria-label="${esc(ui.prev)}">${ICON.prev}</button>
        <span class="card-dots" aria-hidden="true">${H.map(() => '<i></i>').join('')}</span>
        <button type="button" class="iconbtn" data-card-next aria-label="${esc(ui.next)}">${ICON.next}</button>
      </div>
    </div>
  </aside>

  <div id="resume" class="sheet" role="dialog" aria-modal="true" aria-labelledby="resume-title" hidden>
    <div class="sheet-paper">
      <div class="card-top">
        <h2 id="resume-title" class="h-title">${esc(c.resume.title)}</h2>
        <button type="button" class="iconbtn" data-resume-close aria-label="${esc(ui.close)}">${ICON.close}</button>
      </div>
      ${resumeBody(c, links)}
      <p class="sheet-foot"><button type="button" class="linkbtn" data-to-text>${esc(ui.textView)}</button></p>
    </div>
  </div>

  <main id="text" class="textview" tabindex="-1">
    <header class="tv-hero">
      <p class="tv-ja" lang="ja">${esc(P.nameJa)}</p>
      <h1>${esc(P.name)}</h1>
      <p class="h-role">${esc(P.role)} · ${esc(P.location)}</p>
      <p class="h-tag">${esc(P.tagline)}</p>
    </header>
    ${H.map((h) => `<section class="hs" id="s-${esc(h.id)}" data-hs="${esc(h.id)}" aria-labelledby="t-${esc(h.id)}"><p class="hs-obj"><span aria-hidden="true">${h.icon}</span> ${esc(h.object)}</p>${hotspotBody(c, links, h)}</section>`).join('\n')}
    <section class="hs" aria-labelledby="t-resume"><h2 class="h-title" id="t-resume">${esc(c.resume.title)}</h2>${resumeBody(c, links)}</section>
    <footer class="tv-foot"><p>${esc(ui.footer)}</p></footer>
  </main>`;
}
