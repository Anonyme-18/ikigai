// @vitest-environment node
// Test RÉEL contre Upstash Redis. Ignoré sans KV_REST_API_URL / KV_REST_API_TOKEN dans l'environnement.
// Usage : vercel env pull <fichier temporaire> --environment preview, set -a; . <fichier>; set +a, npx vitest run tests/redis-live.test.ts, puis supprimer le fichier.
import { afterAll, describe, expect, it } from 'vitest';
import { newInviteSecrets, openAnswer, sealAnswer, sha256Hex } from '../src/lib/invite-crypto';
// @ts-expect-error module JS sans déclarations
import { createInvitesHandler, TTL_SECONDS } from '../server/invites.mjs';
// @ts-expect-error module JS sans déclarations
import { kvFromEnv } from '../server/kv.mjs';

const ENV = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const live = !!(ENV.KV_REST_API_URL || ENV.UPSTASH_REDIS_REST_URL);
const PLAIN = 'TEST-LIVE réponse en clair ne doit jamais apparaître';

describe.skipIf(!live)('Upstash Redis réel', () => {
  const kv = live ? kvFromEnv() : null;
  const handle = live ? createInvitesHandler({ log: { warn() {} } }) : null;
  const sec = newInviteSecrets();
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const r: Response = await handle(new Request('https://ikigai.test' + path, {
      method, body: body === undefined ? undefined : JSON.stringify(body),
      headers: { host: 'ikigai.test', 'x-forwarded-for': '203.0.113.7', ...(body ? { 'content-type': 'application/json' } : {}), ...headers },
    }));
    const t = await r.text();
    return { status: r.status, json: t ? JSON.parse(t) : null };
  };
  afterAll(async () => { if (kv) await kv.pipeline([['DEL', `ik:inv:${sec.id}`, `ik:res:${sec.id}`]]); });

  it('création → dépôt chiffré → lecture → suppression', async () => {
    const auth = { authorization: `Bearer ${sec.readToken}` };
    expect((await call('GET', '/api/invites')).json).toEqual({ available: true });
    expect((await call('POST', '/api/invites', { id: sec.id, readHash: await sha256Hex(sec.readToken) })).status).toBe(201);
    const sealed = await sealAnswer({ v: 1, from: 'Testeur', answers: { 'ent-1': PLAIN } }, sec.id, sec.key);
    expect((await call('POST', `/api/invites/${sec.id}`, sealed)).status).toBe(201);

    const [meta, list, ttlMeta, ttlRes] = await kv.pipeline([['GET', `ik:inv:${sec.id}`], ['LRANGE', `ik:res:${sec.id}`, 0, -1], ['PTTL', `ik:inv:${sec.id}`], ['PTTL', `ik:res:${sec.id}`]]);
    const raw = JSON.stringify([meta, list]);
    expect(raw).not.toContain('TEST-LIVE');
    expect(raw).not.toContain('Testeur');
    expect(raw).not.toContain(sec.key);
    expect(raw).not.toContain(sec.readToken);
    for (const ttl of [ttlMeta, ttlRes]) {
      expect(ttl).toBeGreaterThan((TTL_SECONDS - 300) * 1000);
      expect(ttl).toBeLessThanOrEqual(TTL_SECONDS * 1000);
    }

    expect((await call('GET', `/api/invites/${sec.id}`, undefined, { authorization: `Bearer ${newInviteSecrets().readToken}` })).status).toBe(401);
    const got = await call('GET', `/api/invites/${sec.id}`, undefined, auth);
    expect(got.status).toBe(200);
    expect(got.json.responses).toHaveLength(1);
    expect((await openAnswer(got.json.responses[0], sec.id, sec.key)).answers['ent-1']).toBe(PLAIN);

    expect((await call('DELETE', `/api/invites/${sec.id}`, undefined, auth)).status).toBe(204);
    expect(await kv.pipeline([['GET', `ik:inv:${sec.id}`], ['LLEN', `ik:res:${sec.id}`]])).toEqual([null, 0]);
    expect((await call('GET', `/api/invites/${sec.id}`, undefined, auth)).status).toBe(404);
  }, 30_000);
});
