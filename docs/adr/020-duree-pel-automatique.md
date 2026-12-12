# ADR-020 — Durée du prêt PEL automatique

Statut : accepté (2026-12-12).

## Contexte
Les intérêts totaux d'un prêt PEL sont fixés par les droits acquis (droits × 2,5, `pel_loan.json`) : le capital est celui dont les intérêts, sur la durée choisie, égalent ce total. Une durée plus courte donne donc **un capital plus grand pour le même coût en intérêts**, avec une mensualité plus haute. Avec un PEL à 4,2 % et un prêt bancaire à 3,51 %, emprunter davantage au PEL remplace de l'argent plus cher.

## Décision
Option `pelYearsAuto` (saisie). Le moteur calcule le plan pour chaque durée autorisée (2 à 15 ans, lues dans la règle) et retient celle qui minimise, dans l'ordre : le capital qui ne tient pas sous la limite de mensualité (`shortfall`, meilleure durée comparée), puis le coût du crédit. À égalité, la durée la plus longue (mensualité la plus basse). La durée saisie est alors ignorée ; la durée retenue est exposée (`Computation.pelAuto`).

Pour que la recherche (jusqu'à 14 calculs complets) reste instantanée, le TAEG passe en double précision (arrondi à 4 décimales) et les échéanciers identiques sont mis en cache : un calcul passe de ~175 ms à ~10 ms.

## Extension : Action Logement (2026-12-12)
Option `alYearsAuto` (durée libre jusqu'à 25 ans, montant indépendant de la durée). La recherche est faite en deux temps, PEL puis Action Logement sachant le PEL retenu (14 + 25 calculs au lieu de 350 pour une recherche conjointe). Durée minimale : aucune n'est documentée dans la règle, la recherche part de 1 an ; c'est le critère (limite de mensualité, puis coût) qui écarte les durées irréalistes.

## Alternatives écartées
- Optimiser conjointement toutes les durées d'aides (Action Logement jusqu'à 25 ans, PTZ fixé par la tranche) : le PTZ est imposé, Action Logement n'a pas de plafond d'intérêts fixe ; hors périmètre.
- Remboursement anticipé du PEL pendant le différé : conditions variables selon les banques (certaines sans indemnité, d'autres avec), non vérifiables : non modélisé.

## Limites
Le lissage reste appliqué aux seuls prêts bancaires. La recherche est exhaustive mais ne tient pas compte de la prime d'État des anciens plans (non modélisée).
