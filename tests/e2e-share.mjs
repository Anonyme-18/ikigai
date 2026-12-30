// « Partager avec mes camarades » sur Chromium, WebKit et mobile (Playwright).
// Usage : npm run build && node scripts/serve.mjs & node tests/e2e-share.mjs
import { chromium, webkit, devices } from 'playwright';
const BASE = process.env.BASE ?? 'http://localhost:4173';
const PUBLIC = 'https://ikigai-me.vercel.app/';
const results = [];
const check = (name, ok, info = '') => { results.push(ok); console.log(`${ok ? '✔' : '✘'} ${name}${info ? ' · ' + info : ''}`); };

const MOCK_SHARE = () => { window.__shared = null; navigator.share = async (d) => { window.__shared = d; }; navigator.canShare = () => true; };
const NO_CLIPBOARD = () => {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new DOMException('denied', 'NotAllowedError')) }, configurable: true });
};
const NOTHING_WORKS = () => {
  Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
  document.execCommand = () => false;
};

async function scenario(label, browser, ctxOpts, { init = [], expect, readClipboard = false }) {
  const ctx = await browser.newContext(ctxOpts);
  for (const f of init) await ctx.addInitScript(f);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(BASE + '/');
  await p.getByTestId('share').click();
  await p.waitForTimeout(500);
  const toast = (await p.getByTestId('share-toast').textContent()).trim();
  const toastVisible = await p.getByTestId('share-toast').evaluate((el) => getComputedStyle(el).opacity === '1' && getComputedStyle(el).visibility !== 'hidden');
  if (expect === 'shared') {
    const d = await p.evaluate(() => window.__shared);
    check(`${label} : navigator.share appelé avec l’URL publique seule`, d?.url === PUBLIC && Object.keys(d).length === 1, JSON.stringify(d));
  } else if (expect === 'copied') {
    check(`${label} : confirmation visible « Lien copié »`, toast === 'Lien copié' && toastVisible, toast);
    if (readClipboard) {
      const clip = await p.evaluate(() => navigator.clipboard.readText()).catch(() => '');
      check(`${label} : le presse-papiers contient l’URL publique`, clip === PUBLIC, clip);
    }
  } else if (expect === 'manual') {
    const v = await p.locator('#share-url').inputValue().catch(() => '');
    const sel = await p.evaluate(() => { const i = document.getElementById('share-url'); return i && i.selectionStart === 0 && i.selectionEnd === i.value.length; });
    check(`${label} : lien affiché et sélectionné`, v === PUBLIC && sel, v);
  }
  check(`${label} : aucune erreur`, errors.length === 0, errors.join(' | '));
  await ctx.close();
}

const ch = await chromium.launch({ executablePath: process.env.CHROME ?? '/opt/google/chrome/chrome' });
await scenario('Chromium desktop, presse-papiers autorisé', ch, { permissions: ['clipboard-read', 'clipboard-write'] }, { expect: 'copied', readClipboard: true });
await scenario('Chromium desktop, presse-papiers refusé → execCommand', ch, {}, { init: [NO_CLIPBOARD], expect: 'copied' });
await scenario('Chromium, rien ne marche → lien sélectionnable', ch, {}, { init: [NOTHING_WORKS], expect: 'manual' });
await scenario('Chromium mobile (Pixel 7), Web Share', ch, { ...devices['Pixel 7'] }, { init: [MOCK_SHARE], expect: 'shared' });
await ch.close();

const wk = await webkit.launch();
await scenario('WebKit desktop', wk, {}, { expect: 'copied' });
await scenario('WebKit, presse-papiers refusé → execCommand', wk, {}, { init: [NO_CLIPBOARD], expect: 'copied' });
await scenario('WebKit mobile (iPhone 15), Web Share', wk, { ...devices['iPhone 15'] }, { init: [MOCK_SHARE], expect: 'shared' });
await scenario('WebKit mobile (iPhone 15), sans Web Share', wk, { ...devices['iPhone 15'] }, { expect: 'copied' });
await wk.close();

const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} vérifications réussies`);
process.exit(failed ? 1 : 0);
