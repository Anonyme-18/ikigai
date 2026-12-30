// Tests de bout en bout V2 (Playwright) contre scripts/serve.mjs : vraies fonctions /api,
// Gemini et Redis simulés. Vérifie IA + consentement, invitation chiffrée de bout en bout,
// suppression, « Effacer mes données », et que le serveur ne voit jamais de texte en clair.
// Usage : npm run build && node scripts/serve.mjs & node tests/e2e-v2.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { SAMPLE } from '../scripts/sample-data.mjs';

const BASE = process.env.BASE ?? 'http://localhost:4173';
const CHROME = process.env.CHROME ?? '/opt/google/chrome/chrome';
const SHOTS = 'docs/screens';
mkdirSync(SHOTS, { recursive: true });
const origin = new URL(BASE).origin;
const results = [];
const check = (name, ok, info = '') => { results.push({ name, ok, info }); console.log(`${ok ? '✔' : '✘'} ${name}${info ? ' · ' + info : ''}`); };
const kvDump = async () => (await fetch(`${BASE}/__test/kv`)).json();
const keysFor = (dump, id) => dump.kv.filter(([k]) => k.endsWith(':' + id));

const FRIEND = { from: 'Kossi, son grand frère', a1: 'Elle explique les maths avec une patience incroyable', a5: 'Formatrice ou cheffe de projet éducatif' };

const browser = await chromium.launch({ executablePath: CHROME });
const mobile = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const external = [];
const errors = [];
// PROTECTED=1 : le serveur exige un cookie de session, comme une preview Vercel protégée.
const protect = async (ctx) => { if (process.env.PROTECTED) await ctx.addCookies([{ name: '_vercel_jwt', value: 'test', url: BASE }]); };
const watch = (ctx, label) => {
  ctx.on('request', (r) => { const u = r.url(); if (!u.startsWith('data:') && !u.startsWith('blob:') && new URL(u).origin !== origin) external.push(u); });
  ctx.on('page', (p) => {
    p.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
    p.on('console', (m) => { if (m.type() === 'error' && !/status of 404/.test(m.text())) errors.push(`${label}: ${m.text()}`); });
  });
};

// ——— Utilisateur·rice ———
const user = await browser.newContext({ ...mobile, permissions: ['clipboard-read', 'clipboard-write'] });
await protect(user);
watch(user, 'user');
const sent = [];
user.on('request', (r) => { if (r.url().includes('/api/')) sent.push({ url: r.url(), method: r.method(), headers: r.headers(), body: r.postData() ?? '' }); });
const page = await user.newPage();
await page.goto(BASE + '/');
await page.evaluate((s) => localStorage.setItem('ikigai.v1', JSON.stringify(s)), SAMPLE);
await page.reload(); // l'app charge l'exemple avant toute navigation (sinon elle réécrirait son état vide)
await page.getByTestId('resume').waitFor(); // l'app est montée et écoute la navigation
await page.goto(BASE + '/#entourage');
await page.getByTestId('invite-panel').waitFor();
check('Bloc d’invitation affiché quand le stockage est configuré', true);
await page.getByTestId('invite-create').click();
const url = await page.getByTestId('invite-url').inputValue();
const m = /\/ami\/#([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/.exec(url);
check('Lien au format /ami/#<inviteId>.<clé>', !!m, url.replace(/\.[^.]+$/, '.<clé masquée>'));
const [, inviteId, key] = m;
const createReq = sent.find((r) => r.method === 'POST' && r.url.endsWith('/api/invites'));
await page.waitForTimeout(600);
const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('ikigai.v1')));
check('Création : ni la clé ni le secret de lecture ne sont envoyés', !!createReq && !createReq.body.includes(key) && !createReq.body.includes(stored.invite.readToken) && /"readHash":"[0-9a-f]{64}"/.test(createReq.body));
await page.waitForTimeout(400);
await page.screenshot({ path: `${SHOTS}/v2-390-entourage-invitation.png`, fullPage: true });

// ——— Ami·e (autre navigateur, sans données) ———
const friend = await browser.newContext(mobile);
await protect(friend);
watch(friend, 'ami');
const friendReqs = [];
friend.on('request', (r) => { if (new URL(r.url()).origin === origin) friendReqs.push({ url: r.url(), body: r.postData() ?? '' }); });
const fp = await friend.newPage();
await fp.goto(url);
await fp.getByTestId('ami-send').waitFor();
check('Page /ami : envoi désactivé tant que tout est vide', await fp.getByTestId('ami-send').isDisabled());
await fp.evaluate(() => window.scrollTo(0, 0));
await fp.screenshot({ path: `${SHOTS}/v2-390-ami-formulaire.png`, fullPage: true });
await fp.fill('#ami-from', FRIEND.from);
await fp.fill('#a-ent-1', FRIEND.a1);
await fp.fill('#a-ent-5', FRIEND.a5);
await fp.getByTestId('ami-send').click();
await fp.getByTestId('ami-discover').waitFor();
check('Page /ami : message de remerciement après envoi', await fp.getByText('Merci,').isVisible());
await fp.waitForTimeout(500);
await fp.screenshot({ path: `${SHOTS}/v2-390-ami-merci.png`, fullPage: true });
const leakedFragment = friendReqs.some((r) => r.url.includes(key) || r.body.includes(key));
const plainFriend = friendReqs.some((r) => [FRIEND.from, FRIEND.a1, FRIEND.a5, 'patience', 'Kossi'].some((t) => r.body.includes(t) || decodeURIComponent(r.url).includes(t)));
check('Ami·e : la clé (fragment) n’est jamais envoyée au serveur', !leakedFragment);
check('Ami·e : aucune réponse en clair dans les requêtes', !plainFriend, `${friendReqs.filter((r) => r.body).length} requête(s) avec corps`);
const post = friendReqs.find((r) => r.url.endsWith(`/api/invites/${inviteId}`) && r.body);
check('Ami·e : le POST ne contient que { iv, ct }', !!post && JSON.stringify(Object.keys(JSON.parse(post.body)).sort()) === '["ct","iv"]');
const draft = await fp.evaluate(() => Object.keys(sessionStorage).length + Object.keys(localStorage).length);
check('Ami·e : rien n’est gardé sur son appareil après l’envoi', draft === 0);

let dump = await kvDump();
const kvText = JSON.stringify(dump.kv);
check('Stockage serveur : uniquement des blobs chiffrés', keysFor(dump, inviteId).length === 2 && !['patience', 'Kossi', 'Formatrice', key, stored.invite.readToken].some((t) => kvText.includes(t)));

// Lien incomplet, lien inconnu
const fp2 = await friend.newPage();
await fp2.goto(BASE + '/ami/#incomplet');
check('Lien incomplet : message clair', /incomplet/.test(await fp2.getByTestId('ami-state').textContent()));
await fp2.goto(BASE + '/ami/#' + 'A'.repeat(22) + '.' + 'B'.repeat(43));
await fp2.reload();
check('Lien inconnu ou expiré : message clair', /expiré/.test(await fp2.getByTestId('ami-state').textContent()));

// ——— Retour côté utilisateur·rice : récupération + déchiffrement local ———
await page.getByTestId('invite-refresh').click();
await page.getByText('1 réponse reçue').waitFor({ timeout: 5000 });
check('Réponse récupérée et déchiffrée localement', true);
await page.goto(BASE + '/#synthese');
await page.getByTestId('proches').waitFor();
const proches = await page.getByTestId('proches').textContent();
check('Synthèse : « Ce que disent mes proches » contient la réponse', proches.includes('Ce que disent mes proches') && proches.includes(FRIEND.a1) && proches.includes(FRIEND.from));

// ——— IA : consentement, appel, contenu envoyé ———
const before = (await kvDump()).insight.length;
await page.getByTestId('ai-generate').click();
await page.getByTestId('consent-no').click();
await page.waitForTimeout(500);
check('IA : refuser le consentement n’envoie rien', (await kvDump()).insight.length === before);
const consentTxt = await (async () => { await page.getByTestId('ai-generate').click(); return page.locator('dialog[open]').textContent(); })();
check('IA : le consentement mentionne les réponses des proches', /celles de tes proches/.test(consentTxt));
await page.getByTestId('consent-yes').click();
await page.getByTestId('ai-result').waitFor({ timeout: 10000 }).catch(async (e) => { console.log('AI DEBUG', await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('ikigai.v1')); return JSON.stringify({ a: Object.keys(s.answers).length, t: s.tags, k: s.keys, p: s.proches.length }); })); throw e; });
dump = await kvDump();
const sentAi = JSON.stringify(dump.insight.at(-1));
check('IA : les réponses des proches alimentent l’insight', sentAi.includes('patience'));
check('IA : ni prénom de la personne ni prénom du proche envoyés', !sentAi.includes('Kossi') && !sentAi.includes(SAMPLE.identity?.prenom || '§§'));
await page.waitForTimeout(600);
await page.evaluate(() => window.scrollTo(0, 0));
await page.screenshot({ path: `${SHOTS}/v2-390-synthese-proches-ia.png`, fullPage: true });
const desk = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await protect(desk);
const dp = await desk.newPage();
await dp.goto(url);
await dp.getByTestId('ami-send').waitFor();
await dp.screenshot({ path: `${SHOTS}/v2-1440-ami-formulaire.png`, fullPage: true });
await dp.goto(BASE + '/');
await dp.evaluate((s) => localStorage.setItem('ikigai.v1', s), await page.evaluate(() => localStorage.getItem('ikigai.v1')));
await dp.reload();
await dp.getByTestId('resume').waitFor();
await dp.goto(BASE + '/#synthese');
await dp.getByTestId('proches').waitFor({ timeout: 8000 }).catch(async (e) => { await dp.screenshot({ path: 'test-results/dp-debug.png' }); console.log('DP', dp.url(), (await dp.evaluate(() => localStorage.getItem('ikigai.v1')))?.slice(0, 300)); throw e; });
await dp.waitForTimeout(4000);
await dp.screenshot({ path: `${SHOTS}/v2-1440-synthese-proches-ia.png`, fullPage: true });
await desk.close();

// ——— Fiche : page « Ce que disent mes proches » ———
await page.goto(BASE + '/#fiche');
await page.locator('.sheets').waitFor();
await page.waitForTimeout(600);
const p2 = page.locator('.sheets > .sheet--proches');
check('Fiche : 2e page « Ce que disent mes proches » avec la citation et son auteur', (await page.locator('.sheets > .sheet').count()) === 2 && (await p2.textContent()).includes('patience incroyable') && (await p2.textContent()).includes(FRIEND.from));
const [pdf2] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.getByTestId('export-pdf').click()]);
await pdf2.saveAs('test-results/export-proches.pdf');
const { readFileSync: rf } = await import('node:fs');
check('PDF : 2 pages A4', (rf('test-results/export-proches.pdf', 'latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length === 2);
const [png2] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.getByTestId('export-png').click()]);
await png2.saveAs('test-results/export-proches.png');
const pb = rf('test-results/export-proches.png');
check('PNG : une image haute avec les 2 pages', pb.readUInt32BE(16) === 2160 && pb.readUInt32BE(20) === 6110, `${pb.readUInt32BE(16)}×${pb.readUInt32BE(20)}`);
await page.goto(BASE + '/#synthese');
await page.getByRole('button', { name: /Retirer la réponse de/ }).click();
await page.goto(BASE + '/#fiche');
await page.locator('.sheets').waitFor();
check('Réponse retirée : absente de la fiche (1 seule page)', (await page.locator('.sheets > .sheet').count()) === 1 && !(await page.locator('.sheets').textContent()).includes('patience incroyable'));

// ——— Suppression de l'invitation ———
await page.goto(BASE + '/#entourage');
await page.getByTestId('invite-delete').click();
await page.getByTestId('invite-delete-confirm').click();
await page.getByTestId('invite-create').waitFor();
dump = await kvDump();
check('Supprimer l’invitation efface tout côté serveur', keysFor(dump, inviteId).length === 0);
await page.waitForTimeout(600);
const st = JSON.parse(await page.evaluate(() => localStorage.getItem('ikigai.v1')));
check('« Tout supprimer » retire aussi les réponses locales', st.invite === null && st.proches.length === 0);
const fp3 = await friend.newPage();
await fp3.goto(url);
check('Après suppression, le lien affiche « expiré »', /expiré/.test(await fp3.getByTestId('ami-state').textContent()));

// ——— « Effacer mes données » supprime aussi l'invitation ———
await page.getByTestId('invite-create').click();
await page.getByTestId('invite-url').waitFor();
const url2 = await page.getByTestId('invite-url').inputValue();
const [, id2, key2] = /#([^.]+)\.(.+)$/.exec(url2);
await fp3.goto(url2);
await fp3.reload();
await fp3.fill('#a-ent-2', 'Quand elle organise des sorties');
await fp3.getByTestId('ami-send').click();
await fp3.getByTestId('ami-discover').waitFor();
check('Deuxième invitation stockée', keysFor(await kvDump(), id2).length === 2);
await page.goto(BASE + '/#fiche');
await page.getByTestId('clear').click();
const clearTxt = await page.locator('dialog[open]').textContent();
check('La confirmation d’effacement mentionne l’invitation', /invitation/.test(clearTxt));
await page.getByTestId('confirm-clear').click();
await page.getByTestId('start').waitFor();
await page.waitForTimeout(300);
check('« Effacer mes données » supprime l’invitation du serveur', keysFor(await kvDump(), id2).length === 0);
check('« Effacer mes données » vide le navigateur', (await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('ikigai.')).length)) === 0);
void id2; void key2;

// ——— Régression : la fiche va chercher les réponses arrivées depuis la dernière visite ———
// A répond puis on ouvre la Synthèse ; B et C répondent ensuite, puis on ouvre directement la Fiche.
// Le PDF exporté doit contenir les 3 personnes (avant le correctif : 1 seule).
{
  const { execFileSync } = await import('node:child_process');
  const { readFileSync: rf3 } = await import('node:fs');
  const rctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await protect(rctx);
  watch(rctx, 'régression');
  const rp = await rctx.newPage();
  await rp.goto(BASE + '/');
  await rp.evaluate((s) => localStorage.setItem('ikigai.v1', JSON.stringify(s)), SAMPLE);
  await rp.reload();
  await rp.getByTestId('resume').waitFor();
  await rp.goto(BASE + '/#entourage');
  await rp.getByTestId('invite-create').click();
  const rurl = await rp.getByTestId('invite-url').inputValue();
  const answer = async (from, text) => {
    const c = await browser.newContext(); await protect(c); watch(c, 'ami ' + from);
    const f = await c.newPage();
    await f.goto(rurl); await f.getByTestId('ami-send').waitFor();
    await f.fill('#ami-from', from); await f.fill('#a-ent-1', text);
    await f.getByTestId('ami-send').click(); await f.getByTestId('ami-discover').waitFor();
    await c.close();
  };
  // La sauvegarde locale est différée (300 ms) : on attend un peu avant de lire le stockage.
  const local = async () => { await rp.waitForTimeout(500); return rp.evaluate(() => JSON.parse(localStorage.getItem('ikigai.v1')).proches.length); };
  await answer('Ami A', 'Réponse de A : tu écoutes vraiment');
  await rp.goto(BASE + '/#synthese');
  await rp.getByTestId('proches').getByText('Ami A').waitFor({ timeout: 8000 });
  check('Régression : après A, la Synthèse a 1 réponse', (await local()) === 1);
  await answer('Ami B', 'Réponse de B : tu rassembles les gens');
  await answer('Ami C', 'Réponse de C : tu expliques simplement');
  await rp.goto(BASE + '/#fiche');
  await rp.locator('.sheets').waitFor();
  await rp.getByTestId('proches-sync').getByText('3 réponses de tes proches incluses').waitFor({ timeout: 8000 });
  check('Régression : la Fiche récupère B et C à l’ouverture (« 3 réponses… incluses »)', true, await rp.getByTestId('proches-sync').textContent());
  await rp.waitForTimeout(600);
  await rp.screenshot({ path: `${SHOTS}/v2-1440-fiche-proches-sync.png` });
  const [rpdf] = await Promise.all([rp.waitForEvent('download', { timeout: 60000 }), rp.getByTestId('export-pdf').click()]);
  await rpdf.saveAs('test-results/regression-3-proches.pdf');
  const exported = await rp.locator('.sheets > .sheet--proches').textContent();
  const pdfPages = (rf3('test-results/regression-3-proches.pdf', 'latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;
  check('Régression : PDF de 2 pages, page 2 rendue avec 3 personnes (A, B, C)', pdfPages === 2 && /3 personnes ont répondu/.test(exported) && ['Ami A', 'Ami B', 'Ami C'].every((n) => exported.includes(n)) && (await rp.locator('.sheet--proches .sheet__quote').count()) === 3, `${pdfPages} pages`);
  try { execFileSync('pdftoppm', ['-f', '2', '-l', '2', '-r', '60', '-png', '-singlefile', 'test-results/regression-3-proches.pdf', 'test-results/regression-3-proches-p2']); } catch { /* pdftoppm absent : rendu facultatif */ }
  // Export pendant qu'une réponse vient d'arriver : run() attend la vérification avant de générer.
  await answer('Ami D', 'Réponse de D : tu ne lâches rien');
  const [rpdf2] = await Promise.all([rp.waitForEvent('download', { timeout: 60000 }), rp.getByTestId('export-pdf').click()]);
  await rpdf2.saveAs('test-results/regression-4-proches.pdf');
  check('Régression : l’export attend la vérification (4e réponse incluse)', /4 personnes ont répondu/.test(await rp.locator('.sheets > .sheet--proches').textContent()) && (await local()) === 4);
  // Retour sur l'onglet : nouvelle vérification silencieuse.
  await answer('Ami E', 'Réponse de E : tu oses');
  await rp.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await rp.getByTestId('proches-sync').getByText('5 réponses de tes proches incluses').waitFor({ timeout: 8000 }).then(() => check('Régression : re-vérification au retour sur l’onglet (visibilitychange)', true), () => check('Régression : re-vérification au retour sur l’onglet (visibilitychange)', false));
  // Hors ligne : l'export se fait quand même, avec une note discrète.
  await rctx.setOffline(true);
  const [rpdf3] = await Promise.all([rp.waitForEvent('download', { timeout: 60000 }), rp.getByTestId('export-pdf').click()]);
  await rpdf3.saveAs('test-results/regression-offline.pdf');
  await rp.waitForTimeout(200);
  check('Hors ligne : export quand même, avec une note', /Hors ligne/.test(await rp.locator('#export-msg').textContent()));
  await rctx.setOffline(false);
  // Une réponse retirée ne revient pas au rafraîchissement suivant.
  await rp.goto(BASE + '/#synthese');
  await rp.getByRole('button', { name: 'Retirer la réponse de Ami E' }).click();
  await rp.goto(BASE + '/#fiche');
  await rp.getByTestId('proches-sync').getByText('4 réponses de tes proches incluses').waitFor();
  await rp.getByTestId('proches-refresh').click();
  await rp.waitForTimeout(800);
  check('Réponse retirée : pas réimportée au rafraîchissement', (await local()) === 4 && !(await rp.locator('.sheets').textContent()).includes('Ami E'));
  await rctx.close();
}

check('Aucune requête externe (utilisateur·rice et ami·e)', external.length === 0, external.slice(0, 3).join(' '));
check('Aucune erreur console', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} vérifications réussies`);
process.exit(failed.length ? 1 : 0);
