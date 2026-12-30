import { FORMULA_FIELDS, type FormulaId } from '../lib/content';
import type { IkigaiState } from '../lib/store';

const PH: Record<FormulaId, string> = { cible: '[cible]', probleme: '[problème]', competences: '[mes compétences]', impact: '[impact]' };

/** Phrase de synthèse, variables soulignées en ocre. Avec onEdit, chaque variable devient un bouton. */
export function Sentence({ formula, onEdit, stagger }: { formula: IkigaiState['formula']; onEdit?: (id: FormulaId) => void; stagger?: boolean }) {
  return (
    <>
      {FORMULA_FIELDS.map((f, i) => {
        const v = formula[f.id].trim();
        const content = v || PH[f.id];
        const cls = `var ${v ? '' : 'var--empty'} ${stagger ? 'reveal-block' : ''}`;
        const style = stagger ? { ['--i' as string]: i } : undefined;
        return (
          <span key={f.id}>
            {i > 0 ? ' ' : ''}
            <span className={stagger ? 'reveal-block' : ''} style={style}>{f.before}</span>{' '}
            {onEdit ? (
              <button type="button" className={cls} style={style} onClick={() => onEdit(f.id)} aria-label={`${f.label} : ${v || 'à compléter'}. Modifier`}>
                {content}
              </button>
            ) : (
              <span className={cls} style={style}>{content}</span>
            )}
          </span>
        );
      })}
      .
    </>
  );
}
