# ADR-008 — Montants et arrondis

- **Statut** : accepté pour M2 (demi supérieur, au centime, à chaque échéance, dernière échéance ajustée ; à confronter à des simulateurs publics datés) · **Date** : 2026-12-11

## Contexte
Règle 4 : moteur pur et déterministe, montants en centimes entiers ou en décimal exact, jamais en flottants naïfs. Besoins : annuités, TAEG (taux actuariel par IRR), puissances et racines fractionnaires, amortissement avec assurance, intérêts intercalaires.

## Décision
- Type brandé **`Cents`** (entier) pour tout montant ; conversion explicite aux frontières (saisie, affichage).
- **`decimal.js`** (≈ 12 Ko gz) **confiné à `src/engine`** pour taux, puissances et TAEG ; les autres couches ne manipulent que des `Cents`.
- Convention d'arrondi **documentée dans le code et dans ce fichier** : arrondi au centime à chaque échéance, dernière échéance ajustée pour solder exactement le capital ; mode d'arrondi (demi supérieur) confronté aux cas d'or et aux simulateurs publics datés, puis figé en M2.
- Contrôle indépendant : le sous-agent `verif-calculs` recalcule en Python `Decimal`.

## Alternatives écartées
- **Flottants** : interdits par CLAUDE.md.
- **BigInt à virgule fixe** : racines et puissances fractionnaires pénibles (TAEG).
- **`big.js`** : pas de puissances fractionnaires, utiles au TAEG.

## Conséquences
- Écarts d'arrondi possibles face aux banques : la convention est affichée dans l'UI (« méthode de calcul ») et testée par propriétés (`fast-check` : capital amorti = capital emprunté, intérêts ≥ 0, mensualité décroissante avec la durée).
