# Cahier des charges — Simulateur d'achat immobilier

Version 1 · rédigée le 2026-12-11 · Source de vérité fonctionnelle.
Tout écart doit être justifié dans un ADR (`docs/adr/`). Les passages marqués **[À VÉRIFIER]** sont des pistes issues de la connaissance générale. Ils doivent être confirmés sur sources officielles avant d'être codés.

---

## 1. Vision

Une application web statique (GitHub Pages) qui permet de **voir en un coup d'œil le coût réel d'un projet immobilier** (achat d'un bien existant, ou terrain + construction), les aides mobilisables et l'effet de la durée d'emprunt. Elle sert à **comparer plusieurs biens** (par exemple neuf contre ancien) côte à côte.

Objectif de fidélité : se rapprocher de ce que ferait une banque ou un courtier pour établir un plan de financement. Le simulateur doit être le plus flexible possible, avec des valeurs par défaut raisonnables et toutes modifiables.

## 2. Décisions actées (ne pas rediscuter)

- Front uniquement. Pas de backend maison. L'utilisateur héberge sa base s'il veut de la synchro entre appareils.
- Deux modes de stockage : **local** (navigateur) ou **base hébergée**. Changement possible à tout moment. Passage local → hébergé : proposer de pousser les données locales.
- Pas de comptes utilisateurs. L'accès = posséder les identifiants de la base. Le partage entre appareils (ordinateur du mari, téléphone de la femme) doit être très simple (voir §7.6).
- L'application **crée elle-même** le schéma de la base dès qu'elle peut s'y connecter, et **migre** le schéma à chaque évolution de l'application (tables, colonnes, types, données).
- Pas de téléchargement de « la base de l'application ». Les exports sont décrits au §9.
- Temps réel : notification quand une simulation est modifiée ailleurs, **sans écraser la saisie en cours**, avec dialogue de conflit quand c'est nécessaire.
- Meilleures sources acceptées : les jeux de données fournis sont indicatifs. Toute source notoirement meilleure doit être utilisée à la place (voir §3.2).
- FR + EN, thème clair/sombre automatique avec bascule manuelle, responsive mobile-first.
- Parties communes (foyer) réutilisables entre simulations, avec possibilité de redéfinir par simulation.
- Résidence principale par défaut, avec options résidence secondaire et investissement locatif. Les aides exclues par usage sont calculées comme non éligibles avec la raison affichée.
- Aides : en mettre **le plus possible**, chacune sourcée et datée.

## 3. Données externes

### 3.1 Sources demandées (indicatives)
- Zonage ABC : jeu « Liste des communes selon le zonage ABC » (resource `13f7282b-8a25-43ab-9713-8bb4e476df55`, API tabulaire data.gouv).
- Communes : jeu « Code officiel géographique » (resource `eb836ef4-8be2-4a55-bfdb-eb1ad041933e`). Ne garder que les entrées en vigueur (`DATE_FIN` vide) et le bon `TYPECOM`.
- Jointure : `COM` (COG) = `CODGEO` (zonage). Le zonage est le dernier champ de l'entrée.
- Swagger : `https://tabular-api.data.gouv.fr/api/resources/<id>/swagger/`.

### 3.2 Autorisation de substitution
Le COG ne contient pas les **codes postaux**, alors que l'utilisateur veut choisir la commune « par code postal et nom ». Il faut donc une source complémentaire. À évaluer en M0, de façon empirique (appels réels) :
- `geo.api.gouv.fr` (recherche par nom ou code postal, `codesPostaux`, département, population, communes actuelles uniquement). Candidat principal pour la recherche. **Tranché autrement en M0 après mesures** (latence 0,05–10 s, timeouts, CP partiel impossible) : index local issu de cette source + contrôle live de la zone, voir ADR-001.
- Base officielle des codes postaux (La Poste, data.gouv).
- API tabulaire du COG (si elle suffit).
Critères : CORS ouvert depuis un domaine `github.io`, latence, limites de débit, fraîcheur, complétude, stabilité. Décision dans un ADR. Pour le zonage, vérifier le **millésime** du jeu et s'il existe une source plus à jour (arrêté de zonage en vigueur).

### 3.3 UX de la recherche de commune
Champ de saisie avec debounce (nom ou code postal), liste déroulante « Nom (code postal) — département ». Annulation des requêtes obsolètes. Après sélection : **seul le code INSEE est conservé** ; le nom, le code postal, le département et la zone ABC sont relus à chaque ouverture de la fiche (ADR-016) et la zone s'affiche à titre indicatif, avec le millésime de la source (arrêté) et un lien vers elle. Possibilité de forcer la zone manuellement : la surcharge est une entrée stockée, marquée « saisie manuelle » et affichée à côté de la zone officielle.

### 3.4 Cas limites à traiter et tester
Communes nouvelles et fusions, communes à plusieurs codes postaux, plusieurs communes pour un même code postal, Paris/Lyon/Marseille (arrondissements), outre-mer (règles spécifiques, ne pas appliquer le zonage ABC métropole sans vérification), communes absentes du jeu de zonage, API indisponible.

### 3.5 Robustesse
Cache (mémoire + `localStorage`/IndexedDB) avec TTL. **Instantané de secours** du jeu de zonage versionné dans le dépôt, rafraîchi par une GitHub Action planifiée. Mode dégradé explicite dans l'UI si l'API est down.

## 4. Modèle métier

### 4.1 Foyer (partie commune)
Un ou plusieurs profils, avec un profil par défaut. Champs :
- Emprunteur(s) : âge, statut professionnel, quotité d'assurance.
- Nombre de personnes destinées à occuper le logement, composition (enfants à charge).
- Revenus : revenu fiscal de référence (année exigée par la règle, **[À VÉRIFIER]** N-2 pour le PTZ) et revenus nets mensuels pour l'endettement.
- Charges et crédits en cours, loyer actuel (pour comparaison).
- Statut primo-accédant (avec ses exceptions légales).
- Éligibilité Action Logement (employeur du secteur privé et taille de l'entreprise, **[À VÉRIFIER]**).
- Épargne : apport total, PEL/CEL (date d'ouverture, solde, droits à prêt).
Dans une simulation, chaque champ du foyer peut être « hérité » ou « redéfini ». L'UI montre clairement l'état, avec un bouton « revenir à la valeur commune ».

### 4.2 Simulation
- Nom, notes, date, couleur/étiquette pour la comparaison. **Aucune version de barèmes n'est mémorisée** : les résultats sont recalculés à chaque ouverture avec les barèmes en vigueur (ADR-016).
- **Usage** : résidence principale · secondaire · investissement locatif.
- **Localisation** : commune, stockée sous la forme du **code INSEE seul** ; nom, code postal, département, zone ABC et origine de la zone sont **dérivés** (recalculés à chaque ouverture, ADR-001/ADR-016). Surcharge manuelle de zone facultative (entrée explicite).
- **Type de bien** : individuel (maison) ou collectif (appartement).
- **Mode d'acquisition** :
  - bien existant (ancien), avec travaux éventuels (postes détaillés et éligibilité énergétique) ;
  - neuf ou VEFA (logement de moins de 5 ans jamais habité) ;
  - terrain + construction : surface en m², estimation automatique du prix de construction (prix/m² modifiable, référence régionale sourcée **[À VÉRIFIER]**), type de contrat (CCMI, maître d'œuvre, autoconstruction), terrain (prix, viabilisation).
- Caractéristiques utiles aux aides : surface, année de construction, DPE avant/après travaux **[À VÉRIFIER]**.
- Financement : taux de la banque (nominal), apport, durées à comparer (par défaut 10/15/20/25/27 — 27 ans est la durée maximale HCSF avec entrée en jouissance décalée —, avec une durée personnalisée au choix, configurables), assurance, garantie, frais de dossier/courtage, prêts additionnels libres.
- Charges de possession optionnelles (taxe foncière, énergie, copropriété, entretien) pour un coût global sur un horizon donné.

## 5. Moteur de calcul

### 5.1 Trois niveaux de montants (jamais mélangés)
1. **Coût du projet** = prix d'achat (ou terrain + construction) + travaux + coûts additionnels de construction (viabilisation, raccordements, étude de sol, assurance dommages-ouvrage, taxe d'aménagement…) + coûts additionnels liés au bien (frais de notaire/droits, diagnostics, agence si en sus…) + frais fixes de financement (garantie, frais de dossier, courtage). **L'assurance emprunteur n'y figure pas.**
2. **Besoin de financement** (plan de financement, emplois/ressources) = coût du projet − apport. Ressources pour le couvrir : aides, prêts aidés à montant fixé, prêt principal pour le solde (« reste à emprunter »).
3. **Coût du crédit** = intérêts + assurance + garantie + frais, avec TAEG.
Tous les calculs, tableaux et graphiques de financement incluent l'assurance emprunteur, comme une banque.

### 5.2 Frais et valeurs par défaut (tous modifiables, tous sourcés)
- Frais de notaire : barème réel (émoluments proportionnels dégressifs, droits de mutation selon département, taxe de publicité foncière réduite pour le neuf, CSI, débours) avec taux modifiable à la main. Les taux départementaux doivent être maintenus dans un fichier de règles. **[À VÉRIFIER]** les hausses récentes autorisées.
- Assurance emprunteur : 0,30 % du capital emprunté par défaut ; modes capital initial ou capital restant dû ; quotités ; délégation.
- Garantie : caution, hypothèque ou PPD, estimations sourcées et modifiables. Frais de dossier, courtage.
- Construction : étude de sol, géomètre/bornage, permis, architecte, dommages-ouvrage, raccordements, viabilisation, taxe d'aménagement (avec abattements possibles) **[À VÉRIFIER]**, aléas (pourcentage).
- Intérêts intercalaires pour construction/VEFA (déblocage progressif) avec échéancier d'appels de fonds par défaut modifiable.

### 5.3 Financement
- Prêts : principal (taux banque, durée testée), PTZ, Action Logement, PEL/CEL, prêts de collectivités ou employeur, prêts additionnels libres. Chacun avec taux, durée, différé, assurance oui/non.
- Les règles de durée et de différé du PTZ dépendent de la tranche de revenus **[À VÉRIFIER]**.
- Option de **lissage** des mensualités quand un prêt est différé.
- Les aides versées après coup (ex. subvention de travaux) créent un **besoin d'avance de trésorerie** qui doit apparaître dans le plan.

### 5.4 Sorties pour chaque durée testée
Capital emprunté total, mensualité (avec et sans assurance), détail par prêt, intérêts, assurance, garantie, coût total du crédit, TAEG, taux d'endettement (assurance incluse, avec crédits en cours), reste à vivre, revenu minimum requis, tableau d'amortissement. Alertes (indicatives, jamais bloquantes) : endettement supérieur à 35 % assurance incluse et durées au-delà des limites HCSF (25 ans ; **jusqu'à 27 ans au total** si l'entrée en jouissance est décalée — neuf, VEFA, gros travaux — avec un différé analogue ; corrigé en M0 : plafond de 27 ans, pas « +2 ans » forfaitaire, voir `docs/rules-inventory.md` §7), taux d'usure en option (**trimestriel** et non mensuel ; seuils du T4 2026 dans l'inventaire ; T1 2027 non publié au 2026-12-11).

### 5.5 Qualité numérique
Fonctions pures, typées, sans I/O. Montants en centimes entiers ou décimal exact. Arrondis documentés et conformes aux pratiques bancaires. Tests de propriétés : le capital amorti total égale le capital emprunté ; les intérêts sont ≥ 0 ; la mensualité est monotone en la durée à taux égal.

## 6. Aides

### 6.1 Catalogue candidat (à confirmer en M0 ; chaque ligne prend un statut)
Prêts : PTZ (neuf et ancien avec travaux, quotités, zones, plafonds de ressources, différés) · Action Logement / « 1 % patronal » (prêt accession, prêt travaux) · éco-PTZ · prêt épargne-logement (PEL/CEL) · prêt à l'accession sociale (PAS) · prêt conventionné · prêts régionaux, départementaux, communaux, employeur.
Subventions et primes : MaPrimeRénov' (par geste, parcours accompagné) **[statut 2026 à vérifier]** · primes CEE (« coup de pouce ») · MaPrimeAdapt' · aides locales d'amélioration de l'habitat · aides ANC (assainissement non collectif) des agences de l'eau.
Dispositifs fiscaux ou structurels : TVA à taux réduit (zones ANRU/QPV, PSLA) · BRS (bail réel solidaire) · exonérations de taxe foncière (neuf, rénovation énergétique) · abattements de taxe d'aménagement · droits de mutation réduits (neuf).
Investissement locatif (si usage = locatif) : dispositifs en vigueur à la date de référence, à inventorier sans les supposer.
Pour chacun : statut dans l'inventaire (`implemented` / `partial` / `unverified` / `out_of_scope`) avec la raison.

### 6.2 Modélisation
Règles **en données** (`src/rules/data`) avec versions datées (`validFrom`/`validTo`), sources officielles, `verifiedAt`, `confidence`. Évaluateurs en TypeScript pur. Interactions et cumuls modélisés explicitement (cumulable avec, exclut). Date de référence en paramètre du moteur (date du jour à chaque ouverture, sauf date épinglée saisie par l'utilisateur). **Une simulation n'enregistre pas de version de barèmes** : les règles sont réévaluées à chaque ouverture, et l'écran de résultats affiche « calculé le … · barèmes au … » (ADR-016).

### 6.3 Affichage
Tableau récapitulatif **en un coup d'œil** : chaque aide avec montant estimé, statut (éligible / non éligible / à vérifier) et raison. Détail dépliable : conditions testées, formule, étapes, sources avec dates. Distinction visuelle entre prêts (à rembourser) et subventions (acquises).

### 6.4 Exclusions par usage
Résidence secondaire et locatif : les aides réservées à la résidence principale sont non éligibles, avec la raison affichée.

## 7. Persistance et synchronisation

### 7.1 Modes
- **Local** : IndexedDB (bibliothèque au choix, ADR). Aucune donnée ne quitte le navigateur.
- **Hébergé** : adaptateur vers une base distante appelée directement depuis le navigateur.
Premier lancement : assistant qui propose le choix. Réglage modifiable à tout moment. Si on passe en hébergé avec des données locales : proposer de les pousser (sans doublon, avec identifiants UUID) ou de les conserver à part. Retour en local : proposer de copier.

### 7.2 Adaptateurs
Interface `StorageAdapter` avec déclaration de capacités (`autoMigrate`, `realtime`, `atomicCas`). Tests de contrat communs à tous les adaptateurs.
Priorité de la v1 : Local, **PocketBase** (auto-hébergeable, léger, SSE), **libSQL/Turso** (`sqld` auto-hébergeable ou cloud), **Supabase** (cloud ou auto-hébergé). Architecture ouverte pour ajouter d'autres moteurs (Appwrite, Firestore, Directus…). Une base qui n'est pas joignable depuis un navigateur (TCP brut : Postgres/MySQL directs) est hors périmètre, à indiquer clairement.
Vérifier empiriquement en M0, pour chaque moteur : CORS, **DDL possible depuis le navigateur ou non**, temps réel, écriture conditionnelle atomique, type de clé nécessaire.

### 7.3 Auto-provisionnement et migrations
- À la connexion : lire la version du schéma, appliquer les migrations manquantes, créer les tables à la première connexion.
- Migrations versionnées et ordonnées (id, empreinte, `up` par dialecte), journal dans la base, **verrou** contre l'exécution concurrente par deux clients.
- **Additives (expand/contract)** pour que les anciens clients restent compatibles pendant un déploiement. Une migration destructive exige une sauvegarde JSON préalable.
- Version de schéma supérieure à celle supportée par le client : ~~mode lecture seule~~ **blocage sans écriture + invitation à recharger** (écart décidé, ADR-031).
- Données : chaque simulation porte un `data_version`. Des fonctions « upcaster » pures et testées migrent le contenu.
- **Réalisé** (ADR-031) : stockage local, PocketBase, libSQL/Turso et Supabase (script SQL collé une fois, puis secret d'administration saisi à la demande, jamais conservé : écart 5) ; détection au démarrage, mise à niveau PocketBase avec compte administrateur saisi une fois (jamais conservé), mise à niveau libSQL **automatique avec le seul jeton d'accès** (libSQL n'a pas de droit réservé à la structure : pas d'identifiant d'administration distinct, écart 4 de l'ADR-031), formats de données migrés automatiquement. Supabase : non implémenté (ADR-010, « ce qui manque »).
- **Limite constatée** : certains moteurs (Supabase via clé publique) n'autorisent pas le DDL depuis le navigateur. L'assistant propose alors un script SQL prêt à coller (une seule fois), avec détection automatique de la réussite, puis un secret d'administration saisi à la demande pour les migrations suivantes (ADR-010, ADR-031 écart 5).

### 7.4 Modèle portable (point de départ, à justifier)
`meta(key, value)` · `profiles(id, name, data, data_version, rev, updated_at, deleted_at)` · `simulations(id, name, profile_id, data, data_version, rev, created_at, updated_at, updated_by, deleted_at)` · `_migrations(id, checksum, applied_at)`.
**Seules les entrées de la simulation sont stockées** (JSON versionné) : faits saisis ou choisis par l'utilisateur, y compris les surcharges manuelles explicites. **Tout ce qui dépend d'un jeu de données, d'une API ou d'un barème est recalculé à chaque ouverture** : zone ABC, frais, aides, mensualités, TAEG, taux d'endettement, alertes, tableaux et graphiques. Aucune colonne de résultat dans les tables ; schéma de persistance strict ; exports et liens de partage = entrées seules (ADR-016).

### 7.5 Temps réel et conflits
- **Écriture conditionnelle** sur `rev` (compare-and-swap atomique). Pour un moteur sans CAS natif, proposer une alternative (par exemple table de révisions avec index UNIQUE).
- Temps réel natif quand le moteur l'offre (SSE, Realtime), sinon **polling** léger (seulement onglet visible, curseur de changement peu coûteux). `BroadcastChannel` entre onglets du même navigateur.
- UX : bandeau discret « Modifiée par {appareil} — voir / appliquer ». Si l'utilisateur est en train de saisir, les champs qu'il n'a pas touchés se mettent à jour et sont surlignés. Les champs modifiés des deux côtés ouvrent un **dialogue de conflit** (base / ma version / leur version, choix par champ). Fusion à trois voies par champ. Conflit suppression/modification géré (restaurer ou abandonner).
- Suppression douce avec corbeille (les simulations y restent jusqu'à suppression définitive, ADR-032). Sauvegarde automatique avec debounce. File d'attente hors-ligne avec reprise et backoff.
- Appareils identifiés par un id aléatoire et un libellé libre (« Téléphone de Claire »).

### 7.6 Identifiants, sécurité, appairage
- Pas de comptes. Les identifiants de la base valent autorisation.
- Deux niveaux : identifiant **d'exécution** (persisté localement) et identifiant **d'administration** (demandé uniquement pour créer ou migrer le schéma, jamais persisté ni loggé).
- **Appairage d'un nouvel appareil** : lien ou QR code contenant la configuration de connexion dans le fragment d'URL (jamais envoyé à un serveur), avec option de chiffrement par phrase secrète (WebCrypto). Avertir clairement que le lien est un secret.
- Les exports et liens de partage de simulation n'incluent jamais d'identifiants.

### 7.7 Diagnostic de connexion
L'assistant teste et explique en français clair : URL invalide, CORS, **contenu mixte** (une application en HTTPS ne peut pas appeler une base en `http://` sur le réseau local : prévoir un reverse proxy avec certificat valide), restrictions réseau local du navigateur, identifiants refusés, schéma absent ou trop récent, temps réel indisponible.
Fournir en documentation un guide d'hébergement maison par moteur (par exemple PocketBase derrière un reverse proxy HTTPS, exemple de manifestes Kubernetes ou Docker Compose).

## 8. Interface

- Écrans : accueil/liste des simulations, éditeur de simulation, foyer (commun), comparaison, réglages (stockage, langue, thème, barèmes, appareils), assistant de premier lancement.
- Éditeur : formulaire par sections avec résumé collant « en un coup d'œil » (coût du projet, aides, reste à financer, mensualité de référence). Champs conditionnels (ex. travaux seulement pour un bien existant). Aide contextuelle (infobulles sourcées).
- **Tableau des durées** (10/15/20/25/27) + graphiques : coût total empilé (capital/intérêts/assurance/frais), mensualité et taux d'endettement par durée avec seuil, répartition du plan de financement (emplois/ressources), cascade « prix → aides → reste à financer », amortissement. Mode de présentation (tableau, cartes, graphiques) **choisi par l'utilisateur** et mémorisé.
- **Comparaison** côte à côte de 2 à 4 simulations (liste et vue comparative), écarts surlignés, classement selon critère (coût du projet, reste à charge, mensualité, coût total du crédit, coût global avec charges). Action « dupliquer en variante neuf/ancien » pour comparer rapidement.
- Gestion complète : créer, dupliquer, renommer, modifier, supprimer (corbeille), restaurer, **supprimer définitivement** (une simulation de la corbeille, ou toute la corbeille ; confirmation obligatoire ; irréversible, historique de la base compris : ADR-032).
- Accessibilité WCAG AA, clavier, contraste dans les deux thèmes, couleurs de graphiques accessibles aux daltoniens. Responsive mobile-first.
- FR + EN (`i18next` ou équivalent), formats de nombre/monnaie/date localisés.

## 9. Export et partage

Autant de formats que raisonnable : **PDF** (synthèse imprimable avec sources et date), **XLSX**, **CSV**, **JSON** (export/import complet, avec migration à l'import), **image** des graphiques (PNG/SVG), impression, copie d'un résumé en texte/Markdown, **lien de partage** d'une simulation (données compressées dans le fragment d'URL, sans serveur, avec garde-fou sur la longueur) et **QR code**. Import JSON avec détection de doublons.

## 10. Qualité, CI/CD, vie privée

- TypeScript strict, ESLint, Prettier. Hooks de pré-commit (typecheck, tests rapides).
- Tests : unitaires du moteur et des règles (cas d'or sourcés, au moins 3 par aide, avec l'origine du cas), propriétés (amortissement), contrat des adaptateurs (idéalement avec de vraies instances en conteneur), E2E en mode local (Playwright), API mockées pour la recherche de commune.
- Cas d'or comparés à des simulateurs officiels ou publics (ANIL, service-public, simulateurs bancaires) quand c'est possible, avec date et résultat consignés.
- GitHub Actions : lint, tests, build, déploiement GitHub Pages (base path, routage compatible hébergement statique), tâche planifiée de rafraîchissement du zonage et de veille des barèmes.
- PWA optionnelle (hors-ligne). Performances : bundle maîtrisé, chargement différé des graphiques et des exports.
- Vie privée : aucun tracking. Documenter les appels externes et leurs données (le terme de recherche de commune est envoyé à l'API publique).
- Avertissement de simulation indicative accessible depuis chaque écran de résultat.

## 11. Jalons

| Jalon | Contenu | Fin quand |
|---|---|---|
| **M0** | Vérification empirique des API et des capacités des bases ; inventaire réglementaire ; ADR ; plan détaillé | Validé par l'utilisateur, **aucun code applicatif avant** |
| **M1** | Socle : Vite/TS, CI/CD Pages, i18n, thème, schémas de domaine, stockage local | Application vide déployée, tests et CI verts |
| **M2** | Moteur financier et frais | Cas d'or + propriétés verts, revue `verif-calculs` |
| **M3** | Moteur d'aides, données réglementaires, explications | Inventaire à jour, cas d'or sourcés, revue par l'utilisateur des montants |
| **M4** | UI complète : commune/zonage, éditeur, valeurs communes (ADR-018), tableau et graphiques, multi-simulations, comparaison | E2E verts, captures desktop/mobile/clair/sombre |
| **M5** | Adaptateurs distants, migrations, temps réel, conflits, assistant, appairage | Tests de contrat verts sur chaque moteur supporté |
| **M6** | Exports, partage, PWA, accessibilité, documentation d'hébergement | Audit a11y/perf, docs complètes |

## 12. Questions ouvertes à trancher en M0 (par recherche, pas de mémoire)

1. Source finale pour la recherche de commune et pour le zonage (millésime, cas limites).
2. Règles PTZ en vigueur à la date du jour (zones, neuf/ancien, quotités, plafonds, différés) et conditions des autres aides du catalogue.
3. État actuel de MaPrimeRénov' et des primes CEE.
4. Barème des frais de notaire et droits de mutation par département à la date du jour.
5. Référence de coût de construction au m² par région, avec source.
6. Capacités réelles de chaque base depuis un navigateur (DDL, CAS, temps réel, CORS) et stratégie pour Supabase.
7. Choix du framework UI, de la bibliothèque de graphiques, d'export PDF/XLSX et d'IndexedDB (un ADR chacun, avec alternative écartée).

## Multi-prêts, valeurs communes et mensualité souhaitée (ADR-018)

- Plusieurs prêts peuvent être réglés sur « reste à financer » : le simulateur répartit le montant entre eux pour approcher la mensualité souhaitée (taux d'endettement total ou euros, plafonnée au taux maximum HCSF), ou à parts égales sans mensualité souhaitée.
- Les valeurs communes (accueil) servent de départ à toute nouvelle simulation ; l'éditeur les réapplique sur demande.
- Les résultats montrent la répartition des prêts et la mensualité année après année (fin d'un prêt visible).


## Page de résultats : décisions et différés par prêt (ADR-030)

- La page se lit dans cet ordre : **plan retenu** (durée, mensualité au plus haut, limites respectées ou non, composition, endettement, différé), **décisions prises** (durée retenue et écartées, aides retenues / écartées avec leur raison, durées automatiques, répartition, différé, lissage, tolérance, chacune avec un lien « Modifier »), **différés**, **durées** (tableau, sélecteur, alternatives), **détail du plan**, puis des blocs repliés (aides, frais, graphiques, données saisies).
- Un seul encart « Différés » liste chaque aide qui peut être différée (PTZ : imposé par les règles, non modifiable ; prêt accession Action Logement : présumé, non vérifié) et chaque prêt bancaire saisi. Réglage par ligne : Auto, Aucun, Partiel ou Total, avec une durée en mois ; la ligne dit ce que le plan affiché retient et pourquoi.
- Le réglage par ligne l'emporte sur le différé du prêt et sur le réglage commun du projet (fenêtre avant emménagement, mode automatique ou manuel). Le simulateur recalcule le plan à chaque changement.
