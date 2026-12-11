# ADR-014 — Outillage et versions épinglées

- **Statut** : proposé · **Date** : 2026-12-11

## Contexte
Versions lues sur le registre npm le 2026-12-11. TypeScript 7.0.2 est « latest » mais typescript-eslint 8.75 déclare un peer `typescript <6.1.0`.

## Décision
- **pnpm 9** (Node 26.12 disponible en local), lockfile versionné, versions **épinglées** (pas de `^` sur les dépendances d'outillage).
- **TypeScript 6.0.3** (figé tant que typescript-eslint ne supporte pas 7.x), mode `strict` + `noUncheckedIndexedAccess`.
- **ESLint 10 + typescript-eslint 8.75**, **Prettier**, **husky + lint-staged** ; le hook de formatage de `.claude/hooks/format.mjs` devient actif dès que Prettier est installé.
- **Budget de bundle** : JS initial ≤ 200 Ko gzip, contrôlé en CI ; index des communes, graphiques, exports, QR et clients de bases en import dynamique.
- **CI GitHub Actions** : typecheck, lint, test, build, parité i18n, `rules:check`, contrats d'adaptateurs ; `GITHUB_TOKEN` fourni (l'API GitHub non authentifiée est limitée à 60 req/h, limite déjà atteinte pendant la recherche).
- Commits **Conventional Commits** en anglais ; un commit par unité cohérente.
- Commandes consignées dans `CLAUDE.md` à la fin de M1.

## Alternative écartée
**Suivre TypeScript 7.0.x tout de suite** : incompatible avec le linting typé actuel ; on réévalue quand typescript-eslint l'accepte.

## Conséquences
- Mise à jour des dépendances par lots, avec vérification du peer TypeScript/ESLint à chaque montée.
