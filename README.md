# Ikigai

Parcours guidé en français pour dessiner son ikigai : 4 dimensions, des sections optionnelles, une synthèse avec un diagramme et une phrase, une checklist, puis une fiche A4 à télécharger en PDF ou en PNG.

V2 : suggestion IA facultative (Google Gemini), invitation chiffrée de bout en bout pour recueillir le regard de ses proches, bouton « Partager avec mes camarades ».

## Confidentialité
- **Pas de compte, pas de base de données de réponses.** Le parcours reste un site statique ; deux petites fonctions serverless (`/api/insight`, `/api/invites`) sont facultatives : sans elles, le site fonctionne comme en V1.
- Les réponses sont enregistrées **uniquement dans le navigateur**, sous la clé `localStorage` `ikigai.v1`. La sauvegarde est automatique : 300 ms après chaque saisie, et quand on ferme ou masque l'onglet. Les onglets ouverts restent synchronisés grâce à l'événement `storage`.
- Les exports PDF et PNG sont **générés sur l'appareil** (html-to-image et jsPDF, chargés à la demande). La fiche ne porte plus de mention de confidentialité (V2) ; l'explication reste sur le site.
- Il n'y a ni analytics, ni tracker, ni police ou script tiers. Polices auto-hébergées dans `public/fonts/`. CSP stricte injectée au build (`default-src 'self'`, `connect-src 'self' data: blob:` : le navigateur ne parle qu'au même domaine), `referrer: no-referrer`.
- **IA (facultative)** : rien n'est envoyé sans un clic sur « Générer avec l'IA » ou « Rédiger avec l'IA » et un consentement explicite (révocable dans le sommaire). Sont envoyés à Google Gemini : les réponses, éléments clés, étiquettes et retours de l'entourage (y compris les réponses déchiffrées des proches, **sans leurs prénoms**). Jamais le prénom ni le nom. La fonction ne stocke ni ne journalise aucun contenu (journal : code d'erreur seulement) et appelle Gemini avec `store: false`.
- **Invitation des proches (facultative)** : chiffrement de bout en bout, détaillé plus bas. Le serveur ne stocke que des blobs illisibles, 30 jours au plus.
- Le bouton **« Effacer mes données »** (accueil, sommaire, fiche) demande une confirmation, **supprime l'invitation et ses réponses chiffrées du serveur**, puis toutes les clés `ikigai.*` du navigateur. Hors ligne, l'effacement local a lieu quand même et le message indique la date d'expiration automatique côté serveur.
- « Partager avec mes camarades » partage seulement l'adresse publique du site (`src/lib/config.ts`, prévue : `https://ikigai-me.vercel.app`), jamais les réponses : Web Share API, sinon presse-papiers, sinon `execCommand('copy')`, sinon lien affiché à copier.
- La fiche exportée ajoute une 2e page « Ce que disent mes proches » quand des réponses ont été reçues par le lien.

## Invitation chiffrée des proches
1. Dans l'étape « Demande à ton entourage », « Créer mon lien d'invitation » génère dans le navigateur (WebCrypto) un `inviteId` (16 octets), une clé AES-GCM 256 bits et un `readToken` (32 octets). Seuls l'`inviteId` et le **hash SHA-256** du `readToken` sont envoyés (`POST /api/invites`).
2. Le lien est `/ami/#<inviteId>.<clé>`. Le fragment (`#…`) n'est jamais transmis au serveur par le navigateur ; il n'apparaît dans aucune requête (vérifié en e2e).
3. Sur `/ami`, la personne répond sans compte ; tout est facultatif (prénom ou lien avec la personne, puis les 5 questions ; il faut seulement au moins une réponse pour envoyer). Les réponses sont chiffrées dans son navigateur (AES-GCM, IV aléatoire de 12 octets, `inviteId` en données authentifiées) puis envoyées en `{ iv, ct }` via `POST /api/invites/<id>`. Rien n'est gardé sur son appareil après l'envoi.
4. L'utilisateur·rice récupère les blobs (`GET /api/invites/<id>`, en-tête `Authorization: Bearer <readToken>`, comparé au hash en temps constant), les **déchiffre localement** et les fusionne dans la synthèse, section « Ce que disent mes proches ». Chaque réponse peut être retirée.
5. `DELETE /api/invites/<id>` (même secret) efface l'invitation et ses réponses. « Effacer mes données » l'appelle aussi.

Stockage (clés Redis) : `ik:inv:<id>` = `{ h: sha256(readToken), exp }`, `ik:res:<id>` = liste de `{ iv, ct, at }` (`at` arrondi à la minute). TTL 30 jours sur les deux. Limites : 50 réponses par invitation, blob ≤ 12 000 caractères (≈ 6 000 caractères en clair), corps ≤ 16 Ko, débit par IP en mémoire (création 10/h, dépôt 10/10 min, lecture 60/10 min). Un `GET` sans secret dit seulement si le lien est encore ouvert (page `/ami`).

### Stockage : ce qu'il faut activer
Le code utilise l'API REST d'**Upstash Redis** (aucune dépendance). Il lit `KV_REST_API_URL` et `KV_REST_API_TOKEN` (variables injectées par l'intégration Vercel Marketplace « Upstash for Redis »), ou `UPSTASH_REDIS_REST_URL` et `UPSTASH_REDIS_REST_TOKEN`. **Tant qu'elles n'existent pas, `GET /api/invites` répond `{ available: false }` : le bloc d'invitation est masqué et l'étape entourage fonctionne comme en V1** (notes personnelles).

**18 oct. 2026 : Jean-Marc a connecté Upstash for Redis** ; Vercel injecte `KV_REST_API_URL`, `KV_REST_API_TOKEN` (et `KV_URL`, `REDIS_URL`, `KV_REST_API_READ_ONLY_TOKEN`, inutilisées) en Preview **et** Production. Ces variables sont de type *Sensitive* : `vercel env pull` ne renvoie que `[SENSITIVE]`, on ne peut donc pas tester le vrai Redis depuis la box avec elles. Test réel prévu : `tests/redis-live.test.ts` (ignoré sans variables).

Historique : le store n'avait d'abord pas été créé : l'installation de l'intégration Upstash demande d'accepter les conditions de la Marketplace et d'Upstash. Pour l'activer, avec l'accord de Jean-Marc : Vercel → projet `ikigai` → Storage → Upstash for Redis → plan gratuit → connecter le projet (environnement Preview d'abord), puis redéployer la preview.

## Architecture
```
src/
  lib/content.ts       Questions, sections optionnelles, checklist, libellés du diagramme (CIRCLE_LABELS…)
  lib/store.ts         État, validation, persistance localStorage, effacement, placement des éléments clés
  lib/steps.ts         Liste ordonnée des écrans (adressables par #id, le bouton retour fonctionne)
  lib/exporter.ts      Export PNG 2480×3508 et PDF A4 (chargé à la demande)
  lib/ai.ts            Client /api/insight, données envoyées (payloadFor), partage du site
  lib/invite-crypto.ts Chiffrement AES-GCM, secrets, fragment #id.clé (navigateur et Node)
  lib/invites.ts       Client /api/invites (création, lecture + déchiffrement, suppression, dépôt)
  components/          Diagram, Sheet, Sentence, AiPanel, Invite (bloc d'invitation, « Ce que disent mes proches »), ui
  ami/                 Page /ami (entrée Vite séparée : ami/index.html)
  styles/              tokens.css (DA PRISCA), app.css, print.css
api/insight.mjs        Fonction Vercel → server/insight.mjs (Gemini)
api/invites/           Fonctions Vercel → server/invites.mjs (boîte aux lettres chiffrée) + server/kv.mjs (Upstash REST / mémoire)
```
Stack : Vite 8, React 19 et TypeScript (build statique multi-pages dans `dist/`), fonctions Node sans dépendance. Détails de design et de motion : `docs/DESIGN.md`.

## IA : ce qu'il faut côté clé
- La clé est lue uniquement côté serveur dans `process.env.GEMINI_API_KEY` ; modèle par défaut `gemini-3.8-flash`, surcharge possible avec `GEMINI_MODEL`. Sans clé, `GET /api/insight` répond `{ available: false }` et les boutons IA sont masqués.
- **18 oct. 2026 : `GEMINI_API_KEY` ajoutée sur Vercel pour Preview uniquement** (type Secret, toutes les branches). Production : pas encore, il faut l'accord de Jean-Marc (`npx vercel env add GEMINI_API_KEY production`).
- Limites : entrée ≤ 32 Ko, délai 20 s, 5 requêtes / 10 min / IP (en mémoire, par instance).

## Développement
```bash
npm install
npm run dev              # http://localhost:5173 (sans API)
npm test                 # Vitest : stockage, API IA (Gemini simulé), invitations (chiffrement, expiration, limites)
npm run build
npm run serve:test       # dist/ + vraies fonctions /api avec Gemini et Redis simulés, http://localhost:4173
npm run e2e              # Playwright V1 : stockage, effacement, exports PNG/PDF, aucune requête externe
npm run e2e:v2           # Playwright V2 : IA + consentement, invitation chiffrée de bout en bout, suppression, fiche 2 pages
npm run e2e:share        # Partage : Chromium, WebKit, mobile (npx playwright install webkit)
npm run sheet:proches    # captures et exports d'exemple de la fiche avec les proches
npm run screens          # captures docs/screens/ + exports d'exemple docs/export-sample/
node scripts/contrast.mjs
```
`scripts/serve.mjs` (`REAL_AI=1` : vrai Gemini avec la clé de l'environnement, jamais écrite) désactive les limites de débit pour les tests répétés (`STRICT_LIMITS=1` pour les garder), `NO_STORE=1` simule l'absence de stockage, `NO_AI=1` l'absence de clé. Chrome : `/opt/google/chrome/chrome` (variable `CHROME=…`). Les données d'exemple sont fictives (« EXEMPLE · données fictives »).

## Production (18 oct. 2026, accord de Jean-Marc)
- V2 (commit `306219b`) en production : déploiement `dpl_6evg1U3YLY2SuM982kpieYGsBgnL`, publique sur **https://ikigai-me.vercel.app** (domaine du projet) et `ikigai-neon.vercel.app`.
- `GEMINI_API_KEY` en Preview et Production (Secret). Upstash : `KV_REST_API_URL` / `KV_REST_API_TOKEN` en Preview et Production.
- Note : un alias posé seulement avec `vercel alias set` restait derrière Vercel Authentication (302 vers SSO) ; il est public une fois ajouté comme domaine du projet (`vercel domains add ikigai-me.vercel.app ikigai`), sans changer la protection.
- Vérification publique : `PUBLIC_BASE=https://ikigai-me.vercel.app npx vitest run tests/public-live.test.ts` (cycle d'invitation réel puis suppression, appel IA minimal).

## Déployer (preview uniquement)
Depuis la V2, on déploie la **racine du projet** (et non plus `dist/`) pour inclure les fonctions `api/`. `vercel.json` fixe le build (Vite, `npm run build`, sortie `dist`) sans modifier les réglages du projet.
```bash
npx vercel deploy --target preview --token "$VERCEL_TOKEN" --yes
npx vercel inspect <url> --token "$VERCEL_TOKEN"   # doit indiquer target: preview
```
> **Constaté le 18 octobre 2026 (CLI 64.5.0) :** même avec `--target preview` et un projet lié au préalable, le **premier** déploiement du projet « ikigai » est parti en **production**, avec l'alias public `ikigai-neon.vercel.app`. Les déploiements suivants doivent être vérifiés avec `vercel inspect`.

Ne jamais utiliser `--prod`, `promote` ni `alias` sans l'accord de Jean-Marc. Ne pas modifier la protection Vercel.

## Contenu
Les questions reprennent le guide de cours transmis par Jean-Marc, à peine reformulées (écriture inclusive « doué·e », « épanoui·e » en V2). Aucune agence ni aucun logo tiers n'est cité.
