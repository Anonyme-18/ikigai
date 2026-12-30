# Changelog

## 0.2.3 · 19 octobre 2026
- Correctif : le PDF et le PNG n'incluaient que les réponses des proches déjà récupérées par le navigateur. La Fiche vérifie maintenant les réponses en silence à l'ouverture, et chaque export attend cette vérification (8 s max) puis une frame avant de générer le fichier. Hors ligne, l'export se fait quand même, avec une note discrète.
- Fiche : ligne « N réponses de tes proches incluses · Mettre à jour » près des boutons d'export.
- Nouvelle vérification silencieuse au retour sur l'onglet (visibilitychange) sur Entourage, Synthèse et Fiche. Une seule vérification à la fois (promesse partagée).
- Les réponses retirées sont mémorisées (`removed`, refs uniquement) et ne reviennent plus au rafraîchissement suivant.
- Page 2 de la fiche inchangée.
- Tests : Vitest 47 (+3 ignorés, live), e2e V2 38/38 (dont régression A → Synthèse, B et C → Fiche : PDF à 3 personnes ; aussi en PROTECTED=1), e2e partage 17/17, V1 14/14.

## 0.2.2 · 18 octobre 2026
- Fiche : 2e page A4 « Ce que disent mes proches » (PDF 2 pages, impression 2 pages, PNG unique de 2160 × 6110 px avec les deux pages empilées, sous la limite des canvas iOS). Citations courtes groupées par question, avec le prénom ou le lien de la personne (« Une personne proche » sinon). Ajustement automatique si la place manque (citations raccourcies, puis « Et N autres réponses »). Absente sans réponse reçue ; les réponses retirées n'y figurent pas. Les notes personnelles ne créent pas cette page.
- Partage : nouvel ordre de repli navigator.share → navigator.clipboard → execCommand('copy') → lien affiché et sélectionné ; confirmation visible « Lien copié » (bulle). URL publique centralisée dans `src/lib/config.ts` (`https://ikigai-me.vercel.app`, surcharge `VITE_PUBLIC_SITE_URL`, vide → location.origin). Le bouton « Copier » de l'invitation utilise le même repli.
- Tests : Vitest 47, e2e V2 31/31, e2e partage 17/17 (Chromium, WebKit, Pixel 7, iPhone 15), V1 14/14.

## 0.2.1 · 18 octobre 2026
- Correctif : les appels `/api/invites` partaient avec `credentials: 'omit'`. Sur une preview protégée (Vercel Authentication), le cookie de session n'était pas envoyé, donc l'appel était bloqué et le bloc d'invitation restait masqué. Passage en `same-origin` (le site ne pose aucun cookie). Reproduit et vérifié avec `PROTECTED=1` (serveur de test et e2e).
- Vérifications de disponibilité (IA, invitations) : délai porté à 8 s et seconde tentative (démarrage à froid).
- Le sommaire affiche « Version … · IA disponible/indisponible · invitations disponibles/indisponibles » pour diagnostiquer.

## 0.2.0 · 18 octobre 2026 (V2, preview)
- Fiche PDF/PNG/impression : mention « Fiche générée sur ton appareil, aucune donnée envoyée » retirée.
- IA facultative (Google Gemini) via `/api/insight` : phrase guidée + résumé + 3 à 5 recommandations, sortie JSON structurée, consentement explicite, clé uniquement côté serveur, aucune conservation ni journal du contenu, validation, limites, délai, débit par IP. Insight ajoutable à la fiche (« suggestion générée par IA »).
- Bouton « Partager avec mes camarades » (lien du site seulement).
- Invitation chiffrée de bout en bout des proches : lien `/ami/#<id>.<clé>`, AES-GCM côté navigateur, secret de lecture distinct (hash stocké), section « Ce que disent mes proches » dans la synthèse, réponses utilisables par l'IA avec consentement (sans prénoms), suppression de l'invitation, « Effacer mes données » l'efface aussi côté serveur. Stockage Upstash Redis (REST), TTL 30 jours, 50 réponses max, limites de taille et de débit. **Store non créé** (CGU Marketplace à accepter) : fonctionnalité masquée tant que les variables n'existent pas.
- Page `/ami` (DA PRISCA, mobile d'abord) : explication de la confidentialité, réponses facultatives, remerciement, gestion des liens incomplets, expirés ou complets.
- Tests : Vitest 37 (dont 17 sur les invitations : chiffrement, AAD, altération, validation, expiration, limites, suppression, aucun texte en clair côté serveur), Playwright V1 14/14 et V2 27/27 contre les vraies fonctions avec Gemini et Redis simulés.

## 0.1.0 · 18 octobre 2026
- Première version : parcours en 4 dimensions (17 questions), questions à poser à son entourage et étiquettes d'exploration (optionnelles), choix des éléments clés, phrase guidée, checklist de validation, synthèse animée et fiche A4.
- Stockage 100 % local (localStorage, sauvegarde automatique, synchronisation entre onglets), « Effacer mes données » avec confirmation.
- Exports côté client : PNG 2480 × 3508 (A4 à 300 dpi) et PDF A4 (jsPDF, image HD). Impression A4 via print.css.
- DA « Papier et lumière » de PRISCA (tokens, Fraunces et Figtree auto-hébergées), puis diagramme v1.1 : libellés centrés sur les centroïdes, libellés complets sur desktop et courts sur mobile et sur la fiche, encres `--ik-*D` (contraste mesuré ≥ 4,59:1).
- Accessibilité : focus sur le titre à chaque écran, lien d'évitement, dialogues natifs, cibles ≥ 44 px, reduced-motion, CSP stricte.
- Tests : Vitest (10) et Playwright e2e (14 vérifications). Lighthouse mobile local : 98 à 99 en performance, 100 sur les trois autres catégories.
