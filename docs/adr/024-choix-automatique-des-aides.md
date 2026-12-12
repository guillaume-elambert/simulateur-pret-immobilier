# ADR 024 — Choix automatique des aides par sous-simulation

Statut : remplacé par l'ADR 025

## Contexte
Sans liste explicite (`selectedAids` absent), le simulateur retenait toutes les aides applicables. Or une aide n'est pas toujours avantageuse : un PEL à 4,2 % sur 15 ans alourdit la mensualité par euro emprunté plus qu'un prêt bancaire à 4,05 % sur 25 ans. Sur un cas réel, ajouter le PEL faisait passer le 25 ans de 35 % (viable) à plus de 36 % d'endettement.

## Décision
- Sans liste explicite, chaque durée comparée (chaque « sous-simulation ») utilise la combinaison de prêts aidés (PTZ, Action Logement, PEL, éco-PTZ…) qui finance le mieux : le moins de capital hors limite de mensualité, puis le crédit le moins cher. Les subventions restent toujours retenues. Les combinaisons sont énumérées (au plus quelques aides, donc quelques dizaines de cas).
- Étape 1 : chaque combinaison est calculée avec les durées PEL / Action Logement saisies (ou la plus longue autorisée en automatique). Étape 2 : la recherche automatique de ces durées (ADR-020) est lancée pour chaque combinaison qui gagne au moins une durée.
- `DurationRow.aids` indique les aides retenues pour la durée ; `Computation.aidIds` celles du plan décrit par `plan`, `aids` et `financingCosts`. `selectedAidsFor` fabrique la liste explicite d'une sous-simulation.
- Les alternatives d'une durée (ADR-023) varient aussi les aides : combinaisons d'aides d'abord (répartition du moteur), puis, pour les deux meilleures, la répartition entre prêts saisis.
- Une liste explicite (bouton « Sélection modifiée manuellement ») reste prioritaire et s'applique à toutes les durées ; « Revenir à la sélection automatique » la supprime.
- Les pages de résumé (accueil, éditeur) décrivent le plan de la durée qu'elles affichent.

## Alternatives écartées
- Un seul jeu d'aides pour toute la simulation (comme la recherche de durée PEL) : une aide peut être utile à 30 ans et nuisible à 15 ans.
- Retirer le choix manuel : il reste utile pour forcer une aide.

## Conséquences
Temps de calcul plus élevé (de l'ordre de 1,5 s avec lissage activé, mis en cache). Pour les alternatives, les durées PEL / Action Logement des autres combinaisons reprennent celles trouvées pour la combinaison principale (approximation).
