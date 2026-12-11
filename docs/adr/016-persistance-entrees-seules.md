# ADR-016 — Persistance : entrées seules, dérivés recalculés à l'ouverture

- **Statut** : **décidé par l'utilisateur (2026-12-11)** — formalisé ici · **Date** : 2026-12-11
- **Modifie** : SPEC §3.3 (zone non stockée), §4 « Localisation » (code INSEE seul), §6.2 (suppression de « une simulation enregistre la version de barèmes utilisée et propose de recalculer »), §7.4 (« entrées seules » précisé).

## Contexte
Consigne de l'utilisateur lors de la validation du plan : **ne stocker en base que les informations fixes** (le code INSEE après recherche de la commune, les informations sur le bien…) ; **tout ce qui est dynamique** (calcul des mensualités du prêt, zone ABC du logement…) **est recalculé à chaque ouverture de la fiche**, car si les valeurs des jeux de données ou des API changent, les résultats changent aussi.

## Décision
| Stocké (entrées) | Recalculé à chaque ouverture (jamais écrit) |
|---|---|
| **Commune : code INSEE seul** | nom, code postal, département, population, **zone ABC**, statut `unsupported`, redirection ancien → nouveau code après fusion |
| Foyer (composition, revenus/RFR saisis, apport, épargne…) ; bien (type, neuf/ancien, usage, prix, surface, DPE, budget travaux, terrain…) | frais de notaire, DMTO, TPF, taxe d'aménagement, coût du projet, besoin de financement |
| Prêts **tels que saisis** (durée, taux, assurance, différé, type) ; un prêt « = reste à financer » est stocké comme **règle**, pas comme valeur | mensualités, TAEG, coût total, tableau d'amortissement, taux d'endettement, reste à vivre, alertes HCSF/usure |
| Choix : aides retenues, aides libres (montant + source saisis), **surcharges manuelles explicites** (zone forcée, montant notifié) | éligibilité, montant, raisons, étapes, versement et cumuls de chaque aide |
| Durées comparées, date de référence **épinglée** (facultative) | résultats par durée, comparaisons, graphiques |

Règles d'application :
1. **Date de référence = date du jour à chaque ouverture** (paramètre du moteur) ; une date épinglée n'existe que si l'utilisateur la saisit.
2. **Surcharges** : entrées explicites, toujours affichées **à côté** de la valeur calculée, avec avertissement en cas de divergence.
3. **Figer un résultat = l'exporter** (PDF/JSON daté, avec version des barèmes) ; jamais l'écrire dans la fiche. Exports et liens de partage ne contiennent que des entrées ; à l'import, tout champ dérivé est ignoré.
4. **Transparence** : chaque écran de résultat affiche « calculé le {date} · barèmes au {date de lecture la plus ancienne} · zonage {arrêté} » (en mémoire).
5. **Jeu de référence indisponible** (snapshot non chargé, hors-ligne sans cache, API en panne) : « en cours / à confirmer », **jamais 0 ni la dernière valeur connue**.
6. **Fusion de communes** : ancien code redirigé à l'ouverture avec avis ; nouveau code écrit seulement à la prochaine sauvegarde ou sur confirmation (aucune écriture silencieuse à l'ouverture).
7. Le moteur étant pur et rapide, le recalcul est mémoïsé **en mémoire** sur (entrées, version des règles, date).

## Garde-fous automatisés
1. Persistance via un schéma zod `.strict()` sans champ dérivé ; `Résultats` est un type distinct jamais passé à un adaptateur.
2. Test qui échoue si une clé de résultat (`zone`, `amount`, `monthlyPayment`, `eligible`…) est écrite par un adaptateur ou un export.
3. Test de déterminisme : `persist → reload → recompute = compute`.
4. Test : modifier un JSON de règles ou le snapshot change le résultat d'une fiche déjà enregistrée, sans migration.

## Alternative écartée
**Enregistrer la version des barèmes et proposer « recalculer avec les barèmes à jour »** (SPEC §6.2 d'origine) : deux états à maintenir, résultats périmés par défaut, colonnes de résultat dans les moteurs distants.

## Conséquences
- Les fiches suivent les sources (arrêté, barèmes, taux) sans migration ni action de l'utilisateur ; les résultats peuvent donc évoluer d'une ouverture à l'autre (conséquence voulue, rendue visible par la mention de la date et des barèmes).
- Moins de conflits de synchronisation et aucune colonne de résultat dans les tables.
- Les migrations de données (`data_version`) ne concernent que des entrées.
