// Vérifie le contraste réel des textes du diagramme (WCAG AA, 4,5:1).
// Méthode : on rend la page, on masque les textes, on capture, puis pour chaque texte on
// prend le pixel de fond le plus défavorable sous sa boîte, comparé à la couleur de l'encre.
// Prérequis : npm run build && npm run preview. Usage : node scripts/contrast.mjs
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
import { SAMPLE } from './sample-data.mjs';

const BASE = process.env.BASE ?? 'http://localhost:4173';
const lum = ([r, g, b]) => [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/opt/google/chrome/chrome' });
const rows = [];
for (const [name, vp, step, sel] of [
  ['synthèse 390', { width: 390, height: 844 }, 'synthese', '.screen .diagram'],
  ['synthèse 1440', { width: 1440, height: 900 }, 'synthese', '.screen .diagram'],
  ['fiche A4', { width: 1440, height: 1400 }, 'fiche', '.sheet .diagram'],
]) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/#${step}`);
  await page.evaluate((s) => localStorage.setItem('ikigai.v1', JSON.stringify(s)), SAMPLE);
  await page.reload();
  await page.waitForTimeout(800);
  const texts = await page.evaluate((sel) => {
    const svg = document.querySelector(sel);
    return [...svg.querySelectorAll('text')].map((t) => {
      const r = t.getBoundingClientRect();
      return { text: t.textContent, fill: getComputedStyle(t).fill, x: r.x, y: r.y, w: r.width, h: r.height, fs: parseFloat(getComputedStyle(t).fontSize) * (svg.getBoundingClientRect().width / 400) / (sel.startsWith('.sheet') ? svg.getBoundingClientRect().width / 340 : 1) };
    });
  }, sel);
  await page.addStyleTag({ content: `${sel} text { visibility: hidden !important; }` });
  await page.waitForTimeout(100);
  const shot = await page.screenshot({ type: 'png' });
  const px = await page.evaluate(async ({ b64, texts }) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    return texts.map((t) => {
      const d = g.getImageData(Math.round(t.x * 2), Math.round(t.y * 2), Math.max(1, Math.round(t.w * 2)), Math.max(1, Math.round(t.h * 2))).data;
      const out = [];
      for (let i = 0; i < d.length; i += 4) out.push([d[i], d[i + 1], d[i + 2]]);
      return out;
    });
  }, { b64: shot.toString('base64'), texts });
  texts.forEach((t, i) => {
    const fill = t.fill.match(/\d+/g).map(Number);
    let worst = Infinity, worstBg = null;
    // Ignore les traits de cercle (1,5 unité) : on prend le 5e centile, pas le minimum absolu.
    const rs = px[i].map((p) => [ratio(fill, p), p]).sort((a, b) => a[0] - b[0]);
    [worst, worstBg] = rs[Math.floor(rs.length * 0.05)];
    const hex = (c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
    rows.push({ vue: name, texte: t.text, encre: hex(fill), fond: hex(worstBg), ratio: +worst.toFixed(2), px: +t.fs.toFixed(1) });
  });
  await ctx.close();
}
await browser.close();
const fails = rows.filter((r) => r.ratio < 4.5);
const md = ['# Contraste des textes du diagramme (mesuré au pixel)', '', 'Fond = 5e centile le plus défavorable sous la boîte du texte (textes masqués), cercles à remplissage maximal (0,32).', '', 'Taille px : taille affichée à l’écran ; pour la fiche, taille sur la page A4 (en px CSS, 1 px = 0,26 mm).', '', '| Vue | Texte | Encre | Fond | Ratio | Taille px |', '|---|---|---|---|---|---|',
  ...rows.map((r) => `| ${r.vue} | ${r.texte} | ${r.encre} | ${r.fond} | ${r.ratio}:1 ${r.ratio >= 4.5 ? '✔' : '✘'} | ${r.px} |`), '', `Échecs (< 4,5:1) : ${fails.length}`].join('\n');
writeFileSync('docs/contrast-diagram.md', md + '\n');
console.log(md);
process.exit(fails.length ? 1 : 0);
