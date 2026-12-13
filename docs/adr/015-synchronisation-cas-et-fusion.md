# ADR-015 — Synchronisation, compare-and-swap et fusion à trois voies

- **Statut** : proposé — à confirmer par le contrat sur instances réelles (M0b puis M5) · **Date** : 2026-12-11

## Contexte
Critère de réussite : deux appareils qui modifient la même simulation ne perdent jamais de données et voient les changements en direct. Les moteurs ont des capacités différentes (ADR-010) : CAS atomique natif ou non, temps réel natif ou non.

## Décision
- **Écriture conditionnelle sur `rev`** : `putIfRev(id, baseRev, data) → { ok, rev } | { conflict, current }`.
  - PocketBase : `POST /api/batch` + `UNIQUE(doc_id, rev)` (le `PATCH` unitaire n'est pas atomique).
  - libSQL : `UPDATE … WHERE rev=? RETURNING`.
  - Supabase : `PATCH ?id=eq.X&rev=eq.N` + `Prefer: return=representation` (corps vide = conflit) ou RPC.
- **Miroir local + outbox** : l'UI lit et écrit d'abord en local (IndexedDB) ; l'outbox rejoue vers la base distante, hors-ligne compris.
- **Fusion à trois voies par champ** (base = dernière révision connue, ma version, leur version) sur des champs plats adressables par chemin (ADR-009) : les champs non touchés se mettent à jour et sont surlignés ; les champs modifiés des deux côtés ouvrent un **dialogue de conflit** (base / ma version / leur version, choix par champ) ; conflit suppression/modification géré (restaurer ou abandonner).
- **Temps réel** : natif si le moteur l'offre (SSE PocketBase, Broadcast Supabase), sinon **polling** léger d'un curseur, seulement onglet visible ; `BroadcastChannel` entre onglets du même navigateur ; bandeau discret « Modifiée par {appareil} — voir / appliquer ».
- **Test de contrat** : 8 à 20 écritures parallèles avec le même `baseRev` ⇒ exactement 1 succès, sur chaque moteur, sur vraie instance ; scénario automatisé à deux clients.
- **Seules des entrées circulent** (ADR-016) : aucun résultat à synchroniser, donc moins de conflits.

## Alternatives écartées
- **CRDT (Yjs, Automerge)** : poids et besoin d'un serveur de relais ou d'un format de stockage spécifique incompatible avec « une base quelconque appelée depuis le navigateur ».
- **Dernier écrivain gagne** : perte silencieuse de données, contraire au critère de réussite.

## Conséquences
- Le journal de révisions et l'index unique `(doc_id, rev)` sont des éléments du schéma des moteurs distants.
- Un 404 sur update PocketBase confond « conflit » et « absent » : le client relit avant de conclure.

## Avancement (2026-12-13) : temps réel et fusion livrés
- **Fusion à trois voies par champ** (`src/domain/merge.ts`) : la simulation est aplatie en chemins (`bankDeferral.items.<id>.months`) ; ce qu'un seul côté a changé est pris, un changement identique des deux côtés aussi, un changement différent des deux côtés est un conflit. **Les tableaux sont des feuilles** (la liste des prêts se déplace d'un bloc : deux appareils qui la modifient différemment ouvrent un conflit sur `loans`), les objets se fusionnent clé par clé. Un résultat fusionné qui violerait le schéma n'est jamais écrit : l'utilisateur tranche sur tous les champs qui diffèrent.
- **Session d'édition** (`src/storage/session.ts`, TypeScript pur) : base (dernière version connue du store), version locale, révision ; sauvegarde par CAS, puis réconciliation sur échec ou sur annonce de changement. Sans modification locale : adoption de la version distante sans écriture. Avec modifications : fusion silencieuse puis réécriture, ou état `conflict`. Simulation mise à la corbeille ailleurs : état `deleted` (restaurer et garder son travail, ou quitter).
- **Flux de changements** : `StorageAdapter.subscribe` (annonce `{id, rev}`, `{id:'*'}` après une reconnexion) ; PocketBase en SSE lu par `fetch` (l'événement est nommé d'après l'abonnement complet, options comprises ; clé dans `options.headers`, mauvaise clé = aucun événement) avec reprise 1 → 30 s ; stockage local par `BroadcastChannel` entre onglets. L'écho de ses propres écritures est ignoré par comparaison de révision.
- **Interface** : l'éditeur suit la session (bandeau « Mise à jour depuis un autre appareil » listant les champs, dialogue de conflit avant / ma version / leur version avec choix par champ, impossible à fermer sans choisir) ; accueil, corbeille, résultats et valeurs communes se rafraîchissent en direct.
- **Tests** : mêmes scénarios « deux appareils » sur le stockage local et sur une vraie instance PocketBase (champs différents, même champ, adoption, écho, corbeille, 5 appareils en parallèle sans perte, édition invalide), plus l'acheminement en direct de bout en bout.
- **Limites connues** : pas d'identification de l'appareil auteur (« modifiée par … ») ; pas de surlignage champ par champ dans le formulaire (liste dans le bandeau) ; pas de file d'attente hors ligne ; les valeurs communes restent en « dernier écrivain gagne » avec rafraîchissement en direct ; une suppression locale (corbeille) faite sur une révision périmée n'est pas encore signalée à l'utilisateur.

## Avancement (2026-12-13) : mode hors ligne
Choix : **copie locale en lecture + brouillons de l'édition**, pas un moteur « local d'abord » complet (qui aurait doublé la fusion déjà faite par la session).
- **Copie** (`src/storage/mirror.ts`, `cached.ts`) : `CachedAdapter` entoure l'adaptateur distant ; tout ce qu'il lit ou écrit est recopié dans IndexedDB (une copie par base, nommée d'après l'adresse, jamais de retour en arrière sur une révision) ; base injoignable (`NetworkError`) → il répond depuis la copie, refuse les écritures sans les simuler, sonde la base toutes les 5 s et sur l'événement `online`, et annonce `{id:'*'}` au retour pour que tout soit relu. Un événement du flux temps réel prouve aussi que la base répond.
- **Brouillons** : quand l'envoi échoue, la session (`unsent`) garde `{données, base, révision}` dans la copie ; au rechargement elle les reprend (même hors ligne), puis, base revenue, la réconciliation habituelle fusionne champ par champ (ou ouvre le dialogue de conflit) et le brouillon est supprimé une fois envoyé ou annulé. Un brouillon est gardé même si l'onglet est fermé.
- **Pages** : la page Résultats utilise la même session que l'éditeur (ses réglages sont donc aussi gardés, fusionnés et soumis aux conflits). Hors ligne, créer, importer, dupliquer, renommer, supprimer, restaurer et modifier les valeurs communes sont désactivés avec une explication ; ouvrir, lire, comparer, calculer, exporter et partager restent possibles.
- **Quitter une base** : sa copie est supprimée, sauf s'il reste des brouillons non envoyés.
- **Limites** : la liste de l'accueil montre la version de la base, pas le brouillon (le nom modifié hors ligne n'y apparaît qu'une fois envoyé) ; pas de création hors ligne ; pas de file d'attente d'opérations autres que l'édition d'une simulation existante ; la copie est en clair dans IndexedDB comme le stockage local.
- **Tests** : mêmes 7 scénarios sur un faux réseau coupable au-dessus du stockage local et sur une vraie instance PocketBase (lecture depuis la copie, retour en ligne automatique, brouillon envoyé, brouillon repris après rechargement, fusion avec un autre appareil, conflit, brouillon annulé).

## Avancement (2026-12-13) : brouillons de toute simulation
Constat (E2E) : un brouillon n'était envoyé que par la session de **sa** simulation. Modifier hors ligne, quitter l'éditeur puis retrouver la base laissait la modification sur l'appareil, invisible ailleurs, tant qu'on ne rouvrait pas cette simulation.
- `sendPendingDrafts` (`src/storage/draftsync.ts`) rejoue chaque brouillon par la **même session que l'éditeur** (donc la même fusion champ par champ), dès que la base répond : au démarrage et à chaque retour en ligne. Ce qu'aucun autre appareil n'a contredit part tout seul.
- Un **vrai conflit** ou une simulation mise à la corbeille ailleurs ne sont **jamais** tranchés en arrière-plan : le brouillon reste intact, l'accueil le signale (bandeau avec lien), et le dialogue habituel s'ouvre à l'ouverture de la simulation.
- Course avec un éditeur ouvert : sans conséquence, tout passe par CAS et une fusion de deux écritures identiques ne produit pas de conflit.
- La copie hors ligne est aussi débarrassée des simulations que la base ne liste plus (corbeille ou restauration faites ailleurs), et lit/écrit avec `dataVersion` (ADR-031).

## Avancement (2026-12-13) : libSQL
- **CAS** : une transaction dans une requête (`UPDATE … WHERE key = ? AND rev = ?`, puis ligne de journal conditionnée par `changes() = 1`, puis `COMMIT`) plutôt que `UPDATE … RETURNING` seul : il faut écrire le journal dans la même transaction, et le résultat se lit sur le nombre de lignes modifiées. 12 écritures parallèles même `baseRev` ⇒ exactement 1 gagnant, sur vrai `sqld`, 5 manches de suite.
- **Temps réel** : interrogation du curseur `sp_revisions.seq` toutes les 2 s, onglet visible seulement ; mêmes scénarios « deux appareils », hors ligne et conflit que pour PocketBase, sur vrai `sqld` et en E2E. Voir ADR-010 pour les limites (latence, CORS/`Authorization` sous Firefox).

## Avancement (2026-12-13) : Supabase
- **CAS** : `PATCH ?key=eq.K&rev=eq.N` + `Prefer: return=representation` (réponse vide = perdu), création par `POST ?on_conflict=key` + `ignore-duplicates`. La ligne de journal et l'annonce Broadcast sont écrites par un déclencheur dans la même transaction ; `UNIQUE(doc_id, rev)` est le second arbitre (un second écrivain de la même révision fait échouer toute l'instruction, 409). 1 gagnant sur 12 écritures parallèles, 5 manches.
- **Temps réel** : Broadcast, avec deux filets (annonce répétée après 800 ms, consultation du journal toutes les 15 s) parce que l'annonce part avant que la transaction soit visible. Voir ADR-010.
- **Correctif de session** : `SimulationSession.load()` n'agit qu'une fois (une seconde lecture écrasait la saisie en cours ; voir ADR-010).

