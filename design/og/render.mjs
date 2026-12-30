// Rend design/og/og-source.html en PNG 1200×630 (site et page /ami), puis vérifie la taille (< 300 Ko).
import { chromium } from 'playwright';
import { statSync } from 'node:fs';
const src = new URL('./og-source.html', import.meta.url).href;
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/opt/google/chrome/chrome' });
const p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
for (const [hash, out] of [['', 'public/og.png'], ['#ami', 'public/og-ami.png']]) {
  await p.goto(src + hash); await p.reload();
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(300);
  await p.screenshot({ path: out, type: 'png' });
  console.log(out, Math.round(statSync(out).size / 1024), 'Ko');
}
await b.close();
