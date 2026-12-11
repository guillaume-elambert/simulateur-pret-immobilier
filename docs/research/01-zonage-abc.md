# Zonage ABC : source officielle et arrêté

> Rapport brut du sous-agent de recherche (« Zonage ABC officiel et arrêté »), extrait tel quel de sa transcription le 2026-12-11. Non réécrit. Les chiffres sont des synthèses de pages lues par l'agent ; ils restent à contrôler à la source (voir `docs/rules-inventory.md`).

# Zonage ABC : millésime et sources (lecture seule, 2026-12-11)

Aucun fichier du projet n'a été touché. Mes téléchargements sont dans `/private/tmp/claude-501/s/022595370048/scratchpad/dg/`.

## 1. Constats vérifiés

**Jeu data.gouv.** Lu via `https://www.data.gouv.fr/api/1/datasets/656715871172d08f8f680063/`.
- L'éditeur est le Ministère de la Transition écologique (certifié). La licence est `lov2` (Licence Ouverte 2.0). La fréquence est `punctual`. Le jeu n'est pas moissonné (`harvest: null`).
- `last_update` vaut 2026-07-03T09:13:28Z. La description dit « Version à jour… arrêté du 23 juin 2026 ».
- Il y a 8 ressources : CSV et XLSX « en vigueur 26 juin 2026 », CSV et XLSX des 468 reclassées et des 19 déclassées (5 sept. 2025), et 3 PDF d'arrêtés (2024, 2025, 2026).
- Aucun ancien millésime complet n'est conservé. Le fichier de 2025 a été écrasé sur le même id de ressource, créé le 2025-09-08.

**Écart `last-modified` (2026-10-20) contre dépôt (2026-07-03).** La date d'octobre est un artefact du stockage. Le contenu n'a pas changé.
- Le `HEAD` du CSV donne `last-modified: 2026-10-20T12:24:36Z`. Mais `x-amz-meta-mtime: 1783069994` correspond à 2026-07-03T09:13:14Z, soit le dossier `20260703-091314` de l'URL. `x-amz-meta-btime` vaut 2026-10-16T12:26:08Z. L'objet a été recopié ou réécrit, avec son mtime d'origine conservé. C'est mon interprétation, le producteur ne l'a pas confirmée.
- Toutes les ressources du jeu, y compris le PDF de 2024, portent le même `last-modified` du 2026-10-20 à 12:24:27–37. C'est une opération de masse.
- Le SHA-1 recalculé aujourd'hui est `684b4a778ba8a26016dbe00b9393175ec3987afe`. Il est identique au `checksum` publié par data.gouv et à `analysis:checksum`.
- Le fil d'activité (`/api/1/activity/?related_to=…`, 134 événements) s'arrête au 2026-07-03T09:13:28Z.
- En revanche, la ressource CSV a été remplacée sur place 3 fois : le 26 juin à 08:23, puis le 3 juillet à 08:30 et à 09:13, par le même compte. Chaque remplacement change l'URL statique, car l'horodatage fait partie du chemin. Le redirect `…/datasets/r/13f7282b-…` (302) est stable, mais son contenu change.
- Le XLSX du ministère a un `Last-Modified` du 2026-07-03 11:02 GMT. Il est octet-identique à celui de data.gouv (SHA-1 `b82e158a…`). Son contenu égale le CSV, avec 0 écart sur 34 875 lignes.

**Contrôle de contenu indépendant.**
- J'ai extrait les tableaux A bis, A, B1 et B2 du JORF du 6 sept. 2025 (PDF de 171 pages). J'y ai appliqué le changement de 2026, puis comparé au CSV : 0 écart sur 34 875 communes. Les communes non listées valent C.
- Le CSV contient A bis 134, A 870, B1 2 383, B2 3 162 et C 28 326.
- Le total A bis se décompose en Paris 1, Île-de-France 97 et province 36. Il correspond à la page du ministère.
- Format du CSV : UTF-8 sans BOM, fins de ligne CRLF, `;` comme séparateur, 878 908 octets, SHA-256 `6c66990d9d21571727f232545a86022b0ceb46a5c10524df9585a26ff134b18c`.
- La 4e colonne s'intitule `Zonage ABC en vigueur depuis le 26 juin 2026`. Son nom contient donc la date.

## 2. Texte fondateur

Source : le PDF du JORF hébergé sur static.data.gouv.fr (2 pages), que j'ai extrait et lu.
- **Titre :** Arrêté du 23 juin 2026 modifiant l'arrêté du 1er août 2014 pris en application de l'article D. 304-1 du CCH. NOR VLOL2614851A.
- **Signature :** 23 juin 2026 (V. Jeanbrun, D. Amiel).
- **Publication :** JORF du 25 juin 2026, texte 49 sur 162.
- **Contenu :**
  - L'art. 1 insère Alfortville (94002) au tableau A bis.
  - L'art. 2 la supprime du tableau A.
  - L'art. 3 prévoit la publication.
  - Il y a donc **une seule commune reclassée, de A vers A bis**.
- **Entrée en vigueur :** la notice dit « le lendemain de sa publication », soit le 26 juin 2026. Aucun article n'y est consacré. Les arrêtés de 2024 (art. 8) et de 2025 (art. 6) fixaient pour le PTZ et le PAS des « offres de prêt émises à compter du » 26 juillet 2024 et 30 septembre 2025. Celui de 2026 n'a pas cette clause. La date d'effet pour le PTZ et le PAS est donc ambiguë.
- **Millésimes précédents lus :**
  - 5 sept. 2025 (NOR ATDL2524318A, JORF du 6 sept., texte 62/168) : 468 reclassées (147 vers B2, 247 vers B1, 64 vers A, 10 vers A bis) et 19 déclassées. Il remplace les 4 tableaux en entier et met codes et noms à jour au COG du 1er janv. 2025.
  - 5 juil. 2024 (NOR TREL2418376A) : 865 reclassées.
- **Légifrance non ouvert :** `JORFTEXT000054306084`, le loda `JORFTEXT000029337646` et `JORFSCTA000029337681` répondent HTTP 403. Je n'ai pas contourné. Les identifiants viennent de la page ministère.
- **Page ministère :** `https://www.ecologie.gouv.fr/zonage-b-c` (« mis à jour le 03 juillet 2026 », licence etalab-2.0). Elle fournit les XLSX, la carte PDF et la fiche de sept. 2025. Elle ne mentionne ni outil de consultation ni API.
- **Outil officiel de consultation :** le simulateur Service-Public/DILA, `https://www.service-public.gouv.fr/simulateur/calcul/zonage-abc`. Il demande une ville ou un code postal. La page porte « Vérifié le 24 septembre 2025 » et cite l'arrêté de 2025. Aucune API n'est documentée.
- **Retard du simulateur :** ses données de référence ouvertes sont dans GitLab (`pidila/sp-simulateurs-data`, `zonageABC.json`, licence fr-lo). Elles donnent encore **Alfortville = A** (dernier commit 2025-09-22). L'écart avec le CSV est exactement cette ligne. Ne l'utilisez pas comme oracle pour 2026.

## 3. Portée

- **DOM :** les 129 communes sont dans le fichier.

  | DOM | B1 | A |
  |---|---|---|
  | 971 | 30 | 2 |
  | 972 | 30 | 4 |
  | 973 | 22 | 0 |
  | 974 | 20 | 4 |
  | 976 | 17 | 0 |

  Cela fait 10 communes en A, comme l'indique la page ministère. Une réponse ministérielle (QE 9685, JO du 2 avril 2024) dit que le PTZ dans l'ancien est centré sur B2 et C depuis 2018. Les communes de La Réunion sont toutes en A ou B1. Je n'ai pas lu de texte listant les dispositifs applicables aux DOM, hormis la mention « HLM sauf outre-mer » de Service-Public.
- **COM (975, 977, 978, 984, 986, 987, 988) :** absentes du CSV. Je n'ai trouvé aucune ligne 975–98x dans les tableaux de 2025. L'API Géo les expose avec 94 codes (`zone: com`). La notice de 2025 dit « communes non listées = zone C ». Je n'ai pas lu l'article normatif, ni de texte sur l'applicabilité aux COM.
- **Communes nouvelles :**
  - Le CSV est en codes COG 2025.
  - Selon l'INSEE (`https://insee.fr/fr/information/2549968`), il y a eu 46 créations au 1er janv. 2025 et aucune au 1er janv. 2026 (élections municipales).
  - L'API Géo (lue aujourd'hui) a 34 746 communes de métropole, 129 DROM et 94 COM. Les 34 875 premières égalent exactement les codes du CSV.
  - Aucun texte lu ne dit comment un nouveau code est zoné entre deux arrêtés.
- **Paris, Lyon, Marseille :** zonés au niveau commune (75056 = A bis, 69123 = A, 13055 = A), sans ligne d'arrondissement. L'API Géo fournit les arrondissements (`type=arrondissement-municipal`, `codeParent`), qu'il faut ramener à la commune parente. Les plafonds de loyers Loc'Avantages sont fixés par commune ou arrondissement, par arrêté (fiche ministère). Ce n'est pas le zonage ABC.
- **Corse :** les codes `2A…` et `2B…` sont des chaînes, 360 communes. Aucune n'est en C : 11 en A (dont Ajaccio), 60 en B1 (dont Bastia), 289 en B2. Cela concorde avec la page ministère.

## 4. Où intervient la zone ABC

Sources : description data.gouv, fiche ministère de sept. 2025 et visas de l'arrêté.
- **PTZ :**
  - Il utilise la zone pour les plafonds de ressources et d'opération.
  - L'ancien est limité à B2/C. Le neuf collectif est centré sur A/B1 depuis le 1er avril 2024 (ANIL, `https://www.anil.org/aj-offres-pret-ptz-2024/`, à jour au 3 avril 2024, et QE 9685).
  - Les barèmes de 2026 restent à vérifier avec le skill `aides-immo-fr`.
- **PAS :** Service-Public R46110 cite la zone pour le PTZ ou le PAS.
- **Autres dispositifs :**
  - Loc'Avantages (plafonds de ressources des locataires) et Denormandie.
  - Logement locatif intermédiaire (LLI).
  - PSLA, BRS et PLS.
  - Décote du foncier public.
  - Indemnité de résidence des agents publics (Ain, Haute-Savoie).
  - Plafonnement des honoraires de location : la fiche le mentionne, mais le zonage des honoraires est défini par un décret distinct.
  - Pinel est encore cité par la description data.gouv. Son statut en 2026 n'est pas vérifié.
- **Fiche de 2025 :** pour un passage de A à A bis, elle liste BRS/PSLA, LLI, Denormandie, Loc'Avantages et honoraires. Elle ne liste pas le PTZ.
- **Zonages à ne pas confondre :** la TLV « zones tendues » et le zonage I/II/III sont distincts (`https://www.ecologie.gouv.fr/politiques-publiques/autres-zonages-politiques-du-logement`).

## 5. Autres sources

| Source | Format | Millésime | Licence | Verdict |
|---|---|---|---|---|
| XLSX du ministère (`ecologie.gouv.fr/sites/default/files/documents/Liste_ensemble_communes_Zonage_ABC_en_vigueur_26_juin_2026.xlsx`) | XLSX | 26 juin 2026 | etalab-2.0 (déclaration du site) | Identique ; aucun gain |
| API tabulaire data.gouv `tabular-api.data.gouv.fr/api/resources/13f7282b-…/data/?CODGEO__exact=94002` | JSON | 26 juin 2026 | lov2 | Dérivée du CSV ; utile pour des contrôles en dev |
| JSON Service-Public sur GitLab | JSON, non-C seulement (6 549) | sept. 2025 | fr-lo | En retard d'une commune |
| data.iledefrance.fr ; GéoBretagne WMS/WFS `dreal_b:l_zonage_abc` | CSV, SHP, WMS | juin 2026 ; déc. 2025 | lov2 | Dérivés régionaux, en retard (métadonnées lues seulement) |
| API Carto IGN | – | – | – | Aucun module ABC (documentation lue) |
| API Géo | – | – | – | Pas de zone ABC ; utile pour la recherche de commune |

Aucune source plus récente ni meilleure que le jeu ministériel n'est apparue.

## 6. Écarts et risques

| Risque | Impact | Parade |
|---|---|---|
| `last-modified` HTTP pris pour le millésime | Faux millésime | Utiliser l'arrêté, le SHA-256 et le `last_update` data.gouv |
| URL statique qui change à chaque remplacement ; `latest` redirige vers un contenu modifiable | Dérive silencieuse | Figer le fichier dans le dépôt |
| Nom de la 4e colonne daté ; historique CP1252, puis BOM, puis suppression de la colonne REG (discussions data.gouv) | Parseur cassé | Lire par position ; tolérer le BOM |
| Données Service-Public en retard sur Alfortville | Faux écart sur un contrôle croisé | Ne pas s'en servir comme oracle |
| COM traitées comme C | Zone fausse | Statut `unsupported` |
| Code inconnu après une fusion de communes (1er janv. 2027 non vérifié) | Zone fausse | Statut `unknown_commune` avec saisie manuelle |
| Date d'effet PTZ/PAS non précisée en 2026 | Erreur de date | `confidence: "unverified"` |
| Légifrance non ouvert | Identifiants non vérifiés | Re-contrôler hors robot |

## 7. Recommandations pour le snapshot Git

- **Fichiers :**
  - Le CSV brut octet pour octet.
  - Un JSON normalisé `code → zone`, avec `A_bis|A|B1|B2|C` (nomenclature du skill).
  - Un fichier de métadonnées.
  - Conservez tous les millésimes sous la forme de `versions[]`, sans écraser.
- **Métadonnées :**
  - `arrete` : titre, NOR `VLOL2614851A`, `signedAt` 2026-06-23, `publishedAt` 2026-06-25, référence JORF « texte 49/162 ». `legifranceId` reste à valider.
  - `dateEffet` : 2026-06-26 pour le zonage. Ajoutez `loanOfferFrom` (null en 2026).
  - `cog` : 2025-01-01. `baseArretes` : la chaîne des arrêtés (2014, 2019, 2022, 2023, 2024, 2025).
  - `source` : id du jeu, id de la ressource, URL statique, `dataGouvLastUpdate` 2026-07-03T09:13:28Z, licence `lov2`.
  - `retrievedAt` 2026-12-11. `bytes` 878908. `sha256` ci-dessus, `sha1` en plus.
  - `rows` 34875 et les effectifs par zone.
  - `crossCheck` : « JORF 2025 + arrêté 2026, 0 écart ».
  - `httpLastModified` : informatif seulement, à ne jamais utiliser comme date.
- **Mise à jour d'un millésime :**
  1. Lire l'arrêté.
  2. Télécharger.
  3. Comparer au snapshot précédent : le nombre de lignes modifiées doit égaler celui de l'arrêté.
  4. Calculer le SHA-256.
- **Exécution :** zéro appel réseau au runtime pour le zonage. Codes en chaînes de 5 caractères. Arrondissements ramenés à la commune parente. Jamais de repli silencieux vers C.
- **Veille :** surveiller « Mis à jour le » sur la page ministère, le fil d'activité data.gouv et tout nouvel « arrêté modifiant l'arrêté du 1er août 2014 ».

## 8. Non confirmé

- Texte Légifrance : pages en 403. Je me suis appuyé sur le JORF en PDF. Je n'ai lu ni l'article D. 304-1 ni l'arrêté du 1er août 2014 consolidé (règles sur l'outre-mer, les COM et les communes nouvelles).
- Applicabilité du zonage et des dispositifs aux COM.
- Zonage appliqué à une commune nouvelle entre deux arrêtés, et créations de communes nouvelles au 1er janv. 2027.
- Existence d'un arrêté postérieur au 23 juin 2026. La page ministère n'en cite pas.
- Date d'effet pour le PTZ et le PAS du changement de 2026.
- Barèmes et statut actuels de PTZ, PAS et Pinel en 2026.
- Contenu actuel du simulateur Service-Public en ligne. Je n'ai lu que sa page et ses données GitLab.
- Titres des 4 ressources supprimées le 3 juillet 2026.
