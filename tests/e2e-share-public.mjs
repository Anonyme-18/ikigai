// Vérifie le texte exact copié / partagé par « Partager avec mes camarades » (Chromium, WebKit, desktop, mobile).
// Usage : BASE=https://ikigai-me.vercel.app node tests/e2e-share-public.mjs
import { chromium, webkit, devices } from 'playwright';
const BASE = process.env.BASE ?? 'https://ikigai-me.vercel.app';
const EXPECTED = 'https://ikigai-me.vercel.app/';
const res = [];
const check = (n, ok, info = '') => { res.push(ok); console.log(`${ok ? '✔' : '✘'} ${n}${info ? ' · ' + info : ''}`); };
// Enregistre ce qui est réellement écrit dans le presse-papiers (API ou execCommand), sans Web Share.
const RECORD = () => {
  window.__copied = [];
  try { delete Navigator.prototype.share; delete Navigator.prototype.canShare; } catch {}
  Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
  const cb = navigator.clipboard;
  if (cb?.writeText) { const orig = cb.writeText.bind(cb); cb.writeText = (t) => { window.__copied.push(['clipboard', t]); return orig(t); }; /* l'échec éventuel est propagé : le repli execCommand est alors testé */ }
  document.addEventListener('copy', () => { const s = document.activeElement?.value ?? String(getSelection()); window.__copied.push(['execCommand', s]); }, true);
};
const MOCK_SHARE = () => { window.__shared = []; navigator.share = async (d) => { window.__shared.push(d); }; navigator.canShare = () => true; };

async function run(label, browser, opts, mode) {
  const ctx = await browser.newContext(opts);
  await ctx.addInitScript(mode === 'share' ? MOCK_SHARE : RECORD);
  const p = await ctx.newPage();
  await p.goto(BASE + '/');
  await p.getByTestId('share').click();
  await p.waitForTimeout(600);
  if (mode === 'share') {
    const s = await p.evaluate(() => window.__shared);
    const d = s?.[0] ?? {};
    check(`${label} : navigator.share url exacte`, d.url === EXPECTED, JSON.stringify(d));
    check(`${label} : partage natif avec l'URL seule (ni titre ni texte ajoutés)`, JSON.stringify(Object.keys(d)) === '["url"]');
  } else {
    const c = await p.evaluate(() => window.__copied);
    const texts = c.map((x) => x[1]);
    check(`${label} : texte copié exact`, texts.length > 0 && texts.every((t) => t === EXPECTED), JSON.stringify(c));
    check(`${label} : confirmation « Lien copié »`, (await p.getByTestId('share-toast').textContent()).trim() === 'Lien copié');
  }
  await ctx.close();
}
const ch = await chromium.launch({ executablePath: process.env.CHROME ?? '/opt/google/chrome/chrome' });
await run('Chromium desktop', ch, { permissions: ['clipboard-read', 'clipboard-write'] }, 'copy');
await run('Chromium desktop sans permission (execCommand)', ch, {}, 'copy');
await run('Chromium mobile Pixel 7', ch, { ...devices['Pixel 7'], permissions: ['clipboard-read', 'clipboard-write'] }, 'copy');
await run('Chromium mobile Pixel 7 + Web Share', ch, devices['Pixel 7'], 'share');
await ch.close();
const wk = await webkit.launch();
await run('WebKit desktop', wk, {}, 'copy');
await run('WebKit mobile iPhone 15', wk, devices['iPhone 15'], 'copy');
await run('WebKit mobile iPhone 15 + Web Share', wk, devices['iPhone 15'], 'share');
await wk.close();
const f = res.filter((x) => !x).length;
console.log(`\n${res.length - f}/${res.length} vérifications réussies`);
process.exit(f ? 1 : 0);
