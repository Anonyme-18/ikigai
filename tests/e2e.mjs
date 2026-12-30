// Tests de bout en bout (Playwright + Chrome) sur le build servi en local :
// stockage, effacement, exports PNG/PDF non vides, et aucune requête externe.
// Usage : npm run build && npm run preview (dans un autre terminal) puis npm run e2e
import { chromium } from 'playwright';
import { readFileSync, mkdirSync } from 'node:fs';
import { SAMPLE } from '../scripts/sample-data.mjs';

const BASE = process.env.BASE ?? 'http://localhost:4173';
const CHROME = process.env.CHROME ?? '/opt/google/chrome/chrome';
const origin = new URL(BASE).origin;
const results = [];
const check = (name, ok, info = '') => { results.push({ name, ok, info }); console.log(`${ok ? '✔' : '✘'} ${name}${info ? ' · ' + info : ''}`); };

const browser = await chromium.launch({ executablePath: CHROME });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, acceptDownloads: true });
const external = [];
const errors = [];
ctx.on('request', (r) => {
  const u = r.url();
  if (u.startsWith('data:') || u.startsWith('blob:')) return;
  if (new URL(u).origin !== origin) external.push(u);
});
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

// 1. Parcours + sauvegarde automatique
await page.goto(BASE + '/');
await page.getByTestId('start').click();
await page.getByTestId('next').click(); // intro → question 1
const ta = page.locator('textarea.answer');
await ta.fill('Test de persistance : la photo');
await page.waitForTimeout(600);
const stored = await page.evaluate(() => localStorage.getItem('ikigai.v1'));
check('Sauvegarde automatique dans localStorage', !!stored && stored.includes('Test de persistance'));
await page.reload();
await page.waitForTimeout(400);
check('Réponse restaurée après rechargement', (await page.locator('textarea.answer').inputValue()) === 'Test de persistance : la photo');
await page.goto(BASE + '/');
check('Bouton « Reprendre » proposé', await page.getByTestId('resume').isVisible());

// 2. Exports avec des données d'exemple
await page.evaluate((s) => localStorage.setItem('ikigai.v1', JSON.stringify(s)), SAMPLE);
await page.goto(BASE + '/#fiche');
await page.reload();
await page.waitForTimeout(800);
mkdirSync('test-results', { recursive: true });
const [png] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.getByTestId('export-png').click()]);
await png.saveAs('test-results/export.png');
const pngBuf = readFileSync('test-results/export.png');
const w = pngBuf.readUInt32BE(16), h = pngBuf.readUInt32BE(20);
check('Export PNG généré et non vide', pngBuf.subarray(1, 4).toString() === 'PNG' && pngBuf.length > 100_000, `${png.suggestedFilename()} · ${w}×${h} · ${Math.round(pngBuf.length / 1024)} Ko`);
check('PNG en haute définition (≥ 2× A4 CSS)', w >= 1588 && h >= 2246);
const [pdf] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.getByTestId('export-pdf').click()]);
await pdf.saveAs('test-results/export.pdf');
const pdfBuf = readFileSync('test-results/export.pdf');
const txt = pdfBuf.toString('latin1');
const box = /\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)/.exec(txt);
check('Export PDF généré et non vide', txt.startsWith('%PDF') && pdfBuf.length > 50_000, `${pdf.suggestedFilename()} · ${Math.round(pdfBuf.length / 1024)} Ko · MediaBox ${box?.[1]}×${box?.[2]} pt`);
check('PDF au format A4', !!box && Math.abs(+box[1] - 595.28) < 1 && Math.abs(+box[2] - 841.89) < 1);

// 3. Effacement avec confirmation
await page.getByTestId('clear').click();
await page.getByRole('button', { name: 'Annuler' }).click();
check('Annuler conserve les données', !!(await page.evaluate(() => localStorage.getItem('ikigai.v1'))));
await page.getByTestId('clear').click();
await page.getByTestId('confirm-clear').click();
await page.waitForTimeout(600);
const left = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('ikigai.')));
check('Effacer supprime toutes les clés ikigai.*', left.length === 0, left.join(','));
check('Retour à l’accueil sans « Reprendre »', (await page.getByTestId('resume').count()) === 0 && (await page.getByTestId('start').isVisible()));

// 4. Navigation clavier : Tab atteint le bouton principal de l'accueil
await page.goto(BASE + '/');
const stops = [];
for (let i = 0; i < 2; i++) {
  await page.keyboard.press('Tab');
  stops.push(await page.evaluate(() => (document.activeElement?.textContent ?? '').trim()));
}
check('Navigation clavier sur l’accueil (lien d’évitement puis bouton principal)', stops[0] === 'Aller au contenu' && /Commencer/.test(stops[1]), stops.join(' → '));
await page.keyboard.press('Enter');
await page.waitForTimeout(500);
check('Le bouton s’active au clavier et le focus passe au titre', await page.evaluate(() => document.activeElement?.tagName === 'H1'));

// 5. Réseau
check('Aucune requête externe pendant l’utilisation', external.length === 0, external.slice(0, 5).join(' '));
check('Aucune erreur console', errors.length === 0, errors.slice(0, 3).join(' | '));

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} vérifications réussies`);
process.exit(failed.length ? 1 : 0);
