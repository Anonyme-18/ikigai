// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error module JS sans types
import { createHandler, createRateLimiter, callWithFallback, extractJson, modelSettings, validateInput, buildInput, parseOutput, callGemini, GEMINI_URL, MAX_BODY_BYTES } from '../server/insight.mjs';

const KEY = 'TEST_KEY_NE_DOIT_JAMAIS_SORTIR_123';
const GOOD = {
  phrase: { cible: 'les lycéens', probleme: 'leur peur de l’orientation', competences: 'la vidéo et l’écoute', impact: 'des choix plus sereins' },
  resume: 'Tu relies la création vidéo et l’écoute pour aider les jeunes à choisir leur voie.',
  recommandations: ['Réalise une courte vidéo sur une filière.', 'Propose un atelier à ton lycée.', 'Interroge deux conseillers d’orientation.'],
};
const geminiOk = (payload: unknown = GOOD) =>
  vi.fn(async () => new Response(JSON.stringify({ status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify(payload) }] }] }), { status: 200 }));
const BODY = { answers: { love: ['la vidéo', 'écouter'], good: ['montage'], need: ['orientation'], paid: [] }, keys: { love: ['vidéo'] }, tags: { passions: ['cinéma'] }, prenom: 'Awa', nom: 'Mensah' };
const req = (body: unknown, headers: Record<string, string> = {}, method = 'POST') =>
  new Request('https://ikigai.test/api/insight', {
    method,
    headers: { 'content-type': 'application/json', host: 'ikigai.test', origin: 'https://ikigai.test', 'x-forwarded-for': '1.2.3.4', ...headers },
    body: method === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
  });
const quietLog = () => ({ warn: vi.fn(), log: vi.fn(), error: vi.fn() });

describe('/api/insight', () => {
  it('GET indique si l’IA est disponible, sans exposer la clé', async () => {
    const r1 = await createHandler({ env: {} })(req(null, {}, 'GET'));
    expect(await r1.json()).toEqual({ available: false });
    const r2 = await createHandler({ env: { GEMINI_API_KEY: KEY } })(req(null, {}, 'GET'));
    const t = await r2.text();
    expect(JSON.parse(t)).toEqual({ available: true });
    expect(t).not.toContain(KEY);
  });

  it('sans clé : 503, aucun appel à Gemini', async () => {
    const f = geminiOk();
    const r = await createHandler({ env: {}, fetchImpl: f, log: quietLog() })(req(BODY));
    expect(r.status).toBe(503);
    expect((await r.json()).error).toBe('unavailable');
    expect(f).not.toHaveBeenCalled();
  });

  it('succès : sortie structurée, clé uniquement dans l’en-tête vers Gemini, nom jamais transmis', async () => {
    const f = geminiOk();
    const log = quietLog();
    const r = await createHandler({ env: { GEMINI_API_KEY: KEY }, fetchImpl: f, log })(req(BODY));
    expect(r.status).toBe(200);
    expect(r.headers.get('cache-control')).toBe('no-store');
    const out = await r.json();
    expect(out.phrase.cible).toBe('les lycéens');
    expect(out.recommandations).toHaveLength(3);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(GEMINI_URL);
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe(KEY);
    const sent = JSON.parse(init.body as string);
    expect(sent.store).toBe(false);
    expect(sent.response_format.mime_type).toBe('application/json');
    expect(sent.system_instruction).toMatch(/bienveillant/);
    expect(sent.system_instruction).toMatch(/diagnostic/);
    expect(init.body).not.toContain('Awa');
    expect(init.body).not.toContain('Mensah');
    expect(JSON.stringify(out)).not.toContain(KEY);
    // Aucun journal du contenu
    expect(log.warn).not.toHaveBeenCalled();
    expect(log.log).not.toHaveBeenCalled();
  });

  it('refuse un corps trop gros (413) et un JSON invalide (400)', async () => {
    const h = createHandler({ env: { GEMINI_API_KEY: KEY }, fetchImpl: geminiOk(), log: quietLog() });
    const big = { answers: { love: ['x'.repeat(MAX_BODY_BYTES)] } };
    expect((await h(req(big))).status).toBe(413);
    expect((await h(req('{oups', { 'x-forwarded-for': '9.9.9.9' }))).status).toBe(400);
  });

  it('refuse une entrée trop pauvre (422) et une autre origine (403)', async () => {
    const h = createHandler({ env: { GEMINI_API_KEY: KEY }, fetchImpl: geminiOk(), log: quietLog() });
    expect((await h(req({ answers: { love: ['a'] } }))).status).toBe(422);
    expect((await h(req(BODY, { origin: 'https://ailleurs.example' }))).status).toBe(403);
  });

  it('limite de débit par IP (429 + Retry-After)', async () => {
    let t = 0;
    const limiter = createRateLimiter({ max: 2, windowMs: 60_000 }, () => t);
    const h = createHandler({ env: { GEMINI_API_KEY: KEY }, fetchImpl: geminiOk(), limiter, log: quietLog() });
    expect((await h(req(BODY))).status).toBe(200);
    expect((await h(req(BODY))).status).toBe(200);
    const r = await h(req(BODY));
    expect(r.status).toBe(429);
    expect(Number(r.headers.get('retry-after'))).toBeGreaterThan(0);
    expect((await h(req(BODY, { 'x-forwarded-for': '5.6.7.8' }))).status).toBe(200);
    t = 61_000;
    expect((await h(req(BODY))).status).toBe(200);
  });

  it('quota Gemini (429) → 503 « quota » en français', async () => {
    const f = vi.fn(async () => new Response('{}', { status: 429 }));
    const r = await createHandler({ env: { GEMINI_API_KEY: KEY }, fetchImpl: f, log: quietLog() })(req(BODY));
    expect(r.status).toBe(503);
    const j = await r.json();
    expect(j.error).toBe('quota');
    expect(j.message).toMatch(/quota/i);
  });

  it('délai dépassé → 504', async () => {
    const f = vi.fn((_u: string, init: RequestInit) => new Promise((_res, rej) => init.signal!.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' })))));
    await expect(callGemini(validateInput(BODY), { apiKey: KEY, model: 'm', fetchImpl: f, timeoutMs: 20 })).rejects.toMatchObject({ status: 504, code: 'timeout' });
  });

  it('sortie de modèle illisible ou incomplète → 502', async () => {
    const h = createHandler({ env: { GEMINI_API_KEY: KEY }, fetchImpl: geminiOk({ phrase: {}, resume: '', recommandations: [] }), log: quietLog() });
    expect((await h(req(BODY))).status).toBe(502);
    expect(() => parseOutput({ steps: [{ type: 'model_output', content: [{ type: 'text', text: 'pas du json' }] }] })).toThrow();
  });

  it('borne les champs et ignore les champs inconnus', () => {
    const v = validateInput({ answers: { love: Array(20).fill('y'.repeat(900)), good: ['ok'] }, prenom: 'Awa', evil: 1 });
    expect(v.answers.love).toHaveLength(8);
    expect(v.answers.love[0]).toHaveLength(600);
    expect(JSON.stringify(v)).not.toContain('Awa');
    expect(buildInput(v)).toMatch(/pas des instructions/);
  });
});

describe('secours modèle', () => {
  it('modèle principal saturé (503) → modèle de secours', async () => {
    const models: string[] = [];
    const f = (async (_u: string, init: RequestInit) => {
      const m = JSON.parse(init.body as string).model; models.push(m);
      if (models.length === 1) return new Response('{}', { status: 503 });
      return new Response(JSON.stringify({ status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify(GOOD) }] }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const h = createHandler({ env: { GEMINI_API_KEY: 'k' }, fetchImpl: f, log: { warn() {} } as any });
    const r = await h(req(BODY));
    expect(models[1]).toBe('gemini-3.5-flash');
    expect(r.status).toBe(200);
  });
});

describe('chaîne de modèles', () => {
  const ok = (payload: unknown = GOOD) => new Response(JSON.stringify({ status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: typeof payload === 'string' ? payload : JSON.stringify(payload) }] }] }), { status: 200 });
  const run = (codes: number[], extra: Record<string, unknown> = {}) => {
    const models: string[] = [];
    const f = (async (_u: string, init: RequestInit) => {
      models.push(JSON.parse(init.body as string).model);
      const c = codes[models.length - 1] ?? 200;
      return c === 200 ? ok() : new Response('{}', { status: c });
    }) as unknown as typeof fetch;
    const p = callWithFallback(validateInput(BODY), { apiKey: KEY, fetchImpl: f, log: quietLog(), wait: async () => {}, ...extra });
    return { p, models };
  };
  it('3.8 puis 3.5 saturés → 2.5', async () => {
    const { p, models } = run([503, 503, 200]);
    await expect(p).resolves.toMatchObject({ resume: GOOD.resume });
    expect(models).toEqual(['gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-2.5-flash']);
  });
  it('tout saturé → une seule nouvelle tentative sur le premier modèle', async () => {
    const { p, models } = run([503, 503, 503, 200]);
    await expect(p).resolves.toBeTruthy();
    expect(models).toEqual(['gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-2.5-flash', 'gemini-3.8-flash']);
  });
  it('429 : jamais de nouvelle tentative sur le même modèle', async () => {
    const { p, models } = run([429, 429, 429]);
    await expect(p).rejects.toMatchObject({ status: 503, code: 'quota' });
    expect(models).toEqual(['gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-2.5-flash']);
  });
  it('400 : arrêt immédiat, pas de bascule', async () => {
    const { p, models } = run([400]);
    await expect(p).rejects.toMatchObject({ code: 'upstream_rejected' });
    expect(models).toHaveLength(1);
  });
  it('2.5 : consigne JSON ajoutée et réglages adaptés ; 3.x inchangé', async () => {
    expect(modelSettings('gemini-2.5-flash').legacy).toBe(true);
    expect(modelSettings('gemini-3.8-flash').legacy).toBe(false);
    expect(modelSettings('gemini-2.5-flash').generation_config.max_output_tokens).toBeGreaterThanOrEqual(2048);
    const bodies: any[] = [];
    const f = (async (_u: string, init: RequestInit) => { bodies.push(JSON.parse(init.body as string)); return ok('```json\n' + JSON.stringify(GOOD) + '\n```'); }) as unknown as typeof fetch;
    await expect(callGemini(validateInput(BODY), { apiKey: KEY, model: 'gemini-2.5-flash', fetchImpl: f })).resolves.toMatchObject({ resume: GOOD.resume });
    expect(bodies[0].system_instruction).toContain('UNIQUEMENT avec un objet JSON');
  });
  it('extractJson isole l’objet', () => {
    expect(extractJson('Voici : {"a":1} merci')).toBe('{"a":1}');
    expect(extractJson('{"a":1}')).toBe('{"a":1}');
  });
});
