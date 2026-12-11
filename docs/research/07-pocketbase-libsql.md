# Capacités PocketBase et libSQL

> Rapport brut du sous-agent de recherche (« Capacités PocketBase et libSQL navigateur »), extrait tel quel de sa transcription le 2026-12-11. Non réécrit. Les chiffres sont des synthèses de pages lues par l'agent ; ils restent à contrôler à la source (voir `docs/rules-inventory.md`).

# Matrice de capacités PocketBase et libSQL/Turso depuis une SPA https (recherche en lecture seule, 2026-12-11)

Niveaux : **D** = documenté (doc officielle), **S** = déduit du code source (tag indiqué) ou d'un recoupement, **T** = à tester. Les codes [Pn], [Sn], [Bn], [Tn], [Un] renvoient à l'index des sources en fin de réponse. Je n'ai rien téléchargé ni exécuté.

---

## A) PocketBase

**Version.** La page d'accueil et les docs affichent **v0.43.1**, avec des liens de téléchargement `darwin_arm64` hébergés sur ganigeorgiev.com [P11]. La dernière release GitHub est **v0.40.6** (2026-10-23). Son CHANGELOG annonce que les prochaines releases viendront de ganigeorgiev.com [P12][P13]. Ce site est une SPA vide en lecture HTTP simple. Je n'ai donc pas pu lire le changelog v0.41 à v0.43, et les ruptures éventuelles depuis 0.40.6 sont inconnues.

Ruptures connues en 0.40.x [P13] :
- les commandes qui échouent renvoient désormais un code de sortie non nul ;
- l'en-tête COOP a été ajouté ;
- les contrôles CORS sur les sous-domaines wildcard ont été renforcés.

Fonctions plus anciennes citées par les docs : limiteur de débit (v0.23+), liste blanche d'IP des superusers (v0.38+), API SQL (v0.39+) [P9][P7].

| Capacité | Verdict | Preuve | Niveau |
|---|---|---|---|
| CORS par défaut | oui | Toutes les origines sont autorisées par défaut, réglable avec `--origins` [P10]. `serve.go` donne `["*"]` par défaut [S1]. | D |
| Préflight | oui | Si `AllowHeaders` est vide, le code reflète `Access-Control-Request-Headers`. Les méthodes sont GET, HEAD, PUT, PATCH, POST, DELETE. Il n'y a pas de Max-Age par défaut (un préflight par requête). Aucun `Allow-Private-Network` n'est émis [S2][P15]. | S (tag v0.40.6), T sur 0.43.1 |
| En-tête `Authorization` custom | partiel | Il passe le préflight (reflet). Mais une valeur inconnue ou invalide donne **401** (middleware `pbRejectUnknownToken`) [P10]. Il ne faut donc pas y mettre un secret maison. | D+S |
| Auth superuser | oui | `POST /api/collections/_superusers/auth-with-password` avec `{identity,password}`, puis `Authorization: <token>` [P4][P7]. MFA, liste blanche d'IP et limiteur peuvent bloquer [P9]. | D |
| Création ou modification de schéma | oui, superuser seulement | `POST /api/collections`, `PATCH /api/collections/{id}`, `PUT /api/collections/import` (`deleteMissing=false` par défaut, réponse 204) [P3]. Un client sans droits n'a que les règles. Une règle `null` donne 403 [P1]. | D |
| Migrations | partiel | Les `pb_migrations` JS sont des fichiers serveur, non pilotables depuis le navigateur. L'exécutable précompilé génère un fichier de migration à chaque changement fait via l'API (`--automigrate`) [P8]. `/api/sql` (superuser) existe mais est déconseillé hors debug [P7]. | D |
| Index UNIQUE | oui | `indexes` est un tableau de chaînes SQL, par exemple `CREATE UNIQUE INDEX … ON users (tokenKey)` [P3]. Un index composite est du SQL standard. | D (simple), S/T (composite et format d'erreur) |
| Accès sans compte, « clé = accès » | partiel | Règle vide = public. Une règle texte peut tester `@request.headers.x_key = "…"` (en-têtes en minuscules, `-` devient `_`) ou `@request.query.k` [P1]. Règle non satisfaite : list renvoie 200 vide, create 400, view/update/delete 404 [P1]. Une mauvaise clé ressemble donc à une base vide. Les superusers contournent les règles [P1]. Alternative : jeton d'auth-record non renouvelable à durée choisie (« API keys » via impersonate) [P4][P5], avec la règle `@request.auth.id != ""`. | D (champs), S (le schéma « clé = accès » est mon montage), T |
| Écriture conditionnelle (CAS) | partiel | `/api/batch` s'exécute dans une « single read&write transaction ». Un échec renvoie 400 « Batch transaction failed » avec l'index fautif [P4]. Dans le code, les sous-requêtes tournent sur `txApp` dans `RunInTransaction`, avec les en-têtes de la requête externe clonés. Timeout par défaut : 3 s [S3]. Pour un `PATCH` unitaire, la règle est évaluée par une lecture (`FindRecordById` + filtre) **avant** `form.Submit()` [S4, l.439-464]. Aucune atomicité règle+écriture n'est donc garantie (TOCTOU). `@request.body.f` se compare au champ courant `f` [P1, équivalence de `:changed`]. Aucune arithmétique n'est documentée, donc le client envoie `prevRev`. | D (batch transactionnel), S, T |
| CAS par UNIQUE (docId, rev) sur collection append-only | oui probable | Arbitrage par la contrainte SQLite. Le format de l'erreur (400) reste à voir. | S/T |
| Temps réel | oui | `GET /api/realtime` ouvre le flux SSE et envoie `PB_CONNECT` avec le `clientId`. `POST /api/realtime` fixe les abonnements `coll/*` ou `coll/id`. Le header `Authorization` du POST authentifie le flux (403 si l'auth change). `viewRule` et `listRule` filtrent les événements. `options={"query":…,"headers":{"x-token":…}}` peut alimenter `@request.headers` (contexte `realtime`). Déconnexion serveur après 5 min sans message, reconnexion automatique côté client [P2][P1]. Hors doc : nombre maximal d'abonnements, limites de débit, proxys. | D |
| Proxy et HTTP | partiel | La doc donne un exemple nginx avec `proxy_http_version 1.1`, `Connection ''` et `proxy_read_timeout 360s` [P9]. SSE sur HTTP/1.1 est limité à 6 connexions par domaine et par navigateur (HTTP/2 : environ 100 flux) [B3]. | D |
| http local depuis une page https | partiel | MDN : fetch/XHR en contenu mixte sont bloqués. Les adresses de bouclage sont des origines sûres (inférence pour `fetch`) [B1]. Chrome Local Network Access : invite de permission depuis Chrome 142 pour les requêtes public vers local ou loopback. Exemption du contenu mixte seulement si la destination est connue locale (IP littérales privées, `.local`, `targetAddressSpace`) [B2]. Le nom `localhost`, Safari et Firefox restent à tester. | D/T |
| Clé requise | — | Provisionnement : token superuser. Exécution : aucun, ou secret en en-tête, ou token d'auth-record. | D/S |

### Stratégie d'auto-provisionnement (A)

1. Le propriétaire lance PocketBase et crée le superuser en CLI avec `pocketbase superuser create EMAIL PASS` [P9]. Il le place derrière un reverse proxy HTTPS avec `--origins=https://<user>.github.io`.
2. L'écran de setup de la SPA reçoit l'URL et les identifiants superuser, qu'elle garde **en mémoire seulement**. Elle les envoie à `_superusers/auth-with-password`.
3. Elle génère un secret de 256 bits dans le navigateur. Elle fait `PUT /api/collections/import` (additif) avec la collection, l'index unique et des règles contenant le secret. Elle active `batch` avec `PATCH /api/settings` [P6].
4. La « clé » donnée à l'utilisateur est l'URL plus le secret. Elle peut être placée dans le fragment `#k=`, qui n'est jamais envoyé au serveur.
5. Vérification :
   - `GET /api/collections/<nom>` compare le schéma.
   - Avec le client d'exécution : créer, relire, puis supprimer un enregistrement sonde.
   - Test négatif avec une mauvaise clé : list renvoie 200 vide, create renvoie 400.
   - Une sonde CAS par batch.
   - Un événement SSE reçu.
6. Le token superuser est jeté et n'est jamais persisté ni exporté.

### Protocole de test (A)

PocketBase 0.40.6 est vérifiable par `checksums.txt` (asset GitHub, [P12]). Pour 0.43.1, aucun checksum n'a été trouvé.

```
cd ~/pbtest && B=https://github.com/pocketbase/pocketbase/releases/download/v0.40.6
curl -LO $B/pocketbase_0.40.6_darwin_arm64.zip && curl -LO $B/checksums.txt
shasum -a 256 -c --ignore-missing checksums.txt && unzip pocketbase_0.40.6_darwin_arm64.zip -d pb
./pb/pocketbase superuser create a@t.local 'TestPass-12345' --dir=./d
./pb/pocketbase serve --http=127.0.0.1:8090 --origins=https://u.github.io --dir=./d &
# préflight (attendu : 204 + ACAO + ACAH reflétant x-key ; rien avec Origin: https://evil.example)
curl -si -X OPTIONS 127.0.0.1:8090/api/batch -H 'Origin: https://u.github.io' \
 -H 'Access-Control-Request-Method: POST' -H 'Access-Control-Request-Headers: authorization,content-type,x-key'
T=$(curl -s 127.0.0.1:8090/api/collections/_superusers/auth-with-password -H 'content-type: application/json' \
 -d '{"identity":"a@t.local","password":"TestPass-12345"}' | jq -r .token)
curl -s -X PATCH 127.0.0.1:8090/api/settings -H "Authorization: $T" -H 'content-type: application/json' -d '{"batch":{"enabled":true,"maxRequests":50,"timeout":3,"maxBodySize":0}}'
```

Ensuite, importer une collection `docs` avec les champs `key`, `rev`, `prevRev`, `data`, un index unique sur `key`, et les règles :
- list/view/create/delete : `@request.headers.x_key = "S"` ;
- update : `@request.headers.x_key = "S" && @request.body.prevRev = rev && @request.body.rev > rev`.

Test de CAS concurrent (à répéter environ 200 fois) :
- 8 `PATCH` parallèles avec le même `prevRev`. Si plus d'un répond 200, le TOCTOU est confirmé.
- Les mêmes 8 écritures via `POST /api/batch` (un seul `requests[0]` de type PATCH). Attendu : exactement 1 réponse 200.
- Test de l'unicité `(docId, rev)`.
- Realtime : `curl -N 127.0.0.1:8090/api/realtime`, puis un `POST` d'abonnement avec `options.headers`.
- Mixed content : `fetch('http://127.0.0.1:8090/api/health')` depuis une page https dans Chrome, Firefox et Safari. Refaire avec `localhost` et l'IP LAN.

### Risques (A)
- Secret visible dans le JS/localStorage du client, et dans les logs s'il passe en query (T).
- Pas de révocation par clé.
- Pas de limite par clé, seulement le limiteur global.
- Le CAS en `PATCH` unitaire n'est pas sûr. Il faut imposer le batch.
- Un 404 sur update confond « conflit » et « absent ».
- Provenance du binaire 0.43.1 (nouvel hébergeur).
- Une règle `@request.headers` sur le temps réel est à valider.

---

## B) libSQL / Turso

| Capacité | Verdict | Preuve | Niveau |
|---|---|---|---|
| API HTTP navigateur | oui | `POST /v2/pipeline`, requêtes `execute` et `close`, `Authorization: Bearer`, `baton` [T1]. Le code sqld expose aussi `/v3/pipeline`, `/v3/cursor`, `/v1/*`, `/health`, `/version`, `/dump`, `/beta/listen` [U1]. Spec Hrana 3 [U2]. `@libsql/client` 0.18.0 exporte `./web` (métadonnées npm). La doc indique que `/web` ne gère pas `file:` [T3]. | D/S |
| CORS sqld | oui, non réglable | `CorsLayer` avec origine, méthodes et en-têtes `Any` [U1]. Issue #2161 : réponses `allow-*: *`, sans `Max-Age` [U3]. Un `*` ne couvre pas `Authorization`, qui doit être listé explicitement [B4]. Un préflight avec Bearer peut donc être refusé. Le commentateur de l'issue contourne avec nginx et `Allow-Headers: Authorization, Content-Type`. | S/T (critique) |
| CORS Turso Cloud | inconnu | Non documenté [T1][T6]. | T |
| Format d'auth | oui | sqld : JWT EdDSA (clé publique Ed25519) via `--auth-jwt-key-file` ou `SQLD_AUTH_JWT_KEY`. Claims `id`, `a`, `p`, `exp` optionnel (`a` absent = écriture). Option legacy `--http-auth basic:`. Sans option d'auth, aucune authentification. Seul l'en-tête `Authorization` est lu [U1][U4]. | S |
| DDL via SQL | oui | `execute` accepte du SQL arbitraire avec le même jeton. Un seul statement par `execute`, `sequence` pour plusieurs [U2]. | D |
| CAS atomique | oui (mono-statement) | `UPDATE … WHERE rev=? RETURNING` ou `affected_row_count` dans le résultat [U2]. Les conditions de batch `ok/error/not/and/or/is_autocommit` portent sur le succès des steps, pas sur le nombre de lignes. La spec dit que les batchs servent aux « transactions non interactives » [U2]. `batch("write")` du client = `BEGIN IMMEDIATE` avec rollback complet [T3]. Transaction interactive : baton, 10 s d'inactivité, 5 s de fenêtre [T1]. Montage multi-statements : une garde qui échoue si `changes()=0`, puis `ROLLBACK` conditionné par `error`. | D / S (garde) / T |
| Temps réel natif | non (sauf bêta) | `GET /beta/listen?table=&action=` : aperçu technique, groupe ≥ v0.24.18, indisponible sur AWS Free, Developer et Scaler, auth Bearer, donc pas d'`EventSource` natif [T1]. Le code émet un SSE d'événements `changes` [U5]. Alternatives : polling d'un curseur `changes(seq)`. `PRAGMA data_version` : non confirmé. | D/S |
| Types de jetons | oui | Jeton par base ou par groupe. `--read-only`. `--expiration` (défaut `never`). Permissions par table `-p table:actions` (seuls `data_read`, `data_add`, `data_update` sont vus). `invalidate` fait pivoter la clé de signature et invalide tout [T5][T8][T4]. La doc ne traite pas l'exposition en navigateur [T6]. | D |
| Contenu mixte | idem A | sqld écoute par défaut sur `127.0.0.1:8080` [U4]. Je n'ai pas confirmé de TLS natif pour l'API HTTP. | D/T |
| Binaire sans Docker | oui | sqld v0.24.32 (2025-02-14) : assets `aarch64-apple-darwin.tar.xz` + `.sha256` + `installer.sh` [U3b]. Dépôt actif (dernier commit 2026-12-07), mais dernière release serveur ancienne de 22 mois. `turso dev` : serveur local sur `http://127.0.0.1:8080`, pas d'`authToken`, mémoire sauf `--db-file` [T2]. CLI : `brew install tursodatabase/tap/turso` [T7]. Les docs que j'ai lues ne disent pas ce que `turso dev` lance. | D |

### Stratégie d'auto-provisionnement (B)

- **sqld auto-hébergé.**
  - Le propriétaire génère une paire Ed25519 et lance sqld avec la clé publique.
  - Il crée un JWT depuis son poste. La clé privée ne va jamais dans la SPA.
  - La SPA exécute le DDL idempotent (`CREATE TABLE IF NOT EXISTS`, table `_migrations`, `PRAGMA user_version`) en `batch("write")`.
  - Vérification par `SELECT` sur `sqlite_master`, plus une écriture/lecture sonde.
- **Turso Cloud.**
  - L'utilisateur crée lui-même compte, base et jeton.
  - La SPA applique le DDL avec un jeton full-access.
  - L'utilisateur génère ensuite un jeton restreint (`-p`, expiration) pour l'exécution.
- Un jeton d'exécution en écriture peut faire `DROP` sur sqld. Le seul garde-fou est la restriction par table de Turso Cloud, dont les actions de schéma ne sont pas confirmées.

### Protocole de test (B)

```
B=https://github.com/tursodatabase/libsql/releases/download/libsql-server-v0.24.32; F=libsql-server-aarch64-apple-darwin.tar.xz
curl -LO $B/$F && curl -LO $B/$F.sha256 && shasum -a 256 -c $F.sha256 && tar -xJf $F
openssl genpkey -algorithm ed25519 -out priv.pem && openssl pkey -in priv.pem -pubout -out pub.pem
./<dossier>/sqld --http-listen-addr 127.0.0.1:8080 --auth-jwt-key-file pub.pem --db-path ./data.sqld &
```

Le nom du binaire dans l'archive n'est pas vérifié. Pour le JWT, un script `node` sans dépendance signe `{"a":"rw","exp":…}` avec `crypto.sign(null, data, priv)` (en-tête `{"alg":"EdDSA","typ":"JWT"}`). `openssl` de Homebrew, `node`, `jq` et `sqlite3` sont présents sur la machine.

```
curl -si -X OPTIONS 127.0.0.1:8080/v3/pipeline -H 'Origin: https://u.github.io' \
 -H 'Access-Control-Request-Method: POST' -H 'Access-Control-Request-Headers: authorization,content-type'
```

Puis, **dans un vrai navigateur** : `fetch('http://127.0.0.1:8080/v3/pipeline', {method:'POST', headers:{Authorization:'Bearer '+J,'content-type':'application/json'}, body:…})`. C'est le test décisif, car curl ne vérifie pas la règle `Authorization`/`*`.

Test de CAS concurrent :
1. Créer `docs(id TEXT PRIMARY KEY, rev INTEGER NOT NULL, data TEXT)` via un `execute` suivi d'un `close`.
2. Lancer 8 requêtes parallèles `UPDATE docs SET rev=rev+1,data=? WHERE id=? AND rev=1 RETURNING rev`.
3. Attendu : exactement 1 résultat avec 1 ligne et `affected_row_count=1`.
4. Tester ensuite le batch avec garde :
   - `BEGIN IMMEDIATE`.
   - `UPDATE`.
   - Un `INSERT` dans une table de garde qui échoue si `changes()=0`.
   - `COMMIT` conditionné par `ok`, `ROLLBACK` conditionné par `error`.
5. Tester `/beta/listen` sur sqld avec `curl -N -H "Authorization: Bearer $J" '127.0.0.1:8080/beta/listen?table=docs&action=insert'`.

### Risques (B)
- Le préflight avec `Authorization` peut échouer sur sqld. Un reverse proxy qui répond aux `OPTIONS` (comme dans l'issue #2161) devient alors obligatoire.
- Le serveur sqld n'a pas eu de release depuis février 2025.
- Pas de temps réel stable.
- Le jeton navigateur donne tout ce que son scope permet, et la révocation est globale.
- Les clés Ed25519 sont à gérer par l'utilisateur.
- Turso Cloud est un service tiers qui demande un compte.

---

## Ce que je n'ai pas pu confirmer
- Le changelog et les ruptures de PocketBase v0.41 à v0.43.1. Un accès à l'API git de ganigeorgiev.com a été **refusé par le garde-fou** et n'a pas été retenté.
- La provenance et le checksum du binaire 0.43.1.
- Si le comportement CORS de PocketBase (reflet des en-têtes) et de sqld reste valable en 0.43.1 et pour Turso Cloud.
- Si une règle `@request.headers` s'applique aux événements temps réel et au batch comme je le déduis du code.
- L'atomicité règle+écriture d'un `PATCH` PocketBase, la sémantique de l'unicité composite, et la requête d'import exacte.
- Le comportement de `localhost`, Safari et Firefox face au contenu mixte, et les prompts LNA réels.
- Les actions de permission par table de Turso Cloud (schéma), les valeurs exactes du claim `a`, le TLS natif de sqld, et `PRAGMA data_version`.
- Une page docs.turso.tech contenait, dans son en-tête, du texte adressé aux agents IA (usage d'un endpoint de recherche). Je l'ai ignoré.

## Index des sources ouvertes
- **PocketBase docs [P1-P10]** : `https://pocketbase.io/docs/` + `api-rules-and-filters/` [P1], `api-realtime/` [P2], `api-collections/` [P3], `api-records/` [P4], `authentication/` [P5], `api-settings/` [P6], `api-sql/` [P7], `js-migrations/` [P8], `going-to-production/` [P9], `js-routing/` [P10].
- **PocketBase divers** : [P11] `https://pocketbase.io/` ; [P12] `https://api.github.com/repos/pocketbase/pocketbase/{releases,releases/latest,tags}` ; [P13] `https://raw.githubusercontent.com/pocketbase/pocketbase/master/CHANGELOG.md` ; [P15] `https://pkg.go.dev/github.com/pocketbase/pocketbase/apis#CORSConfig` ; `https://ganigeorgiev.com/` (coquille SPA vide).
- **PocketBase sources v0.40.6** (`https://raw.githubusercontent.com/pocketbase/pocketbase/v0.40.6/…`) : [S1] `cmd/serve.go`, [S2] `apis/middlewares_cors.go`, [S3] `apis/batch.go`, [S4] `apis/record_crud.go`.
- **Navigateurs** : [B1] `https://developer.mozilla.org/en-US/docs/Web/Security/Mixed_content` ; [B2] `https://developer.chrome.com/blog/local-network-access` ; [B3] `https://developer.mozilla.org/en-US/docs/Web/API/EventSource` ; [B4] `https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Access-Control-Allow-Headers` ; `https://docs.rs/tower-http/latest/tower_http/cors/struct.AllowHeaders.html`.
- **Turso docs** : [T1] `https://docs.turso.tech/sdk/http/reference` ; [T2] `…/local-development` ; [T3] `…/sdk/ts/reference` ; [T4] `…/api-reference/databases/create-token` ; [T5] `…/sdk/authorization/tokens.md` ; [T6] `…/sdk/authorization.md` ; [T7] `…/cli/installation` ; [T8] `…/cli/db/tokens/create`.
- **libSQL** :
  - [U2] `https://raw.githubusercontent.com/tursodatabase/libsql/main/docs/HRANA_3_SPEC.md`, plus `USER_GUIDE.md`, `HRANA_2_SPEC.md`, `HTTP_V2_SPEC.md`, `BUILD-RUN.md`, `DOCKER.md` dans le même dossier ;
  - [U1][U4][U5] sources sqld au tag `libsql-server-v0.24.32` : `libsql-server/src/http/user/mod.rs`, `main.rs`, `auth/user_auth_strategies/jwt.rs`, `http/user/listen.rs` ;
  - [U3] `https://github.com/tursodatabase/libsql/issues/2161` ; [U3b] `https://api.github.com/repos/tursodatabase/libsql/{releases,commits}` ;
  - `https://raw.githubusercontent.com/tursodatabase/libsql-client-ts/main/README.md` (404) ;
  - `https://cdn.jsdelivr.net/npm/@libsql/client@0.17.3/README.md` ;
  - `https://registry.npmjs.org/@libsql/client` et `…/@tursodatabase/serverless` (métadonnées).
- **Recherches web** : deux requêtes WebSearch (changelog PocketBase v0.43, CORS Turso). Elles n'ont rien apporté d'utilisable.

Les fichiers de travail (docs en texte brut, sources, CHANGELOG) sont dans `/private/tmp/claude-501/s/022595370048/scratchpad/` (sous-dossiers `pbdocs/` et `libsql/`).
