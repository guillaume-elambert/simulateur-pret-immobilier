# Plan d'exécution (M0 à M6)

Date : 2026-12-11. Plan **approuvé par l'utilisateur** à la fin de la phase de recherche de M0. Les résultats empiriques et l'inventaire détaillé sont dans [`rules-inventory.md`](rules-inventory.md), [`db-capabilities.md`](db-capabilities.md), [`research/`](research/) et les décisions dans [`adr/`](adr/). La source de vérité fonctionnelle reste [`SPEC.md`](SPEC.md).

Règles transverses : un commit Conventional par unité cohérente (anglais) ; rien n'est « fini » sans `typecheck + lint + test + build` verts ; toute UI vérifiée desktop + mobile × clair + sombre × FR + EN avec captures ; toute valeur réglementaire passe par le skill `aides-immo-fr` ; `verif-calculs` après chaque changement de `engine/` ou `rules/` ; `veille-reglementaire` avant chaque mise en production et à chaque 1er janvier.

## 1. Principe directeur de persistance (consigne de l'utilisateur, 2026-12-11) — ADR-016
**On ne stocke en base que des faits fixes, saisis ou choisis par l'utilisateur. Tout ce qui dépend d'un jeu de données, d'une API ou d'un barème est recalculé à chaque ouverture de la fiche**, pour qu'elle reflète toujours l'état actuel des sources : si un arrêté de zonage, un plafond ou un taux change, les montants changent d'eux-mêmes, sans migration ni action de l'utilisateur.

| Stocké (entrées, schéma de persistance `.strict()`) | Recalculé à chaque ouverture (jamais écrit en base) |
|---|---|
| **Commune : le code INSEE seul** (choisi par la recherche) | nom, code postal, département, population, **zone ABC**, statut `unsupported`, redirection ancien → nouveau code après fusion |
| Foyer (composition, revenus / RFR saisis, apport, épargne…) ; bien (type, neuf/ancien, usage, prix, surface, classe DPE, budget travaux, terrain…) | frais de notaire, DMTO, TPF, taxe d'aménagement, coût du projet, besoin de financement |
| Prêts **tels que saisis** (durée, taux, assurance, différé, type) ; un prêt « = reste à financer » est stocké comme **règle**, pas comme valeur | mensualités, TAEG, coût total, tableau d'amortissement, taux d'endettement, reste à vivre, alertes HCSF / usure |
| Choix de l'utilisateur : aides retenues (cases cochées), aides libres (montant + source saisis), **surcharges manuelles explicites** (zone forcée, montant notifié par un organisme) | éligibilité, montant, raisons, étapes, versement et cumuls de chaque aide |
| Durées comparées, date de référence **épinglée** (facultative) | résultats par durée, comparaisons, graphiques |

Conséquences actées :
- **Date de référence = date du jour à chaque ouverture** (paramètre du moteur, jamais `Date.now()` dans `engine`) ; une date épinglée n'existe que si l'utilisateur la saisit.
- **Surcharges** (zone forcée, montant notifié) : stockées comme entrées explicites, toujours affichées **à côté** de la valeur calculée, avec avertissement si elles divergent.
- **Figer un résultat = l'exporter** (PDF/JSON daté, avec version des barèmes), jamais l'écrire dans la fiche. Exports et liens de partage contiennent les entrées seules ; à l'import, tout champ dérivé est ignoré.
- **Transparence** : chaque écran de résultat affiche « calculé le {date} · barèmes au {date de lecture la plus ancienne} · zonage {arrêté} » (en mémoire, non stocké). Aucune version de barèmes n'est mémorisée dans la fiche.
- **Jeu de référence indisponible à l'ouverture** (snapshot pas encore chargé, hors-ligne sans cache, API en panne) : les dérivés concernés affichent « en cours / à confirmer », **jamais 0 ni la dernière valeur connue**. Le moteur étant pur et rapide, on recalcule (mémoïsation en mémoire sur entrées + version des règles + date).
- **Fusion de communes** : ancien code redirigé à l'ouverture via la table du snapshot avec un avis ; le nouveau code n'est écrit qu'à la prochaine sauvegarde ou sur confirmation (aucune écriture silencieuse à l'ouverture).
- **Effet sur la SPEC** (retouches faites en M0, tracées dans l'ADR-016) : §6.2 « enregistre la version de barèmes utilisée et propose de recalculer » **supprimé** ; §3.3 la zone n'est pas stockée (seule la surcharge l'est) ; §4 « Localisation » ne stocke que le code INSEE ; §7.4 « entrées seules » précisé.
- **Garde-fous automatisés** : (1) la persistance passe par un schéma zod `.strict()` sans champ dérivé ; (2) test qui échoue si une clé de résultat (`zone`, `amount`, `monthlyPayment`, `eligible`…) est écrite par un adaptateur ou un export ; (3) test de déterminisme `persist → reload → recompute = compute` ; (4) test « modifier un JSON de règles ou le snapshot change le résultat d'une fiche déjà enregistrée, sans migration ».
- Bénéfices induits : moins de conflits de synchro (seules des entrées sont en jeu) et aucune colonne de résultat dans les tables des moteurs distants.

---


## 2. Choix techniques (un ADR chacun : recommandation / alternative écartée)
Versions lues sur le registre npm le 2026-12-11. Budget : JS initial ≤ 200 Ko gzip ; graphiques, exports, index communes, QR en chargement différé.

| ADR | Décision recommandée | Alternative écartée (raison) |
|---|---|---|
| 003 UI | **React 19 + Vite 8 + TypeScript strict**, routage **hash** (`/#/…`, compatible Pages sans réécriture), état local léger (Zustand), primitives a11y (React Aria Components ou Radix pour combobox/dialog) | Svelte 5 : bundle plus petit mais écosystème a11y/tests plus mince pour combobox, dialogues de conflit, formulaires lourds |
| 004 Graphiques | **SVG maison** sur `d3-scale` + `d3-shape` (≈25 Ko gz) : barres empilées, courbes + seuil, cascade, plan emplois/ressources, amortissement. Accessibilité totale (éléments focusables, `aria-label`, motifs en plus des couleurs), thème par variables CSS, export SVG/PNG trivial | ECharts 6 (très lourd, canvas peu accessible) ; Chart.js (canvas, a11y limitée) ; Observable Plot (peu de contrôle sur interaction/a11y) |
| 005 Exports | CSV/JSON/Markdown maison ; **XLSX** par écriture minimale (fflate + XML, ou `write-excel-file`, tranché par un spike de taille en M6) ; **PDF** `pdfmake` chargé à la demande (≈307 Ko gz, jamais dans le bundle initial) + feuille de style d'impression ; PNG via canvas depuis le SVG ; **QR** `qrcode-generator` (≈7 Ko gz) ; lien de partage `fflate` (deflate) + base64url dans le fragment | `xlsx` (npm 0.18.5 abandonné, vulnérable) ; `exceljs` (≈900 Ko) ; `jspdf` (30 Mo installés, rendu texte moins fiable) |
| 006 IndexedDB | **`idb`** (1 Ko gz) + migrations maison (obligatoires de toute façon pour `data_version`) | Dexie 4 (≈30 Ko gz, son propre versionnage double notre mécanisme) |
| 007 i18n | **i18next + react-i18next**, clés typées (module augmentation), script de parité FR/EN en CI, règle ESLint `i18next/no-literal-string`, `Intl.*` pour nombres/devises/dates | Lingui / Paraglide (extraction à l'étape de build supplémentaire ; gain marginal ici) |
| 008 Montants | **Centimes entiers** (type brandé `Cents`) + **`decimal.js`** (12 Ko gz) confiné à `src/engine` pour taux, puissances et TAEG ; arrondi à la banque documenté (au centime, par échéance, dernière échéance ajustée) ; contrôle indépendant en Python `Decimal` par `verif-calculs` | Flottants (interdit par CLAUDE.md) ; `BigInt` à virgule fixe (racines/puissances fractionnaires pénibles) ; `big.js` (pas de puissances fractionnaires, utiles au TAEG) |
| 009 Validation | **zod 4** (déjà prescrit par CLAUDE.md) ; variante `zod/mini` côté UI si le budget l'exige | valibot (plus léger, mais deux écosystèmes à maintenir) |
| 013 Tests | Vitest 5 + `fast-check` (propriétés d'amortissement), Playwright + `@axe-core/playwright`, `msw` pour mocker les API de commune, contrats d'adaptateurs sur **vraies instances** (binaires PocketBase / libSQL ; Supabase via CLI dans GitHub Actions) | jsdom seul pour le E2E (ne couvre ni layout, ni thème, ni service worker) |
| 014 Outillage | pnpm 9, ESLint 10 + typescript-eslint 8.75 (**pair TypeScript `<6.1.0`** : on fige TypeScript 6.0.x ; TS 7.0.2 existe mais n'est pas encore pris en charge), Prettier, husky + lint-staged | — |

**Index complet des ADR à écrire** (chacun : contexte, décision, alternative écartée, conséquences) : 001 Source commune & zonage · 002 Règles en données versionnées + niveaux de confiance + `validTo` · 003 UI · 004 Graphiques · 005 Exports · 006 IndexedDB · 007 i18n · 008 Montants & arrondis · 009 Validation & modèle de données portable (`data_version`, upcasters, champs adressables par chemin, **entrées seules**) · 010 Capacités & provisionnement par moteur · 011 Appairage (fragment d'URL, PBKDF2 + AES-GCM optionnel) · 012 Routage hash & hébergement Pages (sous-domaine dédié) · 013 Stratégie de test · 014 Outillage & versions épinglées · 015 Synchronisation, CAS et fusion à 3 voies · **016 Persistance : entrées seules, dérivés recalculés à l'ouverture (§1)**.

---


## 3. Plan par jalon (taille : S ≤ 1 j · M ≈ 2–3 j · L ≈ 4–6 j de travail effectif)

Règles transverses : un commit Conventional par unité cohérente (anglais) ; rien n'est « fini » sans `typecheck + lint + test + build` verts ; toute UI vérifiée desktop+mobile × clair+sombre × FR+EN avec captures ; toute valeur réglementaire passe par le skill `aides-immo-fr` ; `verif-calculs` après chaque changement `engine/` ou `rules/` ; `veille-reglementaire` avant chaque mise en production.

### M0 — Clôture (démarre à l'approbation de ce plan) · S–M
**Porte 1 = approbation de ce plan** (elle lève le mode plan). **Porte 2 = ta validation du résumé final de M0**, avant toute ligne de code applicatif.
1. **Documents** : `docs/rules-inventory.md` (détaillé, avec URL, date de lecture, confiance de chaque règle), `docs/adr/001…016`, `docs/db-capabilities.md`, `docs/PLAN.md` ; **retouches de `docs/SPEC.md`** (§3.3, §4 Localisation, §6.2, §7.4 : voir §1), tracées dans l'ADR-016 ; `docs/research/` = les 8 rapports d'agents extraits **tels quels** de leurs transcriptions (`jq`, sans les réécrire), les journaux d'appels géo (commandes + mesures) et les scripts jetables de mesure. `git init`, `.gitignore` (inclut `.env*`), premier commit local ; ni `push` ni activation de Pages avant ton accord.
2. **M0b — essais empiriques** (je te rends compte de chaque téléchargement) : (a) vérifier les empreintes puis lancer **PocketBase v0.40.6** (darwin_arm64, GitHub) et **sqld v0.24.32** (aarch64-apple-darwin, GitHub) en local sur `127.0.0.1` (téléchargements dans un dossier dédié du scratchpad, tailles annoncées avant) ; (b) préflights curl avec `Origin`, **puis `fetch` depuis une vraie page HTTPS** (le préflight `Authorization` de sqld, le point le plus risqué) ; (c) CAS concurrent ×200 par moteur ; (d) SSE PocketBase ; (e) contenu mixte (`localhost`, `127.0.0.1`, IP LAN) ; (f) test de `zonage` : snapshot + `sha256` régénérés par script ; (g) Supabase : **non testé en local** (Docker absent) → test en CI dès M1/M5, ou sur un projet cloud Free si tu en crées un. Les résultats corrigent `docs/db-capabilities.md` et les ADR 010/015 avant ta validation.
3. **Fin quand** : tu valides le résumé final de M0 (faits vérifiés, hypothèses `unverified`, questions restantes, risques). Aucun code applicatif avant.

### M1 — Socle · M
Ordre : (1) dépôt + pnpm + Vite/React/TS strict + ESLint/Prettier/husky ; (2) CI GitHub Actions (typecheck, lint, test, build) + déploiement Pages (base path configurable, routage hash) ; (3) i18n FR/EN typée + parité en CI ; (4) thème clair/sombre/auto + bascule persistée, variables CSS, composants de base accessibles ; (5) `src/domain` : schémas zod (Foyer, `Simulation` persistée = **entrées seules, `.strict()`, aucun champ dérivé** ; `Résultats` = type distinct, jamais sérialisé vers le stockage ; `data_version`, upcasters) ; (6) `StorageAdapter` + adaptateur Local (idb) + **suite de tests de contrat commune** ; (7) coque d'app (liste vide, réglages, avertissement légal, assistant de premier lancement minimal « local ») ; (8) `CLAUDE.md` : commandes + nouvelle règle non négociable « on persiste des entrées, jamais des dérivés ». Le test de contrat de stockage inclut le garde-fou « aucune clé de résultat écrite » (§1).
**Fin quand** : application vide déployée sur Pages, CI verte, contrat Local vert, captures desktop/mobile/clair/sombre/FR/EN.
Prérequis (§5) : `gh` authentifié depuis la session, nom du sous-domaine + CNAME créé, activation de Pages (`build_type=workflow`) avec ton accord. Risques : peer TypeScript/ESLint (TypeScript figé à 6.0.3), base path (`/` sur sous-domaine, `/simulateur-pret-immobilier/` en provisoire), rate-limit de l'API GitHub non authentifiée (60 req/h, déjà atteint pendant la recherche → `GITHUB_TOKEN` en CI).

### M2 — Moteur financier et frais · L
Ordre : (1) primitives `Cents`/`decimal.js`, arrondis ; (2) amortissement (annuités, différé partiel/total, assurance capital initial vs CRD, mensualité avec/sans assurance) ; (3) multi-prêts + lissage ; (4) TAEG (IRR décimal) ; (5) intérêts intercalaires VEFA/construction (échéancier d'appels de fonds) ; (6) plan de financement (3 niveaux de montants, jamais mélangés) ; (7) endettement, reste à vivre, revenu minimum requis, alertes HCSF/usure ; (8) frais : notaire (barème + DMTO départemental + neuf), garantie, dossier/courtage, construction (via rules `cost_table`) ; (9) cas d'or + propriétés (`fast-check` : capital amorti = emprunté, intérêts ≥ 0, mensualité décroissante avec la durée ; résultat = f(entrées, règles, date de référence) sans état caché).
**Fin quand** : cas d'or sourcés (≥ 3 par barème, date + simulateur public consignés), propriétés vertes, `verif-calculs` = OK, couverture engine ≥ 95 % lignes.
Risques : écarts d'arrondi vs banques (documenter la convention), TAEG, lissage de prêts différés ; barèmes frais dépendent de l'inventaire (`rules-inventory.md`).

### M3 — Moteur d'aides et règles · L
Ordre : (1) schéma de règle zod + chargeur (`getRuleVersion(id, date)`) + script `rules:check` en CI (sources, dates, confiance obligatoires) ; (2) évaluateurs purs par aide (`{eligible, amount, reasons[], steps[], sources[], confidence, paidAt}`) ; (3) cumuls/exclusions ; (4) avance de trésorerie des aides versées après coup ; (5) exclusions par usage (secondaire/locatif) ; (6) une aide à la fois : données via le skill → évaluateur → ≥ 3 cas d'or → inventaire à jour ; (7) bandeau « barèmes au … » (date de lecture la plus ancienne, règles expirées ou à confirmer) **calculé à chaque ouverture** ; aucune version de barèmes n'est mémorisée dans les fiches (§1, remplace la phrase de SPEC §6.2) ; test « modifier un JSON de règles change le résultat d'une fiche déjà enregistrée ».
**Fin quand** : inventaire à jour, cas d'or sourcés, `verif-calculs` + `veille-reglementaire` OK, **toi-même relis les montants** (critère de la SPEC).
Risques : volatilité 2026 (voir `rules-inventory.md`), sources contradictoires → `unverified` affiché.

### M4 — UI complète · L
Ordre : (1) recherche de commune locale (on ne conserve que le code INSEE) + zone recalculée à chaque ouverture + contrôle de fraîcheur (ADR-001) + zone forcée stockée comme surcharge explicite, affichée à côté de la zone officielle ; redirection des codes fusionnés avec avis ; (2) foyer commun + héritage/redéfinition par champ ; (3) éditeur par sections + résumé collant ; (4) tableau « en un coup d'œil » (coût du projet, chaque aide chiffrée+expliquée, reste à financer, puis mensualité/coût total/endettement 10-15-20-25-30 ans, avec la mention « calculé le … · barèmes au … · zonage … ») ; (5) graphiques SVG ; (6) multi-simulations (créer/dupliquer/renommer/corbeille/restaurer) ; (7) comparaison 2–4 simulations + « variante neuf/ancien » ; (8) modes d'affichage mémorisés.
**Fin quand** : E2E Playwright verts (mode local), axe sans violation AA, captures 2×2×2.
Risques : densité mobile du tableau, accessibilité des graphiques.

### M5 — Adaptateurs distants, migrations, temps réel, conflits, appairage · L
Ordre : (1) cadre de migrations (id, empreinte, `up` par dialecte, journal, **verrou**, expand/contract, sauvegarde JSON avant destructif, lecture seule si schéma trop récent) ; les tables ne portent **aucune colonne de résultat** (entrées seules, §1) : une évolution de barèmes ou de zonage ne déclenche jamais de migration de données ; (2) PocketBase ; (3) libSQL ; (4) Supabase (amorçage SQL + détection) ; (5) sync : miroir local + outbox + CAS sur `rev` + curseur de changement ; temps réel natif ou polling (onglet visible) ; `BroadcastChannel` ; (6) fusion à 3 voies par champ + dialogue de conflit + conflit suppression/modification ; (7) assistant de connexion + diagnostic (CORS, contenu mixte, identifiants, schéma) ; (8) appairage lien/QR (fragment d'URL, chiffrement WebCrypto optionnel) ; (9) guides d'hébergement par moteur.
**Fin quand** : contrat vert sur **chaque moteur supporté, sur de vraies instances en CI** ; scénario « deux appareils modifient la même simulation » sans perte (test automatisé à deux clients).
Risques : Supabase (friction DDL), contenu mixte/PNA, quotas des offres gratuites, Docker local absent (contrats lancés en CI + binaires).

### M6 — Exports, partage, PWA, accessibilité, docs · M
Ordre : exports (CSV, JSON+import avec migration et détection de doublons, XLSX, PDF, PNG/SVG, Markdown, impression), lien de partage compressé (garde-fou de longueur) + QR, PWA (service worker, hors-ligne, mise à jour), audit a11y/perf (Lighthouse CI), documentation d'hébergement.
**Fin quand** : audit a11y/perf consigné, docs complètes, `veille-reglementaire` avant mise en prod.

---


## 4. Risques globaux (et parade)
| Risque | Parade |
|---|---|
| Barèmes 2026 instables (PTZ, MaPrimeRénov', DMTO…) ou introuvables sur source officielle | `confidence: unverified` affiché dans l'UI et listé dans le compte rendu de chaque jalon ; `veille-reglementaire` avant mise en prod et à chaque 1er janvier ; GitHub Action de veille planifiée |
| Fichier de zonage remplacé à URL constante ; nom de colonne qui change à chaque millésime | Snapshot avec `sha256`, arrêté, date d'effet ; lecture par position de colonne ; CI échoue si le schéma dérive |
| Supabase : pas de DDL avec la clé publique | Stratégie en deux temps (voir `db-capabilities.md`) ; ce moteur reste « assisté » (script SQL à coller + détection) |
| Contenu mixte / Local Network Access (Chrome 142+) depuis l'appli en HTTPS vers une base en `http://` du réseau local | Diagnostic explicite + guide reverse proxy HTTPS ; essais M0b avec serveur local réel puis M5 sur Chrome, Firefox, Safari |
| Origine partagée avec le portfolio (même stockage navigateur) | Sous-domaine dédié (décidé) ; identifiants d'exécution jamais exportés ; avertissement dans le guide si l'utilisateur déploie un fork sur un chemin partagé |
| Textes de loi non lus à la source (Légifrance/HCSF/economie.gouv.fr en 403 aux robots) | `official` = « page officielle lue » ; relecture humaine des articles en M3 ; ajouter le champ `legalRef` (article) à chaque règle, vide tant que non lu |
| PLF 2027 non adopté (nouvelle lecture le 2026-12-11) : peut modifier LMNP, PTZ « parentalité », taxe, etc. au 2027-01-01 | Rien codé sur un projet de loi ; `veille-reglementaire` au 2027-01-02 et avant chaque release ; `validTo` + bandeau « barème à confirmer » |
| Résultats qui changent seuls quand un barème, un taux ou le zonage évolue (conséquence voulue de §1) ; jeu de référence indisponible à l'ouverture | Bandeau « calculé le … · barèmes au … · zonage … » ; états « en cours / à confirmer » (jamais 0 ni valeur périmée) ; surcharges manuelles visibles à côté du calculé ; « figer » = exporter ; tests de déterminisme et de non-persistance des dérivés |
| Fusion de modifications concurrentes (3 voies par champ) | Modèle de données à champs plats adressables par chemin, tests à deux clients, journal de révisions |
| Arrondis différents des banques (mensualité, TAEG) | Convention documentée (ADR-008), cas d'or contre simulateurs publics datés, `verif-calculs` indépendant en Python `Decimal` |
| Poids du bundle (React + zod + i18n + graphiques) | Budget 200 Ko gz initial, chargement différé (index communes, graphiques, exports, QR), contrôle en CI |
| Pas de Docker local | Tests de contrat en GitHub Actions (services/CLI) + binaires PocketBase/libSQL en local ; installer OrbStack/colima seulement avec ton accord |
| Fuite d'identifiants | Identifiant d'administration jamais persisté ni loggé ni exporté (test automatisé qui scanne stockage, logs et exports) ; lien d'appairage = secret, nettoyé de l'URL dès lecture (`history.replaceState`) |


## 5. Questions qui bloquent réellement (liste stricte)
**Réglé** : dépôt public `guillaume-elambert/simulateur-pret-immobilier` (vérifié via l'API publique : créé le 2026-12-11, vide, branche `main`, `has_pages: false`).

À traiter avant la fin de M1 (je te les poserai à ce moment, elles ne bloquent pas M0) :
1. **Authentification `gh`** : `gh` est installé (`/opt/homebrew/bin/gh`) mais **n'est pas connecté depuis cette session** (`gh auth status` : « not logged in », pas de `~/.config/gh`). Pour pousser et activer Pages (`build_type=workflow`), il faut `gh auth login` depuis ta session ou un autre moyen que tu choisis ; je ne saisis jamais de jeton ni de mot de passe.
2. **Origine web — décidé : sous-domaine dédié.** Ton site utilisateur a le domaine personnalisé `elambert-guillau.me` : sans domaine propre, l'appli serait servie sur `elambert-guillau.me/simulateur-pret-immobilier/` (redirection 301 constatée, 404 tant que Pages est inactif), dans la même origine que ton portfolio (même `localStorage`/IndexedDB). **À fournir avant la fin de M1** : le nom exact du sous-domaine (ex. `simulateur.elambert-guillau.me`) et la création du **CNAME → `guillaume-elambert.github.io`** chez ton DNS (action de ta part) ; je configure ensuite le domaine personnalisé de Pages avec ton accord. D'ici là le chemin de base reste configurable (`/` sur sous-domaine, `/simulateur-pret-immobilier/` sinon) et le CI déploie sur l'URL provisoire. L'origine finale sert aussi à `--origins` (PocketBase) et aux guides d'hébergement.

Toutes les autres décisions sont prises et consignées dans les ADR ; tu peux les contester à la validation de M0. Les principales :

| Décision prise | Pourquoi |
|---|---|
| Recherche de commune **locale** (snapshot + contrôle live de la zone) au lieu de geo.api.gouv.fr en chemin principal | Latence 0,05–10 s, timeouts mesurés ; recherche CP partielle impossible côté API ; hors-ligne ; aucune saisie envoyée à un tiers |
| Codes de zone internes `A_bis/A/B1/B2/C` (le jeu data.gouv écrit `Abis`) | Nomenclature du skill ; mapping testé |
| COM (975, 977, 978, 984, 986–989) : `unsupported`, saisie manuelle de zone possible, jamais « C » par défaut | Aucune source ne zone ces collectivités |
| Coefficient familial PTZ 6/7/8+ personnes : valeurs ANIL (2,7/3,0/3,3), `secondary` + signalement | Cohérent avec la grille du JO ; Service-Public diverge |
| HCSF modélisé comme **alerte** (35 % assurance incluse ; 25 ans ; plafond 27 ans si entrée en jouissance décalée), usure **trimestrielle** en option | Corrections de la SPEC §5.4 sourcées |
| Assurance emprunteur par défaut 0,30 % conservé, marqué `secondary`, avec suggestion par tranche d'âge | Aucun taux moyen officiel |
| Locatif : **estimation indicative** (tranche marginale saisie) ; Pinel clos, Malraux/MH/démembrement exclus ; **rien codé sur le PLF 2027** | Pas de conseil fiscal ; texte non adopté |
| Aides locales, CEE, ANC, taxe foncière, taxe d'aménagement (taux), frais annexes de construction : **saisie libre sourcée** | Aucun barème national / décision communale |
| **Persistance = entrées seules ; zone ABC, frais, aides, mensualités, TAEG… recalculés à chaque ouverture** (consigne utilisateur, ADR-016) ; commune = code INSEE seul ; surcharges manuelles explicites ; date de référence = date du jour sauf date épinglée | Les fiches suivent les sources (arrêté, barèmes, taux) sans migration ; remplace SPEC §6.2 « version de barèmes mémorisée » |
| Zone effective : contrôle live s'il répond et valide le schéma, sinon snapshot embarqué ; source et date affichées | Fraîcheur maximale sans dépendre d'un service lent (mesures de M0, `research/01-zonage-abc.md`) |
| Clients de bases : `fetch`/SSE/WebSocket minces, chargés à la demande | Bundle initial ≤ 200 Ko gz ; indépendance vis-à-vis des SDK |
| Supabase = moteur « assisté » (script SQL de hash à coller une fois) ; libSQL « sous réserve du test préflight » | Seule voie 100 % navigateur ; CORS `Authorization` à confirmer |

---

