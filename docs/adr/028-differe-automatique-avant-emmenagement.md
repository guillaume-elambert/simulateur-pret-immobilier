# ADR 028 — Prêts qui démarrent avant l'emménagement : différés calculés automatiquement

Statut : accepté. Complète l'ADR 027 (règles bancaires toujours `unverified`).

## Contexte
Pour un achat sur plan, une construction ou des travaux, l'emprunteur rembourse avant d'occuper le logement et paie encore son logement actuel. Il ne doit pas avoir à choisir lui-même quels différés activer : le simulateur doit retenir ceux qui coûtent le moins cher, sous le plafond d'endettement, au plus près des mensualités souhaitées.

## Décision
- `bankDeferral` devient « le prêt démarre avant l'emménagement » : `delayMonths` (mois avant l'emménagement, 1–36), `currentChargesCents`, `countCharges`, et, **seulement en mode manuel**, `kind` + `months` (différé des prêts bancaires). Sans `kind`, le différé est automatique. Propre au projet, hors valeurs communes.
- Les charges actuelles sont payées à côté des mensualités pendant `delayMonths` (au moins la durée du différé). Le taux d'endettement de cette période donne l'alerte `deferral_ratio` et entre dans `shortfall`.
- **Automatique** : l'exploration (ADR 025) compare, pour chaque combinaison d'aides, trois candidats : pas de différé, différé partiel, différé total (sur `delayMonths`). Les plans sont classés comme les autres (`compareRows` : viable d'abord, le moins cher, sinon le plus proche des limites). Chaque option garde son différé dans sa simulation figée, donc elle se recalcule à l'identique. Les étapes suivantes (durées PEL/AL, répartition des prêts) partent du meilleur candidat.
- Les aides : le seul différé légal trouvé est celui du PTZ, fixé par sa tranche de revenus (déjà dans `ptz.json`) ; il est donc déjà « automatique » et sa fenêtre est prise en compte. Aucun différé n'est inventé pour les autres aides (constat dans `docs/rules-inventory.md`).
- Le surplus d'une période avant emménagement sous la limite rembourse des prêts différés par anticipation si le lissage est actif (ADR 027).

## Alternatives écartées
- Faire varier la durée du différé (6, 12, 18… mois) : multiplierait le coût du calcul ; la durée avant l'emménagement est celle du différé automatique, et le mode manuel permet une autre durée.
- Laisser le choix du type de différé à l'utilisateur : c'est justement ce qui est automatisé.

## Conséquences
- Coût du calcul : l'étape 1 de l'exploration est multipliée par 3 (≈ 1,1 s au lieu de 0,8 s sur le cas de référence, ≈ 3,5 s avec lissage), dans le Web Worker.
- Le simulateur ne présume pas que le loyer compte dans les 35 % : `countCharges` reste au choix (ADR 027).
