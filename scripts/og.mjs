// Captures public/og-image.png (1200x630) from the running site, in daylight, with the intro card.
// Usage: node scripts/og.mjs [baseUrl]      (run `npm run build && npx vite preview` first)
import { chromium } from 'playwright-core';
const base = process.argv[2] || 'http://localhost:4173/';
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.goto(`${base}?day&3d`, { waitUntil: 'load' });
await page.waitForSelector('#loader.done', { state: 'attached', timeout: 90000 });
await page.addStyleTag({ content: '.roomlist,#markers,.controls,.h-hint{display:none!important}' });
await page.waitForTimeout(4000);
await page.screenshot({ path: 'public/og-image.png' });
await browser.close();
console.log('wrote public/og-image.png');
