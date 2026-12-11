# ADR-003 — Framework UI

- **Statut** : proposé · **Date** : 2026-12-11

## Contexte
SPA 100 % front servie par GitHub Pages ; formulaires denses, tableaux comparatifs, dialogues de conflit, combobox de recherche de commune, graphiques accessibles, FR/EN, thèmes clair/sombre. Budget de JS initial ≤ 200 Ko gzip.

## Décision
- **React 19 + Vite 8 + TypeScript strict.**
- Routage **par hash** (`/#/…`) : compatible Pages sans réécriture d'URL (ADR-012).
- État local léger : **Zustand** (l'état métier est dérivé : entrées → moteur pur → résultats, ADR-016).
- Primitives accessibles (combobox, dialog, tabs, disclosure) : **React Aria Components** ou Radix, tranché par un spike de taille et d'ergonomie en M1.
- CSS : variables CSS (thème clair/sombre/auto), pas de bibliothèque de styles lourde.
- Chargement différé (import dynamique) : index des communes, graphiques, exports, QR, clients de bases.

## Alternative écartée
**Svelte 5** : bundle plus petit, mais écosystème d'accessibilité, de tests (Testing Library, axe) et de composants (combobox, dialogues, grilles) plus mince pour ce projet ; le gain de taille ne compense pas le coût de réécriture de primitives accessibles.

## Conséquences
- Le moteur (`domain`, `engine`, `rules`) reste sans React ni DOM, testable en Node pur.
- Le budget de 200 Ko gz est contrôlé en CI.
