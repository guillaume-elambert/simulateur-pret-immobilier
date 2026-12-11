# ADR-002 — Règles réglementaires en données versionnées

- **Statut** : proposé · **Date** : 2026-12-11

## Contexte
Barèmes instables en 2026 (PTZ, MaPrimeRénov', DMTO, usure trimestrielle, plafonds révisés chaque 1er janvier ou chaque mars). La règle non négociable n°2 interdit tout chiffre réglementaire en dur ; la règle n°3 interdit d'inventer. L'inventaire (`docs/rules-inventory.md`) montre aussi que beaucoup de valeurs sont secondaires ou `unverified`.

## Décision
- Tout chiffre, plafond, taux, barème et condition vit dans `src/rules/data/*.json`, **un fichier par règle**, avec `versions[]` datées : `validFrom`, `validTo`, `verifiedAt`, `sources[]` (URL + date de lecture), `confidence` (`official` | `secondary` | `unverified`), `paidAt`, et `legalRef` (article de loi, vide tant que non lu à la source).
- Les évaluateurs TypeScript purs (`src/rules`) lisent ces données via `getRuleVersion(id, date)` ; la **date de référence est un paramètre du moteur** (jamais `Date.now()` dans `domain`/`engine`/`rules`).
- Chaque aide renvoie `{ eligible, amount, reasons[], steps[], sources[], confidence, paidAt }` ; l'UI explique toujours le calcul.
- Au-delà de la dernière `validTo` lue, ou si une règle est expirée/incertaine : affichage « barème à confirmer », jamais de valeur silencieuse. Une règle `unverified` s'affiche comme telle et figure dans le compte rendu.
- Script `rules:check` en CI : échoue si `sources`, `verifiedAt`, `confidence`, `validFrom` manquent ; avertit sur les `validTo` dépassées ; vérifie la cohérence (pas de trous ni de chevauchements entre versions).
- Ajout ou modification d'une valeur : **uniquement** via le skill `aides-immo-fr`.
- Les saisies libres (CEE, aides locales, taux de taxe d'aménagement, frais annexes de construction) sont des **entrées utilisateur** avec champ « source », pas des règles.

## Alternatives écartées
- **Constantes dans le code TypeScript** : interdit par CLAUDE.md, mélange données et logique, rend la veille réglementaire impossible à auditer.
- **API de règles distante** : suppose un backend (interdit) ou une dépendance tierce non maîtrisée.

## Conséquences
- Pas de version de barèmes stockée dans les fiches (ADR-016) : toute mise à jour des JSON se répercute à l'ouverture suivante, sans migration.
- L'agent `veille-reglementaire` compare ces JSON aux sources officielles à chaque début d'année et avant mise en production.
- Les cas d'or (≥ 3 par aide, avec source et date) accompagnent chaque règle.
