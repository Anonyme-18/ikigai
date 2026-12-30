// Contenu du parcours. Les questions reprennent le guide fourni par Jean-Marc,
// à peine reformulées. Aucune marque tierce n'est citée.

export type DimId = 'love' | 'good' | 'need' | 'paid';

export interface Dimension {
  id: DimId;
  /** Numéro affiché (1 à 4) */
  n: number;
  title: string;
  short: string;
  intro: string;
  questions: { id: string; text: string; hint: string }[];
}

export const DIMENSIONS: Dimension[] = [
  {
    id: 'love',
    n: 1,
    title: 'Ce que j’aime',
    short: 'J’aime',
    intro: 'Commence par ce qui te met en joie. Pas besoin que ce soit utile ni rentable : on cherche ce qui te fait vibrer.',
    questions: [
      { id: 'love-1', text: 'Quelles activités me procurent de la joie, même sans être payé ?', hint: 'Pense à des moments précis où tu as perdu la notion du temps.' },
      { id: 'love-2', text: 'Que ferais-je volontiers tous les jours ?', hint: 'Même un lundi matin, même fatigué.' },
      { id: 'love-3', text: 'Quels sujets me passionnent sur mon temps libre ?', hint: 'Ce que tu lis, regardes, écoutes ou cherches sans qu’on te le demande.' },
      { id: 'love-4', text: 'Qu’est-ce qui me donne de l’énergie ?', hint: 'Les situations, les personnes ou les tâches après lesquelles tu te sens plus vivant.' },
      { id: 'love-5', text: 'Que ferais-je sans contrainte financière ?', hint: 'Si l’argent n’était plus un sujet, à quoi passerais-tu tes journées ?' },
    ],
  },
  {
    id: 'good',
    n: 2,
    title: 'Ce dans quoi je suis bon',
    short: 'Je suis bon',
    intro: 'Fais l’inventaire de tes forces : celles que tu as apprises et celles qui te viennent naturellement.',
    questions: [
      { id: 'good-1', text: 'Quelles sont mes compétences naturelles ?', hint: 'Ce qui te paraît facile alors que d’autres trouvent ça difficile.' },
      { id: 'good-2', text: 'Dans quels domaines est-ce que je progresse vite ?', hint: 'Les choses que tu as apprises plus rapidement que la moyenne.' },
      { id: 'good-3', text: 'Que me demandent souvent les autres ?', hint: 'Les coups de main, conseils ou services qu’on vient te demander.' },
      { id: 'good-4', text: 'Quels talents me distinguent ?', hint: 'Ce qu’on remarque chez toi, ce qui fait ta différence.' },
    ],
  },
  {
    id: 'need',
    n: 3,
    title: 'Ce dont le monde a besoin',
    short: 'Le monde a besoin',
    intro: 'Regarde autour de toi : ton quartier, ton pays, la planète. Qu’est-ce qui mérite qu’on s’en occupe ?',
    questions: [
      { id: 'need-1', text: 'Quels problèmes me touchent ?', hint: 'Ceux qui te restent en tête après en avoir entendu parler.' },
      { id: 'need-2', text: 'Quelles injustices me révoltent ?', hint: 'Ce qui te met en colère, et pourquoi.' },
      { id: 'need-3', text: 'Quels changements est-ce que je veux voir ?', hint: 'À quoi ressemblerait un monde un peu meilleur, selon toi ?' },
      { id: 'need-4', text: 'Quelles causes suis-je prêt à défendre ?', hint: 'Celles pour lesquelles tu donnerais du temps ou de l’énergie.' },
    ],
  },
  {
    id: 'paid',
    n: 4,
    title: 'Ce pour quoi je peux être payé',
    short: 'Je peux être payé',
    intro: 'Dernière dimension : ce que tu sais faire et que quelqu’un serait prêt à rémunérer.',
    questions: [
      { id: 'paid-1', text: 'Quelles compétences sont monétisables ?', hint: 'Celles pour lesquelles il existe déjà des clients ou des employeurs.' },
      { id: 'paid-2', text: 'Quels services pourrais-je vendre ?', hint: 'Une prestation, un produit, un accompagnement, une formation…' },
      { id: 'paid-3', text: 'Quels problèmes puis-je résoudre contre rémunération ?', hint: 'Pour qui, et ce que ça leur fait gagner.' },
      { id: 'paid-4', text: 'Quel modèle économique serait compatible avec mes valeurs ?', hint: 'Salarié, indépendant, entreprise, association, un mélange…' },
    ],
  },
];

export const DIM_BY_ID = Object.fromEntries(DIMENSIONS.map((d) => [d.id, d])) as Record<DimId, Dimension>;

export const ENTOURAGE = [
  { id: 'ent-1', text: 'Dans quoi me trouves-tu doué·e ?' },
  { id: 'ent-2', text: 'Quand me vois-tu le plus épanoui·e ?' },
  { id: 'ent-3', text: 'Pour quoi viens-tu me demander de l’aide ?' },
  { id: 'ent-4', text: 'De quoi m’entends-tu parler avec le plus d’enthousiasme ?' },
  { id: 'ent-5', text: 'Quel métier ou quel rôle me verrais-tu bien faire ?' },
];

export const TAG_GROUPS = [
  { id: 'passions', label: '5 passions', dim: 'love', placeholder: 'ex. la musique' },
  { id: 'competences', label: '5 compétences', dim: 'good', placeholder: 'ex. expliquer simplement' },
  { id: 'causes', label: '5 causes', dim: 'need', placeholder: 'ex. l’accès à l’éducation' },
] as const;
export type TagGroupId = (typeof TAG_GROUPS)[number]['id'];
export const MAX_TAGS = 5;
export const MAX_KEYS = 3;

/** Intersections du diagramme. */
export const ZONES = [
  { id: 'passion', label: 'Passion', dims: ['love', 'good'], def: 'Ce que j’aime et ce dans quoi je suis bon' },
  { id: 'mission', label: 'Mission', dims: ['love', 'need'], def: 'Ce que j’aime et ce dont le monde a besoin' },
  { id: 'vocation', label: 'Vocation', dims: ['need', 'paid'], def: 'Ce dont le monde a besoin et ce pour quoi je peux être payé' },
  { id: 'profession', label: 'Profession', dims: ['good', 'paid'], def: 'Ce dans quoi je suis bon et ce pour quoi je peux être payé' },
] as const;

export const CHECKLIST = [
  { id: 'energie', label: 'Ça me donne de l’énergie' },
  { id: 'utilite', label: 'Ça a une utilité sociale réelle' },
  { id: 'revenu', label: 'Ça peut générer un revenu' },
  { id: 'durable', label: 'C’est durable dans le temps' },
] as const;
export type CheckId = (typeof CHECKLIST)[number]['id'];

export const FORMULA_FIELDS = [
  { id: 'cible', before: 'J’aide', label: 'Qui aides-tu ?', placeholder: 'les jeunes entrepreneurs de mon quartier' },
  { id: 'probleme', before: 'à résoudre', label: 'Quel problème ?', placeholder: 'leur manque de visibilité en ligne' },
  { id: 'competences', before: 'grâce à', label: 'Avec quelles compétences ?', placeholder: 'mon sens du design et de la communication' },
  { id: 'impact', before: 'afin de créer', label: 'Pour quel impact ?', placeholder: 'des emplois locaux durables' },
] as const;
export type FormulaId = (typeof FORMULA_FIELDS)[number]['id'];

/**
 * Libellés courts des cercles du diagramme, proposés par PRISCA.
 * EN ATTENTE DE VALIDATION PAR JEAN-MARC : c'est le seul endroit à modifier.
 * Les intitulés complets (DIMENSIONS[].title) restent dans les questions et sur la fiche.
 */
export const CIRCLE_LABELS: Record<DimId, string> = {
  love: 'j’aime',
  good: 'je sais faire',
  need: 'utile au monde',
  paid: 'rémunéré',
};

/**
 * Découpage en lignes des libellés du diagramme (DA v1.1).
 * - courts : mobile et fiche A4 (zones latérales trop étroites) ;
 * - complets : desktop, quand le diagramme fait au moins FULL_LABELS_MIN_PX de large.
 */
export const CIRCLE_LABEL_LINES: Record<'short' | 'full', Record<DimId, string[]>> = {
  short: {
    love: [CIRCLE_LABELS.love],
    good: [CIRCLE_LABELS.good],
    need: ['utile au', 'monde'],
    paid: [CIRCLE_LABELS.paid],
  },
  full: {
    love: ['Ce que j’aime'],
    good: ['Ce dans quoi', 'je suis bon·ne'],
    need: ['Ce dont le', 'monde a besoin'],
    paid: ['Ce pour quoi je', 'peux être payé·e'],
  },
};
export const FULL_LABELS_MIN_PX = 480;

/** Intitulés inclusifs de la colonne des réponses sur la fiche A4 (DA v1.1). */
export const SHEET_TITLES: Record<DimId, string> = {
  love: 'Ce que j’aime',
  good: 'Ce dans quoi je suis bon·ne',
  need: 'Ce dont le monde a besoin',
  paid: 'Ce pour quoi je peux être payé·e',
};

/** Suffixe des tokens couleur de la DA pour chaque dimension (--ik-aime, --ik-aimeT…). */
export const DIM_TOKEN: Record<DimId, 'aime' | 'bon' | 'monde' | 'paye'> = {
  love: 'aime',
  good: 'bon',
  need: 'monde',
  paid: 'paye',
};

/** Puces d'amorce : un toucher ajoute le mot dans la réponse. */
export const STARTERS: Record<DimId, string[]> = {
  love: ['Créer', 'Apprendre', 'Aider', 'Bouger', 'Partager'],
  good: ['Expliquer', 'Organiser', 'Écouter', 'Convaincre', 'Réparer'],
  need: ['Éducation', 'Santé', 'Environnement', 'Emploi des jeunes', 'Égalité'],
  paid: ['Prestation', 'Formation', 'Conseil', 'Création de contenu', 'Vente'],
};
