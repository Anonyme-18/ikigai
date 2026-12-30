// Client de /api/invites. Le serveur ne reçoit jamais : la clé (fragment du lien), le readToken
// en clair (seul son hash SHA-256 est envoyé à la création), ni aucun texte en clair.
import { newInviteSecrets, openAnswer, sealAnswer, sha256Hex, type FriendAnswer } from './invite-crypto';
import type { Invite, Proche } from './store';
import { shareLink, type ShareResult } from './share';

export const API = '/api/invites';

export class InviteError extends Error {
  constructor(public code: string, message: string, public status = 0) { super(message); }
}

const OFFLINE = 'Pas de connexion internet. Réessaie quand tu seras en ligne.';
const DEFAULT = 'Le service d’invitations ne répond pas. Réessaie dans un instant.';

async function call(path: string, init: RequestInit = {}, timeoutMs = 12_000) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new InviteError('offline', OFFLINE);
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  let r: Response;
  try {
    r = await fetch(path, { ...init, signal: ctrl.signal, cache: 'no-store', credentials: 'same-origin', referrerPolicy: 'no-referrer' });
    // same-origin (et non omit) : sur une preview protégée par Vercel Authentication, le cookie
    // de session Vercel doit accompagner les appels /api, sinon ils sont bloqués. Le site ne pose aucun cookie.
  } catch (e) {
    throw new InviteError((e as Error)?.name === 'AbortError' ? 'timeout' : 'offline', (e as Error)?.name === 'AbortError' ? DEFAULT : OFFLINE);
  } finally {
    clearTimeout(t);
  }
  if (r.status === 204) return null;
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new InviteError(j?.error ?? 'default', typeof j?.message === 'string' ? j.message : DEFAULT, r.status);
  return j;
}

/** Disponibilité du service ; une seconde tentative couvre le démarrage à froid de la fonction. */
export async function invitesAvailable(): Promise<boolean> {
  for (let i = 0; i < 2; i++) {
    try { return (await call(API, { headers: { accept: 'application/json' } }, 8000))?.available === true; } catch { /* réessai */ }
  }
  return false;
}

export const inviteLink = (inv: Pick<Invite, 'id' | 'key'>, origin = location.origin) => `${origin}/ami/#${inv.id}.${inv.key}`;

export async function createInvite(): Promise<Invite> {
  const sec = newInviteSecrets();
  const j = await call(API, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ id: sec.id, readHash: await sha256Hex(sec.readToken) }),
  });
  return { ...sec, createdAt: Date.now(), expiresAt: Number(j?.expiresAt) || Date.now() + 30 * 864e5 };
}

/** Récupère les blobs, les déchiffre localement et renvoie la liste fusionnée (sans doublon). */
export async function fetchReplies(inv: Invite, known: Proche[], skip: string[] = []): Promise<{ proches: Proche[]; added: number; expiresAt: number }> {
  const j = await call(`${API}/${inv.id}`, { headers: { authorization: `Bearer ${inv.readToken}`, accept: 'application/json' } });
  const seen = new Set([...known.map((p) => p.ref), ...skip]);
  const out = [...known];
  let added = 0;
  for (const r of Array.isArray(j?.responses) ? j.responses : []) {
    if (!r || typeof r.iv !== 'string' || seen.has(r.iv)) continue;
    try {
      const a = await openAnswer({ iv: r.iv, ct: r.ct }, inv.id, inv.key);
      if (!Object.values(a.answers).some((v) => v.trim()) && !a.from.trim()) continue;
      out.push({ ref: r.iv, from: a.from.trim(), answers: a.answers, at: Number(r.at) || Date.now() });
      seen.add(r.iv);
      added++;
    } catch { /* blob illisible (mauvaise clé, altéré) : ignoré */ }
  }
  return { proches: out, added, expiresAt: Number(j?.expiresAt) || inv.expiresAt };
}

export async function deleteInvite(inv: Pick<Invite, 'id' | 'readToken'>): Promise<void> {
  await call(`${API}/${inv.id}`, { method: 'DELETE', headers: { authorization: `Bearer ${inv.readToken}` } });
}

/** Côté ami·e : le lien est-il encore ouvert ? */
export async function checkInvite(id: string): Promise<{ open: boolean; expiresAt: number }> {
  const j = await call(`${API}/${id}`, { headers: { accept: 'application/json' } });
  return { open: j?.open === true, expiresAt: Number(j?.expiresAt) || 0 };
}

/** Côté ami·e : chiffre dans le navigateur puis dépose le blob. */
export async function submitAnswer(id: string, key: string, payload: FriendAnswer): Promise<void> {
  const sealed = await sealAnswer(payload, id, key);
  await call(`${API}/${id}`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(sealed) });
}

export function shareInvite(url: string): Promise<ShareResult> {
  return shareLink({ title: 'Tu peux m’aider à trouver mon ikigai ?', text: 'Je fais le point sur ce qui me fait vibrer. Tu peux répondre à quelques questions sur moi ? Tu peux rester anonyme, et c’est chiffré.', url });
}
