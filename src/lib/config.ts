// Configuration publique (aucun secret ici).
/** URL publique du site, partagée par « Partager avec mes camarades ».
 *  Prévue : https://ikigai-me.vercel.app (alias pas encore assigné : il faut l'accord de Jean-Marc).
 *  Surcharge au build : VITE_PUBLIC_SITE_URL=… ; valeur vide → location.origin. */
export const PUBLIC_SITE_URL: string = (import.meta.env.VITE_PUBLIC_SITE_URL ?? 'https://ikigai-me.vercel.app').trim();

export function siteUrl(): string {
  const u = PUBLIC_SITE_URL.replace(/\/+$/, '');
  return `${/^https:\/\/[^/]+$/.test(u) ? u : location.origin}/`;
}
