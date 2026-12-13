# ADR-032 — Suppression définitive depuis la corbeille

Date : 2026-12-13. Statut : accepté et implémenté.

## Contexte
La corbeille (suppression douce) ne supprimait jamais rien : les simulations y restaient indéfiniment, et dans une base hébergée leur contenu restait aussi dans le journal des révisions. L'utilisateur doit pouvoir les supprimer pour de bon.

## Décision
- Nouvelle opération `StorageAdapter.purge(id, baseRev)` : supprime une simulation **qui est dans la corbeille et toujours à la révision `baseRev`**, avec tout son historique. Une simulation déjà absente compte comme supprimée ; une simulation vivante, restaurée ou modifiée entre-temps est un **conflit** (rien n'est supprimé). C'est une comparaison-et-échange comme les autres écritures (ADR-015), jamais une suppression « par identifiant ».
- Interface : page Corbeille, « Supprimer définitivement » par simulation et « Vider la corbeille », derrière une **confirmation** qui dit que c'est irréversible (appareils et base compris). Désactivé hors ligne (comme la restauration) : une suppression qui n'atteindrait pas la base laisserait croire que c'est fait. Pas d'expiration automatique : décision de l'utilisateur seulement.
- Par moteur :
  - **Local** : suppression de la ligne dans une transaction IndexedDB.
  - **libSQL** : une transaction, une requête : `DELETE … WHERE key = ? AND rev = ? AND deleted = 1`, puis une **ligne de journal « tombe » (révision 0, sans contenu)** qui fait parvenir le changement au flux des autres appareils (les lignes qui le portaient disparaissent), puis suppression de l'historique si le document a bien disparu. Les révisions commencent à 1 : un nouvel identifiant identique n'est pas gêné.
  - **PocketBase** (migration `002_purge`, règles de suppression : document supprimable seulement s'il est dans la corbeille **et** si la requête nomme sa révision, `?rev=`) : un lot atomique `[journal rev+1, DELETE document]`. La règle seule ne suffit pas (PocketBase la vérifie puis supprime en deux temps : mesuré, une restauration concurrente gagnait aussi) ; le journal `UNIQUE(docId, rev)` est l'arbitre, comme pour toute écriture (1 gagnant sur 1 purge/restauration concurrentes, 25 tours). L'historique vu avant est supprimé ensuite par lots, repère de journal compris.
  - **Supabase** (migration `002_purge`) : une requête `DELETE … rev = N AND deleted` ; la sécurité par ligne **ne laisse supprimer qu'une ligne en corbeille** (la politique unique « tout » de la migration 001, cumulative, est remplacée par une politique par action : sans cela elle autorisait la suppression de n'importe quelle ligne) ; un déclencheur supprime l'historique et prévient les autres appareils dans la même transaction.
- **Mise à niveau** : PocketBase et Supabase demandent la mise à niveau de la base (compte administrateur ou secret d'administration, une fois) pour obtenir la suppression ; libSQL n'a rien à changer. Tant qu'elle n'est pas faite, la page Corbeille échoue proprement (« la suppression a échoué »).
- Copie hors ligne : la simulation supprimée est retirée de la copie et ses modifications gardées sur l'appareil sont abandonnées.

## Alternatives écartées
- Suppression par identifiant sans comparaison de révision : une restauration ou une édition faite ailleurs serait détruite.
- Expiration automatique de la corbeille : suppression non demandée.
- Laisser l'historique : le contenu « supprimé » resterait dans la base.

## Limites
- PocketBase : l'historique est supprimé après le document, en plusieurs requêtes ; une panne entre les deux laisse des lignes de journal orphelines (sans effet sur l'application, elles n'ont plus de document).
- Les suppressions en lot ne sont pas atomiques : une panne au milieu laisse les premières supprimées ; l'écran le dit.
