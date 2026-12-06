import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { renderApp, renderHead } from './src/render.js';

const read = (p) => JSON.parse(readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8'));

// Renders all site text from src/content.json + src/links.json into index.html
// at dev and build time, so the content is real static HTML (SEO, no-JS, a11y).
function staticContent() {
  return {
    name: 'static-content',
    transformIndexHtml(html) {
      const content = read('./src/content.json');
      const links = read('./src/links.json');
      return html
        .replace('<!--HEAD-->', renderHead(content, links))
        .replace('<!--APP-->', renderApp(content, links));
    },
    handleHotUpdate({ file, server }) {
      if (/(content|links)\.json$/.test(file)) server.ws.send({ type: 'full-reload' });
    },
  };
}

// The 3D chunk is a dynamic import from main.js, so normally it only starts downloading after main.js has
// downloaded and run (HTML -> main.js -> world.js -> models). This adds a tiny inline script that starts the
// world chunk and the first models in parallel with main.js, except for visitors who will get Classic view.
// It must come after the boot script (render.js, top of <head>), which it is: it goes just before </head>.
function preloadScene() {
  let base = '/';
  return {
    name: 'preload-scene',
    apply: 'build',
    configResolved(c) { base = c.base; },
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        const chunk = Object.values(ctx.bundle ?? {}).find(
          (c) => c.type === 'chunk' && c.isDynamicEntry && /[\\/]scene[\\/]world\.js$/.test(c.facadeModuleId ?? '')
        );
        if (!chunk) return html;
        const js = [chunk.fileName, ...chunk.imports].map((f) => base + f);
        const glb = [`${base}models/room.glb`, `${base}models/paddies.json`, `${base}models/trees.json`]; // fetched first thing in world.js
        const script =
          // `preboot` is set by the boot script in render.js when this visit will open in 3D.
          `<script>(function(){if(!document.documentElement.classList.contains('preboot'))return;` +
          `var h=document.head;function l(r,u,a){var e=document.createElement('link');e.rel=r;e.href=u;` +
          `if(a){e.as=a;e.crossOrigin='anonymous'}h.appendChild(e)}` +
          `${JSON.stringify(js)}.forEach(function(u){l('modulepreload',u)});` +
          `${JSON.stringify(glb)}.forEach(function(u){l('preload',u,'fetch')})})()</script>`;
        return html.replace('</head>', `    ${script}\n  </head>`);
      },
    },
  };
}

export default defineConfig({
  base: '/',
  plugins: [staticContent(), preloadScene()],
  build: {
    target: 'es2020',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 900,
  },
});
