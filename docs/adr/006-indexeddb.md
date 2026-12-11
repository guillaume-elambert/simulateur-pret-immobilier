# ADR-006 — Stockage local : IndexedDB

- **Statut** : proposé · **Date** : 2026-12-11

## Contexte
Mode local : aucune donnée ne quitte le navigateur (SPEC §7.1). Il faut aussi un cache pour le snapshot des communes (ADR-001) et, plus tard, un miroir local + outbox pour les bases distantes (ADR-015). Les données portent un `data_version` et des migrations additives (règle 7).

## Décision
**`idb`** (≈ 1 Ko gz), enveloppe promesse d'IndexedDB, derrière l'interface `StorageAdapter` (`LocalAdapter`). Migrations de schéma et de données **maison**, obligatoires de toute façon pour `data_version` (upcasters purs et testés).
- Stockage persistant demandé (`navigator.storage.persist()`), état affiché dans les réglages.
- Magasins : `meta`, `profiles`, `simulations`, `_migrations`, plus `cache` (snapshot des communes) séparé des données utilisateur.
- **Seules les entrées sont persistées** (ADR-016).

## Alternative écartée
**Dexie 4** (≈ 30 Ko gz) : son propre versionnage de schéma double notre mécanisme de migrations et de `data_version`.

## Conséquences
- Le même contrat de tests (`StorageAdapter`) s'applique au local et aux moteurs distants.
- L'origine partagée avec un autre site (même `localStorage`/IndexedDB) est un risque : d'où le sous-domaine dédié (ADR-012).
