// Captures Playwright (mobile 390 et desktop 1440) + exports d'exemple.
// Prérequis : npm run build && npm run preview. Usage : npm run screens
// Les données utilisées sont fictives (scripts/sample-data.mjs) et signalées sur la fiche.
import { chromium } from 'playwright';
import { mkdirSync, copyFileSync } from 'node:fs';
import { SAMPLE } from './sample-data.mjs';

const BASE = process.env.BASE ?? 'http://localhost:4173';
const OUT = 'docs/screens';
mkdirSync(OUT, { recursive: true });
mkdirSync('docs/export-sample', { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/opt/google/chrome/chrome' });
const issues = [];

async function shoot(tag, viewport, mobile, reduced = false) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile, acceptDownloads: true, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => issues.push(`${tag}: ${e.message}`));
  await page.goto(BASE + '/');
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}/${tag}-01-accueil.png` });
  await page.evaluate((s) => localStorage.setItem('ikigai.v1', JSON.stringify(s)), SAMPLE);
  await page.reload();
  await page.waitForTimeout(300);
  for (const [id, name, full] of [['love-1', '02-question', false], ['cles', '03-elements-cles', true], ['formule', '04-phrase', false], ['synthese', '05-synthese', true], ['fiche', '06-fiche', !mobile ? false : true]]) {
    await page.goto(`${BASE}/#${id}`);
    await page.reload();
    await page.waitForTimeout(id === 'synthese' ? 3200 : 900);
    const over = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    if (over) issues.push(`${tag} ${id}: débordement horizontal`);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${OUT}/${tag}-${name}.png`, fullPage: full });
  }
  if (!reduced && mobile) {
    // Fiche exportée (données d'exemple)
    const [png] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-png').click()]);
    await png.saveAs('docs/export-sample/fiche-ikigai-EXEMPLE.png');
    const [pdf] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-pdf').click()]);
    await pdf.saveAs('docs/export-sample/fiche-ikigai-EXEMPLE.pdf');
  }
  await ctx.close();
}

await shoot('mobile-390', { width: 390, height: 844 }, true);
await shoot('mobile-360', { width: 360, height: 740 }, true);
await shoot('desktop-1440', { width: 1440, height: 900 }, false);
await shoot('mobile-390-reduced-motion', { width: 390, height: 844 }, true, true);
copyFileSync('docs/export-sample/fiche-ikigai-EXEMPLE.png', `${OUT}/07-fiche-exportee-EXEMPLE.png`);
console.log('issues:', issues.length ? issues : 'aucune');
await browser.close();
