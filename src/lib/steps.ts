import { DIMENSIONS, type DimId } from './content';

export type StepKind = 'accueil' | 'intro' | 'question' | 'entourage' | 'exploration' | 'cles' | 'formule' | 'checklist' | 'synthese' | 'fiche';
export interface Step { id: string; kind: StepKind; dim?: DimId; qIndex?: number; title: string; section: string }

export const STEPS: Step[] = [
  { id: 'accueil', kind: 'accueil', title: 'Accueil', section: 'Accueil' },
  ...DIMENSIONS.flatMap((d): Step[] => [
    { id: `${d.id}`, kind: 'intro', dim: d.id, title: d.title, section: d.title },
    ...d.questions.map((q, i): Step => ({ id: q.id, kind: 'question', dim: d.id, qIndex: i, title: q.text, section: d.title })),
  ]),
  { id: 'entourage', kind: 'entourage', title: 'Questions à poser à ton entourage', section: 'Pour aller plus loin' },
  { id: 'exploration', kind: 'exploration', title: '5 passions, 5 compétences, 5 causes', section: 'Pour aller plus loin' },
  { id: 'cles', kind: 'cles', title: 'Tes éléments clés', section: 'Synthèse' },
  { id: 'formule', kind: 'formule', title: 'Ta phrase', section: 'Synthèse' },
  { id: 'checklist', kind: 'checklist', title: 'Ta validation', section: 'Synthèse' },
  { id: 'synthese', kind: 'synthese', title: 'Ta synthèse', section: 'Synthèse' },
  { id: 'fiche', kind: 'fiche', title: 'Ta fiche', section: 'Synthèse' },
];

export const STEP_INDEX = Object.fromEntries(STEPS.map((s, i) => [s.id, i]));
export const isStep = (id: string) => id in STEP_INDEX;
