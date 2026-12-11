# ADR-004 — Graphiques

- **Statut** : proposé · **Date** : 2026-12-11

## Contexte
Besoins (SPEC §8) : coût total empilé (capital / intérêts / assurance / frais), mensualité et taux d'endettement par durée avec seuil, répartition emplois/ressources, cascade « prix → aides → reste à financer », tableau d'amortissement. Exigences : accessibilité (AA), thèmes clair/sombre, export image, poids.

## Décision
**SVG écrit à la main** sur `d3-scale` + `d3-shape` (≈ 25 Ko gz, chargés à la demande).
- Éléments focusables, `aria-label`, alternative tabulaire, **motifs en plus des couleurs** (pas d'information portée par la couleur seule).
- Thème par variables CSS.
- Export SVG trivial, PNG par canvas depuis le SVG.

## Alternatives écartées
- **ECharts 6** : très lourd, rendu canvas peu accessible.
- **Chart.js** : canvas, accessibilité limitée.
- **Observable Plot** : peu de contrôle sur l'interaction et l'accessibilité.

## Conséquences
- Plus de code de présentation à écrire et à tester (composants de graphiques maison), compensé par un contrôle total du rendu et un coût de bundle faible.
- Les graphiques affichent la mention « calculé le … · barèmes au … » (ADR-016).
