# Lighthouse mobile (local, build de production servi par vite preview)

Mesuré le 18 octobre 2026 avec Lighthouse 12.8.2, profil mobile par défaut (Moto G Power émulé, réseau 4G lent simulé), Chrome headless, sur http://localhost:4173. Les écrans internes sont mesurés sans données (premier passage).

| Écran | Performance | Accessibilité | Bonnes pratiques | SEO | LCP | TBT | CLS |
|---|---|---|---|---|---|---|---|
| accueil | 98 | 100 | 100 | 100 | 2.3 s | 0 ms | 0 |
| accueil | 98 | 100 | 100 | 100 | 2.3 s | 20 ms | 0 |
| accueil | 98 | 100 | 100 | 100 | 2.3 s | 0 ms | 0 |
| question | 99 | 100 | 100 | 100 | 1.8 s | 0 ms | 0 |
| synthese | 98 | 100 | 100 | 100 | 2.1 s | 0 ms | 0.019 |
| fiche | 98 | 100 | 100 | 100 | 2.3 s | 10 ms | 0.001 |

La preview Vercel n'est pas mesurable telle quelle : elle est protégée par Vercel Authentication, et Vercel y ajoute un en-tête `x-robots-tag: noindex` qui ferait baisser le score SEO. Ces chiffres valent pour le site une fois publié.
