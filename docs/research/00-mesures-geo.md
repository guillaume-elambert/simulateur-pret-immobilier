# Mesures géo et zonage (M0, 2026-12-11)

Journal des mesures qui fondent l'[ADR-001](../adr/001-source-commune-et-zonage.md). Les appels ont été faits en lecture seule, depuis le poste de travail (curl, Node) et depuis une vraie page https dans le navigateur intégré de l'application (CORS réellement appliqué). Les fichiers téléchargés (≈ 9 Mo : zonage CSV, liste geo.api, base La Poste) sont **restés hors dépôt** dans le dossier temporaire de session ; ils se régénèrent par les commandes ci-dessous.

## Reproduire

```bash
# Zonage ABC (CSV ministère, ressource 13f7282b-8a25-43ab-9713-8bb4e476df55)
curl -sL https://www.data.gouv.fr/fr/datasets/r/13f7282b-8a25-43ab-9713-8bb4e476df55 -o zonage.csv
shasum -a 256 zonage.csv     # attendu : 6c66990d9d21571727f232545a86022b0ceb46a5c10524df9585a26ff134b18c (878 908 octets)
# Contrôle live d'une commune (CORS *)
curl -s 'https://tabular-api.data.gouv.fr/api/resources/13f7282b-8a25-43ab-9713-8bb4e476df55/data/?CODGEO__exact=94002'
# Liste complète des communes (34 969, 3,6 Mo)
curl -s 'https://geo.api.gouv.fr/communes?fields=nom,code,codesPostaux,codeDepartement,population,type&format=json' -o geo_all.json
# Recherche locale (2–9 ms par requête sur 34 969 communes)
node docs/research/scripts/bench_search.mjs geo_all.json
```

## Résultats (état du 2026-12-11)

| Mesure | Résultat |
|---|---|
| Zonage : lignes / répartition | 34 875 ; A bis 134 · A 870 · B1 2 383 · B2 3 162 · C 28 326 |
| API tabulaire : pagination, filtres | `page_size` ≤ 200 ; `__exact` OK ; `__contains` sensible à la casse/accents ; `icontains` et `sort=` refusés (400) ; CORS `*` (GET et OPTIONS 204) ; 0,1–0,3 s |
| geo.api.gouv.fr : latence | 0,05 s à 10 s ; 1 timeout de 20 s isolé ; 2 timeouts sur 30 requêtes concurrentes ; pas de 429 ; CORS reflété ; `cache-control: public, max-age=3600, immutable` |
| geo.api.gouv.fr : code postal | exact seulement (`730` → `[]`) |
| La Poste (hexasmal) | 39 192 lignes ; CORS `*` ; absente : 13055, 69123, 75056 |
| Jointure zonage ⊂ geo | 0 code du zonage absent de geo ; 94 communes de geo absentes du zonage = les COM (975, 977, 978, 984, 986–989) |
| Multiplicités | 387 communes à plusieurs CP ; 4 205 CP sur 6 310 desservent > 1 commune (max 46) ; 1 441 noms partagés |
| Index compact (code, nom, CP[], population, zone) | 1,49 Mo brut ; **449 Ko gzip** |
| Recherche locale | 2–9 ms par requête ; index construit en 13 ms ; manques à couvrir en M4 : `st denis` (0 résultat), `paris 15` |
| COG « communes depuis 1943 » | 42 333 lignes ; actuelles (`DATE_FIN` vide) = 34 875 `COM` + 45 `ARM` ; mouvements `v_mvt_commune_2026` : 13 734 événements, 209 créations de communes nouvelles depuis 2025-01-01 |
| GitHub Pages | texte servi en gzip, `access-control-allow-origin: *`, `max-age=600` |
| Test `fetch` dans une vraie page https | tabular-api, geo.api.gouv.fr (nom + CP), static.data.gouv.fr (CSV 870 Ko), data.laposte.fr : 200 en 0,16–0,41 s |
| Contenu mixte (http local depuis https) | **inconclu** : sans serveur à l'écoute l'échec survient en < 3 ms dans tous les cas → à rejouer avec un vrai serveur local (M0b) |

## Limites de ce journal
- Les scripts de comparaison (jointure, multiplicités, index compact) étaient des scripts jetables ; seul `bench_search.mjs` est conservé ici. Les résultats chiffrés ci-dessus sont ceux obtenus le 2026-12-11 ; `scripts/snapshot` (M1/M4) les régénérera et les testera.
- La page de test de contenu mixte a été servie depuis `https://elambert-guillau.me` (redirection du site utilisateur GitHub Pages), pas depuis un domaine `github.io` : l'origine diffère mais ne change pas l'application du CORS.
