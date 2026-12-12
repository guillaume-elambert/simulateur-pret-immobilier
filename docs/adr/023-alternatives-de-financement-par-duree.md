# ADR 023 — Alternatives de financement pour une durée comparée

Statut : remplacé par l'ADR 025

## Contexte
Pour une durée comparée donnée, avec plusieurs prêts « reste à emprunter » saisis (par exemple 15 ans à 3,51 %, 20 ans et 25 ans à 4,05 %), le moteur choisit seul la répartition du montant à emprunter : le coût total le plus bas sous la mensualité souhaitée (ADR-018). Quand la limite ne peut pas être tenue, ce choix peut être loin d'un plan viable et l'utilisateur ne voit pas les autres possibilités.

## Décision
- `computeAlternatives` (`src/engine/compute.ts`) construit, pour une durée, les plans où le montant à emprunter va à un prêt seul ou à deux prêts combinés jusqu'à la limite (le même solveur que le plan principal, restreint à ce sous-ensemble). Les plans identiques sont fusionnés ; on garde les trois meilleurs : d'abord les plans viables (sans alerte ni capital hors limite), le moins cher en premier, puis ceux qui s'écartent le moins de la limite (capital hors limite, écart relatif des alertes, coût).
- `computeSimulation` accepte un `variant` (`{ years, loanIds }`) qui restreint les prêts partageant le montant pour cette durée. C'est un choix d'affichage : jamais persisté (ADR-016), exclu de la recherche automatique des durées PEL / Action Logement.
- La page de résultats affiche ces trois alternatives sous « Durée comparée » ; la première est appliquée par défaut et l'alternative choisie pilote le tableau des prêts, les graphiques, le coût du crédit et la comparaison avec / sans lissage.

## Alternatives écartées
- Proposer les meilleures durées entre elles (première version, ADR 022) : ne répond pas au besoin, qui est de comparer des plans pour une même durée.
- Énumérer toutes les répartitions possibles entre trois prêts ou plus : le programme est linéaire avec une contrainte, l'optimum est un prêt seul ou deux prêts mélangés.

## Conséquences
Jusqu'à six calculs d'une durée en plus par affichage (mémoïsés). Sans au moins deux prêts à dimensionner, aucune alternative n'est proposée.
