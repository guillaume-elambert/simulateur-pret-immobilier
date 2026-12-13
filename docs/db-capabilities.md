# Capacités des bases de données depuis un navigateur

Date : 2026-12-11. Rapports d'origine : [07 PocketBase + libSQL](research/07-pocketbase-libsql.md), [08 Supabase](research/08-supabase.md). Décisions : ADR-010 (capacités et provisionnement), ADR-011 (appairage), ADR-015 (synchronisation).

**Niveaux de preuve** : **D** documenté · **S** déduit du code source (tag lu) · **Dd** déduit de la doc · **T** à tester empiriquement · **✔ vérifié** / **✘ infirmé** = résultat d'un essai réel (section « Résultats M0b », vide tant que les essais n'ont pas eu lieu).

> État au moment de l'écriture : **aucune instance n'a encore été exécutée** (Docker/Podman/colima absents ; les essais utilisent des binaires, voir « Protocole M0b »). Tout ce qui suit est donc D/S/Dd/T, jamais « vérifié ».

## 1. Matrice

| Capacité | PocketBase | libSQL / Turso (sqld) | Supabase (cloud et auto-hébergé) |
|---|---|---|---|
| **Version / binaire** | v0.40.6 (GitHub, 2026-10-23). Le site annonce v0.43.1 hébergé sur un autre domaine : **provenance, checksum et ruptures 0.41–0.43 non vérifiés** | sqld v0.24.32 (2025-02-14, assets `aarch64-apple-darwin.tar.xz` + `.sha256`) ; dépôt actif mais dernière release serveur ancienne ; `turso dev` pour le local | CLI v3.6.0 ; clés `sb_publishable_` / `sb_secret_` (non-JWT) ; clés legacy dépréciées début 2027 ; depuis le **2026-10-30** les nouvelles tables `public` ne sont plus exposées sans `GRANT` explicite |
| **CORS** | `*` par défaut, `--origins` pour restreindre ; le préflight **reflète** `Access-Control-Request-Headers`, méthodes GET/HEAD/PUT/PATCH/POST/DELETE, pas de `Max-Age` (D/S v0.40.6, T sur 0.43) | `CorsLayer` « Any », non réglable ; **`*` ne couvre pas `Authorization`** (règle Fetch) → un préflight avec `Bearer` peut être refusé sans reverse proxy (issue libsql#2161) ; Turso Cloud : non documenté (S/**T critique**) | PostgREST reflète les en-têtes (D) ; Envoy auto-hébergé : `allow_headers "*"` donc même réserve sur `Authorization` ; Kong reflète ; **cloud : aucun en-tête observé** (Dd/T). Parade : ne **jamais** envoyer `Authorization`, utiliser `apikey` + `x-app-key` |
| **DDL depuis le navigateur** | **Oui**, jeton superuser : `POST /api/collections`, `PUT /api/collections/import` (additif, `deleteMissing=false`), `/api/sql` déconseillé (D) | **Oui**, SQL arbitraire via `/v2/pipeline` (ou v3) avec le même jeton que les données ; un statement par `execute`, `sequence` pour plusieurs (D) | **Non** avec la clé publique. pg-meta refusé hors origine du dashboard ; Management API : PAT + CORS non documenté. **Seule voie navigateur : RPC `SECURITY DEFINER` créée par un script SQL collé une fois** (D/Dd) |
| **Écriture conditionnelle atomique (CAS)** | `PATCH` unitaire : règle évaluée **avant** l'écriture (TOCTOU, S). **`POST /api/batch`** = transaction unique (D, timeout 3 s) + index `UNIQUE(doc_id, rev)` sur une table de révisions append-only (S/T) | **Oui** mono-statement : `UPDATE … WHERE rev=? RETURNING` / `affected_row_count` (D) ; `batch("write")` = `BEGIN IMMEDIATE` avec rollback (D) | **Oui** : `PATCH ?id=eq.X&rev=eq.N` + `Prefer: return=representation` (corps vide = conflit, READ COMMITTED réévalue le WHERE) ; `UNIQUE(id,rev)` → 409 ; RPC avec `raise sqlstate 'PGRST'` détail `{"status":409}` (D/Dd/T) |
| **Temps réel** | **Natif SSE** : `GET /api/realtime` + `POST` d'abonnement, règles appliquées, reconnexion auto ; coupure serveur après 5 min sans message ; HTTP/1.1 limité à 6 connexions par domaine (D) | **Non stable** : `/beta/listen` = aperçu, absent d'AWS Free/Developer/Scaler, Bearer (pas d'`EventSource` natif) → **polling** d'un curseur (D/S) | **Broadcast** (canal public sur topic dérivé de la clé) + rattrapage REST ; **Postgres Changes inutilisable** avec accès par en-tête (policy non évaluable côté Realtime, T) ; connexions publiques 24 h max ; Free : 200 connexions, 100 msg/s, 2 M messages/mois (D) |
| **Accès sans compte (« clé = accès »)** | Règles API : `@request.headers.x_key = "…"`. ⚠ mauvaise clé = **liste vide 200** (ressemble à une base vide → le diagnostic doit sonder un enregistrement témoin) ; create 400 ; update/delete/view 404 (D) | JWT EdDSA signé par le propriétaire (clé privée jamais dans la SPA) ; `--read-only`, expiration, permissions par table : Cloud seulement ; **un jeton en écriture peut `DROP`** (D/S) | RLS `using ((select private.has_access()))` qui hache `x-app-key` ; **hash stocké, jamais la clé** ; secret admin séparé, jamais persisté (Dd) |
| **Contenu mixte (page https → base http)** | Reverse proxy HTTPS requis ; `localhost`/`127.0.0.1` sont des origines « potentiellement fiables » ; Chrome ≥ 142 : invite *Local Network Access* ; Safari bloque tout contenu mixte (D/T) | idem (sqld écoute en `127.0.0.1:8080`, TLS natif non confirmé) | idem |
| **Client d'exécution** | `fetch` + SSE, aucune dépendance | `fetch` (Hrana over HTTP) ; `@libsql/client/web` seulement si le coût le justifie | `fetch` + WebSocket Phoenix maison, ou `realtime-js` ≈ 17 Ko gz ; `supabase-js` ≈ 58 Ko gz (écarté) |
| **Statut visé v1** | **Auto-migrable complet** | **Auto-migrable complet, sous réserve** du test préflight `Authorization` (sinon proxy obligatoire ou « expérimental ») | **Assisté** (script SQL de hash collé une fois + détection automatique) |

## 2. Stratégies d'auto-provisionnement

**Règle 8 du projet** : un identifiant d'administration n'est **jamais** persisté, loggé ni exporté ; il vit en mémoire le temps de l'opération.

### PocketBase
1. Le propriétaire lance PocketBase, crée le superuser en CLI (`pocketbase superuser create`), place l'instance derrière un reverse proxy HTTPS avec `--origins=https://<origine de l'appli>`.
2. L'assistant reçoit URL + identifiants superuser (mémoire seule), s'authentifie sur `_superusers/auth-with-password`.
3. Il génère un secret 256 bits (WebCrypto), `PUT /api/collections/import` (collections `documents`, `revisions` avec `UNIQUE(doc_id, rev)`, règles contenant le secret), active `batch` (`PATCH /api/settings`).
4. La « clé » donnée à l'utilisateur = URL + secret, dans le **fragment** `#k=` (jamais envoyé au serveur).
5. Sonde : schéma relu ; créer/lire/supprimer un enregistrement ; mauvaise clé (liste vide 200, create 400) ; CAS par batch ; événement SSE reçu. Le jeton superuser est jeté.
6. **CAS imposé via `/api/batch`**, jamais via `PATCH` unitaire.

### libSQL / sqld
1. Le propriétaire génère une paire Ed25519 et lance sqld avec la clé publique ; il signe lui-même un JWT (la clé privée ne va jamais dans la SPA).
2. La SPA exécute un DDL idempotent (`CREATE TABLE IF NOT EXISTS`, `_migrations`, `PRAGMA user_version`) en `batch("write")`, vérifie `sqlite_master`, fait une écriture/lecture sonde.
3. Turso Cloud : l'utilisateur crée compte, base et jeton ; jeton full-access pour le DDL, puis jeton restreint (`-p`, expiration) pour l'exécution.
4. **Réserve** : préflight `Authorization` à tester dans un vrai navigateur ; sinon proxy qui répond aux `OPTIONS` avec `Allow-Headers: Authorization, Content-Type`.

### Supabase (2 temps)
1. **Temps 1** : l'assistant génère clé d'accès + secret admin dans le navigateur, ne produit qu'un **script SQL de hash** (schéma `private`, `has_access()`, `app_schema_version`, `app_apply_migration`, `GRANT`/RLS) ; l'utilisateur le colle une fois dans l'éditeur SQL. Le secret admin est affiché une seule fois.
2. **Temps 2** : détection automatique (`rpc/app_schema_version`, `PGRST202` = script non exécuté), puis migrations par RPC avec le secret admin saisi à la demande (jamais persisté), checksum par migration, verrou anti-concurrence, compteur d'échecs anti brute-force (retour de valeur et non exception, sinon le rollback efface le compteur), **verrou à usage unique** (`migrations_sealed`) une fois les migrations terminées.
3. Temps réel : topic `sha256("rt:"+clé)`, notification `{id, rev}` après un CAS réussi, rattrapage REST `updated_at > since` à la reconnexion.
4. Option v2 (si RLS natif et Postgres Changes souhaités) : Anonymous sign-ins + table `members` + RPC `redeem(clé)` ; ajoute un toggle manuel dans le dashboard.
5. Risques : le secret est l'unique barrière (fuite par historique/lien/logs) ; `app_apply_migration` exécute du SQL arbitraire en tant que `postgres` ; pause du plan Free après 7 jours sans activité ; changement de clés début 2027 (accepter les deux formats).

## 3. Modèle commun d'écriture

`putIfRev(id, baseRev, data) → { ok, rev } | { conflict, current }` ; **test de contrat** : 8 à 20 écritures parallèles avec le même `baseRev` ⇒ exactement 1 succès, sur chaque moteur, sur une vraie instance. **Seules les entrées sont écrites** (ADR-016) : aucune colonne de résultat.

## 4. Protocole M0b (sans Docker)

Chaque téléchargement est annoncé (nom, source, taille) avant exécution, placé dans son propre dossier du scratchpad, et vérifié par empreinte.

1. **PocketBase v0.40.6** `darwin_arm64` + `checksums.txt` (GitHub). Superuser en CLI, `serve --http=127.0.0.1:8090 --origins=<origine test>`.
2. **sqld v0.24.32** `aarch64-apple-darwin` + `.sha256` (GitHub). Paire Ed25519, `--auth-jwt-key-file`, JWT signé en Node sans dépendance.
3. **Préflights `curl`** avec `Origin`, **puis `fetch` depuis une vraie page HTTPS** (curl ne vérifie pas la règle `Authorization`/`*` : c'est le test décisif pour sqld).
4. **CAS concurrent ×200** : 8 écritures parallèles même `baseRev` ; PocketBase en `PATCH` unitaire (confirmer le TOCTOU) puis en `batch` ; sqld `UPDATE … RETURNING` ; attendu : exactement 1 succès.
5. **SSE PocketBase** (`curl -N`, abonnement avec en-têtes) ; `/beta/listen` sur sqld.
6. **Contenu mixte** depuis une page https : `localhost`, `127.0.0.1`, IP LAN, Chrome/Firefox/Safari.
7. **Supabase** : non testé en local ; CI GitHub Actions (`supabase/setup-cli` épinglé + `supabase start`) en M1/M5, ou projet cloud Free si l'utilisateur en crée un.

## 5. Résultats M0b (2026-12-11, partiels)
Binaires officiels vérifiés par SHA-256 (PocketBase 0.40.6 darwin_arm64 ; sqld 0.24.32 aarch64-apple-darwin), instances locales sur 127.0.0.1, navigateur = volet intégré de l'app (Chromium 156).
- **PocketBase ✔** : préflight reflète les en-têtes demandés ; règle `x_key` : mauvaise clé = liste 200 vide, create 400, view/update 404 ; **`PATCH` unitaire NON atomique** (200 tours × 8 écritures : 154 tours avec ≥ 2 succès) ; **`POST /api/batch` : exactement 1 succès sur 200 tours** ; `UNIQUE(docId,rev)` seul : 1 succès sur 200 ; **SSE ✔** : événements reçus uniquement avec `options.headers` portant la bonne clé.
- **sqld ✔** : JWT EdDSA OK (401 sans jeton), DDL idempotent depuis le client OK, **CAS `UPDATE … RETURNING` : exactement 1 succès sur 200 tours**, jeton `ro` refusé en écriture (403), jeton `rw` peut `DROP` (risque confirmé). Préflight : `allow-headers: *` ; **depuis Chromium 156, `Authorization` passe avec ce joker** (contrôle : CORS bien appliqué). Firefox et Safari **non testés**.
- **Contenu mixte ✘/inconclu** : depuis une page https, tous les `fetch` vers `127.0.0.1`/`localhost` échouent en < 2 ms dans le volet intégré (sans CSP ni message), sans doute blocage LNA de ce navigateur embarqué ; à rejouer dans Chrome/Firefox/Safari réels.
- **Non fait** : `/beta/listen` sqld, IP LAN. (Supabase : voir §7.)

## 6. Résultats libSQL en implémentation (2026-12-13)
`sqld` 0.24.32 (macOS arm64, `.sha256` vérifié), Hrana 3 sur HTTP (`/v3/pipeline`), Chromium, Firefox et WebKit de Playwright. Détail et limites : ADR-010 §« Avancement : libSQL ».
- **Préflight `Authorization`** : `allow-headers: *` ; la requête avec `Bearer` **passe sur les trois moteurs**, mais **Firefox avertit qu'il refusera bientôt ce joker** pour `Authorization`. Parades non implémentées : reverse proxy qui liste l'en-tête, ou Hrana WebSocket (jeton dans le message `hello`, même port, poignée de main vérifiée).
- **CAS** : transaction `BEGIN IMMEDIATE` / `UPDATE … WHERE rev = ?` / journal `WHERE changes() = 1` / `COMMIT` en une requête : 1 gagnant sur 12 écritures parallèles, 5 manches. Erreurs d'un `sqld` : 401 (jeton absent ou invalide), 403 (jeton `ro` qui écrit), 200 + erreur dans le résultat pour le SQL, 404 sans en-têtes CORS pour un chemin inconnu.
- **DDL** : transactionnel (une migration qui échoue à mi-chemin ne laisse rien) ; le jeton qui écrit peut aussi `DROP` : pas d'identifiant d'administration distinct.
- **Pas testé** : Turso Cloud.

## 7. Résultats Supabase en implémentation (2026-12-13)
Pile locale de la CLI 3.6.0 (Postgres 17, PostgREST, Realtime, Kong ; macOS arm64 via colima), Chromium de Playwright. Détail et limites : ADR-010 §« Avancement : Supabase ».
- **Préflight** : Kong répond `Access-Control-Allow-Headers: apikey,x-app-key,content-type,prefer` (il **reflète** les en-têtes demandés) : `x-app-key` passe, `Authorization` n'est jamais envoyé (donc pas de risque de joker comme pour sqld).
- **`apikey`** : la passerelle **locale** accepte n'importe quelle valeur (200) ; le rôle reste `anon`. Le contrôle d'accès réel est la sécurité par ligne sur `x-app-key`.
- **Droits par défaut** : toute nouvelle table de `public` est accordée en entier à `anon` et `authenticated` (y compris `DELETE` et `TRUNCATE`, que la sécurité par ligne ne couvre pas pour `TRUNCATE`) : à retirer explicitement.
- **CAS** : `PATCH` conditionnel + déclencheur de journal dans la même transaction : 1 gagnant sur 12, 5 manches. **DDL** : transactionnel via une fonction `security definer`.
- **Broadcast** : `realtime.send` depuis un déclencheur ; 80 annonces sur 80, 7 à 35 ms ; l'annonce précède la visibilité de l'écriture (d'où la répétition). Topic dérivé de la clé : un autre détenteur de clé n'entend rien.
- **Cache de schéma PostgREST** : les nouvelles tables et fonctions ne sont visibles qu'après un court délai (`notify pgrst, 'reload schema'` l'accélère) ; une fonction supprimée répond `3F000`/`42883` tant que le cache est périmé.
- **Pas testé** : Supabase Cloud, auto-hébergement `docker compose`, Safari, Firefox.

