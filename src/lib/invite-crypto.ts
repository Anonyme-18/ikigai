// Chiffrement de bout en bout des réponses de l'entourage (WebCrypto, AES-GCM 256).
// La clé ne quitte jamais les navigateurs : elle voyage dans le fragment du lien (#id.clé),
// que le navigateur n'envoie jamais au serveur. Le serveur ne reçoit que { iv, ct }.
// L'inviteId sert de données authentifiées (AAD) : un blob ne peut pas être rejoué sur une autre invitation.

const enc = new TextEncoder();
const dec = new TextDecoder();

export const MAX_PLAINTEXT = 6000; // caractères JSON avant chiffrement
export const ID_RE = /^[A-Za-z0-9_-]{22}$/; // 16 octets en base64url
export const KEY_RE = /^[A-Za-z0-9_-]{43}$/; // 32 octets en base64url
export const IV_RE = /^[A-Za-z0-9_-]{16}$/; // 12 octets
export const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export function b64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function fromB64url(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}
export const randomB64 = (n: number) => b64url(crypto.getRandomValues(new Uint8Array(n)));

export async function sha256Hex(s: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)));
  return [...h].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export interface InviteSecrets { id: string; key: string; readToken: string }

export function newInviteSecrets(): InviteSecrets {
  return { id: randomB64(16), key: randomB64(32), readToken: randomB64(32) };
}

/** Lit « #id.clé » ; renvoie null si le fragment est absent ou mal formé. */
export function parseFragment(hash: string): { id: string; key: string } | null {
  const m = /^#?([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/.exec(hash.trim());
  return m ? { id: m[1], key: m[2] } : null;
}

async function importKey(key: string) {
  if (!KEY_RE.test(key)) throw new Error('clé invalide');
  return crypto.subtle.importKey('raw', fromB64url(key) as BufferSource, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export interface FriendAnswer { v: 1; from: string; answers: Record<string, string> }
export interface Sealed { iv: string; ct: string }

export async function sealAnswer(payload: FriendAnswer, inviteId: string, key: string): Promise<Sealed> {
  const json = JSON.stringify(payload);
  if (json.length > MAX_PLAINTEXT) throw new Error('trop long');
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const k = await importKey(key);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource, additionalData: enc.encode(inviteId) as BufferSource }, k, enc.encode(json) as BufferSource));
  return { iv: b64url(iv), ct: b64url(ct) };
}

export async function openAnswer(sealed: Sealed, inviteId: string, key: string): Promise<FriendAnswer> {
  if (!IV_RE.test(sealed.iv)) throw new Error('iv invalide');
  const k = await importKey(key);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64url(sealed.iv) as BufferSource, additionalData: enc.encode(inviteId) as BufferSource }, k, fromB64url(sealed.ct) as BufferSource);
  const j = JSON.parse(dec.decode(pt));
  const answers: Record<string, string> = {};
  if (j && typeof j.answers === 'object') for (const [q, a] of Object.entries(j.answers)) if (typeof a === 'string' && /^ent-\d$/.test(q)) answers[q] = a.slice(0, 1200);
  return { v: 1, from: typeof j?.from === 'string' ? j.from.slice(0, 60) : '', answers };
}
