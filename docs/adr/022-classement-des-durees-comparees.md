# ADR 022 — Classement des durées comparées et option affichée

Statut : accepté

## Contexte
La page de résultats affichait par défaut la première durée sans alerte, sinon la durée du milieu. Quand aucune durée ne respecte toutes les limites (cas réel : 20 ans à 38,91 %, 25 ans à 36,47 %, 30 ans à 35 % mais au-delà de la durée maximale de 27 ans), c'était donc la durée du milieu, l'une des plus éloignées de la limite de 35 %, qui était mise en avant. Le coût du crédit de l'en-tête était de plus celui de la dernière durée, indépendamment de celle affichée plus bas.

## Décision
- `rankRows` (`src/engine/ratios.ts`) classe les durées : d'abord celles sans alerte (la plus courte, donc la moins chère, en premier), puis par écart relatif aux limites (somme de (valeur − limite) / limite sur les alertes taux d'endettement, durée maximale, usure), le coût du crédit départageant les égalités.
- La durée affichée par défaut sur la page de résultats est la mieux classée (et non plus celle du milieu) ; le coût du crédit de l'en-tête suit la durée affichée. Le choix des alternatives pour une durée est décrit dans l'ADR 023.
- `headlineRow` (cartes de l'accueil, récapitulatif de l'éditeur) garde la durée du milieu si elle respecte les limites, sinon prend la mieux classée.

## Alternatives écartées
- Ne classer que sur le taux d'endettement : placerait en tête la durée la plus longue même quand elle dépasse la durée maximale autorisée.
- Masquer les durées hors limites : cache précisément l'information utile quand rien n'est viable.

## Conséquences
Le critère d'écart relatif est un choix de présentation, pas une règle réglementaire : les limites viennent toujours des données (HCSF).
