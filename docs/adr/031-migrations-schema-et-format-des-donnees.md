# ADR-031 — Migrations : organisation de la base et format des données

- **Statut** : accepté · **Date** : 2026-12-13

## Contexte
SPEC §7.3 demande que l'application amène elle-même les bases à l'organisation qu'elle attend, sans casser les anciens clients, et que les données portent un `data_version` migré par des fonctions pures. Deux choses évoluent indépendamment, et les confondre rend les échecs illisibles :
1. **L'organisation de la base** (magasins IndexedDB, collections et champs PocketBase) : changer exige des droits que la clé d'accès n'a pas toujours.
2. **Le format du contenu** d'une simulation (renommer ou restructurer un champ) : se fait document par document, avec la clé d'accès seule.

## Décision
**Deux niveaux, deux mécanismes, un même contrat de test.**

### Format des données (`src/domain/format.ts`)
- Chaque document stocké porte `dataVersion`. `DATA_VERSION` est le format courant ; `UPCASTERS[n]` est une fonction **pure** qui fait passer un contenu de la version n à n+1 (étape absente : rien à changer).
- **Lecture paresseuse** : tout adaptateur passe ce qu'il lit par `readSimulation` / `readDefaults` (upcast, puis schéma strict). Un contenu plus récent que le client (`too_recent`) ou invalide (`invalid`) n'est **jamais** affiché, jamais réécrit, jamais supprimé : il est signalé (`readIssues()`, bandeau de l'accueil) et la liste continue avec les autres. Une écriture sur un tel document est refusée (`UnreadableDataError`).
- **Réécriture** : `upgradeData()` réécrit en arrière-plan les documents d'un format ancien, par écriture conditionnelle (CAS, donc un conflit avec un autre appareil est simplement ignoré), en conservant la date, l'état de corbeille et l'ordre des révisions. Elle ne demande que la clé d'accès : **entièrement automatique**. Les écrivains neufs écrivent toujours le format courant.

### Organisation de la base
- **Local (IndexedDB)** : `IdbMigration[]` ordonnées et consécutives (1..n), exécutées dans la transaction de montée de version (`openVersioned`, `src/storage/idb.ts`). Une étape qui échoue **annule toute la transaction** : la base reste exactement dans son état d'avant (`MigrationFailedError`). Base plus récente que l'application → `SchemaTooRecentError`. Un onglet ancien qui bloque la mise à jour est prévenu (`blocking` ferme sa connexion, événement `sp:store-superseded`) ; l'onglet qui attend l'affiche (`blocked`).
- **PocketBase** : `Migration[]` (id, description, collections ; **additives** : créer une collection, ajouter un champ, un index, jamais retirer), journal `sp_migrations` avec empreinte (`checksum`), version du schéma dans la ligne témoin. Détection au démarrage par `adapter.status()` ; mise à niveau par `upgradeSchema` (`upgrade.ts`) qui n'applique **que les migrations manquantes**, conserve la clé, et refuse si le journal est plus récent (`schema_too_recent`) ou si une empreinte diffère (`checksum_mismatch`).
- **Pas de verrou explicite** : les migrations sont idempotentes et *convergentes* (`applyCollection` relit l'état réel, ne fait que le complément, réessaie avec une pause aléatoire). Quatre clients qui mettent à niveau en même temps convergent vers un seul état et un seul enregistrement de journal par migration (test réel). Un verrou par table aurait ajouté un point de panne (verrou orphelin) sans rien garantir de plus.

### Démarrage (`StoreGate`)
`adapter.status()` : `ready` · `needs_upgrade` · `too_recent` · `blocked` · `invalid` (mauvaise clé, tables absentes) · `failed` (migration locale annulée, IndexedDB refusé) · `unreachable` (la copie locale sert, comportement hors ligne). Tant que l'état n'est ni `ready` ni `unreachable`, **les pages ne s'ouvrent pas** et un écran dit pourquoi et quoi faire ; l'écran Stockage reste toujours joignable (issue de secours). Une fois `ready`, `upgradeData()` puis l'envoi des brouillons (ADR-015) partent en arrière-plan.

## Écarts assumés avec la SPEC §7.3
1. **« Automatique » sur PocketBase = automatique à la détection, pas silencieux.** Changer l'organisation de la base exige le compte superuser ; la règle 8 interdit de le persister. L'application détecte seule l'écart, explique ce qui sera ajouté, demande le compte **une fois** (champ vidé dès l'envoi, rien dans le navigateur, test qui fouille le stockage) et applique tout. La clé des appareils ne change pas.
2. **Schéma plus récent que le client : blocage et invitation à recharger, pas lecture seule.** Un client ancien ne sait pas lire de façon fiable une organisation qu'il ne connaît pas ; l'afficher en lecture seule donnerait une vue trompeuse. Le blocage est total et n'écrit rien.
3. **Pas de migration destructive** : le cadre ne les prévoit pas. Si une contraction (étape « contract ») devient nécessaire, elle devra ajouter la sauvegarde JSON préalable exigée par la SPEC.
4. **libSQL : pas de compte d'administration, donc rien à saisir une fois** (décision de l'utilisateur, 2026-12-13). Le jeton d'accès qui lit et écrit est aussi capable de modifier la structure (libSQL n'a pas de droit réservé au DDL) ; demander un second identifiant n'aurait été qu'un geste sans protection en plus. La mise à niveau est donc **automatique à la détection** et ne demande rien ; la règle 8 reste respectée pour ce qu'elle protège (aucun identifiant d'administration conservé, aucun jeton dans un export, un journal ou la copie hors ligne), mais le jeton, lui, est conservé dans ce navigateur, comme la clé PocketBase. Risque dit à l'utilisateur dans l'assistant : un jeton qui peut écrire pourrait tout supprimer.

## Moteurs
**Stockage local**, **PocketBase** et **libSQL/Turso** (ajouté le 2026-12-13, ADR-010 §« Avancement : libSQL »). Supabase n'apparaît que comme carte désactivée : **sa prise en charge des migrations n'est ni écrite ni vérifiée**. Le contrat `defineMigrationScenarios` (10 scénarios) a été branché tel quel sur libSQL, sur un vrai `sqld`.
- **libSQL** : `Migration[]` (id, description, **instructions SQL** additives), journal `sp_migrations` avec empreinte (id + description + SQL). Chaque migration est **une transaction dont la première instruction l'inscrit au journal** : le DDL de SQLite est transactionnel, donc un échec défait tout et deux clients simultanés ne peuvent pas l'appliquer tous les deux (la clé primaire du journal refuse le second). Version de la base = nombre de migrations au journal ; un identifiant inconnu = `too_recent` ; moins que ce que le client attend = `needs_upgrade`. `prepareDatabase` sert à la première connexion **et** à la mise à niveau, avec le seul jeton d'accès (voir l'écart 4) : `useStoreGate` la lance seul dès que `status()` répond `needs_upgrade`, et si elle échoue l'écran de blocage dit pourquoi.

## Alternatives écartées
- **Mémoriser le compte administrateur (même chiffré)** pour mettre à niveau sans le redemander : viole la règle 8.
- **Migrer toutes les données à la connexion, bloquant l'ouverture** : rend l'ouverture dépendante d'une écriture massive et d'un réseau ; la lecture paresseuse suffit à l'exactitude, la réécriture est un rangement.
- **Dexie** : voir ADR-006.

## Tests
- `src/domain/format.test.ts` (upcasters, cas limites) · `migration.contract.ts` (10 scénarios, local **et** PocketBase réel) · `local.migration.test.ts` (montée de version en place, étapes multiples, retour arrière sur échec, base plus récente, onglet bloquant) · `pocketbase.migration.contract.ts` (migrations réelles : seulement les manquantes, idempotence, ancien client, empreinte, 4 clients concurrents, clé conservée ou révoquée, aucun identifiant dans le journal ni les résultats) · `model.contract.ts` (test à modèle : séquences aléatoires d'opérations comparées à un modèle en mémoire, local, PocketBase et libSQL) · `libsql.migration.contract.ts` (migrations réelles sur `sqld` : seulement les manquantes, idempotence, ancien client, empreinte du SQL, annulation d'une migration qui échoue à mi-chemin, 4 clients concurrents, jeton refusé / en lecture seule, base jamais préparée, jeton absent du journal et des lignes) · `mirror.test.ts` · scénarios hors ligne.
- **E2E** (Playwright, vrai navigateur, `e2e/`) : stockage local, base hébergée, mise à niveau d'une base trop ancienne via l'écran (PocketBase) ou automatique (libSQL), base trop récente, clé ou jeton refusé, jeton en lecture seule, documents illisibles, deux appareils, conflit, hors ligne, appairage.
