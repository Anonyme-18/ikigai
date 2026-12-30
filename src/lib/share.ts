// Partage robuste d'un lien, dans cet ordre :
// 1. Web Share API (feuille de partage native, mobile surtout) ;
// 2. navigator.clipboard (contexte sécurisé, peut être refusé : permissions, focus, iframe) ;
// 3. document.execCommand('copy') sur un champ temporaire (anciens navigateurs, refus du presse-papiers) ;
// 4. sinon « manual » : l'interface affiche le lien sélectionnable.
export type ShareResult = 'shared' | 'copied' | 'cancelled' | 'manual';

export interface ShareData { url: string; title?: string; text?: string }

function execCopy(text: string): boolean {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none;';
  const active = document.activeElement as HTMLElement | null;
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  ta.setSelectionRange(0, text.length);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  active?.focus?.({ preventScroll: true });
  return ok;
}

export async function shareLink(data: ShareData, opts: { native?: boolean } = {}): Promise<ShareResult> {
  const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void>; canShare?: (d: ShareData) => boolean };
  if (opts.native !== false && typeof nav.share === 'function') {
    let can = true;
    try { can = !nav.canShare || nav.canShare(data); } catch { can = false; }
    if (can) {
      try { await nav.share(data); return 'shared'; } catch (e) {
        if ((e as Error)?.name === 'AbortError') return 'cancelled'; // la personne a fermé la feuille de partage
        // NotAllowedError, TypeError… : on passe au presse-papiers.
      }
    }
  }
  if (window.isSecureContext && navigator.clipboard?.writeText) {
    try { await navigator.clipboard.writeText(data.url); return 'copied'; } catch { /* refusé : repli */ }
  }
  if (execCopy(data.url)) return 'copied';
  return 'manual';
}
