// @vitest-environment node
// Vérification RÉELLE d'un site déployé (sans connexion). Ignoré sans PUBLIC_BASE.
// Usage : PUBLIC_BASE=https://ikigai-me.vercel.app npx vitest run tests/public-live.test.ts
// Crée une invitation de test, dépose un blob chiffré, le lit, le déchiffre, puis supprime tout ;
// fait un appel IA minimal avec des données fictives.
import { afterAll, describe, expect, it } from 'vitest';
import { newInviteSecrets, openAnswer, sealAnswer, sha256Hex } from '../src/lib/invite-crypto';

const ENV = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const BASE = (ENV.PUBLIC_BASE ?? '').replace(/\/$/, '');
const PLAIN = 'TEST-PUBLIC réponse fictive, à supprimer';

describe.skipIf(!BASE)(`site public ${BASE}`, () => {
  const sec = newInviteSecrets();
  const auth = { authorization: `Bearer ${sec.readToken}` };
  let created = false;
  afterAll(async () => { if (created) await fetch(`${BASE}/api/invites/${sec.id}`, { method: 'DELETE', headers: auth }); });

  it('cycle d’invitation réel : créer, poster, lire, supprimer', async () => {
    const c = await fetch(`${BASE}/api/invites`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: sec.id, readHash: await sha256Hex(sec.readToken) }) });
    expect(c.status).toBe(201);
    created = true;
    expect((await (await fetch(`${BASE}/api/invites/${sec.id}`)).json()).open).toBe(true);
    const sealed = await sealAnswer({ v: 1, from: 'Testeur', answers: { 'ent-1': PLAIN } }, sec.id, sec.key);
    const body = JSON.stringify(sealed);
    expect(body).not.toContain('TEST-PUBLIC');
    expect((await fetch(`${BASE}/api/invites/${sec.id}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body })).status).toBe(201);
    expect((await fetch(`${BASE}/api/invites/${sec.id}`, { headers: { authorization: `Bearer ${newInviteSecrets().readToken}` } })).status).toBe(401);
    const g = await fetch(`${BASE}/api/invites/${sec.id}`, { headers: auth });
    expect(g.status).toBe(200);
    const raw = await g.text();
    expect(raw).not.toContain('TEST-PUBLIC');
    const j = JSON.parse(raw);
    expect(j.responses).toHaveLength(1);
    expect((await openAnswer(j.responses[0], sec.id, sec.key)).answers['ent-1']).toBe(PLAIN);
    expect((await fetch(`${BASE}/api/invites/${sec.id}`, { method: 'DELETE', headers: auth })).status).toBe(204);
    expect((await fetch(`${BASE}/api/invites/${sec.id}`, { headers: auth })).status).toBe(404);
    created = false;
  }, 30_000);

  it('appel IA réel minimal (données fictives)', async () => {
    const r = await fetch(`${BASE}/api/insight`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
      answers: { love: ['la vidéo', 'écouter'], good: ['montage'], need: ['orientation des jeunes'], paid: ['ateliers'] }, keys: {}, tags: {}, entourage: [],
    }) });
    expect(r.status).toBe(200);
    const o = await r.json();
    for (const k of ['cible', 'probleme', 'competences', 'impact']) expect(typeof o.phrase[k]).toBe('string');
    expect(o.resume.length).toBeGreaterThan(20);
    expect(o.recommandations.length).toBeGreaterThanOrEqual(3);
    console.log(`IA : J'aide ${o.phrase.cible} à résoudre ${o.phrase.probleme} grâce à ${o.phrase.competences} afin de créer ${o.phrase.impact}. · ${o.recommandations.length} recommandations`);
  }, 40_000);
});
