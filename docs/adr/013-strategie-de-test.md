# ADR-013 — Stratégie de test

- **Statut** : proposé · **Date** : 2026-12-11

## Contexte
Montants et aides doivent être vérifiables ; la synchro ne doit jamais perdre de données ; l'UI doit être accessible et vérifiée dans six configurations (desktop/mobile × clair/sombre × FR/EN).

## Décision
- **Vitest 5** : unitaires du moteur et des règles ; **cas d'or sourcés** (≥ 3 par aide, avec origine, date et résultat consignés) ; **tests de propriétés** (`fast-check`) pour l'amortissement.
- **Contre-vérification indépendante** par le sous-agent `verif-calculs` (autre méthode, Python `Decimal`) après toute modification de `src/engine` ou `src/rules`, et avant de déclarer un jalon terminé.
- **Playwright + `@axe-core/playwright`** : E2E en mode local, accessibilité AA, captures 2×2×2.
- **`msw`** pour mocker les API de recherche de commune et de zonage.
- **Contrat `StorageAdapter`** exécuté sur des **vraies instances** : binaires PocketBase et libSQL en local, Supabase via la CLI dans GitHub Actions ; 8 à 20 écritures parallèles avec le même `baseRev` ⇒ exactement 1 succès ; scénario à **deux clients**.
- **Garde-fous ADR-016** : aucune clé de résultat écrite par un adaptateur ou un export ; `persist → reload → recompute = compute` ; modifier un JSON de règles ou le snapshot change le résultat d'une fiche déjà enregistrée sans migration.
- **Garde-fou secrets** : un test scanne stockage, logs et exports à la recherche d'identifiants d'administration ou de clés.

## Alternative écartée
**jsdom seul pour l'E2E** : ne couvre ni layout, ni thème, ni service worker, ni accessibilité réelle.

## Conséquences
- Les cas d'or datés doivent être rafraîchis quand un simulateur de référence change (ex. le simulateur de notaires.fr applique encore l'ancien barème d'émoluments : jamais un oracle sur ce point).

## Avancement (2026-12-13) : E2E
`@playwright/test` est en place (`pnpm test:e2e`, `playwright.config.ts`, `e2e/`) : scénarios en mode local et contre un PocketBase jetable. Le navigateur est celui que `playwright install chromium` fournit, ou un Chromium existant désigné par `PW_BROWSER`. Job CI `e2e` ajouté (**non exécuté à ce jour**, à confirmer au premier push). `@axe-core/playwright` et les captures 2×2×2 automatisées ne sont **pas** encore faits.
