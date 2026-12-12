# ADR 027 — Différé des prêts standards et charges pendant le différé

Statut : accepté (règles de calcul bancaires **non vérifiées**, voir ci-dessous)

## Contexte
Pour un achat sur plan (VEFA) ou une construction, la banque débloque les fonds au fil des travaux. L'emprunteur peut obtenir un différé d'amortissement (partiel : intérêts et assurance payés ; total : assurance seule, intérêts capitalisés). Pendant ce temps, il paie souvent encore son loyer. Le simulateur ne savait différer que les aides (PTZ…).

## Décision
- Champ `bankDeferral` de la simulation : `{ kind: 'partial' | 'total', months (1–36), currentChargesCents?, countCharges? }`. **Propre au projet : absent des valeurs communes** (`DEFAULT_KEYS`). Saisie dans l'étape « Financement ».
- Chaque prêt bancaire sans différé propre reçoit ce différé (borné à la durée du prêt − 1 mois). Les calculs d'amortissement, de répartition et de coût existants s'appliquent tels quels.
- Pendant le différé, les mensualités du projet et les charges actuelles saisies (loyer…) sont mises côte à côte. Le taux d'endettement de cette fenêtre est calculé et donne l'alerte `deferral_ratio` s'il dépasse le maximum (avec la tolérance de l'ADR-026). Un plan dont la fenêtre dépasse la limite n'est pas viable : le capital « hors limite » (`shortfall`) en tient compte.
- `countCharges` (vrai par défaut) choisit si ces charges comptent sous les 35 % : les sources divergent (voir `docs/rules-inventory.md`), l'utilisateur voit l'effet des deux lectures.
- Le surplus : avec le lissage activé, ce que la fenêtre laisse sous la limite (limite tolérée − charges − mensualités) rembourse par anticipation du capital des prêts différés (`LoanTerms.deferralBoost`), au prorata des montants. Sans lissage, aucun surplus n'est injecté.

## Alternatives écartées
- Un différé saisi prêt par prêt seulement : déjà possible dans le modèle, mais pas pour comparer des durées avec des montants calculés par le moteur.
- Un réglage séparé pour le surplus : redondant avec le lissage, qui a déjà ce sens (« rembourser plus vite pendant le différé »).
- Compter les charges hors de la limite : proposé comme option plutôt qu'imposé.

## Conséquences
- Les règles ci-dessous restent `unverified` et sont affichées comme indicatives : durée maximale du différé (36 mois, issue de sources de courtiers), prise en compte du loyer dans les 35 %, ratio calculé sur la mensualité du différé ou sur celle d'après, indemnités de remboursement anticipé non modélisées.
- L'alerte de fenêtre utilise le maximum d'endettement des règles HCSF déjà en données.
