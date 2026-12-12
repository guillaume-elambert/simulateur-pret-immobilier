# ADR 026 — Tolérance sur la mensualité sans lissage

Statut : accepté

## Contexte
Sans lissage (ADR-019), un prêt différé (PTZ…) est bien pris en compte, mais la mensualité totale monte quand il commence à être remboursé. Un plan qui dépasse de très peu la mensualité souhaitée ou le taux d'endettement maximal était alors écarté, ce qui retirait les prêts différés des options de financement (et le libellé de l'option laissait croire qu'ils étaient ignorés).

## Décision
- Quand le plan contient un prêt différé et que le lissage n'est pas actif, la mensualité souhaitée (ou à défaut le plafond d'endettement) et le taux d'endettement maximal sont respectés avec une tolérance relative de 1,5 % (`TOLERANCE_WITHOUT_SMOOTHING`) : le calcul de la répartition, le capital « hors limite » et l'alerte d'endettement l'utilisent. Avec lissage, ou sans prêt différé, aucune tolérance.
- La durée maximale n'a pas de tolérance. La limite affichée (ligne « Limite : 35 % », texte « pour rester sous … ») reste la valeur nominale.
- Le libellé de l'option de lissage explique les deux comportements.

## Alternatives écartées
- Tolérance en points d'endettement (35 % → 36,5 %) : plus large que demandé.
- Tolérance dans tous les cas : fausserait les plans sans différé, où la mensualité est constante et la limite exacte.

## Conséquences
Un plan avec PTZ peut apparaître viable à 35,5 % d'endettement sans lissage. Ce n'est pas une règle réglementaire : c'est un réglage du simulateur.
