# Design

## Direction artistique
DA **« Papier et lumière » de PRISCA**, v1 puis v1.1 (placement des libellés du diagramme). Copie de référence : `docs/da/` (HANDOFF-FORGE.md, contrast.md, ikigai-diagram.svg).

- Tokens : `src/styles/tokens.css`, repris de `design-tokens.css` (préfixe `--ik-*`), avec quelques ajouts FORGE marqués comme tels : `--ik-danger` (6,0:1 sur le fond), `--ik-underline`, `--ik-dots`, `--ik-scrim`, `--ik-focus`, `--ik-stagger*`, `--ik-btn-h`, `--ik-chip-h`, `--ik-content-max`, `--ik-wide-max`. Les composants n'utilisent que ces variables.
- Polices : Fraunces (axe SOFT, normal et italique) et Figtree, en fichiers woff2 latins copiés depuis `@fontsource-variable/*` vers `public/fonts/` (licences OFL jointes) et préchargés.
- Diagramme : `src/components/Diagram.tsx` reprend la géométrie de PRISCA (viewBox 400, r 120, décalage 68), le multiply dans un groupe isolé, et `fill-opacity = 0,08 + 0,24 × taux de réponses`.

### Diagramme v1.1
- Chaque bloc de texte est centré sur le centroïde de sa zone, aux coordonnées du HANDOFF v1.1. Les éléments clés de l'utilisateur sont ajoutés au même bloc, qui reste centré.
- Les libellés complets s'affichent quand le diagramme fait au moins 480 px de large (`FULL_LABELS_MIN_PX`), ce qui correspond à la synthèse sur desktop. En dessous, et toujours sur la fiche A4, ce sont les libellés courts.
- Les textes des cercles utilisent les encres `--ik-*D`, « ikigai » utilise `--ik-inkD`, et les intersections utilisent `--ik-ink`. Le contraste est mesuré au pixel par `scripts/contrast.mjs` : 4,59:1 au minimum, et il n'y a aucun échec. Le détail est dans `docs/contrast-diagram.md`.
- Les libellés sont isolés dans `src/lib/content.ts` : `CIRCLE_LABELS` et `CIRCLE_LABEL_LINES` (courts et complets), ainsi que `SHEET_TITLES` pour la colonne de la fiche, en écriture inclusive.

## Skill ui-ux-pro-max
Il a été appliqué avant que la DA de PRISCA n'arrive, puis pour contrôler l'interface :
- `--design-system "wellness self-reflection journaling editorial calm"` a donné le style Soft UI Evolution, avec des transitions de 200 à 300 ms, un focus visible et la gestion de reduced-motion. La palette rose qu'il proposait a été remplacée par celle de PRISCA.
- Les recherches `typography`, `color`, `ux` (formulaire en plusieurs étapes, progression, clavier mobile) et `gsap` (transitions entre écrans) ont fixé ces choix : labels visibles et jamais limités à un placeholder, indicateur d'étape, `inputmode` et `enterkeyhint`, sortie plus rapide que l'entrée.
- La checklist pro-rules a été vérifiée : pas d'emoji servant d'icône, icônes SVG au trait uniforme, cibles d'au moins 44 à 48 px, safe-area, reduced-motion, focus visible, contraste AA, et pas de débordement horizontal à 360, 390 et 1440 px.

## Motion
- Changement d'étape : View Transitions API si elle est disponible (sortie en s, montée de 12 px ; entrée en m, montée de 16 px, ease-out ; le sens s'inverse au retour). Sinon, une animation CSS se joue quand l'écran est remonté.
- Les segments de progression se remplissent selon la couleur de leur dimension. Le mini-diagramme, en haut à droite, se remplit au fil des réponses et sert aussi de bouton « Sommaire ».
- La synthèse se révèle en environ 2,5 s : les cercles arrivent en cascade de 120 ms, puis les libellés, puis « ikigai », puis les blocs de la phrase et la checklist. Il suffit de toucher l'écran ou d'appuyer sur une touche pour passer.
- L'accueil respire : échelle de 1 à 1,015 sur 4 s.
- Avec reduced-motion, les durées passent à 1 ms, les délais à 0, et il n'y a ni respiration ni View Transition.
