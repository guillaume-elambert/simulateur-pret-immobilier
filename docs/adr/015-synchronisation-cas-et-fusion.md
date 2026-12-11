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
