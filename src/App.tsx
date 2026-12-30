import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  CHECKLIST, DIMENSIONS, DIM_BY_ID, DIM_TOKEN, ENTOURAGE, FORMULA_FIELDS, MAX_KEYS, MAX_TAGS, STARTERS, TAG_GROUPS,
  type DimId, type FormulaId,
} from './lib/content';
import { STORAGE_KEY, candidatesFor, clearState, emptyState, fullName, hasProgress, loadState, placeKeys, saveState, type IkigaiState } from './lib/store';
import { STEPS, STEP_INDEX, isStep, type Step } from './lib/steps';
import { Diagram } from './components/Diagram';
import { Sentence } from './components/Sentence';
import { Sheet, prochesWithAnswers, sheetPages } from './components/Sheet';
import { Arrow, AutoTextarea, Dialog, TagInput } from './components/ui';
import { AiLoader, AiPanel, Sparkle, type AiCtl, type AiStatus } from './components/AiPanel';
import { aiAvailable, generateInsight, shareSite, AiError } from './lib/ai';
import { siteUrl } from './lib/config';
import type { AiResult } from './lib/store';
import { InvitePanel, ProchesSection, type InviteCtl, type InviteStatus, type RefreshResult } from './components/Invite';
import { createInvite, deleteInvite, fetchReplies, invitesAvailable, InviteError } from './lib/invites';

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const hashStep = () => decodeURIComponent(location.hash.replace(/^#\/?/, ''));

export function App() {
  const [state, setState] = useState<IkigaiState>(() => loadState());
  const [stepId, setStepId] = useState<string>(() => (isStep(hashStep()) ? hashStep() : 'accueil'));
  const [dir, setDir] = useState<'fwd' | 'back'>('fwd');
  const [saved, setSaved] = useState<'ok' | 'error' | 'idle'>('idle');
  const [menu, setMenu] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [announce, setAnnounce] = useState('');
  const step = STEPS[STEP_INDEX[stepId] ?? 0];
  const stateRef = useRef(state);
  stateRef.current = state;

  // Sauvegarde automatique (anti-rebond), et à la fermeture de l'onglet.
  const dirty = useRef(false);
  useEffect(() => {
    if (!dirty.current) return;
    const t = setTimeout(() => { setSaved(saveState(stateRef.current) ? 'ok' : 'error'); dirty.current = false; }, 300);
    return () => clearTimeout(t);
  }, [state]);
  useEffect(() => {
    const flush = () => { if (dirty.current) { saveState(stateRef.current); dirty.current = false; } };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', flush);
    return () => { window.removeEventListener('pagehide', flush); document.removeEventListener('visibilitychange', flush); };
  }, []);
  // Synchronisation entre onglets : un autre onglet a modifié ou effacé les données.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== null && e.key !== STORAGE_KEY) return;
      dirty.current = false;
      setState(loadState());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  const update = useCallback((fn: (s: IkigaiState) => IkigaiState) => {
    dirty.current = true;
    setState((s) => fn(s));
  }, []);

  // Hauteur réelle visible (clavier virtuel compris).
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const set = () => document.documentElement.style.setProperty('--vvh', `${vv.height}px`);
    set();
    vv.addEventListener('resize', set);
    return () => vv.removeEventListener('resize', set);
  }, []);

  const go = useCallback((id: string, direction: 'fwd' | 'back' = 'fwd', push = true) => {
    if (!isStep(id)) return;
    const apply = () => {
      setDir(direction);
      setStepId(id);
      // On mémorise l'étape pour « Reprendre », sauf l'accueil (évite de recréer des données après un effacement).
      if (id !== 'accueil') update((s) => (s.step === id ? s : { ...s, step: id }));
    };
    if (push) history.pushState(null, '', id === 'accueil' ? location.pathname : `#${id}`);
    document.documentElement.dataset.dir = direction;
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
    if (doc.startViewTransition && !reducedMotion()) doc.startViewTransition(() => flushSync(apply));
    else apply();
  }, [update]);

  useEffect(() => {
    const onPop = () => {
      const id = hashStep() || 'accueil';
      if (isStep(id)) go(id, (STEP_INDEX[id] ?? 0) < (STEP_INDEX[stepIdRef.current] ?? 0) ? 'back' : 'fwd', false);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [go]);
  const stepIdRef = useRef(stepId);
  stepIdRef.current = stepId;

  // Focus sur le titre de chaque nouvel écran (lecteurs d'écran, clavier).
  const mainRef = useRef<HTMLElement>(null);
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) { first.current = false; return; }
    window.scrollTo({ top: 0 });
    const h = mainRef.current?.querySelector<HTMLElement>('h1');
    h?.focus({ preventScroll: true });
    document.title = step.kind === 'accueil' ? 'Ikigai · Trouve ce qui te fait lever le matin' : `${step.title} · Ikigai`;
  }, [stepId, step]);

  const idx = STEP_INDEX[stepId] ?? 0;
  const next = () => go(STEPS[Math.min(idx + 1, STEPS.length - 1)].id, 'fwd');
  const prev = () => go(STEPS[Math.max(idx - 1, 0)].id, 'back');

  const rates = useMemo(() => {
    const r = {} as Record<DimId, number>;
    for (const d of DIMENSIONS) r[d.id] = d.questions.filter((q) => (state.answers[q.id] ?? '').trim()).length / d.questions.length;
    return r;
  }, [state.answers]);

  const doClear = async () => {
    // L'invitation et ses réponses chiffrées sont aussi effacées du serveur (au mieux : sinon elles expirent seules).
    const inv0 = stateRef.current.invite;
    let serverNote = '';
    if (inv0 && !inv0.gone) {
      try { await deleteInvite(inv0); } catch (e) {
        if (!(e instanceof InviteError && e.status === 404)) serverNote = ` L’invitation n’a pas pu être supprimée du serveur ; son contenu chiffré expirera seul le ${new Date(inv0.expiresAt).toLocaleDateString('fr-FR')}.`;
      }
    }
    clearState();
    dirty.current = false;
    setState(emptyState());
    setConfirmClear(false);
    setMenu(false);
    setSaved('idle');
    setAnnounce(`Tes données ont été effacées de cet appareil.${serverNote}`);
    if (serverNote) setInvMsg(serverNote.trim());
    go('accueil', 'back');
  };

  // IA (facultative) : disponible seulement si /api/insight répond et qu'une clé existe côté serveur.
  const [aiOk, setAiOk] = useState(false);
  const [aiStatus, setAiStatus] = useState<AiStatus>('idle');
  const [aiError, setAiError] = useState('');
  const [consentFor, setConsentFor] = useState<null | { apply: boolean }>(null);
  useEffect(() => { aiAvailable().then(setAiOk); }, []);
  const applyPhrase = (r: AiResult) => update((s) => ({ ...s, formula: { ...r.phrase } }));
  const runAi = async (apply: boolean) => {
    setAiStatus('loading');
    setAiError('');
    try {
      const r = await generateInsight(stateRef.current);
      const formulaEmpty = Object.values(stateRef.current.formula).every((v) => !v.trim());
      update((s) => ({ ...s, ai: { ...s.ai, result: r }, formula: apply || formulaEmpty ? { ...r.phrase } : s.formula }));
      setAiStatus('idle');
      setAnnounce('La suggestion de l’IA est prête.');
    } catch (e) {
      setAiStatus('error');
      setAiError(e instanceof AiError ? e.message : 'L’IA n’a pas pu répondre. Réessaie plus tard.');
    }
  };
  const ai: AiCtl = {
    available: aiOk,
    status: aiStatus,
    error: aiError,
    run: (apply) => {
      if (aiStatus === 'loading') return;
      if (!stateRef.current.ai.consent) setConsentFor({ apply });
      else runAi(apply);
    },
  };
  const acceptConsent = () => {
    const apply = consentFor?.apply ?? false;
    update((s) => ({ ...s, ai: { ...s.ai, consent: true } }));
    stateRef.current = { ...stateRef.current, ai: { ...stateRef.current.ai, consent: true } };
    setConsentFor(null);
    runAi(apply);
  };
  const aiActions = {
    onUse: applyPhrase,
    onKeep: (keep: boolean) => update((s) => ({ ...s, ai: { ...s.ai, keep } })),
    onRemove: () => update((s) => ({ ...s, ai: { ...s.ai, result: null, keep: false } })),
  };

  // Invitations chiffrées (facultatives) : disponibles seulement si le stockage serveur est configuré.
  const [invOk, setInvOk] = useState(false);
  const [invStatus, setInvStatus] = useState<InviteStatus>('idle');
  const [invMsg, setInvMsg] = useState('');
  const [invErr, setInvErr] = useState('');
  const invFlight = useRef<Promise<RefreshResult> | null>(null);
  const invStatusRef = useRef<InviteStatus>('idle');
  invStatusRef.current = invStatus;
  useEffect(() => { invitesAvailable().then(setInvOk); }, []);
  const errMsg = (e: unknown) => (e instanceof InviteError ? e.message : 'Le service d’invitations ne répond pas. Réessaie dans un instant.');
  const inv: InviteCtl = {
    available: invOk,
    status: invStatus,
    msg: invMsg,
    error: invErr,
    create: async () => {
      if (invStatus !== 'idle') return;
      setInvStatus('creating'); setInvErr(''); setInvMsg('');
      try {
        const old = stateRef.current.invite;
        if (old && !old.gone) await deleteInvite(old).catch(() => undefined);
        const created = await createInvite();
        update((s) => ({ ...s, invite: created }));
        setAnnounce('Ton lien d’invitation est prêt.');
      } catch (e) { setInvErr(errMsg(e)); } finally { setInvStatus('idle'); }
    },
    // Renvoie une promesse (attendue avant un export). Une seule vérification à la fois :
    // un appel pendant une vérification en cours reçoit la même promesse.
    refresh: (quiet = false) => {
      const cur = stateRef.current.invite;
      if (!cur || cur.gone) return Promise.resolve<RefreshResult>('none');
      if (invFlight.current) return invFlight.current;
      if (invStatusRef.current !== 'idle') return Promise.resolve<RefreshResult>('none');
      setInvStatus('refreshing'); setInvErr(''); if (!quiet) setInvMsg('');
      const p = (async (): Promise<RefreshResult> => {
        try {
          const r = await fetchReplies(cur, stateRef.current.proches, stateRef.current.removed);
          // flushSync : l'état (et donc la fiche) est rendu avant que l'appelant reprenne la main.
          if (r.added || r.expiresAt !== cur.expiresAt) flushSync(() => update((s) => ({ ...s, proches: r.proches, invite: s.invite && { ...s.invite, expiresAt: r.expiresAt } })));
          if (!quiet || r.added) setInvMsg(r.added ? `${r.added} nouvelle${r.added > 1 ? 's' : ''} réponse${r.added > 1 ? 's' : ''} ajoutée${r.added > 1 ? 's' : ''} à ta synthèse.` : 'Pas de nouvelle réponse pour l’instant.');
          return 'ok';
        } catch (e) {
          if (e instanceof InviteError && e.status === 404) { flushSync(() => update((s) => ({ ...s, invite: s.invite && { ...s.invite, gone: true } }))); setInvMsg('Ce lien a expiré ou a été supprimé.'); return 'gone'; }
          if (!quiet) setInvErr(errMsg(e));
          return 'failed';
        } finally { invFlight.current = null; setInvStatus('idle'); }
      })();
      invFlight.current = p;
      return p;
    },
    remove: async (withReplies) => {
      const cur = stateRef.current.invite;
      if (!cur) return true;
      setInvStatus('deleting'); setInvErr('');
      try {
        if (!cur.gone) await deleteInvite(cur);
        update((s) => ({ ...s, invite: null, proches: withReplies ? [] : s.proches, removed: [] }));
        setInvMsg(withReplies ? 'Invitation et réponses supprimées.' : 'Invitation supprimée. Les réponses reçues restent sur cet appareil.');
        return true;
      } catch (e) {
        if (e instanceof InviteError && e.status === 404) { update((s) => ({ ...s, invite: null, proches: withReplies ? [] : s.proches, removed: [] })); return true; }
        setInvErr(errMsg(e));
        return false;
      } finally { setInvStatus('idle'); }
    },
    forget: (ref) => update((s) => ({ ...s, proches: s.proches.filter((p) => p.ref !== ref), removed: [...s.removed.filter((r) => r !== ref), ref].slice(-50) })),
  };
  // Retour sur l'onglet (ex. après avoir envoyé le lien) : on revérifie les réponses en silence.
  const invRef = useRef(inv);
  invRef.current = inv;
  const watchInv = invOk && (stepId === 'fiche' || stepId === 'synthese' || stepId === 'entourage');
  useEffect(() => {
    if (!watchInv) return;
    const onVis = () => { if (document.visibilityState === 'visible') invRef.current.refresh(true); };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [watchInv]);

  const isFlow = step.kind !== 'accueil';
  return (
    <div className={`app app--${step.kind}`} data-step={stepId}>
      <a className="skip" href="#contenu">Aller au contenu</a>
      {isFlow ? (
        <FlowHeader step={step} rates={rates} onBack={prev} onMenu={() => setMenu(true)} />
      ) : (
        <header className="topbar">
          <span className="logo" aria-label="ikigai">ikigai</span>
          <span className="label topbar__meta">≈ 20 min · sans compte</span>
        </header>
      )}

      <main id="contenu" ref={mainRef} className="stage" key={stepId} data-dir={dir} tabIndex={-1}>
        <Screen step={step} state={state} update={update} rates={rates} go={go} next={next} hasData={hasProgress(state)} onClear={() => setConfirmClear(true)} saved={saved} ai={ai} aiActions={aiActions} inv={inv} />
      </main>

      <div className="sr-only" role="status" aria-live="polite">{announce}</div>
      {saved === 'error' && <p className="toast" role="alert">Ton navigateur bloque le stockage : tes réponses ne seront pas conservées après fermeture.</p>}

      <Dialog open={menu} onClose={() => setMenu(false)} title="Sommaire">
        <nav aria-label="Sections du parcours">
          <ul className="toc">
            {[
              ['accueil', 'Accueil'],
              ...DIMENSIONS.map((d) => [d.id, `${d.n}. ${d.title}`]),
              ['entourage', 'Questions à ton entourage (optionnel)'],
              ['exploration', 'Passions, compétences, causes (optionnel)'],
              ['cles', 'Synthèse'],
              ['fiche', 'Ma fiche à télécharger'],
            ].map(([id, label]) => (
              <li key={id}>
                <button type="button" className="toc__item" aria-current={step.section === STEPS[STEP_INDEX[id]].section && id !== 'accueil' ? 'step' : undefined} onClick={() => { setMenu(false); go(id, STEP_INDEX[id] < idx ? 'back' : 'fwd'); }}>
                  {label}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <p className="small muted">Tes réponses sont enregistrées uniquement sur cet appareil, dans ce navigateur. Elles ne sont envoyées à l’IA (Google Gemini) que si tu le demandes, sans ton nom, et nous ne les stockons pas. Si tu invites tes proches, leurs réponses transitent chiffrées de bout en bout : notre serveur ne peut pas les lire et les efface au bout de 30 jours.</p>
        {state.ai.consent && (
          <button type="button" className="link" onClick={() => update((s) => ({ ...s, ai: { ...s.ai, consent: false } }))}>Retirer mon accord pour l’IA</button>
        )}
        <p className="small muted" data-testid="version">Version {__APP_VERSION__} · IA {aiOk ? 'disponible' : 'indisponible'} · invitations {invOk ? 'disponibles' : 'indisponibles'}</p>
        <div className="row">
          <button type="button" className="btn btn--danger" onClick={() => { setMenu(false); setConfirmClear(true); }}>Effacer mes données</button>
          <button type="button" className="btn btn--ghost" onClick={() => setMenu(false)}>Fermer</button>
        </div>
      </Dialog>

      <Dialog open={!!consentFor} onClose={() => setConsentFor(null)} title="Envoyer tes réponses à l’IA ?">
        <p>Pour rédiger ta phrase et te proposer des pistes, <strong>tes réponses sont envoyées à Google Gemini pour être analysées</strong>{state.proches.length > 0 ? ', ainsi que celles de tes proches (sans leurs prénoms)' : ''}. Ton prénom et ton nom ne sont pas envoyés.</p>
        <p><strong>Nous ne stockons pas tes réponses</strong> : ni sur notre serveur, ni dans nos journaux. Google les traite selon les conditions de l’API Gemini.</p>
        <p className="small muted">C’est facultatif : sans l’IA, tout le parcours et la fiche fonctionnent. Tu pourras retirer ton accord dans le sommaire.</p>
        <div className="row">
          <button type="button" className="btn btn--ghost" onClick={() => setConsentFor(null)} autoFocus data-testid="consent-no">Non merci</button>
          <button type="button" className="btn btn--primary" onClick={acceptConsent} data-testid="consent-yes">J’accepte, générer</button>
        </div>
      </Dialog>

      <Dialog open={confirmClear} onClose={() => setConfirmClear(false)} title="Effacer toutes tes réponses ?">
        <p>Tes réponses, tes étiquettes, ta phrase et ton nom seront supprimés de ce navigateur{state.invite && !state.invite.gone ? ', et ton invitation (avec les réponses chiffrées de tes proches) sera supprimée du serveur' : ''}. Cette action est définitive : pense à télécharger ta fiche avant.</p>
        <div className="row">
          <button type="button" className="btn btn--ghost" onClick={() => setConfirmClear(false)} autoFocus>Annuler</button>
          <button type="button" className="btn btn--danger" onClick={doClear} data-testid="confirm-clear">Oui, tout effacer</button>
        </div>
      </Dialog>
    </div>
  );
}

function FlowHeader({ step, rates, onBack, onMenu }: { step: Step; rates: Record<DimId, number>; onBack: () => void; onMenu: () => void }) {
  const dimIdx = step.dim ? DIM_BY_ID[step.dim].n - 1 : step.kind === 'entourage' || step.kind === 'exploration' ? 4 : 5;
  const label = step.dim ? `Étape ${dimIdx + 1} sur 4` : dimIdx === 4 ? 'Pour aller plus loin · optionnel' : 'Synthèse';
  const fill = (i: number) => {
    if (i < dimIdx) return 1;
    if (i > dimIdx) return 0;
    const d = DIMENSIONS[i];
    return step.kind === 'intro' ? 0.06 : ((step.qIndex ?? 0) + 1) / d.questions.length;
  };
  return (
    <header className="flowbar">
      <button type="button" className="btn btn--icon btn--ghost" onClick={onBack} aria-label="Retour à l’étape précédente"><Arrow dir="left" /></button>
      <div className="progress">
        <span className="label">{label}</span>
        <div className="progress__segs" role="progressbar" aria-label="Progression du parcours" aria-valuemin={0} aria-valuemax={4} aria-valuenow={Math.min(dimIdx, 4)} aria-valuetext={label}>
          {DIMENSIONS.map((d, i) => (
            <span key={d.id} className="progress__seg">
              <span style={{ transform: `scaleX(${fill(i)})`, background: `var(--ik-${DIM_TOKEN[d.id]})` }} />
            </span>
          ))}
        </div>
      </div>
      <button type="button" className="mini" onClick={onMenu} aria-label="Ouvrir le sommaire et les options de données" aria-haspopup="dialog">
        <Diagram rates={rates} variant="mini" />
      </button>
    </header>
  );
}

interface ScreenProps {
  step: Step; state: IkigaiState; update: (fn: (s: IkigaiState) => IkigaiState) => void; rates: Record<DimId, number>;
  go: (id: string, d?: 'fwd' | 'back') => void; next: () => void; hasData: boolean; onClear: () => void; saved: 'ok' | 'error' | 'idle';
  ai: AiCtl; aiActions: { onUse: (r: AiResult) => void; onKeep: (k: boolean) => void; onRemove: () => void };
  inv: InviteCtl;
}

function ShareButton({ className = 'btn btn--ghost' }: { className?: string }) {
  const [toast, setToast] = useState('');
  const [manual, setManual] = useState('');
  const timer = useRef<number>(0);
  const show = (m: string) => { setToast(m); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setToast(''), 3200); };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const click = async () => {
    const r = await shareSite();
    if (r === 'copied') { setManual(''); show('Lien copié'); }
    else if (r === 'shared') { setManual(''); show('Merci pour le partage !'); }
    else if (r === 'manual') setManual(siteUrl());
  };
  return (
    <>
      <button type="button" className={className} onClick={click} data-testid="share">
        <svg className="icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M7.5 10.8l5-2.9M7.5 9.2l5 2.9" /><circle cx="5" cy="10" r="2.4" /><circle cx="15" cy="5.6" r="2.4" /><circle cx="15" cy="14.4" r="2.4" /></svg>
        Partager avec mes camarades
      </button>
      {manual && (
        <div className="share-manual" data-testid="share-manual">
          <label className="small muted" htmlFor="share-url">Copie ce lien pour le partager :</label>
          <input id="share-url" className="input input--mono" value={manual} readOnly autoFocus onFocus={(e) => e.currentTarget.select()} />
        </div>
      )}
      <p className={`toast toast--ok ${toast ? 'is-on' : ''}`} role="status" aria-live="polite" data-testid="share-toast">{toast}</p>
    </>
  );
}

function Screen(p: ScreenProps) {
  switch (p.step.kind) {
    case 'accueil': return <Accueil {...p} />;
    case 'intro': return <Intro {...p} />;
    case 'question': return <Question {...p} />;
    case 'entourage': return <Entourage {...p} />;
    case 'exploration': return <Exploration {...p} />;
    case 'cles': return <Cles {...p} />;
    case 'formule': return <Formule {...p} />;
    case 'checklist': return <Checklist {...p} />;
    case 'synthese': return <Synthese {...p} />;
    case 'fiche': return <Fiche {...p} />;
  }
}

const SavedNote = ({ saved, prefix }: { saved: ScreenProps['saved']; prefix?: string }) => (
  <p className="small muted saved">{prefix}{saved === 'error' ? 'Stockage indisponible sur ce navigateur' : 'Enregistré sur cet appareil'}</p>
);

function Nav({ onNext, nextLabel = 'Suivant', skip, onSkip }: { onNext: () => void; nextLabel?: string; skip?: string; onSkip?: () => void }) {
  return (
    <div className="navbar">
      {skip && <button type="button" className="btn btn--ghost" onClick={onSkip ?? onNext}>{skip}</button>}
      <button type="button" className="btn btn--primary btn--grow" onClick={onNext} data-testid="next">{nextLabel} <Arrow /></button>
    </div>
  );
}

function Accueil({ go, state, hasData, onClear }: ScreenProps) {
  const resume = state.step && isStep(state.step) && state.step !== 'accueil' ? state.step : 'love';
  return (
    <section className="hero">
      <div className="hero__art" aria-hidden="true">
        <Diagram rates={{ love: 1, good: 1, need: 1, paid: 1 }} variant="hero" className="breath" />
      </div>
      <div className="hero__text">
        <p className="label">Un parcours en 4 étapes</p>
        <h1 className="display" tabIndex={-1}>Trouve ce qui te fait <em>lever le matin.</em></h1>
        <p className="lead">Quatre dimensions, des questions simples, une synthèse claire et une fiche à garder. Tes réponses restent sur ton téléphone.</p>
        <div className="stack">
          {hasData ? (
            <>
              <button type="button" className="btn btn--primary btn--block" onClick={() => go(resume)} data-testid="resume">Reprendre où j’en étais <Arrow /></button>
              <button type="button" className="btn btn--ghost btn--block" onClick={() => go('love')} data-testid="start">Revoir depuis le début</button>
            </>
          ) : (
            <button type="button" className="btn btn--primary btn--block" onClick={() => go('love')} data-testid="start">Commencer le parcours <Arrow /></button>
          )}
          <ShareButton className="btn btn--ghost btn--block" />
        </div>
        <p className="small muted privacy">
          <svg className="icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2.5l6 2.5v4.5c0 4-2.7 6.9-6 8-3.3-1.1-6-4-6-8V5l6-2.5z" /></svg>
          Sans compte ni suivi. Tes réponses restent dans ce navigateur ; elles ne partent vers l’IA que si tu le demandes.
          {hasData && <> <button type="button" className="link" onClick={onClear}>Effacer mes données</button></>}
        </p>
      </div>
    </section>
  );
}

function DimLabel({ dim }: { dim: DimId }) {
  return (
    <p className="label dimlabel" style={{ color: `var(--ik-${DIM_TOKEN[dim]}T)` }}>
      <span className="dot" style={{ background: `var(--ik-${DIM_TOKEN[dim]})` }} aria-hidden="true" /> {DIM_BY_ID[dim].title}
    </p>
  );
}

function Intro({ step, next, rates }: ScreenProps) {
  const d = DIM_BY_ID[step.dim!];
  return (
    <section className="screen screen--intro" style={{ ['--dim' as string]: `var(--ik-${DIM_TOKEN[d.id]})` }}>
      <div className="intro__art" aria-hidden="true">
        <Diagram rates={{ ...rates, [d.id]: Math.max(rates[d.id], 0.5) }} variant="hero" />
      </div>
      <p className="label">Dimension {d.n} sur 4 · {d.questions.length} questions</p>
      <h1 className="h1" tabIndex={-1}>{d.title}</h1>
      <p className="lead">{d.intro}</p>
      <Nav onNext={next} nextLabel="C’est parti" />
    </section>
  );
}

function Question({ step, state, update, next, saved }: ScreenProps) {
  const d = DIM_BY_ID[step.dim!];
  const q = d.questions[step.qIndex!];
  const value = state.answers[q.id] ?? '';
  const set = (v: string) => update((s) => ({ ...s, answers: { ...s.answers, [q.id]: v } }));
  const addStarter = (w: string) => set(value.trim() ? `${value.replace(/\s+$/, '')}, ${w.toLowerCase()}` : w);
  const id = `q-${q.id}`;
  return (
    <section className="screen" style={{ ['--dim' as string]: `var(--ik-${DIM_TOKEN[d.id]})` }}>
      <DimLabel dim={d.id} />
      <h1 className="h1" tabIndex={-1} id={`${id}-t`}>{q.text}</h1>
      <p className="muted hint" id={`${id}-h`}>{q.hint} <span className="small">Question {step.qIndex! + 1} sur {d.questions.length}.</span></p>
      <label className="sr-only" htmlFor={id}>Ta réponse</label>
      <AutoTextarea
        id={id}
        className="answer"
        value={value}
        aria-describedby={`${id}-h ${id}-s`}
        placeholder="Écris librement, quelques mots suffisent. Sépare les idées par des virgules."
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); next(); } }}
        maxLength={1200}
        rows={4}
      />
      <div className="chips" role="group" aria-label="Idées pour démarrer">
        {STARTERS[d.id].map((w) => (
          <button key={w} type="button" className="chip" onClick={() => addStarter(w)}>
            <span aria-hidden="true">+</span> {w}
          </button>
        ))}
      </div>
      <div id={`${id}-s`}><SavedNote saved={saved} /></div>
      <Nav onNext={next} skip="Passer" />
    </section>
  );
}

function Optional() {
  return <span className="badge">Optionnel</span>;
}

function Entourage({ state, update, next, go, saved, inv }: ScreenProps) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(ENTOURAGE.map((q, i) => `${i + 1}. ${q.text}`).join('\n'));
      setCopied(true);
    } catch { setCopied(false); }
  };
  return (
    <section className="screen">
      <p className="label">Pour aller plus loin <Optional /></p>
      <h1 className="h1" tabIndex={-1}>Demande à ton entourage</h1>
      <p className="lead">Famille, amis, collègues : les autres voient souvent en nous ce qu’on ne remarque plus. {inv.available ? 'Envoie-leur ton lien, ou pose-leur ces questions et note ce qu’ils te répondent.' : 'Pose-leur ces questions et note ce qu’ils te répondent.'}</p>
      <InvitePanel state={state} inv={inv} />
      {inv.available && <h2 className="h3">Ou note ce qu’on t’a dit de vive voix</h2>}
      <button type="button" className="btn btn--ghost" onClick={copy}>{copied ? 'Questions copiées' : 'Copier les questions'}</button>
      <span className="sr-only" role="status">{copied ? 'Les questions sont copiées dans le presse-papiers.' : ''}</span>
      <ol className="fieldlist">
        {ENTOURAGE.map((q) => (
          <li key={q.id}>
            <label htmlFor={q.id} className="fieldlist__q">{q.text}</label>
            <AutoTextarea id={q.id} className="answer answer--sm" value={state.entourage[q.id] ?? ''} placeholder="Ce qu’on m’a répondu…" maxLength={600}
              onChange={(e) => update((s) => ({ ...s, entourage: { ...s.entourage, [q.id]: e.target.value } }))} />
          </li>
        ))}
      </ol>
      <SavedNote saved={saved} />
      <Nav onNext={next} skip="Passer à la synthèse" onSkip={() => go('cles')} />
    </section>
  );
}

function Exploration({ state, update, next, go, saved }: ScreenProps) {
  return (
    <section className="screen">
      <p className="label">Pour aller plus loin <Optional /></p>
      <h1 className="h1" tabIndex={-1}>5 passions, 5 compétences, 5 causes</h1>
      <p className="lead">Résume-toi en étiquettes courtes. Elles te serviront à remplir ton diagramme.</p>
      {TAG_GROUPS.map((g) => (
        <TagInput key={g.id} label={g.label} values={state.tags[g.id]} max={MAX_TAGS} placeholder={g.placeholder} color={DIM_TOKEN[g.dim]}
          onChange={(v) => update((s) => ({ ...s, tags: { ...s.tags, [g.id]: v } }))} />
      ))}
      <SavedNote saved={saved} />
      <Nav onNext={next} skip="Passer" onSkip={() => go('cles')} />
    </section>
  );
}

function Cles({ state, update, next }: ScreenProps) {
  const [custom, setCustom] = useState<Record<DimId, string>>({ love: '', good: '', need: '', paid: '' });
  const toggle = (dim: DimId, t: string) =>
    update((s) => {
      const cur = s.keys[dim];
      const on = cur.includes(t);
      if (!on && cur.length >= MAX_KEYS) return s;
      return { ...s, keys: { ...s.keys, [dim]: on ? cur.filter((x) => x !== t) : [...cur, t] } };
    });
  const addCustom = (dim: DimId) => {
    const t = custom[dim].trim();
    if (!t) return;
    if (!state.keys[dim].includes(t)) toggle(dim, t);
    setCustom((c) => ({ ...c, [dim]: '' }));
  };
  return (
    <section className="screen screen--wide">
      <p className="label">Synthèse · 1 sur 3</p>
      <h1 className="h1" tabIndex={-1}>Choisis tes éléments clés</h1>
      <p className="lead">Jusqu’à {MAX_KEYS} par dimension, parmi tes réponses et tes étiquettes. Un élément choisi dans deux cercles voisins se place dans leur intersection.</p>
      <div className="keys">
        {DIMENSIONS.map((d) => {
          const cands = Array.from(new Set([...candidatesFor(state, d.id), ...state.keys[d.id]]));
          const chosen = state.keys[d.id];
          return (
            <fieldset key={d.id} className="keys__group" style={{ ['--dim' as string]: `var(--ik-${DIM_TOKEN[d.id]})`, ['--dimT' as string]: `var(--ik-${DIM_TOKEN[d.id]}T)` }}>
              <legend className="label" style={{ color: `var(--ik-${DIM_TOKEN[d.id]}T)` }}>{d.title} <span className="tags__count">{chosen.length}/{MAX_KEYS}</span></legend>
              {cands.length === 0 && <p className="small muted">Pas encore de réponse ici : ajoute un mot ci-dessous.</p>}
              <div className="chips">
                {cands.map((t) => {
                  const on = chosen.includes(t);
                  return (
                    <button key={t} type="button" className={`chip chip--pick ${on ? 'is-on' : ''}`} aria-pressed={on} disabled={!on && chosen.length >= MAX_KEYS} onClick={() => toggle(d.id, t)}>
                      {on && <svg className="icon icon--s" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" /></svg>}
                      {t}
                    </button>
                  );
                })}
              </div>
              <div className="tags__add">
                <label className="sr-only" htmlFor={`k-${d.id}`}>Ajouter un élément à {d.title}</label>
                <input id={`k-${d.id}`} className="input" value={custom[d.id]} maxLength={60} placeholder="Autre élément…" autoComplete="off" enterKeyHint="done"
                  onChange={(e) => setCustom((c) => ({ ...c, [d.id]: e.target.value }))}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCustom(d.id); } }}
                  disabled={chosen.length >= MAX_KEYS} />
                <button type="button" className="btn btn--ghost" onClick={() => addCustom(d.id)} disabled={chosen.length >= MAX_KEYS || !custom[d.id].trim()}>Ajouter</button>
              </div>
            </fieldset>
          );
        })}
      </div>
      <Nav onNext={next} />
    </section>
  );
}

function Formule({ state, update, next, ai }: ScreenProps) {
  const sugg: Partial<Record<FormulaId, string[]>> = { probleme: state.keys.need, competences: state.keys.good, impact: state.tags.causes.slice(0, 3) };
  useEffect(() => {
    const f = sessionStorage.getItem('ikigai.focus');
    if (f) { document.getElementById(`f-${f}`)?.focus(); sessionStorage.removeItem('ikigai.focus'); }
  }, []);
  return (
    <section className="screen">
      <p className="label">Synthèse · 2 sur 3</p>
      <h1 className="h1" tabIndex={-1}>Formule ta phrase</h1>
      {ai.available && (
        <div className="ai-inline">
          {ai.status === 'loading' ? <AiLoader label="L’IA rédige une proposition…" /> : (
            <button type="button" className="btn btn--ghost" onClick={() => ai.run(true)} data-testid="ai-formula"><Sparkle /> Rédiger avec l’IA</button>
          )}
          {ai.status === 'error' && <p className="ai__error" role="alert">{ai.error}</p>}
          <p className="small muted">Tu pourras tout modifier ensuite.</p>
        </div>
      )}
      <div className="card sentence-card" aria-live="polite">
        <span className="label">Ma phrase</span>
        <p className="sentence"><Sentence formula={state.formula} /></p>
      </div>
      {FORMULA_FIELDS.map((f) => (
        <div className="field" key={f.id}>
          <label htmlFor={`f-${f.id}`} className="field__label"><span className="muted">{f.before}…</span> {f.label}</label>
          <input id={`f-${f.id}`} className="input" value={state.formula[f.id]} placeholder={`ex. ${f.placeholder}`} maxLength={120} autoComplete="off"
            onChange={(e) => update((s) => ({ ...s, formula: { ...s.formula, [f.id]: e.target.value } }))}
            onFocus={(e) => { const el = e.currentTarget; setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 320); }} />
          {!!sugg[f.id]?.length && (
            <div className="chips chips--s" role="group" aria-label={`Suggestions pour ${f.label.toLowerCase()}`}>
              {sugg[f.id]!.map((t) => (
                <button key={t} type="button" className="chip" onClick={() => update((s) => ({ ...s, formula: { ...s.formula, [f.id]: s.formula[f.id].trim() ? `${s.formula[f.id].trim()} et ${t}` : t } }))}>
                  <span aria-hidden="true">+</span> {t}
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
      <Nav onNext={next} />
    </section>
  );
}

function CheckRows({ state, update, stagger }: Pick<ScreenProps, 'state' | 'update'> & { stagger?: boolean }) {
  return (
    <ul className="checks">
      {CHECKLIST.map((c, i) => (
        <li key={c.id} className={stagger ? 'reveal-check' : ''} style={stagger ? { ['--i' as string]: i } : undefined}>
          <label className="check">
            <input type="checkbox" checked={state.checklist[c.id]} onChange={(e) => update((s) => ({ ...s, checklist: { ...s.checklist, [c.id]: e.target.checked } }))} />
            <span className="check__box" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7" /></svg></span>
            <span>{c.label}</span>
          </label>
        </li>
      ))}
    </ul>
  );
}

function Checklist({ state, update, next }: ScreenProps) {
  const n = CHECKLIST.filter((c) => state.checklist[c.id]).length;
  return (
    <section className="screen">
      <p className="label">Synthèse · 3 sur 3</p>
      <h1 className="h1" tabIndex={-1}>Ta piste tient-elle la route ?</h1>
      <p className="lead">Relis ta phrase et coche ce qui est vrai aujourd’hui. Une case vide n’est pas un échec : elle te montre où creuser.</p>
      <CheckRows state={state} update={update} />
      <p className="small muted" role="status">{n} critère{n > 1 ? 's' : ''} sur 4 validé{n > 1 ? 's' : ''}.</p>
      <Nav onNext={next} nextLabel="Voir ma synthèse" />
    </section>
  );
}

function Synthese({ state, update, rates, go, ai, aiActions, inv }: ScreenProps) {
  const [skip, setSkip] = useState(false);
  const placed = placeKeys(state.keys);
  const edit = (id: FormulaId) => { sessionStorage.setItem('ikigai.focus', id); go('formule', 'back'); };
  const zoneList = DIMENSIONS.map((d) => ({ t: d.title, items: placed[d.id] }))
    .concat([{ t: 'Passion', items: placed.passion }, { t: 'Mission', items: placed.mission }, { t: 'Vocation', items: placed.vocation }, { t: 'Profession', items: placed.profession }, { t: 'Ikigai', items: placed.ikigai }])
    .filter((z) => z.items.length);
  return (
    <section className={`screen screen--split reveal ${skip ? 'reveal--done' : ''}`} onPointerDown={() => setSkip(true)} onKeyDown={() => setSkip(true)}>
      <div className="split__art">
        <Diagram rates={rates} placed={placed} variant="full" reveal />
        {zoneList.length > 0 && (
          <details className="placed">
            <summary>Ce qui est placé dans le diagramme</summary>
            <dl>{zoneList.map((z) => (<div key={z.t}><dt>{z.t}</dt><dd>{z.items.join(', ')}</dd></div>))}</dl>
          </details>
        )}
      </div>
      <div className="split__text">
        <p className="label">Ta synthèse</p>
        <h1 className="h1" tabIndex={-1}>Voici ce qui se dessine.</h1>
        <div className="card sentence-card">
          <span className="label">Ma phrase</span>
          <p className="sentence"><Sentence formula={state.formula} onEdit={edit} stagger /></p>
        </div>
        <CheckRows state={state} update={update} stagger />
        <ProchesSection state={state} inv={inv} />
        <AiPanel state={state} ai={ai} {...aiActions} />
        <div className="row row--wrap">
          <button type="button" className="btn btn--primary" onClick={() => go('fiche')} data-testid="to-sheet">Télécharger ma fiche A4 <Arrow /></button>
          <button type="button" className="btn btn--ghost" onClick={() => go('cles', 'back')}>Modifier mes réponses</button>
        </div>
      </div>
    </section>
  );
}

function Fiche({ state, update, rates, onClear, inv }: ScreenProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.4);
  const [busy, setBusy] = useState<'' | 'pdf' | 'png'>('');
  const [msg, setMsg] = useState('');
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setScale(Math.min(1, e.contentRect.width / 794)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const name = fullName(state);
  const [measuredPages, setMeasuredPages] = useState(0);
  const pages = Math.max(sheetPages(state), measuredPages && sheetPages(state) > 1 ? measuredPages : 0);
  // Réponses des proches : vérification silencieuse à l'ouverture, puis avant chaque export.
  const linked = inv.available && !!state.invite && !state.invite.gone;
  const [sync, setSync] = useState<RefreshResult | ''>('');
  const synced = useRef(false);
  useEffect(() => {
    if (linked && !synced.current) { synced.current = true; inv.refresh(true).then(setSync); }
  }, [linked, inv]);
  const nProches = prochesWithAnswers(state.proches).length;
  const run = async (kind: 'pdf' | 'png') => {
    if (!sheetRef.current || busy) return;
    setBusy(kind);
    setMsg(kind === 'pdf' ? 'Préparation du PDF…' : 'Préparation de l’image…');
    try {
      let note = '';
      if (linked) {
        // Récupère les dernières réponses (8 s max) ; hors ligne, on exporte quand même.
        const r = await Promise.race([inv.refresh(true), new Promise<RefreshResult>((ok) => setTimeout(() => ok('failed'), 8000))]);
        setSync(r);
        if (r === 'failed') note = ' Hors ligne : les toutes dernières réponses de tes proches n’ont peut-être pas été incluses.';
        // Une frame pour que la page 2 soit rendue avec les nouvelles réponses.
        await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
      }
      if (!sheetRef.current) return;
      const { exportPdf, exportPng } = await import('./lib/exporter');
      const blob = await (kind === 'pdf' ? exportPdf : exportPng)(sheetRef.current, name);
      setMsg(`${kind === 'pdf' ? 'PDF' : 'PNG'} téléchargé (${Math.round(blob.size / 1024)} Ko). Il a été créé sur ton appareil.${note}`);
    } catch (e) {
      console.warn(e);
      setMsg('L’export a échoué. Essaie « Imprimer », puis « Enregistrer en PDF ».');
    } finally { setBusy(''); }
  };
  return (
    <section className="screen screen--split screen--fiche">
      <div className="split__text">
        <p className="label">Ta fiche</p>
        <h1 className="h1" tabIndex={-1}>Ta fiche, prête à garder.</h1>
        <p className="lead">Ajoute ton nom, puis télécharge-la. Elle est créée sur ton appareil.{pages > 1 ? ` Elle compte ${pages} pages : ${pages > 2 ? 'les suivantes rassemblent' : 'la seconde rassemble'} ce que disent tes proches.` : ''}</p>
        {state.ai.result && (
          <label className="check check--inline">
            <input type="checkbox" checked={state.ai.keep} onChange={(e) => update((s) => ({ ...s, ai: { ...s.ai, keep: e.target.checked } }))} />
            <span className="check__box" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7" /></svg></span>
            <span>Ajouter l’insight de l’IA à ma fiche</span>
          </label>
        )}
        <div className="row row--fields">
          <div className="field">
            <label htmlFor="prenom" className="field__label">Prénom</label>
            <input id="prenom" className="input" value={state.identity.prenom} autoComplete="given-name" maxLength={40}
              onChange={(e) => update((s) => ({ ...s, identity: { ...s.identity, prenom: e.target.value } }))} />
          </div>
          <div className="field">
            <label htmlFor="nom" className="field__label">Nom</label>
            <input id="nom" className="input" value={state.identity.nom} autoComplete="family-name" maxLength={40}
              onChange={(e) => update((s) => ({ ...s, identity: { ...s.identity, nom: e.target.value } }))} />
          </div>
        </div>
        <div className="stack">
          <button type="button" className="btn btn--primary btn--block" onClick={() => run('pdf')} disabled={!!busy} data-testid="export-pdf" aria-describedby="export-msg">
            {busy === 'pdf' ? 'Création du PDF…' : 'Télécharger en PDF (A4)'}
          </button>
          <div className="row">
            <button type="button" className="btn btn--ghost btn--grow" onClick={() => run('png')} disabled={!!busy} data-testid="export-png">{busy === 'png' ? 'Création…' : 'Image PNG'}</button>
            <button type="button" className="btn btn--ghost btn--grow" onClick={() => window.print()}>Imprimer</button>
          </div>
        </div>
        {(linked || nProches > 0) && (
          <p className="small muted" data-testid="proches-sync">
            {inv.status === 'refreshing' ? 'Vérification des réponses de tes proches…' : `${nProches || 'Aucune'} réponse${nProches > 1 ? 's' : ''} de tes proches incluse${nProches > 1 ? 's' : ''}`}
            {linked && inv.status !== 'refreshing' && (<>{' · '}<button type="button" className="link" onClick={() => inv.refresh(true).then(setSync)} disabled={!!busy} data-testid="proches-refresh">Mettre à jour</button></>)}
            {linked && sync === 'failed' && inv.status !== 'refreshing' && <span> (hors ligne, non vérifié)</span>}
          </p>
        )}
        <p id="export-msg" className="small muted" role="status" aria-live="polite">{msg}</p>
        <div className="stack"><ShareButton /></div>
        <p className="small muted">Envie de repartir de zéro ? <button type="button" className="link link--danger" onClick={onClear} data-testid="clear">Effacer mes données</button></p>
      </div>
      <div className="split__art">
        <div className="sheet-wrap" ref={wrapRef} style={{ height: (1123 * pages + 24 * (pages - 1)) * scale }}>
          <div className="sheet-scale" style={{ transform: `scale(${scale})` }} aria-label={pages > 1 ? `Aperçu de ta fiche A4 (${pages} pages)` : 'Aperçu de ta fiche A4'} role="group">
            <Sheet ref={sheetRef} state={state} rates={rates} onPages={setMeasuredPages} />
          </div>
        </div>
      </div>
    </section>
  );
}
