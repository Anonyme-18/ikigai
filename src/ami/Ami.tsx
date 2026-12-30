// Page /ami/#<inviteId>.<clé> : un·e proche répond sans compte. Les réponses sont chiffrées
// ici (AES-GCM) avant l'envoi ; la clé, dans le fragment, ne quitte jamais ce navigateur.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ENTOURAGE } from '../lib/content';
import { parseFragment } from '../lib/invite-crypto';
import { checkInvite, InviteError, submitAnswer } from '../lib/invites';
import { Diagram } from '../components/Diagram';
import { Lock } from '../components/Invite';
import { Arrow, AutoTextarea } from '../components/ui';

type Phase = 'checking' | 'form' | 'sending' | 'done' | 'invalid' | 'gone' | 'full' | 'down';
const draftKey = (id: string) => `ikigai.ami.${id}`;

export function Ami() {
  const [link] = useState(() => parseFragment(location.hash));
  const [phase, setPhase] = useState<Phase>(link ? 'checking' : 'invalid');
  const [from, setFrom] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const h1 = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!link) return;
    try {
      const d = JSON.parse(sessionStorage.getItem(draftKey(link.id)) ?? 'null');
      if (d && typeof d === 'object') { if (typeof d.from === 'string') setFrom(d.from); if (d.answers && typeof d.answers === 'object') setAnswers(d.answers); }
    } catch { /* brouillon illisible : ignoré */ }
    checkInvite(link.id)
      .then((r) => setPhase(r.open ? 'form' : 'full'))
      .catch((e) => setPhase(e instanceof InviteError && e.status === 404 ? 'gone' : e instanceof InviteError && e.code === 'offline' ? 'down' : 'down'));
  }, [link]);

  useEffect(() => {
    if (!link || phase !== 'form') return;
    try { sessionStorage.setItem(draftKey(link.id), JSON.stringify({ from, answers })); } catch { /* stockage indisponible */ }
  }, [link, phase, from, answers]);

  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) { first.current = false; return; }
    if (phase === 'sending' || phase === 'form') return;
    window.scrollTo({ top: 0 });
    h1.current?.focus({ preventScroll: true });
  }, [phase]);

  const filled = Object.values(answers).some((v) => v.trim());
  const send = async () => {
    if (!link || !filled || phase === 'sending') return;
    setPhase('sending');
    setError('');
    try {
      const clean = Object.fromEntries(ENTOURAGE.map((q) => [q.id, (answers[q.id] ?? '').trim()]).filter(([, v]) => v));
      await submitAnswer(link.id, link.key, { v: 1, from: from.trim(), answers: clean });
      try { sessionStorage.removeItem(draftKey(link.id)); } catch { /* rien */ }
      setAnswers({}); setFrom('');
      setPhase('done');
    } catch (e) {
      if (e instanceof InviteError && e.status === 404) return setPhase('gone');
      if (e instanceof InviteError && e.code === 'full') return setPhase('full');
      setError(e instanceof InviteError ? e.message : 'L’envoi a échoué. Tes réponses sont toujours là : réessaie dans un instant.');
      setPhase('form');
    }
  };

  return (
    <div className="app app--ami">
      <a className="skip" href="#contenu">Aller au contenu</a>
      <header className="topbar">
        <span className="logo" aria-label="ikigai">ikigai</span>
        <span className="label topbar__meta"><Lock /> Réponse chiffrée</span>
      </header>
      <main id="contenu" className="stage" tabIndex={-1}>
        {phase === 'done' ? (
          <section className="screen ami ami--done" aria-labelledby="ami-t">
            <div className="ami__art" aria-hidden="true"><Diagram rates={{ love: 1, good: 1, need: 1, paid: 1 }} variant="hero" className="breath" /></div>
            <p className="label">C’est envoyé</p>
            <h1 className="display" id="ami-t" ref={h1} tabIndex={-1}>Merci, <em>vraiment.</em></h1>
            <p className="lead">Tes réponses sont bien arrivées, chiffrées. Elles apparaîtront dans sa synthèse dès qu’elle ou il rouvrira son parcours. Ton regard compte plus que tu ne le crois.</p>
            <p className="small muted">Rien n’a été gardé sur cet appareil.</p>
            <div className="card ami__cta">
              <h2 className="h2">Et toi, qu’est-ce qui te fait lever le matin ?</h2>
              <p className="muted">Le même parcours en 4 étapes, gratuit et sans compte. Tes réponses restent sur ton téléphone.</p>
              <a className="btn btn--primary" href="/" data-testid="ami-discover">Découvrir mon ikigai <Arrow /></a>
            </div>
          </section>
        ) : phase === 'invalid' || phase === 'gone' || phase === 'full' || phase === 'down' ? (
          <section className="screen ami" aria-labelledby="ami-t">
            <p className="label">Lien d’invitation</p>
            <h1 className="h1" id="ami-t" ref={h1} tabIndex={-1} data-testid="ami-state">
              {phase === 'invalid' ? 'Ce lien est incomplet.' : phase === 'gone' ? 'Ce lien a expiré.' : phase === 'full' ? 'Cette invitation est complète.' : 'Le service ne répond pas.'}
            </h1>
            <p className="lead">
              {phase === 'invalid' && 'Il manque une partie du lien (la longue suite de caractères après « # »). Demande à la personne de te le renvoyer en entier.'}
              {phase === 'gone' && 'Il a été supprimé ou il a dépassé ses 30 jours de validité. Demande un nouveau lien à la personne qui te l’a envoyé.'}
              {phase === 'full' && 'Elle a déjà reçu le nombre maximal de réponses. Tu peux lui dire ce que tu penses de vive voix : c’est aussi précieux.'}
              {phase === 'down' && 'Vérifie ta connexion internet, puis recharge la page.'}
            </p>
            {phase === 'down' && <button type="button" className="btn btn--primary" onClick={() => location.reload()}>Réessayer</button>}
            <a className="link" href="/">Découvrir le parcours ikigai</a>
          </section>
        ) : (
          <section className="screen ami" aria-labelledby="ami-t" aria-busy={phase === 'checking'}>
            <p className="label">Une personne proche te demande ton regard</p>
            <h1 className="display ami__title" id="ami-t" tabIndex={-1}>Comment la vois-tu, <em>vraiment ?</em></h1>
            <p className="lead">Elle cherche son ikigai : ce qui lui donne de l’énergie et où elle peut être utile. Les autres voient souvent en nous ce qu’on ne remarque plus. Tout est facultatif, quelques mots suffisent.</p>

            <aside className="card ami__privacy" aria-labelledby="ami-p">
              <p className="label" id="ami-p"><Lock /> Confidentiel, sans compte</p>
              <ul>
                <li>Tes réponses sont <strong>chiffrées sur ton appareil</strong> avant l’envoi. La clé est dans le lien et ne passe jamais par notre serveur.</li>
                <li><strong>Seule la personne qui t’a envoyé ce lien peut les lire.</strong> Nous, non.</li>
                <li>Le contenu chiffré est effacé au bout de 30 jours, ou dès qu’elle supprime son invitation.</li>
                <li>Aucun compte, aucun cookie, aucun suivi.</li>
              </ul>
            </aside>

            <form className="ami__form" onSubmit={(e) => { e.preventDefault(); send(); }} noValidate>
              <div className="field">
                <label htmlFor="ami-from" className="field__label">Ton prénom ou ton lien avec elle <span className="muted">(facultatif)</span></label>
                <input id="ami-from" className="input" value={from} maxLength={60} autoComplete="off" placeholder="ex. Awa, sa cousine" onChange={(e) => setFrom(e.target.value)} />
                <p className="small muted">Laisse vide pour répondre anonymement.</p>
              </div>
              <ol className="fieldlist">
                {ENTOURAGE.map((q) => (
                  <li key={q.id}>
                    <label htmlFor={`a-${q.id}`} className="fieldlist__q">{q.text}</label>
                    <AutoTextarea id={`a-${q.id}`} className="answer answer--sm" value={answers[q.id] ?? ''} maxLength={1000} placeholder="Ce que tu vois chez elle…"
                      onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))} />
                  </li>
                ))}
              </ol>
              {error && <p className="ai__error" role="alert">{error}</p>}
              <div className="navbar">
                <button type="submit" className="btn btn--primary btn--grow" disabled={!filled || phase !== 'form'} aria-describedby="ami-hint" data-testid="ami-send">
                  {phase === 'sending' ? 'Chiffrement et envoi…' : phase === 'checking' ? 'Vérification du lien…' : <>Envoyer mes réponses <Arrow /></>}
                </button>
              </div>
              <p className="small muted" id="ami-hint" role="status">{filled ? 'Tes réponses seront chiffrées avant de quitter ton téléphone.' : 'Écris au moins une réponse pour pouvoir envoyer.'}</p>
            </form>
          </section>
        )}
      </main>
    </div>
  );
}
