import { useEffect, useRef, useState } from 'react';
import { ENTOURAGE } from '../lib/content';
import { inviteLink, shareInvite } from '../lib/invites';
import { shareLink } from '../lib/share';
import type { IkigaiState, Proche } from '../lib/store';
import { Dialog } from './ui';

export type InviteStatus = 'idle' | 'creating' | 'refreshing' | 'deleting';
/** Issue d'une vérification : ok (à jour), failed (hors ligne / erreur), gone (lien expiré), none (pas de lien actif). */
export type RefreshResult = 'ok' | 'failed' | 'gone' | 'none';
export interface InviteCtl {
  available: boolean;
  status: InviteStatus;
  msg: string;
  error: string;
  create: () => void;
  refresh: (quiet?: boolean) => Promise<RefreshResult>;
  remove: (withReplies: boolean) => Promise<boolean>;
  forget: (ref: string) => void;
}

const fmtDate = (t: number) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
export const Lock = () => (
  <svg className="icon" viewBox="0 0 20 20" aria-hidden="true"><rect x="4.5" y="9" width="11" height="8" rx="2" /><path d="M7 9V6.5a3 3 0 016 0V9" /></svg>
);

/** Étape « Demande à ton entourage » : création et suivi du lien chiffré. */
export function InvitePanel({ state, inv }: { state: IkigaiState; inv: InviteCtl }) {
  const [shareMsg, setShareMsg] = useState('');
  const [confirm, setConfirm] = useState(false);
  const invite = state.invite;
  const active = invite && !invite.gone && invite.expiresAt > Date.now();
  const synced = useRef(false);
  useEffect(() => {
    if (active && !synced.current) { synced.current = true; inv.refresh(true); }
  }, [active, inv]);

  if (!inv.available) return null;
  const url = active ? inviteLink(invite) : '';
  const send = async () => {
    const r = await shareInvite(url);
    setShareMsg(r === 'copied' ? 'Lien copié : envoie-le à tes proches par message.' : r === 'manual' ? 'Sélectionne le lien ci-dessus pour le copier.' : r === 'shared' ? 'Lien partagé.' : '');
  };
  const copy = async () => {
    const r = await shareLink({ url }, { native: false });
    setShareMsg(r === 'copied' ? 'Lien copié.' : 'Sélectionne le lien ci-dessus pour le copier.');
    if (r === 'manual') document.getElementById('invite-url')?.focus();
  };
  const n = state.proches.length;

  return (
    <div className="card invite" data-testid="invite-panel">
      <p className="label invite__label"><Lock /> Lien chiffré pour tes proches</p>
      {!active ? (
        <>
          <h2 className="h3">Laisse-les répondre directement</h2>
          <p>Crée un lien et envoie-le à qui tu veux. Tes proches répondent sans compte, et leurs réponses arrivent dans ta synthèse.</p>
          {invite?.gone && <p className="small invite__warn" role="status">Ton ancien lien a expiré ou a été supprimé. Tu peux en créer un nouveau.</p>}
          <button type="button" className="btn btn--primary" onClick={inv.create} disabled={inv.status === 'creating'} data-testid="invite-create">
            {inv.status === 'creating' ? 'Création du lien…' : 'Créer mon lien d’invitation'}
          </button>
        </>
      ) : (
        <>
          <label className="field__label" htmlFor="invite-url">Ton lien personnel</label>
          <input id="invite-url" className="input input--mono" value={url} readOnly onFocus={(e) => e.currentTarget.select()} data-testid="invite-url" />
          <div className="row row--wrap">
            <button type="button" className="btn btn--primary" onClick={send} data-testid="invite-share">Envoyer le lien</button>
            <button type="button" className="btn btn--ghost" onClick={copy}>Copier</button>
          </div>
          <span className="small muted" role="status" aria-live="polite">{shareMsg}</span>
          <div className="invite__status">
            <p className="small"><strong data-testid="invite-count">{n === 0 ? 'Aucune réponse pour l’instant' : `${n} réponse${n > 1 ? 's' : ''} reçue${n > 1 ? 's' : ''}`}</strong> · lien valable jusqu’au {fmtDate(invite.expiresAt)}</p>
            <div className="row row--wrap">
              <button type="button" className="btn btn--ghost btn--s" onClick={() => inv.refresh()} disabled={inv.status === 'refreshing'} data-testid="invite-refresh">
                {inv.status === 'refreshing' ? 'Vérification…' : 'Voir les nouvelles réponses'}
              </button>
              <button type="button" className="link link--danger" onClick={() => setConfirm(true)} data-testid="invite-delete">Supprimer l’invitation</button>
            </div>
          </div>
        </>
      )}
      {inv.msg && <p className="small" role="status">{inv.msg}</p>}
      {inv.error && <p className="ai__error" role="alert">{inv.error}</p>}
      <p className="small muted invite__privacy">
        Chiffrement de bout en bout : la clé est dans le lien lui-même et n’est jamais envoyée à notre serveur. Il ne garde qu’un contenu illisible, effacé au bout de 30 jours. Seul ce navigateur peut lire les réponses.
      </p>

      <Dialog open={confirm} onClose={() => setConfirm(false)} title="Supprimer l’invitation ?">
        <p>Le lien ne fonctionnera plus et tout ce qui est stocké sur le serveur pour cette invitation sera effacé.</p>
        {n > 0 && <p className="small muted">Les {n} réponse{n > 1 ? 's' : ''} déjà reçue{n > 1 ? 's' : ''} sont sur cet appareil : tu peux les garder ou les retirer aussi.</p>}
        <div className="row row--wrap">
          <button type="button" className="btn btn--ghost" onClick={() => setConfirm(false)} autoFocus>Annuler</button>
          {n > 0 && <button type="button" className="btn btn--ghost" onClick={async () => { if (await inv.remove(false)) setConfirm(false); }}>Supprimer le lien, garder les réponses</button>}
          <button type="button" className="btn btn--danger" onClick={async () => { if (await inv.remove(true)) setConfirm(false); }} data-testid="invite-delete-confirm">
            {n > 0 ? 'Tout supprimer' : 'Supprimer le lien'}
          </button>
        </div>
      </Dialog>
    </div>
  );
}

function who(p: Proche) {
  return p.from || 'Une personne proche';
}

/** Synthèse : « Ce que disent mes proches » (réponses déchiffrées + notes personnelles). */
export function ProchesSection({ state, inv }: { state: IkigaiState; inv: InviteCtl }) {
  const synced = useRef(false);
  const active = state.invite && !state.invite.gone;
  useEffect(() => {
    if (active && inv.available && !synced.current) { synced.current = true; inv.refresh(true); }
  }, [active, inv]);
  const notes = ENTOURAGE.filter((q) => (state.entourage[q.id] ?? '').trim());
  if (!state.proches.length && !notes.length) return null;
  return (
    <section className="card proches" aria-labelledby="proches-t" data-testid="proches">
      <h2 className="h3" id="proches-t">Ce que disent mes proches</h2>
      {state.proches.map((p) => (
        <article key={p.ref} className="proche">
          <header className="proche__head">
            <span className="proche__who">{who(p)}</span>
            <button type="button" className="link link--danger small" onClick={() => inv.forget(p.ref)} aria-label={`Retirer la réponse de ${who(p)}`}>Retirer</button>
          </header>
          <dl>
            {ENTOURAGE.filter((q) => (p.answers[q.id] ?? '').trim()).map((q) => (
              <div key={q.id}><dt>{q.text}</dt><dd>{p.answers[q.id]}</dd></div>
            ))}
          </dl>
        </article>
      ))}
      {notes.length > 0 && (
        <article className="proche">
          <header className="proche__head"><span className="proche__who">Mes notes</span></header>
          <dl>{notes.map((q) => (<div key={q.id}><dt>{q.text}</dt><dd>{state.entourage[q.id]}</dd></div>))}</dl>
        </article>
      )}
      {inv.available && active && (
        <button type="button" className="btn btn--ghost btn--s" onClick={() => inv.refresh()} disabled={inv.status === 'refreshing'}>
          {inv.status === 'refreshing' ? 'Vérification…' : 'Voir les nouvelles réponses'}
        </button>
      )}
      {inv.msg && <p className="small" role="status">{inv.msg}</p>}
    </section>
  );
}
