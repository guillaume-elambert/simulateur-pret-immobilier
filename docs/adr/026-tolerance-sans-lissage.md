# ADR 026 — Tolérance sur les limites des plans à prêt différé

Statut : accepté

## Contexte
Sans lissage (ADR-019), un prêt différé (PTZ…) est bien pris en compte, mais la mensualité totale monte quand il commence à être remboursé. Un plan qui dépasse de peu la mensualité souhaitée ou le taux d'endettement maximal était écarté, ce qui retirait les prêts différés des options de financement.

## Décision
- Une tolérance relative, réglable de 0 à 3 % (curseur, 1,5 % par défaut, enregistrée dans la simulation : `tolerancePercent`), s'applique quand le plan contient un prêt différé, avec ou sans lissage (le lissage nivelle alors la mensualité à la limite tolérée). Elle élargit la mensualité souhaitée saisie et le maximum légal (35 % d'endettement ou la mensualité équivalente), sans jamais dépasser le maximum légal lui-même tolérée. Elle joue sur la répartition, le capital « hors limite » et l'alerte d'endettement.
- La tolérance fait partie des valeurs communes (ADR-018) : elle est copiée dans une nouvelle simulation, réalignable, et modifiable par simulation.
- Sans prêt différé, aucune tolérance : la limite est exacte. La durée maximale n'a pas de tolérance. Les limites affichées (ligne « Limite : 35 % », « pour rester sous … ») restent nominales.
- Le curseur est dans l'encart « Options avancées » des résultats et dans l'éditeur, à côté de l'option de lissage .

## Alternatives écartées
- Tolérance en points d'endettement : l'écart demandé est relatif.
- Tolérance dans tous les cas : fausserait les plans sans différé, où la mensualité est constante.

## Conséquences
Avec 1,5 % le plafond de 35 % devient 35,525 % ; un plan à 35,96 % demande au moins 2,74 % (3 % le couvre). Ce n'est pas une règle réglementaire : c'est un réglage du simulateur.
