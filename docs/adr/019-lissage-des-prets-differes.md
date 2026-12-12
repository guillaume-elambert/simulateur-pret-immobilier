# ADR-019 — Lissage des prêts différés

Statut : accepté (2026-12-12).

## Contexte
Un prêt différé (PTZ : différé total de 2 à 10 ans) ne pèse pas sur les premières mensualités, puis s'ajoute aux prêts bancaires encore en cours : le pic arrive après le différé et peut dépasser la mensualité souhaitée (ou le taux d'endettement maximal). Pendant le différé, la marge sous la limite reste inutilisée.

## Décision
Option `smoothDeferral` (saisie, jamais dérivée, ADR-016). Quand elle est active et qu'une limite existe (mensualité souhaitée, sinon taux d'endettement maximal) :
- la fenêtre = durée du plus long différé parmi les prêts à montant fixé (aides comprises) ;
- pendant la fenêtre, chaque mois, les prêts bancaires dont le montant est calculé paient `limite − postTravaux − autres prêts − assurance`, au prorata de leur annuité (jamais moins que l'annuité) ;
- à la fin de la fenêtre, l'échéance est recalculée en annuité sur le capital restant dû et la durée restante : le prêt finit à la même date, avec moins d'intérêts ;
- la répartition entre prêts (`tune`) est ajustée sur le pic **après** la fenêtre ; le déficit de financement est cherché par dichotomie (les échéances lissées ne sont plus proportionnelles au capital) ; la colonne « mensualité » affiche le plus grand paiement hors assurance.

## Alternatives écartées
- Rallonger la durée des prêts bancaires : contredit les durées saisies et ne réduit pas le pic.
- Un prêt « à paliers » avec deux échéances saisies à la main : demande à l'utilisateur de calculer ce que le simulateur sait faire.

## Limites
Seuls les prêts bancaires à montant calculé sont lissés (les prêts à montant fixé gardent leur échéancier). Un seul palier : la fenêtre est la durée du plus long différé. Le lissage n'est pas proposé comme offre de banque réelle : à confirmer avec le prêteur.
