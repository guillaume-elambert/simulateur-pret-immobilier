# ADR-001 — Source des communes et du zonage ABC

- **Statut** : proposé (validation à la porte 2 de M0) · **Date** : 2026-12-11
- **Écart assumé** avec SPEC §3.2 (« geo.api.gouv.fr = candidat principal ») : justifié par les mesures ci-dessous.

## Contexte
L'utilisateur choisit sa commune « par nom ou code postal » ; l'appli en déduit la zone ABC (PTZ, PAS, plafonds…). Le COG n'a pas de code postal. Toutes les sources ont été appelées pour de vrai le 2026-12-11 (voir `docs/research/01-zonage-abc.md` et le plan §1) :

| Source | Constat |
|---|---|
| tabular-api data.gouv (zonage, ressource `13f7282b-…`) | 34 875 communes ; CORS `*` ; `page_size` ≤ 200 ; 0,1–0,3 s ; `__exact` OK, `__contains` sensible à la casse et aux accents, pas de `icontains` ni de tri → inutilisable pour une recherche floue ; **nom de la 4e colonne daté** |
| COG (tabular) | Pas de CP, pas de population, pas de recherche par nom ; fichier de mouvements `v_mvt_commune_2026` utile pour les fusions |
| geo.api.gouv.fr | Recherche nom (accents OK) et CP **exact seulement** (`730` → `[]`) ; liste complète 34 969 communes / 3,6 Mo ; CORS reflété ; **latence 0,05 s à 10 s, 1 timeout de 20 s, 2 timeouts sur 30 requêtes concurrentes** |
| La Poste « hexasmal » | 39 192 lignes, CORS `*`, latin-1, **absente : Paris, Lyon, Marseille (13055, 69123, 75056)** → mauvais pivot |

Jointure mesurée : 0 code du zonage absent de geo ; 94 communes de geo absentes du zonage = exactement les COM (975, 977, 978, 984, 986–989) ; arrondissements zonés à la commune ; 387 communes à plusieurs CP, 4 205 CP sur 6 310 desservent plusieurs communes, 1 441 noms partagés (« Sainte-Colombe » ×12). Index compact (code, nom, CP[], population, zone) : 1,49 Mo brut, **449 Ko gzip**. Recherche locale prototypée : **2–9 ms** par requête. Test `fetch` réel depuis une page https : tabular-api, geo.api, static.data.gouv, data.laposte répondent 200 en 0,16–0,41 s.

## Décision
**Index local d'abord, API en contrôle.**
1. **Snapshot versionné** dans le dépôt : `communes` (geo.api.gouv.fr) joint par code INSEE au CSV de zonage ; métadonnées (arrêté, NOR, date d'effet, `sha256`, `retrievedAt`, comptage par zone) ; table `ancien code → nouveau code` bâtie depuis les mouvements du COG. Chargé en différé (≈ 450 Ko gzip), mis en cache IndexedDB, rafraîchi par une **GitHub Action planifiée** (diff + vérification du nombre de lignes modifiées contre l'arrêté).
2. **Recherche nom/CP 100 % locale** (instantanée, hors-ligne, aucune saisie envoyée à un tiers, CP partiel possible). Affichage toujours « Nom (CP) — département » ; homonymes départagés par population puis département.
3. **Zone effective à chaque ouverture** (ADR-016) : requête exacte `CODGEO__exact=` sur l'API tabulaire (~0,2 s) si elle répond **et** passe la validation de schéma (source la plus fraîche) ; sinon snapshot. Source, date et écart éventuel affichés ; non bloquant.
4. **Repli live** `geo.api.gouv.fr` (timeout 8 s) si le snapshot ne trouve rien ; mode dégradé explicite.
5. **Seul le code INSEE est stocké** dans la fiche. COM → statut `unsupported` (zone manuelle possible, marquée « saisie manuelle »), **jamais « C » par défaut**. Arrondissements → commune parente. Codes internes `A_bis/A/B1/B2/C` (le jeu écrit `Abis`).
6. Lecture de la colonne de zone **par position** (nom daté, BOM toléré) ; CI qui échoue si le schéma dérive ; `sha256` figé (`6c66990d…134b18c` pour le millésime 2026-06-26).

## Alternatives écartées
- **API tabulaire pour la recherche** : filtres insuffisants, pas de CP.
- **geo.api.gouv.fr en chemin principal** : latence variable et timeouts mesurés, CP partiel impossible, envoie la saisie à un tiers.
- **La Poste hexasmal** : pas de P/L/M, latin-1, majuscules sans accents.
- **Service-Public/DILA comme oracle** : en retard (Alfortville encore en A).

## Conséquences
- À traiter en M4 et tester : abréviations (`st denis` → 0 résultat actuellement ; normaliser `st/ste`), `paris 15` (nom + arrondissement → CP 75015), communes nouvelles au 1er janvier, redirection d'un code disparu avec avis (réécriture du code seulement à la prochaine sauvegarde ou sur confirmation).
- Le millésime se mémorise par l'arrêté et le `sha256`, **jamais** par `last-modified` (artefact de recopie du 2026-10-20 mesuré ; la ressource a été remplacée 3 fois à URL logique constante).
- Date d'effet du zonage 2026 pour les offres PTZ/PAS : `unverified`.
- Le snapshot alourdit le dépôt d'environ 1,5 Mo (non compressé) ; chargé uniquement à l'ouverture d'une fiche ou de la recherche.
