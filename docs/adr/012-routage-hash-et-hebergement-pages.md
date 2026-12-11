# ADR-012 — Routage par hash et hébergement GitHub Pages

- **Statut** : proposé · **Date** : 2026-12-11

## Contexte
Dépôt cible : `guillaume-elambert/simulateur-pret-immobilier` (public, vide, `main`, Pages inactif au 2026-12-11). Le site utilisateur `guillaume-elambert.github.io` porte le domaine personnalisé `elambert-guillau.me` : sans domaine propre, l'appli serait servie sur `elambert-guillau.me/simulateur-pret-immobilier/` (301 constaté, 404 tant que Pages est inactif), **dans la même origine que le portfolio** (même `localStorage`/IndexedDB). GitHub Pages sert le texte en gzip, `access-control-allow-origin: *`, `max-age=600`.

## Décision
- **Mise à jour 2026-12-11 (décision de l'utilisateur)** : le sous-domaine dédié est abandonné ; l'appli est servie à l'URL par défaut `https://elambert-guillau.me/simulateur-pret-immobilier/`, avec le base path `/simulateur-pret-immobilier/` (`VITE_BASE`). Conséquence assumée : **origine partagée avec le portfolio** (même `localStorage`/IndexedDB) ; on préfixe les noms de base IndexedDB et de clés par `simulateur-` et on n'y stocke aucun secret hors des clés d'exécution déjà prévues.
- **Base path configurable** (`/` sur un domaine dédié, `/simulateur-pret-immobilier/` en production).
- **Routage par hash** (`/#/…`) : pas de réécriture d'URL côté serveur, pas de `404.html` de contournement.
- **Déploiement** : Pages avec `build_type=workflow` (GitHub Actions), jamais de push ni d'activation sans l'accord de l'utilisateur.
- Les fichiers à contenu variable (snapshot des communes, règles) ont des noms hachés ; cache IndexedDB / service worker (M6).

## Alternatives écartées
- **Chemin sur l'origine partagée** : stockage navigateur mélangé avec le portfolio, risque de collision et de fuite entre applications.
- **History API + `404.html`** : détour fragile pour un gain nul ici.

## Conséquences
- L'origine finale sert aussi à `--origins` (PocketBase) et aux guides d'hébergement.
- Prérequis M1 (liste stricte des questions bloquantes) : `gh` authentifié depuis la session (`gh auth login` par l'utilisateur ; je ne saisis jamais de jeton), nom du sous-domaine + CNAME, accord pour activer Pages.
