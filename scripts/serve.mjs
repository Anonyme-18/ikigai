// Serveur local de test : sert dist/ et exécute les vraies fonctions /api/* avec
//  - un stockage Redis simulé en mémoire (au lieu d'Upstash),
//  - un Gemini simulé (aucun appel réseau, aucune clé réelle).
// Limites de débit désactivées par défaut (tests répétés) ; STRICT_LIMITS=1 pour les garder.
// /__test/kv expose le contenu stocké pour vérifier que le serveur ne voit que du chiffré.
// REAL_AI=1 pour appeler le vrai Gemini (clé lue dans l'environnement).
// Usage : npm run build && node scripts/serve.mjs  (port 4173 ; PORT=… pour changer)
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { createHandler } from '../server/insight.mjs';
import { createInvitesHandler } from '../server/invites.mjs';
import { memoryKv } from '../server/kv.mjs';

const PORT = Number(process.env.PORT ?? 4173);
const ROOT = new URL('../dist/', import.meta.url).pathname;
const kv = memoryKv();
export const seen = { insight: [] };

const fakeGemini = async (_url, init) => {
  seen.insight.push(JSON.parse(init.body));
  await new Promise((r) => setTimeout(r, 400));
  const out = {
    phrase: { cible: 'les lycéens de mon quartier', probleme: 'trouver leur voie', competences: 'mon écoute et la photo', impact: 'des choix plus sereins' },
    resume: 'Tu relies l’écoute, la création visuelle et la transmission : tu donnes envie aux autres d’oser.',
    recommandations: ['Propose un atelier photo au lycée voisin.', 'Interroge deux conseillers d’orientation.', 'Teste un mentorat bénévole un mois.'],
  };
  return new Response(JSON.stringify({ status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify(out) }] }] }), { status: 200, headers: { 'content-type': 'application/json' } });
};
// REAL_AI=1 : vrai appel Gemini avec process.env.GEMINI_API_KEY (jamais écrite ni affichée).
const REAL = !!process.env.REAL_AI;
const env = REAL ? { GEMINI_API_KEY: process.env.GEMINI_API_KEY, GEMINI_MODEL: process.env.GEMINI_MODEL } : { GEMINI_API_KEY: process.env.NO_AI ? '' : 'test-key-not-real' };
const insight = createHandler({ env, fetchImpl: REAL ? fetch : fakeGemini, log: { warn() {} }, ...(process.env.STRICT_LIMITS ? {} : { limiter: () => 0 }) });
const invites = process.env.NO_STORE ? createInvitesHandler({ env: {}, kv: null }) : createInvitesHandler({ env: {}, kv, log: { warn() {} }, ...(process.env.STRICT_LIMITS ? {} : { limiters: { create: () => 0, submit: () => 0, read: () => 0 } }) });

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain', '.png': 'image/png' };

async function toRequest(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  return new Request(`http://${req.headers.host}${req.url}`, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body });
}
async function send(res, r) {
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
}

createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://x').pathname;
    if (path === '/__test/kv') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ kv: [...kv.data.entries()].map(([k, v]) => [k, v.v]), insight: seen.insight }));
    }
    // PROTECTED=1 : imite Vercel Authentication (les /api exigent le cookie de session de la preview).
    if (process.env.PROTECTED && path.startsWith('/api/') && !/(^|;\s*)_vercel_jwt=/.test(req.headers.cookie ?? '')) { res.writeHead(401); return res.end('Authentication Required'); }
    if (path === '/api/insight') return send(res, await insight(await toRequest(req)));
    if (path === '/api/invites' || path.startsWith('/api/invites/')) return send(res, await invites(await toRequest(req)));
    let file = normalize(join(ROOT, path));
    if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    try { if ((await stat(file)).isDirectory()) file = join(file, 'index.html'); } catch { file = join(ROOT, 'index.html'); }
    const data = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(data);
  } catch (e) {
    res.writeHead(500); res.end(String(e));
  }
}).listen(PORT, () => console.log(`serve http://localhost:${PORT} (API locales, ${REAL ? 'Gemini RÉEL' : 'Gemini simulé'}, Redis simulé)`));
