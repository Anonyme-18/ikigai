// Client de /api/insight (même domaine). La clé Gemini n'existe que côté serveur.
// Le nom de la personne n'est jamais envoyé.
import { DIMENSIONS, ENTOURAGE } from './content';
import type { AiResult, IkigaiState } from './store';
import { siteUrl } from './config';
import { shareLink, type ShareResult } from './share';

export const API = '/api/insight';

export async function aiAvailable(timeoutMs = 8000): Promise<boolean> {
  // Deux tentatives : la fonction peut démarrer à froid. credentials same-origin pour les previews protégées.
  for (let i = 0; i < 2; i++) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const r = await fetch(API, { method: 'GET', signal: ctrl.signal, headers: { accept: 'application/json' }, cache: 'no-store', credentials: 'same-origin' });
      if (r.ok && (r.headers.get('content-type') ?? '').includes('json')) return (await r.json())?.available === true;
    } catch { /* réessai */ } finally {
      clearTimeout(t);
    }
  }
  return false;
}

/** Données envoyées : réponses, éléments clés, étiquettes, retours de l'entourage
 *  (notes personnelles et réponses déchiffrées des proches, sans leur prénom). Jamais le nom. */
export function payloadFor(s: IkigaiState) {
  const answers: Record<string, string[]> = {};
  for (const d of DIMENSIONS) answers[d.id] = d.questions.map((q) => (s.answers[q.id] ?? '').trim()).filter(Boolean);
  return {
    answers,
    keys: s.keys,
    tags: s.tags,
    entourage: [
      ...ENTOURAGE.map((q) => (s.entourage[q.id] ?? '').trim()).filter(Boolean).map((a) => a.slice(0, 600)),
      ...s.proches.flatMap((p) => ENTOURAGE.map((q) => {
        const a = (p.answers[q.id] ?? '').trim();
        return a ? `${q.text} → ${a}`.slice(0, 600) : '';
      })).filter(Boolean),
    ].slice(0, 25),
  };
}

export class AiError extends Error {
  constructor(public code: string, message: string) { super(message); }
}

const FALLBACK: Record<string, string> = {
  offline: 'Pas de connexion internet : l’IA est indisponible. Tout le reste fonctionne hors ligne.',
  timeout: 'L’IA met trop de temps à répondre. Réessaie dans un instant.',
  default: 'L’IA n’a pas pu répondre. Réessaie plus tard : ta phrase et ta fiche restent utilisables sans elle.',
};

export async function generateInsight(s: IkigaiState, timeoutMs = 30_000): Promise<AiResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new AiError('offline', FALLBACK.offline);
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  let r: Response;
  try {
    r = await fetch(API, { method: 'POST', signal: ctrl.signal, headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(payloadFor(s)), cache: 'no-store', credentials: 'same-origin' });
  } catch (e) {
    throw new AiError((e as Error)?.name === 'AbortError' ? 'timeout' : 'offline', (e as Error)?.name === 'AbortError' ? FALLBACK.timeout : FALLBACK.offline);
  } finally {
    clearTimeout(t);
  }
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new AiError(j?.error ?? 'default', typeof j?.message === 'string' ? j.message : FALLBACK.default);
  if (!j?.phrase || !Array.isArray(j?.recommandations) || typeof j?.resume !== 'string') throw new AiError('bad_output', FALLBACK.default);
  return { phrase: j.phrase, resume: j.resume, recommandations: j.recommandations.slice(0, 5), generatedAt: new Date().toISOString() };
}

/** Partage le lien public du site (jamais les réponses). */
export function shareSite(): Promise<ShareResult> {
  // URL seule : certains partages natifs (Android « Copier », messageries) collent le titre et le texte
  // devant le lien. Jean-Marc veut que le lien copié ou partagé soit exactement l'adresse du site.
  return shareLink({ url: siteUrl() });
}
