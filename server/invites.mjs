// Logique de /api/invites : boîte aux lettres chiffrée pour les réponses de l'entourage.
// Le serveur ne voit jamais de texte en clair : il ne reçoit que des blobs AES-GCM { iv, ct }
// chiffrés dans le navigateur de l'ami·e, avec une clé qui reste dans le fragment du lien.
// Il stocke : le hash SHA-256 du secret de lecture, la date d'expiration, et les blobs.
// Tout expire au bout de 30 jours (TTL Redis). Aucun contenu n'est journalisé.
import { createHash, timingSafeEqual } from 'node:crypto';
import { HttpError, clientIp, createRateLimiter } from './insight.mjs';
import { kvFromEnv } from './kv.mjs';

export const TTL_SECONDS = 30 * 24 * 3600;
export const MAX_RESPONSES = 50;
export const MAX_CT_CHARS = 12_000; // ≈ 9 Ko chiffrés, pour ≤ 6 000 caractères en clair
export const MAX_BODY_BYTES = 16 * 1024;
export const RATES = {
  create: { max: 10, windowMs: 60 * 60_000 },
  submit: { max: 10, windowMs: 10 * 60_000 },
  read: { max: 60, windowMs: 10 * 60_000 },
};

const ID_RE = /^[A-Za-z0-9_-]{22}$/;
const IV_RE = /^[A-Za-z0-9_-]{16}$/;
const CT_RE = /^[A-Za-z0-9_-]+$/;
const HASH_RE = /^[0-9a-f]{64}$/;
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

const metaKey = (id) => `ik:inv:${id}`;
const resKey = (id) => `ik:res:${id}`;

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };
const reply = (status, body, headers = {}) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...headers } });

const sha256 = (s) => createHash('sha256').update(s).digest('hex');
function sameHash(a, b) {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === 32 && y.length === 32 && timingSafeEqual(x, y);
}

async function readJson(request) {
  if (!(request.headers.get('content-type') ?? '').includes('application/json')) throw new HttpError(415, 'type', 'Format non pris en charge.');
  const raw = await request.text();
  if (Buffer.byteLength(raw) > MAX_BODY_BYTES) throw new HttpError(413, 'too_large', 'Les réponses sont trop longues. Raccourcis-les un peu.');
  try {
    const b = JSON.parse(raw);
    if (!b || typeof b !== 'object' || Array.isArray(b)) throw new Error();
    return b;
  } catch {
    throw new HttpError(400, 'invalid', 'Requête invalide.');
  }
}

/** Valide un blob chiffré : uniquement { iv, ct } en base64url, tailles bornées. */
export function validateSealed(b) {
  const keys = Object.keys(b);
  if (keys.some((k) => k !== 'iv' && k !== 'ct')) throw new HttpError(400, 'invalid', 'Requête invalide.');
  if (typeof b.iv !== 'string' || !IV_RE.test(b.iv)) throw new HttpError(400, 'invalid', 'Requête invalide.');
  if (typeof b.ct !== 'string' || !CT_RE.test(b.ct) || b.ct.length < 24) throw new HttpError(400, 'invalid', 'Requête invalide.');
  if (b.ct.length > MAX_CT_CHARS) throw new HttpError(413, 'too_large', 'Les réponses sont trop longues. Raccourcis-les un peu.');
  return { iv: b.iv, ct: b.ct };
}

function bearer(request) {
  const m = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.headers.get('authorization') ?? '');
  return m ? m[1] : null;
}

function idFrom(request) {
  const parts = new URL(request.url).pathname.replace(/\/+$/, '').split('/');
  const i = parts.indexOf('invites');
  const id = i >= 0 ? parts[i + 1] : undefined;
  if (id === undefined) return null;
  if (!ID_RE.test(id)) throw new HttpError(404, 'not_found', 'Ce lien n’existe pas ou a expiré.');
  return id;
}

export function createInvitesHandler({ env = process.env, kv = kvFromEnv(env), now = () => Date.now(), limiters, log = console } = {}) {
  const lim = limiters ?? {
    create: createRateLimiter(RATES.create, now),
    submit: createRateLimiter(RATES.submit, now),
    read: createRateLimiter(RATES.read, now),
  };
  const limit = (kind, request) => {
    const wait = lim[kind](clientIp(request));
    if (wait) throw new HttpError(429, 'rate', `Trop de demandes. Réessaie dans ${Math.max(1, Math.ceil(wait / 60))} min.`, { 'retry-after': String(wait) });
  };
  const loadMeta = async (id) => {
    const [raw] = await kv.pipeline([['GET', metaKey(id)]]);
    if (!raw) throw new HttpError(404, 'not_found', 'Ce lien n’existe pas ou a expiré.');
    const m = JSON.parse(raw);
    if (!m || !HASH_RE.test(m.h) || !(m.exp > now())) throw new HttpError(404, 'not_found', 'Ce lien n’existe pas ou a expiré.');
    return m;
  };
  const authorize = (request, meta) => {
    const token = bearer(request);
    if (!token || !TOKEN_RE.test(token) || !sameHash(sha256(token), meta.h)) throw new HttpError(401, 'unauthorized', 'Accès refusé.');
  };

  return async function handle(request) {
    try {
      const id = idFrom(request);
      if (id === null && request.method === 'GET') return reply(200, { available: !!kv });
      if (!kv) throw new HttpError(503, 'unavailable', 'Les invitations ne sont pas disponibles pour le moment.');
      if (request.method === 'POST' || request.method === 'DELETE') {
        const origin = request.headers.get('origin');
        const host = request.headers.get('host');
        if (origin && host && new URL(origin).host !== host) throw new HttpError(403, 'origin', 'Origine non autorisée.');
      }

      // Création : l'id et le hash du secret de lecture sont générés côté client.
      if (id === null) {
        if (request.method !== 'POST') return reply(405, { error: 'method', message: 'Méthode non autorisée.' }, { allow: 'GET, POST' });
        limit('create', request);
        const b = await readJson(request);
        if (typeof b.id !== 'string' || !ID_RE.test(b.id) || typeof b.readHash !== 'string' || !HASH_RE.test(b.readHash)) throw new HttpError(400, 'invalid', 'Requête invalide.');
        const exp = now() + TTL_SECONDS * 1000;
        const [ok] = await kv.pipeline([['SET', metaKey(b.id), JSON.stringify({ h: b.readHash, exp }), 'EX', TTL_SECONDS, 'NX']]);
        if (ok !== 'OK') throw new HttpError(409, 'exists', 'Cette invitation existe déjà.');
        return reply(201, { id: b.id, expiresAt: exp, maxResponses: MAX_RESPONSES });
      }

      if (request.method === 'POST') {
        limit('submit', request);
        const sealed = validateSealed(await readJson(request));
        const meta = await loadMeta(id);
        const [n] = await kv.pipeline([['LLEN', resKey(id)]]);
        if (Number(n) >= MAX_RESPONSES) throw new HttpError(409, 'full', 'Cette invitation a reçu le nombre maximal de réponses.');
        await kv.pipeline([
          ['RPUSH', resKey(id), JSON.stringify({ ...sealed, at: Math.floor(now() / 60_000) * 60_000 })],
          ['PEXPIREAT', resKey(id), meta.exp],
        ]);
        return reply(201, { ok: true });
      }

      if (request.method === 'GET') {
        limit('read', request);
        const meta = await loadMeta(id);
        if (!request.headers.get('authorization')) {
          // Vérification publique pour la page /ami : le lien est-il encore ouvert ?
          const [n] = await kv.pipeline([['LLEN', resKey(id)]]);
          return reply(200, { open: Number(n) < MAX_RESPONSES, expiresAt: meta.exp });
        }
        authorize(request, meta);
        const [list] = await kv.pipeline([['LRANGE', resKey(id), 0, -1]]);
        const responses = (list ?? []).map((s) => { try { const r = JSON.parse(s); return { iv: r.iv, ct: r.ct, at: r.at }; } catch { return null; } }).filter(Boolean);
        return reply(200, { expiresAt: meta.exp, responses });
      }

      if (request.method === 'DELETE') {
        limit('read', request);
        const [raw] = await kv.pipeline([['GET', metaKey(id)]]);
        if (!raw) return reply(204, null); // déjà expirée ou supprimée
        authorize(request, JSON.parse(raw));
        await kv.pipeline([['DEL', metaKey(id), resKey(id)]]);
        return reply(204, null);
      }

      return reply(405, { error: 'method', message: 'Méthode non autorisée.' }, { allow: 'GET, POST, DELETE' });
    } catch (e) {
      if (e instanceof HttpError) {
        if (e.status >= 500) log.warn?.(`[invites] ${e.status} ${e.code}`);
        return reply(e.status, { error: e.code, message: e.message }, e.headers);
      }
      log.warn?.('[invites] 500 internal');
      return reply(503, { error: 'store', message: 'Le service d’invitations est momentanément indisponible. Réessaie.' });
    }
  };
}
