# Capacités Supabase

> Rapport brut du sous-agent de recherche (« Capacités Supabase depuis le navigateur »), extrait tel quel de sa transcription le 2026-12-11. Non réécrit. Les chiffres sont des synthèses de pages lues par l'agent ; ils restent à contrôler à la source (voir `docs/rules-inventory.md`).

# Matrice Supabase (cloud et auto-hébergé), vérifiée sur les sources officielles au 2026-12-11

J'ai fait uniquement des GET sur des pages de documentation et sur `api.github.com`. Je n'ai rien créé, téléchargé ni exécuté.

La page `docs.postgrest.org/.../cors.html` a répondu 429. Je l'ai remplacée par les sources `.rst`/`.hs` du dépôt PostgREST. `supabase.com/docs/guides/api/cors` renvoie 404, et il n'existe pas de guide Supabase sur le CORS de l'API REST.

**Modèle recommandé :** une clé d'accès aléatoire de 256 bits, placée dans le fragment `#` du lien. La base ne stocke que son hash. Les policies RLS la vérifient via l'en-tête `x-app-key`. Un secret admin distinct sert aux migrations. Pour le temps réel, un Broadcast sur un topic dérivé de la clé, plus un rattrapage par REST.

## Matrice

Codes sources : voir l'index en fin de document. Niveaux : **D** documenté, **Dd** déduit, **T** à tester.

| Capacité | Verdict | Preuve | Niv. |
|---|---|---|---|
| Clés actuelles (cloud) | Oui | [K] `sb_publishable_` correspond au rôle `anon` (ou `authenticated` si session). `sb_secret_` correspond à `service_role` (BYPASSRLS). Ce ne sont pas des JWT. `anon` et `service_role` sont les clés « legacy ». | D |
| Dépréciation des anciennes | Partiel | [K] Dépréciation annoncée « début 2027 », sans date précise. Les deux systèmes coexistent jusqu'à une désactivation manuelle, réversible [MIG]. | D |
| Ce qui va dans un navigateur | Publishable seule | [K] La secret key est refusée avec un 401 selon le `User-Agent`, mais reste utilisable hors navigateur. Il faut envoyer la clé sur `apikey` seulement. Sur `Authorization: Bearer`, la plateforme tente de la parser comme JWT (documenté pour les Edge Functions). | D / T pour la REST |
| Auto-hébergé : clés | Oui | [SA] 1 publishable et 1 secret par instance. Les clés legacy restent acceptées. Passerelle **Envoy par défaut**, Kong en option [DK]. Le compose actuel utilise postgrest v14.18 et realtime v2.177.1. | D + source du dépôt |
| CORS Data API cloud | Probablement permissif | [ENV] Le CORS d'Envoy est dit identique « à la plateforme actuelle et à Kong ». Je n'ai observé aucun en-tête réel du cloud. | Dd / T |
| CORS Envoy auto-hébergé | Oui, avec une réserve | [LDS] Origines `.*`, méthodes GET…TRACE, `allow_headers: "*"`, `expose_headers: "*"`, max-age 3600. Selon MDN [MDN2], `*` ne couvre pas `Authorization`. Donc un `Authorization` envoyé par `supabase-js` pourrait échouer au préflight. | D, réserve Dd, T prioritaire |
| CORS Kong auto-hébergé | Oui | Le plugin `cors` est sans config [KONG]. Origines : toutes. `handler.lua` (L225) reflète `Access-Control-Request-Headers`. Aucun `exposed_headers`, donc `Content-Range` et `Location` sont invisibles. | Dd |
| CORS PostgREST seul | Oui | [PGR] `Cors.hs` reflète les en-têtes demandés (`apikey`, `prefer`, `x-app-key` passent). Méthodes GET, POST, PATCH, PUT, DELETE, OPTIONS. Max-age 86400. Expose Content-Range et Location, pas `Preference-Applied`. | D |
| pg-meta `/pg/query` depuis github.io | Non | [ENV] Il exige une clé service_role. Le CORS d'Envoy n'autorise là que `SUPABASE_PUBLIC_URL` et localhost. Dans `kong.yml` la route `/pg/` n'a aucun plugin cors. | D |
| Management API (`POST /v1/projects/{ref}/database/query`) | Partiel | [MG] En bêta. Bearer PAT (scopé, permission Database) ou OAuth. Corps `{query, parameters, read_only}`. 120 req/min. **CORS non documenté.** Un PAT en navigateur est un secret de compte. | D / T pour le CORS |
| DDL via PostgREST avec anon | Non, sauf via RPC | [PGR] « les fonctions peuvent même faire du DDL ». [FN] Une fonction créée dans le Dashboard appartient à `postgres` et contourne RLS. | D |
| Grants par défaut | Changement majeur | [CHG] Nouveaux projets : 30/05/2026. Tous les projets : **30/10/2026**. Les nouvelles tables `public` ne sont plus exposées sans `GRANT` explicite. Auto-hébergé : non traité. | D / T pour l'auto-hébergé |
| RLS anon avec `using(true)` | Oui, mais ouvert | [K][SEC] Toute personne qui connaît URL + publishable lit et écrit. | D |
| Secret applicatif en en-tête | Oui pour la Data API | [SEC][HARD] Pattern officiel : `x-app-api-key` avec `db_pre_request`. `request.headers` est lisible dans les policies. Le pre-request **ne s'applique pas à Realtime ni Storage** ; il faut appeler la fonction dans les policies. La disponibilité des headers côté Realtime n'est pas documentée. | D / T |
| CAS par PATCH `rev=eq.N` | Oui | [PGSQL] En READ COMMITTED, l'UPDATE concurrent attend le commit puis réévalue le WHERE. [CL] PATCH sans ligne concernée renvoie **200** (plus 404 depuis la v10). Le corps `[]` avec `return=representation` est probable. | D pour PG, Dd pour le corps, T |
| UNIQUE(id,rev) | Oui | [ERR] 23505 donne HTTP 409. | D |
| Conflit via RPC | Oui | [HARD] `raise sqlstate 'PGRST'` avec `detail {"status":409}`. | D |
| Postgres Changes | Oui | [PC] Publication `supabase_realtime`, GRANT SELECT et policy requis. RLS appliquée aux INSERT/UPDATE. Les DELETE n'exposent que la clé primaire, sans RLS. Un seul thread. Au-delà d'environ 3 000 abonnés, Broadcast est recommandé. | D |
| Auth du websocket | Oui | [PROTO] `wss://<ref>.supabase.co/realtime/v1/websocket?apikey=…`, `phx_join`, heartbeat ≤ 25 s. [K] Les connexions publiques durent **24 h maximum**. | D |
| Broadcast | Oui | [SET] Par défaut, « Allow public access » est activé. Quiconque a la clé anon peut s'abonner et émettre sur n'importe quel canal public. [BC] `realtime.send(payload,event,topic,private)`. Les envois depuis la base sont privés par défaut. | D |
| Limites Realtime Free | Chiffrées | [LIM] 200 connexions, 100 msg/s, 100 joins/s, 100 canaux par connexion, Broadcast 256 Ko. [PRC] 2 M de messages par mois. | D |
| Pause Free | Oui | [PAU] Pause après 7 jours avec trop peu d'activité base ; « quelques requêtes par jour » suffisent en général. Restauration possible jusqu'à 1 an. Le Dashboard et `POST /v1/projects/{ref}/restore` [RST] la permettent. La réponse d'un projet pausé n'est pas documentée. | D / T |
| Quotas Free | Chiffrés | [PRC] 500 Mo de base, requêtes API illimitées, 5 Go d'egress, 2 projets actifs, pas de backup. | D |
| HTTP local depuis https | Partiel | [W3C] Les URL « potentiellement fiables » (localhost, 127.0.0.1) ne sont pas du contenu mixte. [LNA] Chrome 142 demande une permission pour les fetch vers loopback et réseau privé. Les WebSocket n'étaient pas couverts à la date de cette page (sept. 2025). Safari bloque tout contenu mixte [MDN]. | D / T |
| Anonymous sign-ins (alternative) | Oui | [ANON] Rôle `authenticated` avec claim `is_anonymous`. Il faut activer un toggle dans le Dashboard. Limite de 30 inscriptions par heure et par IP, CAPTCHA conseillé. Pas de nettoyage automatique. | D |
| Edge Function / Postgres direct | Non retenues | L'Edge Function exige un déploiement CLI ou Dashboard, donc un backend. Le TCP est impossible depuis un navigateur. | Dd |
| Taille du client | Mesurée | `supabase-js` v2.120.0 (30/11/2026) : 224 Ko min / 58 Ko gzip (package entier, tree-shaking non mesuré). `postgrest-js` : 17 Ko / 5 Ko. `realtime-js` : 58 Ko / 17 Ko [BP]. | D |

## 1. Stratégie d'auto-provisionnement recommandée

**Évaluation des options DDL**
- **(a) Management API.** Elle demande un PAT à copier et son CORS est inconnu. Je l'écarte comme voie principale.
- **(b) pg-meta.** Impossible depuis github.io (voir la matrice).
- **(c) RPC `SECURITY DEFINER` d'amorçage.** C'est la seule voie 100 % navigateur. Friction : un copier-coller dans l'éditeur SQL.
- **(d) Edge Function et (e) Postgres direct.** Écartées (voir la matrice).

**Stratégie en 2 temps**
- **Temps 1.** L'assistant de la SPA génère les secrets dans le navigateur (WebCrypto). Il calcule les hash et produit le script SQL, qui ne contient que des hash. Il affiche le secret admin une seule fois, à ranger dans un gestionnaire de mots de passe. L'utilisateur colle le script, clique sur Run, puis ouvre le lien d'accès.
- **Temps 2.** La SPA appelle `rpc/app_schema_version` avec la publishable. Une erreur PGRST202 signifie que le script n'a pas été exécuté. Une version inférieure à celle attendue déclenche la demande du secret admin, puis `app_apply_migration` applique les migrations embarquées. Ce secret n'est jamais persisté ni exporté, conformément à la règle 8 du projet.

**Pseudo-code du script d'amorçage (non exécuté)**
```sql
-- idempotent ; ne contient QUE des hash (calculés par la SPA)
create schema if not exists private;                        -- hors schémas exposés
create table if not exists private.access_keys(key_hash bytea primary key, revoked_at timestamptz);
create table if not exists private.admin(id bool primary key default true, secret_hash bytea not null);
create table if not exists private.migrations(version int primary key, checksum text, applied_at timestamptz default now());
create table if not exists private.failures(at timestamptz default now());   -- anti brute-force
insert into private.admin values (true, decode('<sha256 admin>','hex')) on conflict do nothing;
insert into private.access_keys values (decode('<sha256 clé lien>','hex')) on conflict do nothing;

-- helper des policies. sha256(bytea) est natif Postgres : aucune extension requise
create or replace function private.has_access() returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists(select 1 from private.access_keys k where k.revoked_at is null
    and k.key_hash = sha256(convert_to(coalesce(
        current_setting('request.headers', true)::json->>'x-app-key',''),'utf8'))) $$;
grant usage on schema private to anon;                       -- T : requis pour résoudre la fonction dans les policies
grant execute on function private.has_access() to anon;

create or replace function public.app_schema_version() returns int ... ;  -- max(version) ou 0

create or replace function public.app_apply_migration(p_admin text, p_version int, p_sql text, p_checksum text)
  returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  -- 1. trop d'échecs récents ? -> return {ok:false,'locked'}
  -- 2. sha256(p_admin) <> admin.secret_hash -> insert failures ; RETURN {ok:false}
  --    (retour, pas exception : sinon le rollback efface le compteur d'échecs)
  -- 3. version déjà appliquée : même checksum -> noop ; sinon -> refus
  -- 4. sha256(p_sql) <> p_checksum -> refus ; puis execute p_sql ; insert migrations
  -- 5. perform pg_notify('pgrst','reload schema'); return {ok:true}
end $$;
revoke execute on function public.app_apply_migration(text,int,text,text) from public, anon;
grant  execute on function public.app_apply_migration(text,int,text,text) to anon;  -- gardé par le secret admin
-- Tables de données (migration 1) : enable RLS ; policy anon : using/with check ((select private.has_access()))
-- + GRANT explicites (obligatoires depuis le 30/10/2026) ; AUCUN accès anon à private.*
notify pgrst, 'reload schema';
```

**Choix de conception**
- La policy sur la table suffit. Le PATCH CAS fonctionne donc directement, sans RPC.
- `app_apply_migration` exécute du SQL arbitraire en tant que `postgres`, protégé par le seul secret admin. Je recommande de poser un verrou à usage unique (`migrations_sealed`) une fois les migrations terminées.
- Temps réel : topic `sha256("rt:"+clé)` en canal public, notification `{id, rev}` émise par le client après un CAS réussi. Un rattrapage REST (`updated_at > since`) à la reconnexion couvre les pertes et la limite de 24 h.
- Postgres Changes ne livrerait rien à `anon`, puisque `has_access()` serait faux hors Data API (à tester).
- Option v2 si l'on veut du RLS natif et Postgres Changes : Anonymous sign-ins plus une table `members` remplie par une RPC « redeem(clé) ». Cela ajoute un toggle manuel dans le Dashboard.

## 2. Protocole de test empirique minimal

**Environnements.** CI GitHub Actions avec `supabase/setup-cli@v3` (version épinglée, CLI v3.6.0 sortie le 2026-12-10) et `supabase start`. Docker sur les runners ubuntu : à vérifier. Le CLI local a sa propre passerelle, donc ces tests ne remplacent pas ceux du cloud. À ajouter : le compose auto-hébergé (Envoy par défaut, puis `run.sh config add kong`) et un vrai projet cloud Free.

**Tests**
1. **Préflight.**
   ```
   curl -si -X OPTIONS "$URL/rest/v1/sim" -H "Origin: https://u.github.io" \
     -H "Access-Control-Request-Method: PATCH" \
     -H "Access-Control-Request-Headers: apikey,content-type,prefer,x-app-key,authorization"
   ```
   Vérifier :
   - la présence de `authorization` dans `Access-Control-Allow-Headers` : c'est le point de blocage probable sous Envoy ;
   - la présence de PATCH dans les méthodes ;
   - les en-têtes exposés ;
   - la même chose sur `/rest/v1/rpc/…`, sur l'upgrade du websocket `/realtime/v1/websocket`, et (cloud, sans jeton) sur `api.supabase.com`.
2. **Clés.** Comparer la clé legacy et `sb_publishable_`. Tester `apikey` seul, puis avec `Authorization: Bearer sb_…`.
3. **CAS.**
   - Créer une ligne en rev=1.
   - Lancer 20 PATCH parallèles `?id=eq.X&rev=eq.1` avec `{rev:2}` et `Prefer: return=representation`, 100 itérations.
   - Attendu : exactement 1 corps non vide, 19 réponses `200 []`.
   - Répéter avec la RPC (409) et avec l'insertion `(id,rev)` unique (409).
4. **Sécurité.**
   - Sans clé, avec une mauvaise clé, et en accès direct à `private.*` : tout est refusé.
   - `GET /rest/v1/` avec la publishable : 401.
   - Postgres Changes en anon sans clé : aucun événement.
   - Un topic aléatoire ne reçoit rien.
   - Brute-force sur `app_apply_migration` : verrouillage.
5. **Migration.**
   - Rejouer l'amorçage : idempotent.
   - Appliquer une migration : la table apparaît-elle dans `/rest/v1` sans NOTIFY manuel (event trigger) ?
   - Un checksum erroné est refusé.
6. **Realtime.** Reconnexion après 24 h (ou simulation), heartbeat, présence du canal sous `private:false`.
7. **Navigateurs** (auto-hébergé en HTTP) : Chrome ≥142 (invite LNA), Firefox, Safari.

## 3. Risques

- **Secret = unique barrière.** Il peut fuir par l'historique du navigateur, un lien partagé ou les logs de la plateforme (je n'ai pas vérifié si les en-têtes y sont journalisés). La révocation passe par `revoked_at` et un nouveau lien.
- **RPC d'administration exposée à anon.** Le risque se limite à un brute-force. Il est atténué par 256 bits d'entropie, un verrouillage, et un retour sans exception pour que le compteur persiste.
- **Exécution de SQL arbitraire côté base** par le secret admin (voir le verrou à usage unique plus haut).
- **Grants et fonctions.** Les nouvelles fonctions sont exécutables par PUBLIC par défaut ; il faut révoquer explicitement. Les `GRANT` explicites sont obligatoires depuis le 30/10/2026.
- **Tests de `has_access()` dans Realtime** non faits.
- **Pause Free après 7 jours sans usage.** Remède : une requête planifiée, ou un plan payant.
- **Changements de clés début 2027.** Le code doit accepter les deux formats.
- **Fiabilité du CORS cloud** : aucun en-tête réel observé.
- **Blocage du préflight par `allow_headers: "*"`** si `Authorization` est envoyé (voir la matrice). Mitigation : ne pas l'envoyer.
- **Taille de `supabase-js`** (58 Ko gzip). Alternative : `fetch` + WebSocket Phoenix maison, protocole documenté mais code à maintenir.

## Non confirmé

- En-têtes CORS réels du cloud (REST, Realtime, `api.supabase.com`).
- Corps exact du PATCH sans correspondance, et comportement de `Authorization: Bearer sb_…` sur la REST.
- Réponse d'un projet pausé.
- Lecture de `request.headers` dans le RLS de Realtime.
- `USAGE` sur `private` nécessaire pour les policies.
- Event trigger de rechargement du cache de schéma (cloud et auto-hébergé).
- Application du changement de grants à l'auto-hébergé.
- Journalisation des en-têtes par Supabase.
- Docker sur les runners GitHub, et noms de variables de `supabase status`.
- Comportement de Firefox pour https vers IP privée en HTTP.
- Taille du bundle après tree-shaking (bundlephobia = package entier).
- `pgrst.server_cors_allowed_origins` sur le cloud (commentaire de mainteneur de 2024 uniquement).

## Index des sources

Tout est sous `https://supabase.com/` sauf mention contraire.

- **[K]** `docs/guides/api/api-keys` ; source `apps/docs/content/guides/getting-started/api-keys.mdx` et le partial `api_keys_deprecation.mdx`.
- **[MIG]** `…/getting-started/migrating-to-new-api-keys.mdx`.
- **[SA]** `docs/guides/self-hosting/self-hosted-auth-keys`.
- **[DK]** `docs/guides/self-hosting/docker`.
- **[ENV]** `docs/guides/self-hosting/self-hosted-envoy`.
- **[LDS]** `docker/volumes/api/envoy/lds.template.yaml`, `kong.yml`, `kong-entrypoint.sh`, `docker-compose.yml` et `.env.example`, tous via `api.github.com/repos/supabase/supabase/contents/…`.
- **[MG]** `docs/reference/api/v1-run-a-query`, `docs/reference/api/introduction`, `docs/guides/platform/access-tokens`.
- **[RST]** `docs/reference/api/v1-restore-a-project`.
- **[SEC]** `docs/guides/api/securing-your-api`.
- **[HARD]** `docs/guides/api/hardening-data-api`, plus la source `securing-your-api.mdx` pour le SQL exact.
- **[CHG]** `changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically`.
- **[FN]** `apps/docs/content/guides/database/functions.mdx`.
- **[PC]** `docs/guides/realtime/postgres-changes`.
- **[LIM]** `docs/guides/realtime/limits`.
- **[BC]** `docs/guides/realtime/broadcast`.
- **[SET]** `…/realtime/settings.mdx`.
- **[PROTO]** `…/realtime/protocol.mdx`.
- **[PRC]** `pricing`.
- **[PAU]** `docs/guides/platform/pausing-projects` et `kb/faqs/platform/free-project-pausing`.
- **[ANON]** `docs/guides/auth/auth-anonymous`.
- **[PGR]** `docs/references/api/cors.rst` et `src/library/PostgREST/Cors.hs`, tous deux via `api.github.com/repos/PostgREST/postgrest/contents/…`.
- **[CL]** `CHANGELOG.md` (même dépôt).
- **[ERR]** `docs/references/errors.rst` (même dépôt).
- **[KONG]** `developer.konghq.com/plugins/cors/reference/` et `Kong/kong` `kong/plugins/cors/handler.lua`.
- **[PGSQL]** `postgresql.org/docs/current/transaction-iso.html`.
- **[MDN]** `developer.mozilla.org/en-US/docs/Web/Security/Mixed_content`.
- **[MDN2]** `developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Access-Control-Allow-Headers`.
- **[W3C]** `w3.org/TR/mixed-content/`.
- **[LNA]** `developer.chrome.com/blog/local-network-access`.
- **[BP]** `bundlephobia.com/api/size?package=…`.
- **Versions CLI** : releases GitHub de `supabase/cli` et `supabase/setup-cli`.
