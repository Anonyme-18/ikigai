// @vitest-environment node
// Invitations chiffrées : chiffrement, déchiffrement, validation, expiration, limites,
// et preuve que le serveur (et son stockage) ne voient jamais de texte en clair.
import { describe, expect, it } from 'vitest';
import { newInviteSecrets, openAnswer, parseFragment, sealAnswer, sha256Hex, type FriendAnswer } from '../src/lib/invite-crypto';
// @ts-expect-error module JS sans déclarations
import { createInvitesHandler, MAX_RESPONSES, TTL_SECONDS, MAX_CT_CHARS } from '../server/invites.mjs';
// @ts-expect-error module JS sans déclarations
import { memoryKv, kvFromEnv } from '../server/kv.mjs';
// @ts-expect-error module JS sans déclarations
import { createRateLimiter } from '../server/insight.mjs';

const SECRET_TEXT = 'Elle adore apprendre la guitare aux enfants du quartier';
const ANSWER: FriendAnswer = { v: 1, from: 'Awa, sa cousine', answers: { 'ent-1': SECRET_TEXT, 'ent-5': 'Professeure de musique' } };
const BASE = 'https://ikigai.test';

function setup(opts: { limit?: number } = {}) {
  let t = Date.UTC(2026, 9, 18, 12);
  const clock = { now: () => t, advance: (ms: number) => { t += ms; } };
  const kv = memoryKv(clock.now);
  const bodies: string[] = [];
  const free = () => 0;
  const limiters = opts.limit
    ? { create: createRateLimiter({ max: opts.limit, windowMs: 60_000 }, clock.now), submit: createRateLimiter({ max: opts.limit, windowMs: 60_000 }, clock.now), read: free }
    : { create: free, submit: free, read: free };
  const handle = createInvitesHandler({ kv, now: clock.now, limiters, log: { warn() {} } });
  const req = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const raw = body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body);
    if (raw) bodies.push(raw);
    const r: Response = await handle(new Request(BASE + path, { method, body: raw, headers: { host: 'ikigai.test', 'x-forwarded-for': '1.2.3.4', ...(raw ? { 'content-type': 'application/json' } : {}), ...headers } }));
    const text = await r.text();
    return { status: r.status, json: text ? JSON.parse(text) : null };
  };
  const create = async () => {
    const sec = newInviteSecrets();
    const r = await req('POST', '/api/invites', { id: sec.id, readHash: await sha256Hex(sec.readToken) });
    return { sec, r, auth: { authorization: `Bearer ${sec.readToken}` } };
  };
  return { kv, clock, req, create, bodies };
}

describe('chiffrement AES-GCM', () => {
  it('chiffre puis déchiffre à l’identique', async () => {
    const { id, key } = newInviteSecrets();
    const sealed = await sealAnswer(ANSWER, id, key);
    expect(sealed.iv).toMatch(/^[A-Za-z0-9_-]{16}$/);
    expect(sealed.ct).not.toContain('guitare');
    expect(await openAnswer(sealed, id, key)).toEqual(ANSWER);
  });
  it('deux chiffrements du même texte diffèrent (IV aléatoire)', async () => {
    const { id, key } = newInviteSecrets();
    const [a, b] = [await sealAnswer(ANSWER, id, key), await sealAnswer(ANSWER, id, key)];
    expect(a.iv).not.toBe(b.iv);
    expect(a.ct).not.toBe(b.ct);
  });
  it('refuse une mauvaise clé, une autre invitation (AAD) ou un blob altéré', async () => {
    const s = newInviteSecrets();
    const other = newInviteSecrets();
    const sealed = await sealAnswer(ANSWER, s.id, s.key);
    await expect(openAnswer(sealed, s.id, other.key)).rejects.toThrow();
    await expect(openAnswer(sealed, other.id, s.key)).rejects.toThrow();
    const flipped = sealed.ct.slice(0, 10) + (sealed.ct[10] === 'A' ? 'B' : 'A') + sealed.ct.slice(11);
    await expect(openAnswer({ ...sealed, ct: flipped }, s.id, s.key)).rejects.toThrow();
  });
  it('lit le fragment #id.clé et rejette les liens incomplets', () => {
    const s = newInviteSecrets();
    expect(parseFragment(`#${s.id}.${s.key}`)).toEqual({ id: s.id, key: s.key });
    expect(parseFragment(`#${s.id}`)).toBeNull();
    expect(parseFragment(`#${s.id}.${s.key.slice(0, 20)}`)).toBeNull();
    expect(parseFragment('')).toBeNull();
  });
  it('les secrets sont aléatoires et de bonne taille', () => {
    const a = newInviteSecrets(), b = newInviteSecrets();
    expect(a.id).toHaveLength(22); expect(a.key).toHaveLength(43); expect(a.readToken).toHaveLength(43);
    expect(a.id).not.toBe(b.id); expect(a.key).not.toBe(a.readToken);
  });
  it('refuse un texte trop long avant chiffrement', async () => {
    const s = newInviteSecrets();
    await expect(sealAnswer({ v: 1, from: '', answers: { 'ent-1': 'x'.repeat(7000) } }, s.id, s.key)).rejects.toThrow();
  });
});

describe('/api/invites', () => {
  it('indique si le stockage est configuré', async () => {
    const off = createInvitesHandler({ env: {}, kv: null });
    expect(await (await off(new Request(BASE + '/api/invites'))).json()).toEqual({ available: false });
    expect((await off(new Request(BASE + '/api/invites/' + 'a'.repeat(22), { method: 'POST' }))).status).toBe(503);
    expect(kvFromEnv({})).toBeNull();
    expect(kvFromEnv({ KV_REST_API_URL: 'https://x.upstash.io', KV_REST_API_TOKEN: 't' })).not.toBeNull();
    const { req } = setup();
    expect((await req('GET', '/api/invites')).json).toEqual({ available: true });
  });

  it('parcours complet : création, dépôt chiffré, lecture authentifiée, déchiffrement', async () => {
    const { req, create } = setup();
    const { sec, r, auth } = await create();
    expect(r.status).toBe(201);
    expect(r.json.expiresAt).toBe(Date.UTC(2026, 9, 18, 12) + TTL_SECONDS * 1000);
    expect((await req('GET', `/api/invites/${sec.id}`)).json).toMatchObject({ open: true });
    const sealed = await sealAnswer(ANSWER, sec.id, sec.key);
    expect((await req('POST', `/api/invites/${sec.id}`, sealed)).status).toBe(201);
    const got = await req('GET', `/api/invites/${sec.id}`, undefined, auth);
    expect(got.status).toBe(200);
    expect(got.json.responses).toHaveLength(1);
    expect(await openAnswer(got.json.responses[0], sec.id, sec.key)).toEqual(ANSWER);
  });

  it('le serveur ne voit jamais de texte en clair (requêtes, stockage, réponses)', async () => {
    const { req, create, kv, bodies } = setup();
    const { sec, auth } = await create();
    await req('POST', `/api/invites/${sec.id}`, await sealAnswer(ANSWER, sec.id, sec.key));
    const got = await req('GET', `/api/invites/${sec.id}`, undefined, auth);
    const everything = [...bodies, JSON.stringify([...kv.data.entries()]), JSON.stringify(got.json)].join('\n');
    for (const secret of [SECRET_TEXT, 'guitare', 'Awa', 'cousine', 'Professeure', sec.key, sec.readToken]) expect(everything).not.toContain(secret);
    // Le stockage ne contient que le hash du secret de lecture, l'expiration et des blobs { iv, ct, at }.
    const meta = JSON.parse(kv.data.get(`ik:inv:${sec.id}`).v);
    expect(Object.keys(meta).sort()).toEqual(['exp', 'h']);
    const blob = JSON.parse(kv.data.get(`ik:res:${sec.id}`).v[0]);
    expect(Object.keys(blob).sort()).toEqual(['at', 'ct', 'iv']);
  });

  it('refuse la lecture et la suppression sans le bon secret', async () => {
    const { req, create } = setup();
    const { sec } = await create();
    const other = newInviteSecrets();
    expect((await req('GET', `/api/invites/${sec.id}`, undefined, { authorization: `Bearer ${other.readToken}` })).status).toBe(401);
    expect((await req('GET', `/api/invites/${sec.id}`, undefined, { authorization: 'Bearer court' })).status).toBe(401);
    expect((await req('DELETE', `/api/invites/${sec.id}`, undefined, { authorization: `Bearer ${other.readToken}` })).status).toBe(401);
    // La clé de chiffrement ne sert pas de secret de lecture.
    expect((await req('GET', `/api/invites/${sec.id}`, undefined, { authorization: `Bearer ${sec.key}` })).status).toBe(401);
  });

  it('valide les entrées : id, hash, blob, taille, champs inconnus, origine', async () => {
    const { req, create } = setup();
    expect((await req('POST', '/api/invites', { id: 'court', readHash: 'a'.repeat(64) })).status).toBe(400);
    expect((await req('POST', '/api/invites', { id: 'a'.repeat(22), readHash: 'zz' })).status).toBe(400);
    expect((await req('POST', '/api/invites', 'pas du json')).status).toBe(400);
    const { sec } = await create();
    const ok = await sealAnswer(ANSWER, sec.id, sec.key);
    expect((await req('POST', `/api/invites/${sec.id}`, { ...ok, texte: SECRET_TEXT })).status).toBe(400);
    expect((await req('POST', `/api/invites/${sec.id}`, { iv: 'xx', ct: ok.ct })).status).toBe(400);
    expect((await req('POST', `/api/invites/${sec.id}`, { iv: ok.iv, ct: 'pas+du/base64url=' })).status).toBe(400);
    expect((await req('POST', `/api/invites/${sec.id}`, { iv: ok.iv, ct: 'A'.repeat(MAX_CT_CHARS + 1) })).status).toBe(413);
    expect((await req('POST', `/api/invites/${sec.id}`, { iv: ok.iv, ct: 'A'.repeat(20_000) })).status).toBe(413);
    expect((await req('GET', '/api/invites/..%2F..%2Fetc')).status).toBe(404);
    expect((await req('POST', `/api/invites/${sec.id}`, ok, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await req('POST', `/api/invites/${sec.id}`, JSON.stringify(ok), { 'content-type': 'text/plain' })).status).toBe(415);
    expect((await req('POST', '/api/invites', { id: sec.id, readHash: 'b'.repeat(64) })).status).toBe(409); // pas d'écrasement
  });

  it('refuse un dépôt sur une invitation inconnue', async () => {
    const { req } = setup();
    const s = newInviteSecrets();
    expect((await req('POST', `/api/invites/${s.id}`, await sealAnswer(ANSWER, s.id, s.key))).status).toBe(404);
  });

  it('expire au bout de 30 jours (invitation et réponses)', async () => {
    const { req, create, clock, kv } = setup();
    const { sec, auth } = await create();
    await req('POST', `/api/invites/${sec.id}`, await sealAnswer(ANSWER, sec.id, sec.key));
    clock.advance(TTL_SECONDS * 1000 - 60_000);
    expect((await req('GET', `/api/invites/${sec.id}`, undefined, auth)).status).toBe(200);
    clock.advance(120_000);
    expect((await req('GET', `/api/invites/${sec.id}`, undefined, auth)).status).toBe(404);
    expect((await req('GET', `/api/invites/${sec.id}`)).status).toBe(404);
    expect((await req('POST', `/api/invites/${sec.id}`, await sealAnswer(ANSWER, sec.id, sec.key))).status).toBe(404);
    expect(await kv.pipeline([['GET', `ik:inv:${sec.id}`], ['LLEN', `ik:res:${sec.id}`]])).toEqual([null, 0]);
  });

  it(`limite à ${MAX_RESPONSES} réponses par invitation`, async () => {
    const { req, create } = setup();
    const { sec } = await create();
    for (let i = 0; i < MAX_RESPONSES; i++) expect((await req('POST', `/api/invites/${sec.id}`, await sealAnswer(ANSWER, sec.id, sec.key))).status).toBe(201);
    const over = await req('POST', `/api/invites/${sec.id}`, await sealAnswer(ANSWER, sec.id, sec.key));
    expect(over.status).toBe(409);
    expect(over.json.error).toBe('full');
    expect((await req('GET', `/api/invites/${sec.id}`)).json.open).toBe(false);
  });

  it('limite le débit par IP', async () => {
    const { req, create } = setup({ limit: 3 });
    const { sec } = await create();
    const codes = [];
    for (let i = 0; i < 4; i++) codes.push((await req('POST', `/api/invites/${sec.id}`, await sealAnswer(ANSWER, sec.id, sec.key))).status);
    expect(codes).toEqual([201, 201, 201, 429]);
    // Une autre IP n'est pas bloquée.
    expect((await req('POST', `/api/invites/${sec.id}`, await sealAnswer(ANSWER, sec.id, sec.key), { 'x-forwarded-for': '5.6.7.8' })).status).toBe(201);
  });

  it('supprime l’invitation et ses réponses', async () => {
    const { req, create, kv } = setup();
    const { sec, auth } = await create();
    await req('POST', `/api/invites/${sec.id}`, await sealAnswer(ANSWER, sec.id, sec.key));
    expect((await req('DELETE', `/api/invites/${sec.id}`, undefined, auth)).status).toBe(204);
    expect(kv.data.size).toBe(0);
    expect((await req('GET', `/api/invites/${sec.id}`, undefined, auth)).status).toBe(404);
    expect((await req('DELETE', `/api/invites/${sec.id}`, undefined, auth)).status).toBe(204); // idempotent
  });

  it('client Upstash : envoie un pipeline REST authentifié', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const kv = kvFromEnv({ KV_REST_API_URL: 'https://demo.upstash.io/', KV_REST_API_TOKEN: 'tok' }, async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify([{ result: 'OK' }, { result: null }]), { status: 200 });
    });
    expect(await kv.pipeline([['SET', 'k', 'v', 'EX', 10, 'NX'], ['GET', 'x']])).toEqual(['OK', null]);
    expect(calls[0].url).toBe('https://demo.upstash.io/pipeline');
    expect((calls[0].init.headers as Record<string, string>).authorization).toBe('Bearer tok');
  });
});
