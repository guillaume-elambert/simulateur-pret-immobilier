# ADR-009 — Validation et modèle de données portable

- **Statut** : proposé · **Date** : 2026-12-11

## Contexte
Les simulations doivent être stockables dans IndexedDB ou dans trois moteurs distants, versionnées (`data_version`), fusionnables champ par champ (ADR-015) et partagées par lien. Le foyer est une partie commune réutilisable avec héritage/redéfinition par champ (SPEC §4.1).

## Décision
- **zod 4** pour tous les schémas ; variante `zod/mini` côté UI si le budget l'exige.
- **Modèle portable** (SPEC §7.4) : `meta(key, value)` · `profiles(id, name, data, data_version, rev, updated_at, deleted_at)` · `simulations(id, name, profile_id, data, data_version, rev, created_at, updated_at, updated_by, deleted_at)` · `_migrations(id, checksum, applied_at)`. `data` = JSON.
- **Entrées seulement** (ADR-016) : le schéma de persistance est `.strict()` et ne contient aucun champ dérivé (zone, montant d'aide, mensualité, TAEG, version de barèmes…). `Résultats` est un type distinct, jamais sérialisé vers un adaptateur.
- **Champs plats adressables par chemin** (ex. `property.price`, `loans[<uuid>].rate`) pour permettre la fusion à 3 voies par champ ; les listes sont des tableaux d'objets à identifiants stables (UUID), jamais indexés par position.
- **Héritage du foyer** : chaque champ est `inherited` ou `overridden` ; stockage de la surcharge seulement.
- **`data_version`** : des fonctions « upcaster » pures et testées migrent le contenu ; version supérieure à celle du client → lecture seule + invitation à recharger.
- Identifiants UUID v4/v7 ; suppression logique (`deleted_at`) pour la corbeille et les conflits suppression/modification.
- **Commune** : seul le code INSEE (chaîne de 5 caractères) est stocké (ADR-001).

## Alternative écartée
**valibot** : plus léger, mais deux écosystèmes à maintenir alors que zod est déjà prescrit par CLAUDE.md.

## Conséquences
- Les migrations de données ne concernent que des entrées ; une évolution de barèmes ou de zonage n'en déclenche jamais.
- Tests : garde-fou « aucune clé de résultat écrite », déterminisme `persist → reload → recompute`.
