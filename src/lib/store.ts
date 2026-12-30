// État du parcours et persistance 100 % locale (localStorage).
// Rien n'est envoyé sur le réseau.
import { DIMENSIONS, type CheckId, type DimId, type FormulaId, type TagGroupId } from './content';

export const STORAGE_KEY = 'ikigai.v1';

export interface AiResult {
  phrase: Record<FormulaId, string>;
  resume: string;
  recommandations: string[];
  generatedAt: string;
}
export interface AiState {
  /** Accord explicite pour l'envoi des réponses à Google Gemini. */
  consent: boolean;
  result: AiResult | null;
  /** Garder l'insight sur la fiche exportée. */
  keep: boolean;
}

/** Invitation chiffrée envoyée à l'entourage. Les secrets ne quittent jamais ce navigateur
 *  (la clé voyage seulement dans le fragment du lien, le readToken seulement dans l'en-tête Authorization). */
export interface Invite {
  id: string;
  key: string;
  readToken: string;
  createdAt: number;
  expiresAt: number;
  /** Le serveur a répondu 404 : expirée ou supprimée. */
  gone?: boolean;
}
/** Réponse d'un·e proche, déchiffrée localement. ref = iv du blob (dédoublonnage). */
export interface Proche { ref: string; from: string; answers: Record<string, string>; at: number }

export interface IkigaiState {
  v: 1;
  answers: Record<string, string>;
  entourage: Record<string, string>;
  tags: Record<TagGroupId, string[]>;
  keys: Record<DimId, string[]>;
  formula: Record<FormulaId, string>;
  checklist: Record<CheckId, boolean>;
  identity: { prenom: string; nom: string };
  ai: AiState;
  invite: Invite | null;
  proches: Proche[];
  /** Réponses retirées par l'utilisateur·rice (ref) : ne sont pas réimportées au prochain rafraîchissement. */
  removed: string[];
  step: string;
  updatedAt: string | null;
}

export function emptyState(): IkigaiState {
  return {
    v: 1,
    answers: {},
    entourage: {},
    tags: { passions: [], competences: [], causes: [] },
    keys: { love: [], good: [], need: [], paid: [] },
    formula: { cible: '', probleme: '', competences: '', impact: '' },
    checklist: { energie: false, utilite: false, revenu: false, durable: false },
    identity: { prenom: '', nom: '' },
    ai: { consent: false, result: null, keep: false },
    invite: null,
    proches: [],
    removed: [],
    step: 'accueil',
    updatedAt: null,
  };
}

function sanitizeAi(x: unknown): AiState {
  const base: AiState = { consent: false, result: null, keep: false };
  if (!isObj(x)) return base;
  let result: AiResult | null = null;
  if (isObj(x.result)) {
    const r = x.result;
    const p = strRecord(r.phrase);
    const recos = strArr(r.recommandations, 5);
    if (typeof r.resume === 'string' && recos.length) {
      result = {
        phrase: { cible: p.cible ?? '', probleme: p.probleme ?? '', competences: p.competences ?? '', impact: p.impact ?? '' },
        resume: r.resume.slice(0, 600),
        recommandations: recos,
        generatedAt: typeof r.generatedAt === 'string' ? r.generatedAt : '',
      };
    }
  }
  return { consent: x.consent === true, result, keep: x.keep === true && !!result };
}

const B64 = /^[A-Za-z0-9_-]+$/;
function sanitizeInvite(x: unknown): Invite | null {
  if (!isObj(x)) return null;
  const ok = (v: unknown, n: number) => typeof v === 'string' && v.length === n && B64.test(v);
  if (!ok(x.id, 22) || !ok(x.key, 43) || !ok(x.readToken, 43)) return null;
  return {
    id: x.id as string, key: x.key as string, readToken: x.readToken as string,
    createdAt: Number(x.createdAt) || 0, expiresAt: Number(x.expiresAt) || 0, gone: x.gone === true,
  };
}
function sanitizeProches(x: unknown): Proche[] {
  if (!Array.isArray(x)) return [];
  return x.filter(isObj).filter((p) => typeof p.ref === 'string').slice(0, 50).map((p) => ({
    ref: String(p.ref).slice(0, 32),
    from: typeof p.from === 'string' ? p.from.slice(0, 60) : '',
    answers: strRecord(p.answers),
    at: Number(p.at) || 0,
  }));
}

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null; // stockage bloqué (navigation privée stricte…)
  }
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const strRecord = (x: unknown): Record<string, string> =>
  isObj(x) ? Object.fromEntries(Object.entries(x).filter(([, v]) => typeof v === 'string')) as Record<string, string> : {};
const strArr = (x: unknown, max = 20): string[] =>
  Array.isArray(x) ? x.filter((v): v is string => typeof v === 'string').slice(0, max) : [];

/** Fusionne des données inconnues (issues du stockage) dans un état valide. */
export function sanitize(raw: unknown): IkigaiState {
  const base = emptyState();
  if (!isObj(raw) || raw.v !== 1) return base;
  const tags = isObj(raw.tags) ? raw.tags : {};
  const keys = isObj(raw.keys) ? raw.keys : {};
  const formula = strRecord(raw.formula);
  const checklist = isObj(raw.checklist) ? raw.checklist : {};
  const identity = strRecord(raw.identity);
  return {
    v: 1,
    answers: strRecord(raw.answers),
    entourage: strRecord(raw.entourage),
    tags: { passions: strArr(tags.passions, 5), competences: strArr(tags.competences, 5), causes: strArr(tags.causes, 5) },
    keys: { love: strArr(keys.love, 3), good: strArr(keys.good, 3), need: strArr(keys.need, 3), paid: strArr(keys.paid, 3) },
    formula: { ...base.formula, ...pick(formula, Object.keys(base.formula)) } as IkigaiState['formula'],
    checklist: Object.fromEntries(Object.keys(base.checklist).map((k) => [k, checklist[k] === true])) as IkigaiState['checklist'],
    identity: { prenom: identity.prenom ?? '', nom: identity.nom ?? '' },
    ai: sanitizeAi(raw.ai),
    invite: sanitizeInvite(raw.invite),
    proches: sanitizeProches(raw.proches),
    removed: strArr(raw.removed, 50).map((r) => r.slice(0, 32)),
    step: typeof raw.step === 'string' ? raw.step : 'accueil',
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
  };
}

function pick(o: Record<string, string>, ks: string[]) {
  return Object.fromEntries(ks.filter((k) => k in o).map((k) => [k, o[k]]));
}

export function loadState(): IkigaiState {
  const s = storage();
  if (!s) return emptyState();
  try {
    const raw = s.getItem(STORAGE_KEY);
    return raw ? sanitize(JSON.parse(raw)) : emptyState();
  } catch {
    return emptyState();
  }
}

export function saveState(state: IkigaiState): boolean {
  const s = storage();
  if (!s) return false;
  try {
    s.setItem(STORAGE_KEY, JSON.stringify({ ...state, updatedAt: new Date().toISOString() }));
    return true;
  } catch {
    return false;
  }
}

/** Efface toutes les données de l'application dans ce navigateur. */
export function clearState(): void {
  const s = storage();
  if (!s) return;
  for (let i = s.length - 1; i >= 0; i--) {
    const k = s.key(i);
    if (k && k.startsWith('ikigai.')) s.removeItem(k);
  }
}

export function hasProgress(state: IkigaiState): boolean {
  return (
    Object.values(state.answers).some((v) => v.trim()) ||
    Object.values(state.tags).some((a) => a.length > 0) ||
    !!state.identity.prenom.trim() ||
    !!state.invite ||
    state.proches.length > 0
  );
}

/** Découpe les réponses libres en éléments courts que l'on peut placer dans le diagramme. */
export function splitItems(text: string): string[] {
  return text
    .split(/[\n;,•·]+|\.\s+|\s[-–—]\s/)
    .map((t) => t.replace(/^[\s\-–—*.]+|[\s.]+$/g, '').trim())
    .filter((t) => t.length >= 2 && t.length <= 70);
}

const TAG_FOR_DIM: Partial<Record<DimId, TagGroupId>> = { love: 'passions', good: 'competences', need: 'causes' };

export function candidatesFor(state: IkigaiState, dim: DimId): string[] {
  const d = DIMENSIONS.find((x) => x.id === dim)!;
  const out: string[] = [];
  const tg = TAG_FOR_DIM[dim];
  if (tg) out.push(...state.tags[tg]);
  if (dim === 'paid') out.push(...state.tags.competences);
  for (const q of d.questions) out.push(...splitItems(state.answers[q.id] ?? ''));
  const seen = new Set<string>();
  return out.filter((t) => {
    const k = t.toLocaleLowerCase('fr');
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export type Region = DimId | 'passion' | 'mission' | 'vocation' | 'profession' | 'ikigai';

/**
 * Place chaque élément clé dans une zone du diagramme.
 * Un élément choisi dans une seule dimension reste dans son cercle ; choisi dans deux
 * dimensions voisines, il passe dans leur intersection ; sinon il rejoint le centre.
 */
export function placeKeys(keys: Record<DimId, string[]>): Record<Region, string[]> {
  const out: Record<Region, string[]> = { love: [], good: [], need: [], paid: [], passion: [], mission: [], vocation: [], profession: [], ikigai: [] };
  const map = new Map<string, { label: string; dims: Set<DimId> }>();
  (Object.keys(keys) as DimId[]).forEach((dim) =>
    keys[dim].forEach((label) => {
      const k = label.trim().toLocaleLowerCase('fr');
      if (!k) return;
      const e = map.get(k) ?? { label: label.trim(), dims: new Set<DimId>() };
      e.dims.add(dim);
      map.set(k, e);
    }),
  );
  const pair = (a: DimId, b: DimId, s: Set<DimId>) => s.size === 2 && s.has(a) && s.has(b);
  for (const { label, dims } of map.values()) {
    if (dims.size === 1) out[[...dims][0]].push(label);
    else if (pair('love', 'good', dims)) out.passion.push(label);
    else if (pair('love', 'need', dims)) out.mission.push(label);
    else if (pair('need', 'paid', dims)) out.vocation.push(label);
    else if (pair('good', 'paid', dims)) out.profession.push(label);
    else out.ikigai.push(label);
  }
  return out;
}

export function formulaSentence(f: IkigaiState['formula']): string {
  const v = (s: string, ph: string) => (s.trim() ? s.trim() : ph);
  return `J’aide ${v(f.cible, '[cible]')} à résoudre ${v(f.probleme, '[problème]')} grâce à ${v(f.competences, '[mes compétences]')} afin de créer ${v(f.impact, '[impact]')}.`;
}

export function fullName(state: IkigaiState): string {
  return [state.identity.prenom, state.identity.nom].map((s) => s.trim()).filter(Boolean).join(' ');
}
