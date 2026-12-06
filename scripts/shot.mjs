// Headless smoke test for the summer room: loads the site, waits for the room, and saves screenshots
// of day, a card, night, the résumé sheet and mobile. Reports console errors and failed requests.
// Usage: node scripts/shot.mjs [baseUrl] [outDir]      (needs Edge or Chrome installed)
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const base = process.argv[2] || 'http://localhost:4173/';
const out = process.argv[3] || 'check-out';
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'msedge',
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'],
});

const views = [
  { name: 'desktop', viewport: { width: 1440, height: 810 }, deviceScaleFactor: 1 },
  { name: 'mobile', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
].filter((v) => !process.env.ONLY || v.name === process.env.ONLY);

let problems = 0;
for (const v of views) {
  const ctx = await browser.newContext(v);
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall/.test(m.text())) errors.push(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));
  page.on('requestfailed', (r) => { if (!/fonts[.]gstatic/.test(r.url())) errors.push(`[requestfailed] ${r.url()}`); });
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`[${r.status()}] ${r.url()}`); });

  await page.addInitScript(() => localStorage.clear());
  await page.goto(base + '?day', { waitUntil: 'load' });
  await page.waitForSelector('#loader.done', { state: 'attached', timeout: 90000 });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${out}/${v.name}-1-day.png` });

  await page.click('.rl-btn[data-open="work"]');
  await page.waitForTimeout(4000);
  await page.screenshot({ path: `${out}/${v.name}-2-card-work.png` });
  await page.click('[data-card-next]');
  await page.waitForTimeout(4000);
  await page.screenshot({ path: `${out}/${v.name}-3-card-skills.png` });
  await page.click('[data-card-close]');

  await page.click('#tod');
  await page.waitForTimeout(3000);
  await page.screenshot({ path: `${out}/${v.name}-4-sunset.png` });
  await page.waitForTimeout(6000);
  await page.screenshot({ path: `${out}/${v.name}-5-night.png` });

  await page.click('.rl-btn[data-open="journey"]');
  await page.waitForTimeout(4000);
  await page.screenshot({ path: `${out}/${v.name}-6-card-journey.png` });
  await page.click('[data-card-close]');

  await page.click('#btn-resume');
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/${v.name}-7-resume.png` });
  if (v.isMobile) {
    await page.click('[data-to-text]');
  } else {
    await page.keyboard.press('Escape');
    await page.click('#view-toggle');
  }
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/${v.name}-8-text.png`, fullPage: true });

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
  if (overflow) errors.push('[layout] horizontal overflow in text view');
  console.log(`${v.name}: ${errors.length ? errors.length + ' problem(s)' : 'ok'}`);
  errors.forEach((e) => console.log('  ' + e));
  problems += errors.length;
  await ctx.close();
}
await browser.close();
process.exit(problems ? 1 : 0);
