import type { AiResult, IkigaiState } from '../lib/store';
import { Sentence } from './Sentence';

export type AiStatus = 'idle' | 'loading' | 'error';
export interface AiCtl {
  available: boolean;
  status: AiStatus;
  error: string;
  run: (apply: boolean) => void;
}

export const Sparkle = () => (
  <svg className="icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2.5l1.6 4.4 4.4 1.6-4.4 1.6L10 14.5l-1.6-4.4L4 8.5l4.4-1.6L10 2.5zM15.5 13l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7.7-1.8z" /></svg>
);

/** Chargement : les 4 cercles se rejoignent et respirent (motion PRISCA). Statique en reduced-motion. */
export function AiLoader({ label = 'L’IA relie tes réponses…' }: { label?: string }) {
  return (
    <div className="ai-loader" role="status" aria-live="polite">
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <g style={{ isolation: 'isolate' }}>
          {(['aime', 'bon', 'monde', 'paye'] as const).map((k, i) => (
            <circle key={k} className={`ai-loader__c ai-loader__c--${i}`} cx={24} cy={24} r={11} style={{ fill: `var(--ik-${k})`, stroke: `var(--ik-${k})`, fillOpacity: 0.3, mixBlendMode: 'multiply' }} strokeWidth={1.2} />
          ))}
        </g>
      </svg>
      <span>{label}</span>
    </div>
  );
}

interface Props {
  state: IkigaiState;
  ai: AiCtl;
  onUse: (r: AiResult) => void;
  onKeep: (keep: boolean) => void;
  onRemove: () => void;
}

export function AiPanel({ state, ai, onUse, onKeep, onRemove }: Props) {
  if (!ai.available && !state.ai.result) return null;
  const r = state.ai.result;
  const applied = !!r && (Object.keys(r.phrase) as (keyof typeof r.phrase)[]).every((k) => state.formula[k].trim() === r.phrase[k].trim());
  return (
    <section className="card ai" aria-labelledby="ai-title">
      <p className="label ai__label"><Sparkle /> <span id="ai-title">{r ? 'Suggestion générée par IA' : 'Un coup de pouce de l’IA'}</span></p>
      {!r && ai.status !== 'loading' && (
        <>
          <p className="small muted">L’IA peut rédiger ta phrase et te proposer un résumé et des pistes concrètes à partir de tes réponses. C’est facultatif.</p>
          <button type="button" className="btn btn--ghost ai__btn" onClick={() => ai.run(false)} disabled={!ai.available} data-testid="ai-generate"><Sparkle /> Générer avec l’IA</button>
        </>
      )}
      {ai.status === 'loading' && <AiLoader />}
      {ai.status === 'error' && <p className="ai__error" role="alert">{ai.error}</p>}
      {r && ai.status !== 'loading' && (
        <div className="ai__result" data-testid="ai-result">
          <div>
            <h3 className="ai__h">Phrase proposée</h3>
            <p className="ai__sentence"><Sentence formula={r.phrase} /></p>
            {applied ? (
              <p className="small muted">C’est ta phrase actuelle. Touche une partie soulignée ci-dessus pour la modifier.</p>
            ) : (
              <button type="button" className="btn btn--ghost" onClick={() => onUse(r)} data-testid="ai-use">Utiliser cette phrase</button>
            )}
          </div>
          <div>
            <h3 className="ai__h">Ce qui ressort</h3>
            <p>{r.resume}</p>
          </div>
          <div>
            <h3 className="ai__h">Pistes concrètes</h3>
            <ol className="ai__recos">{r.recommandations.map((x, i) => <li key={i}>{x}</li>)}</ol>
          </div>
          <label className="check check--inline">
            <input type="checkbox" checked={state.ai.keep} onChange={(e) => onKeep(e.target.checked)} data-testid="ai-keep" />
            <span className="check__box" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7" /></svg></span>
            <span>Garder cet insight sur ma fiche</span>
          </label>
          <p className="small muted">Suggestion automatique, à prendre comme une piste : c’est toi qui décides. Elle ne remplace pas l’avis d’un conseiller.</p>
          <div className="row row--wrap">
            {ai.available && <button type="button" className="btn btn--ghost" onClick={() => ai.run(false)}><Sparkle /> Régénérer</button>}
            <button type="button" className="btn btn--ghost" onClick={onRemove}>Retirer la suggestion</button>
          </div>
        </div>
      )}
    </section>
  );
}

