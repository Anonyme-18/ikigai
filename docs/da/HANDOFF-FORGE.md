# Ikigai : direction artistique, handoff FORGE

**Univers : « Papier et lumière ».** Chaleureux, calme, introspectif. L'inspiration japonaise passe par le papier washi (fond ivoire chaud avec une trame de points discrète), les pigments naturels (vermillon, indigo, matcha, ocre), le vide et la respiration. Pas de sakura, de torii ni de fausse police au pinceau. Le ton s'adresse aux étudiants, en les tutoyant.

## Fichiers
- `design-tokens.css` : toutes les variables (`--ik-*`), avec la gestion de reduced-motion
- `ikigai-diagram.svg` : diagramme réutilisable (classes `.ik-c .ik-aime|bon|monde|paye`)
- `contrast.md` : ratios de contraste vérifiés
- `screens/01-accueil-390.png`, `02-question-390.png`, `03-synthese-390.png` (rendu @2x), `04-synthese-1440.png`, `05-fiche-A4-2480x3508.png`, avec leurs sources `.html`
- `build.py` : génère le SVG, les tokens et les rendus PNG (réutilisable pour l'export)

## Palette
| Rôle | Hex | Usage |
|---|---|---|
| Fond (washi) | #F4EEE4 | page |
| Surface | #FBF8F2 | cartes, champs |
| Encre | #2B2622 | texte, bouton principal (12,97:1) |
| Texte secondaire | #5E554D | aides, labels (6,31:1) |
| Filet | #D9CFC0 | séparateurs, bordures inactives |
| Ce que j'aime | #D9644A (vermillon), texte #A8412B (5,27:1) |
| Ce dans quoi je suis bon | #3F5A8A (indigo), texte #3F5A8A (5,98:1) |
| Ce dont le monde a besoin | #6E8B5B (matcha), texte #4A6340 (5,78:1) |
| Ce pour quoi je peux être payé | #D9A441 (ocre), texte #7A5512 (5,80:1) |

Les couleurs des cercles servent aux remplissages et aux traits. Pour le texte, on utilise toujours la variante `*T`. Aucun texte n'est posé sur la couleur pleine d'un cercle. **Exception v1.1 :** les libellés posés *dans* le diagramme utilisent les encres `*D` (voir plus bas), car le fond teinté rend les `*T` insuffisantes.

**Intersections :** les cercles sont superposés avec `mix-blend-mode: multiply` dans un `<g style="isolation:isolate">`, et `fill-opacity` est réglé sur 0,08 + 0,24 × taux de remplissage. Les mélanges se font naturellement : passion = vermillon × indigo (prune), mission = vermillon × matcha (brun), vocation = matcha × ocre (olive), profession = indigo × ocre (gris vert), ikigai = mélange des quatre au centre. Les libellés d'intersection sont en Encre, Figtree 600.

## Typographie (OFL, fontsource)
- **Fraunces** (`@fontsource-variable/fraunces`) pour les titres, les questions et la phrase de synthèse. Axes : opsz auto, SOFT 50 recommandé, italique pour les mots-clés.
- **Figtree** (`@fontsource-variable/figtree`) pour l'interface, le texte courant, les labels et les boutons.

| Token | Mobile | Desktop |
|---|---|---|
| display | 36 px | 64 px |
| h1 (question) | 28 à 32 px | 44 px |
| h2 | 22 px | 30 px |
| body | 17 px / 1,55 | 17 px |
| small | 14 px | 14 px |
| label (MAJ, +0,12 em) | 13 px | 13 px |
Utilise `font-display: swap` et précharge Fraunces 400 et Figtree 400/600 en latin uniquement.

## Motion (tokens dans le CSS)
Durées : xs 120 / s 220 / m 420 / l 700 / xl 1200 ms. Courbes : `--ik-ease-out` cubic-bezier(.22,1,.36,1) et `--ik-ease-inout` (.65,0,.35,1).
- **Passage d'une étape à l'autre :** l'écran sortant fond et monte de 12 px (s), l'écran entrant fond et monte de 16 px vers 0 (m, ease-out). Le retour fait l'inverse. Utiliser la View Transitions API si elle est disponible, sinon les classes CSS. Pas de slide horizontal plein écran.
- **Progression :** 4 segments, dont le segment actif prend la couleur de sa dimension et se remplit de gauche à droite (m). Le mini-diagramme de 48 px en haut à droite reflète l'état d'avancement.
- **Remplissage des cercles :** à chaque réponse validée, `fill-opacity` de la dimension passe de 0,08 à 0,32 (l, ease-out). Une réponse partielle ou optionnelle ajoute un palier intermédiaire.
- **Révélation de la synthèse :** (1) les 4 cercles arrivent de leur position décalée vers leur place, en cascade de 120 ms (xl) ; (2) les libellés d'intersection apparaissent en fondu (m) ; (3) « ikigai » apparaît au centre ; (4) la phrase se révèle par blocs entre crochets, avec 80 ms de décalage ; (5) la checklist arrive. Total ≈ 2,5 s, possible de passer au toucher.
- **Respiration :** sur l'accueil uniquement, échelle 1 à 1,015 sur 4 s, `--ik-ease-breath`, en boucle.
- **Reduced-motion :** les tokens tombent à 1 ms, les transitions deviennent de simples fondus instantanés, sans respiration ni cascade. Tout s'affiche à l'état final.

## Composants et règles
- Toutes les cibles font au moins 48 px (boutons 52 px, puces 44 px, cases de checklist 48 px de ligne). Bouton principal : pilule Encre ; secondaire : contour Filet.
- Question : label de dimension coloré, question en Fraunces, aide, textarea Surface avec bordure de la couleur de la dimension, puces de suggestion, et en bas « Passer » / « Suivant → ». « Retour » est en haut à gauche.
- Les sections optionnelles (questions à l'entourage, 5 passions, 5 compétences, 5 causes) ont la même structure de question, avec un badge « Optionnel » et une liste de 5 champs.
- Phrase de synthèse : les variables entre crochets sont soulignées en ocre (2 px), modifiables au toucher.
- Sauvegarde dans localStorage, sans backend, avec la mention « enregistré sur cet appareil ».

## Fiche A4
2480 × 3508 (A4 à 300 dpi). En haut, le nom (Fraunces 150 px) et la date. Ensuite, le diagramme à gauche avec les réponses des 4 dimensions à droite, la phrase dans une carte, la checklist, puis le pied de page. Export PNG en canvas ×3 (html-to-image) et export PDF avec `@page{size:A4;margin:0}` via `window.print()` ou jsPDF. Le cartouche « EXEMPLE » de la maquette ne doit pas apparaître en production.

## Limites
- Réponses d'exemple fictives. Les libellés courts du diagramme (« j'aime », « je sais faire », « utile au monde », « rémunéré ») ne restent qu'aux tailles où les intitulés complets ne tiennent pas (voir v1.1).
- Ce sont des écrans de référence statiques : le motion est spécifié mais n'a pas été prototypé.
- Le rendu des polices vient de fichiers installés localement. À vérifier une fois les fichiers fontsource intégrés.

## v1.1 : placement des libellés du diagramme
Le style v1 ne change pas : multiply transparent, même palette, mêmes cercles (r = 0,30 × taille, décalage 0,17 × taille). Seul le placement des textes a été revu.

- **Positions calculées, pas posées à l'œil :** centroïde de chaque région, obtenu par échantillonnage sur une grille de 1200 × 1200 (`_centroids()` dans `build.py`). Coordonnées en fraction de la taille du SVG :
  - zones exclusives (un seul cercle) : j'aime (0,500 ; 0,138), bon·ne (0,138 ; 0,500), monde (0,862 ; 0,500), payé·e (0,500 ; 0,862) ;
  - lentilles à 2 cercles seulement : passion = aime∩bon (0,317 ; 0,317), mission = aime∩monde (0,683 ; 0,317), profession = bon∩payé (0,317 ; 0,683), vocation = monde∩payé (0,683 ; 0,683). En v1, ces libellés étaient à 0,40 / 0,60, donc dans les zones à 3 cercles ;
  - « ikigai » au centre exact de la zone à 4 cercles (0,5 ; 0,5).
- **Texte :** `<text dominant-baseline="central">` + `<tspan>` centrés sur le centroïde, interligne 1,18.
- **Libellés complets ou courts, choix automatique (`plan()`) :** on essaie les 4 intitulés complets (« Ce que j'aime », « Ce dans quoi je suis bon·ne », « Ce dont le monde a besoin », « Ce pour quoi je peux être payé·e ») sur 2 lignes au plus. Ils sont retenus seulement si le bloc de texte mesuré (Figtree 600) tient en entier dans sa zone exclusive, avec une marge de max(3 px ; 3 % du rayon). Sinon, on garde les libellés courts pour les 4 cercles.
  - Synthèse 390 (SVG 350 px, 11 px) : libellés **courts**, les zones latérales ne font que ~78 px de large ; « utile au / monde » passe sur 2 lignes.
  - Synthèse 1440 (SVG 560 px, 13,6 px) : intitulés **complets** (« Ce dans quoi / je suis bon·ne », « Ce dont le / monde a besoin », « Ce pour quoi je / peux être payé·e »).
  - Fiche A4 (SVG 1150 px, 34 px) : libellés **courts**, « Ce dont le monde a besoin » ne tient pas sur 2 lignes à une taille lisible à l'impression. Les intitulés complets sont juste à côté, dans la colonne des réponses.
  - En production, relancer `plan(taille, fs)` pour chaque taille réelle, ou reprendre ces 3 cas comme points de rupture.
- **Contraste (sur les fonds réels mesurés au pixel, voir `contrast.md`) :** en v1, les libellés de cercle `*T` et « ikigai » en Encre tombaient sous 4,5:1 (3,6 à 4,7:1) sur le fond teinté. Ajout de tokens d'encre propres au diagramme : `--ik-aimeD #8A3523` (4,90), `--ik-bonD #334970` (4,83), `--ik-mondeD #425839` (4,83), `--ik-payeD #785312` (4,85), `--ik-inkD #0E0C0A` pour « ikigai » (4,72). Passion, mission, profession et vocation restent en Encre #2B2622 (5,7 à 7,6:1).
- Les classes `.ik-l`, `.ik-l-{aime|bon|monde|paye}`, `.ik-l-inter` et `.ik-l-centre` servent à animer les libellés.
- Fiche A4 : les intitulés de la colonne des réponses passent à l'écriture inclusive (bon·ne, payé·e).
