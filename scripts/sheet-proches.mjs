// Captures et exports d'exemple de la fiche avec « Ce que disent mes proches » (données fictives).
// Usage : npm run build && node scripts/serve.mjs & node scripts/sheet-proches.mjs
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { SAMPLE_WITH_PROCHES } from './sample-data.mjs';
const BASE = process.env.BASE ?? 'http://localhost:4173';
mkdirSync('docs/screens', { recursive: true }); mkdirSync('docs/export-sample', { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/opt/google/chrome/chrome' });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const p = await ctx.newPage();
await p.goto(BASE + '/');
await p.evaluate((s) => localStorage.setItem('ikigai.v1', JSON.stringify(s)), SAMPLE_WITH_PROCHES);
await p.reload(); await p.getByTestId('resume').waitFor();
await p.goto(BASE + '/#fiche'); await p.waitForTimeout(1500);
const sheets = p.locator('.sheets > .sheet');
console.log('pages', await sheets.count());
const [png] = await Promise.all([p.waitForEvent('download'), p.getByTestId('export-png').click()]);
await png.saveAs('docs/export-sample/fiche-ikigai-EXEMPLE-proches.png');
const [pdf] = await Promise.all([p.waitForEvent('download'), p.getByTestId('export-pdf').click()]);
await pdf.saveAs('docs/export-sample/fiche-ikigai-EXEMPLE-proches.pdf');
const buf = readFileSync('docs/export-sample/fiche-ikigai-EXEMPLE-proches.png');
console.log('png', buf.readUInt32BE(16), '×', buf.readUInt32BE(20));
console.log('pdf pages', (readFileSync('docs/export-sample/fiche-ikigai-EXEMPLE-proches.pdf', 'latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length);
// Page 2 seule, en taille réelle
await p.setViewportSize({ width: 794, height: 1123 });
await p.evaluate(() => { const s = document.querySelector('.sheet-scale'); s.style.transform = 'none'; document.querySelector('.flowbar')?.remove(); });
await sheets.nth(1).screenshot({ path: 'docs/screens/v2-fiche-page2-proches.png' });
await sheets.nth(0).screenshot({ path: 'docs/screens/v2-fiche-page1.png' });
// Impression en PDF (navigateur) pour vérifier la coupure de page
await p.emulateMedia({ media: 'print' });
await p.pdf({ path: 'test-results/print-proches.pdf', format: 'A4', printBackground: true, preferCSSPageSize: true });
console.log('print pages', (readFileSync('test-results/print-proches.pdf', 'latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length);
// Beaucoup de réponses longues : la page 2 doit rester lisible, sans débordement.
const many = Array.from({ length: 30 }, (_, i) => ({ ref: `R${String(i).padStart(23, '0')}`, from: i % 3 ? `Ami·e n° ${i + 1}` : '', at: 0,
  answers: Object.fromEntries(['ent-1', 'ent-2', 'ent-3', 'ent-4', 'ent-5'].map((q) => [q, 'Une réponse assez longue pour tester la mise en page de la fiche, avec plusieurs idées, des exemples concrets et encore quelques mots en plus pour dépasser.'])) }));
await p.goto(BASE + '/');
await p.evaluate((s) => localStorage.setItem('ikigai.v1', JSON.stringify(s)), { ...SAMPLE_WITH_PROCHES, proches: many });
await p.reload(); await p.getByTestId('resume').waitFor(); await p.goto(BASE + '/#fiche'); await p.waitForTimeout(1500);
console.log('stress', JSON.stringify(await p.evaluate(() => { const q = document.querySelector('.sheet__quotes'); return { over: q.scrollHeight > q.clientHeight + 1 || q.scrollWidth > q.clientWidth + 1, quotes: q.querySelectorAll('blockquote').length, more: document.querySelector('.sheet__more')?.textContent }; })));
await p.evaluate(() => { const s = document.querySelector('.sheet-scale'); s.style.transform = 'none'; document.querySelector('.flowbar')?.remove(); });
await p.locator('.sheets > .sheet').nth(1).screenshot({ path: 'test-results/stress-page2.png' });
await b.close();
try { execFileSync('pdftoppm', ['-r', '60', '-png', 'docs/export-sample/fiche-ikigai-EXEMPLE-proches.pdf', 'test-results/pdfpage']); } catch { /* poppler absent */ }
