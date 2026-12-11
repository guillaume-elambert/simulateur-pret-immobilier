# ADR-017 — Graphiques SVG sans d3

- **Statut :** accepté (2026-12-11) — précise l'ADR-004.
- **Contexte :** l'ADR-004 prévoyait du SVG maison « sur `d3-scale` + `d3-shape` ». Les trois premiers graphiques (emplois / ressources, mensualité par durée avec limite d'endettement, coût du crédit par durée) sont des barres : une échelle linéaire et des rectangles suffisent.
- **Décision :** des composants React SVG (`BarChart`, `StackedBars`) et des fonctions pures testées en Node (`scales.ts` : `niceCeil`, `ticks`, `scale`, `stack`). Aucune dépendance ajoutée. d3 reste envisageable pour des courbes (amortissement) si le besoin apparaît.
- **Accessibilité :** chaque graphique a un `<title>` qui énumère toutes les valeurs ; les montants sont écrits sur les barres et dans une légende en texte (jamais la couleur seule) ; les couleurs viennent des variables du thème (clair, sombre) ; les étiquettes ont un halo pour rester lisibles sur la ligne de limite.
- **Alternative écartée :** d3-scale + d3-shape dès maintenant — ~25 Ko gzip de plus pour des fonctions de dix lignes, sans gain pour des barres.
- **Conséquence :** le budget JS reste inchangé ; si des courbes arrivent, réévaluer d3-shape seul.
