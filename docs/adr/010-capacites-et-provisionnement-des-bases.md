# ADR-010 — Capacités des bases et provisionnement par moteur

- **Statut** : proposé — **à confirmer par les essais M0b** (voir `docs/db-capabilities.md`, section « Résultats M0b ») · **Date** : 2026-12-11

## Contexte
Le navigateur parle directement à la base de l'utilisateur (règle 1 : pas de backend maison). Pour chaque moteur il faut savoir : CORS, DDL possible depuis le navigateur ou non, écriture conditionnelle atomique, temps réel, type de clé. Les trois moteurs de la v1 : PocketBase, libSQL/Turso, Supabase. À la date de rédaction, **aucune instance n'a été exécutée** : la matrice est documentée (D), déduite du code (S) ou à tester (T).

## Décision
Interface `StorageAdapter` avec déclaration de capacités (`autoMigrate`, `realtime`, `atomicCas`) et **test de contrat commun**. Statuts visés :

| Moteur | Statut | Provisionnement | CAS | Temps réel |
|---|---|---|---|---|
| PocketBase | **auto-migrable complet** | URL + identifiants superuser (**mémoire seule**) → import additif des collections, règles `@request.headers.x_key`, `batch` activé ; sonde complète | `POST /api/batch` + `UNIQUE(doc_id, rev)` (jamais `PATCH` unitaire : TOCTOU) | SSE natif |
| libSQL/Turso | **auto-migrable complet, sous réserve** du préflight `Authorization` | jeton fourni par l'utilisateur (clé Ed25519 qu'il garde) → DDL idempotent en `batch("write")` | `UPDATE … WHERE rev=? RETURNING` | polling d'un curseur |
| Supabase | **assisté** | 2 temps : script SQL de hash collé une fois (schéma `private`, `has_access()`, RPC `app_schema_version` / `app_apply_migration`), détection auto (`PGRST202`), migrations par RPC avec secret admin saisi à la demande | `PATCH ?rev=eq.N` + `Prefer: return=representation` ; `UNIQUE(id,rev)` → 409 | Broadcast sur topic dérivé de la clé + rattrapage REST |

Règles communes :
- Les identifiants d'administration **ne sont jamais persistés, loggés ni exportés** (règle 8) ; test automatisé qui scanne stockage, logs et exports.
- Supabase : **ne jamais envoyer `Authorization`** ; seulement `apikey` + `x-app-key`.
- Clients minces chargés à la demande (`fetch`/SSE/WebSocket) ; SDK officiels seulement si l'écart de coût le justifie.
- Un moteur dont un prérequis est infirmé par les essais est rétrogradé (« expérimental » ou « proxy obligatoire »), sans bloquer les autres.
- Mixed content : une base en `http://` du réseau local derrière une appli en https exige un reverse proxy HTTPS ; diagnostic explicite dans l'assistant ; Chrome ≥ 142 demande une permission *Local Network Access*.

## Alternatives écartées
- **Edge Function Supabase ou Postgres en TCP direct** : backend (interdit) / impossible depuis un navigateur.
- **Management API Supabase** : PAT = secret de compte dans le navigateur, CORS non documenté.
- **pg-meta Supabase** : refusé hors origine du dashboard.
- **Anonymous sign-ins Supabase** : option v2 (ajoute un toggle manuel dans le dashboard).

## Conséquences
- Un jeton d'exécution libSQL en écriture peut faire `DROP` : à documenter ; Turso Cloud permet des jetons restreints.
- PocketBase : une mauvaise clé renvoie une liste vide en 200 ; le diagnostic sonde un enregistrement témoin.
- Provenance du binaire PocketBase 0.43.1 (autre hébergeur que GitHub) non vérifiée : on cible 0.40.6 vérifiable par `checksums.txt` et on documente la version testée.
