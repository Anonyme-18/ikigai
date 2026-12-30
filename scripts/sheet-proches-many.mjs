// Exemple fictif : 12 proches ont répondu (« Pour quoi viens-tu me demander de l'aide ? » ×12).
// Vérifie que toutes les réponses apparaissent dans l'export PDF/PNG, paginées proprement.
// Usage : npm run build && node scripts/serve.mjs & node scripts/sheet-proches-many.mjs
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { SAMPLE } from './sample-data.mjs';
const BASE = process.env.BASE ?? 'http://localhost:4173';
const OUT = 'docs/export-sample';
mkdirSync(OUT, { recursive: true });
const words = ['Pour t’aider à y voir clair', 'Quand j’ai un projet de site', 'Pour un conseil sur mon orientation', 'Pour relire un texte important', 'Parce que tu expliques simplement les choses compliquées, même quand je suis perdu et que je ne sais plus par où commencer', 'Pour organiser un événement', 'Pour réparer mon ordinateur', 'Pour avoir un avis honnête', 'Quand je doute de moi', 'Pour trouver des idées nouvelles et sortir d’un blocage qui me fait tourner en rond depuis des semaines', 'Pour apprendre à coder', 'Pour préparer un entretien'];
const proches = words.map((w, i) => ({ ref: `EX${String(i).padStart(22, '0')}`, from: `Proche fictif n° ${i + 1}`, at: 0,
  answers: { 'ent-3': `${w} (exemple ${i + 1}).`, ...(i % 3 === 0 ? { 'ent-1': `Exemple de réponse ${i + 1} sur tes talents.` } : {}) } }));
const DENSE = process.argv.includes('--dense');
if (DENSE) for (const [i, x] of proches.entries()) for (const q of ['ent-1', 'ent-2', 'ent-4', 'ent-5']) x.answers[q] = `Réponse fictive ${i + 1} assez longue pour remplir la fiche et vérifier la pagination, avec plusieurs idées et exemples concrets.`;
const TAG = DENSE ? '12-proches-dense' : '12-proches';
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/opt/google/chrome/chrome' });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const p = await ctx.newPage();
await p.goto(BASE + '/');
await p.evaluate((s) => localStorage.setItem('ikigai.v1', JSON.stringify(s)), { ...SAMPLE, proches });
await p.reload(); await p.getByTestId('resume').waitFor();
await p.goto(BASE + '/#fiche'); await p.waitForTimeout(1500);
const info = await p.evaluate(() => {
  const pages = [...document.querySelectorAll('.sheets > .sheet')];
  const qs = [...document.querySelectorAll('.sheets > .sheet blockquote')];
  const over = [...document.querySelectorAll('.sheets > .sheet .sheet__quotes')].map((q) => q.scrollHeight > q.clientHeight + 1 || q.scrollWidth > q.clientWidth + 1);
  return { pages: pages.length, quotes: qs.length, ent3: qs.filter((q) => /exemple \d+\)/.test(q.textContent)).length, over, more: !!document.querySelector('.sheet__more') };
});
console.log(JSON.stringify(info));
const [png] = await Promise.all([p.waitForEvent('download'), p.getByTestId('export-png').click()]);
await png.saveAs(`${OUT}/fiche-ikigai-EXEMPLE-${TAG}.png`);
const [pdf] = await Promise.all([p.waitForEvent('download'), p.getByTestId('export-pdf').click()]);
await pdf.saveAs(`${OUT}/fiche-ikigai-EXEMPLE-${TAG}.pdf`);
console.log('pdf pages', (readFileSync(`${OUT}/fiche-ikigai-EXEMPLE-${TAG}.pdf`, 'latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length);
await b.close();
