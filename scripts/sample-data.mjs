// Données d'EXEMPLE, fictives, utilisées pour les captures et les exports d'exemple.
// Le nom affiché sur la fiche le signale explicitement.
export const SAMPLE = {
  v: 1,
  answers: {
    'love-1': 'Dessiner des personnages, monter des petites vidéos, écouter les autres',
    'love-2': 'Créer des visuels, apprendre de nouveaux logiciels',
    'love-3': 'La photo, le cinéma africain, la psychologie',
    'love-4': 'Travailler en équipe sur un projet concret',
    'love-5': 'Animer des ateliers vidéo pour les jeunes',
    'good-1': 'Expliquer simplement, organiser',
    'good-2': 'Montage vidéo, design graphique',
    'good-3': 'Des conseils pour les études, retoucher des photos',
    'good-4': 'L’écoute, la patience',
    'need-1': 'L’orientation des jeunes, la santé mentale',
    'need-2': 'Le manque d’accès à l’information',
    'need-3': 'Des jeunes qui choisissent leur voie sereinement',
    'need-4': 'L’éducation pour tous',
    'paid-1': 'Montage vidéo, design graphique',
    'paid-2': 'Contenu vidéo, animation d’ateliers',
    'paid-3': 'Aider des écoles à mieux présenter leurs filières',
    'paid-4': 'Indépendant avec une partie associative',
  },
  entourage: { 'ent-1': 'Pour expliquer les choses compliquées', 'ent-2': 'Quand tu filmes et que tu montes' },
  tags: { passions: ['vidéo', 'dessin', 'cinéma'], competences: ['montage vidéo', 'écoute', 'organiser'], causes: ['orientation des jeunes', 'santé mentale'] },
  keys: {
    love: ['vidéo', 'écouter les autres', 'dessin'],
    good: ['vidéo', 'expliquer simplement', 'écoute'],
    need: ['orientation des jeunes', 'santé mentale'],
    paid: ['montage vidéo', 'ateliers', 'orientation des jeunes'],
  },
  formula: { cible: 'les lycéens', probleme: 'leur peur de l’orientation', competences: 'la vidéo et l’écoute', impact: 'des choix plus sereins' },
  checklist: { energie: true, utilite: true, revenu: false, durable: true },
  identity: { prenom: 'EXEMPLE', nom: '· données fictives' },
  step: 'synthese',
  updatedAt: null,
};

/** Réponses fictives de proches (comme si elles avaient été reçues et déchiffrées). */
export const SAMPLE_PROCHES = [
  { ref: 'AAAAAAAAAAAAAAAAAAAAAA01', from: 'Kossi, son grand frère', at: Date.UTC(2026, 9, 17, 18), answers: {
    'ent-1': 'Tu expliques les choses compliquées avec une patience incroyable, même les maths.',
    'ent-3': 'Pour monter les vidéos de la famille et pour relire mes dossiers.',
    'ent-5': 'Formatrice, ou cheffe de projet dans une association éducative.' } },
  { ref: 'AAAAAAAAAAAAAAAAAAAAAA02', from: 'Awa, sa cousine', at: Date.UTC(2026, 9, 17, 20), answers: {
    'ent-2': 'Quand tu filmes un événement et que tu racontes une histoire avec les images.',
    'ent-4': 'Le cinéma africain, les courts-métrages, et comment aider les plus jeunes à choisir leur voie.',
    'ent-5': 'Réalisatrice de documentaires sur l’éducation.' } },
  { ref: 'AAAAAAAAAAAAAAAAAAAAAA03', from: '', at: Date.UTC(2026, 9, 18, 9), answers: {
    'ent-1': 'Écouter sans juger. On se sent compris avec toi.',
    'ent-2': 'Pendant les ateliers où tu montres aux petits comment faire un montage.',
    'ent-3': 'Pour des conseils quand je doute, et pour organiser les sorties du club.' } },
  { ref: 'AAAAAAAAAAAAAAAAAAAAAA04', from: 'M. Adjo, professeur de SVT', at: Date.UTC(2026, 9, 18, 11), answers: {
    'ent-1': 'La communication visuelle : tes exposés étaient toujours les plus clairs de la classe.',
    'ent-4': 'Des projets collectifs, dès qu’il s’agit de faire ensemble.',
    'ent-5': 'Conseillère d’orientation qui utilise la vidéo, pourquoi pas.' } },
];
export const SAMPLE_WITH_PROCHES = { ...SAMPLE, proches: SAMPLE_PROCHES };
