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
