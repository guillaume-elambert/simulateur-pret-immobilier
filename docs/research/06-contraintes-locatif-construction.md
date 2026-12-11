# Contraintes bancaires, locatif, construction

> Rapport brut du sous-agent de recherche (« Contraintes bancaires, locatif, construction »), extrait tel quel de sa transcription le 2026-12-11. Non réécrit. Les chiffres sont des synthèses de pages lues par l'agent ; ils restent à contrôler à la source (voir `docs/rules-inventory.md`).

# Rapport de recherche réglementaire (lecture seule, état au 2026-12-11)

Date de lecture de toutes les pages : 2026-12-11. Aucun fichier du projet n'a été touché. J'ai seulement créé des fichiers temporaires dans le scratchpad pour extraire le texte de PDF.

**Limites de lecture.**
- Légifrance et economie.gouv.fr (HCSF) renvoient 403 à WebFetch. Les décisions HCSF et les articles CCH, CGI et du code de la consommation n'ont donc pas été lus directement.
- Je les ai recoupés par des réponses ministérielles publiées au JO, l'ACPR, le CCSF (Banque de France), l'ANIL et Service-Public.

**Correctifs aux prémisses de la demande.**
- Le taux d'usure est trimestriel, pas mensuel.
- Le « +2 ans » de différé HCSF est en réalité un plafond de 27 ans, pas un forfait.

## 1. HCSF

| id | statut | en vigueur | paramètres | sources | conf. |
|---|---|---|---|---|---|
| hcsf_octroi | implemented | décision D-HCSF-2021-7 du 29/09/2021, effective depuis 2022-01-01, validTo null. Toujours valable selon la réponse ministérielle du 01/12/2026. | Taux d'effort max 35 %. Durée max 25 ans. Jusqu'à 27 ans si l'entrée en jouissance est décalée (construction neuve, VEFA, travaux < 10 % du coût total, contre 25 % avant), avec un différé de durée analogue au décalage. Flexibilité : 20 % de la production trimestrielle de chaque banque. Dans cette marge, au moins 70 % sont réservés aux résidences principales (D-HCSF-2023-2 du 29/06/2023, 80 % avant) et au moins 30 % aux primo-accédants. Le solde libre est de 30 %, soit 6 % de la production. Respect apprécié sur 3 trimestres glissants. Prêts relais exclus du taux d'effort (D-HCSF-2023-6 du 18/12/2023). Taux d'effort = charges annuelles d'emprunt maximales sur la période, rapportées aux revenus annuels nets avant impôt. Les cotisations d'assurance obligatoires sont prises en compte. | A3, A4, A5, A6 | official |

- **Résidence principale contre autres usages.** Il n'y a pas de plafond distinct. Les usages hors résidence principale sont limités à 6 % de la production totale (A5).
- **Utilisation de la marge en 2025.** 16,6 % de la production dépasse les seuils. 16,2 % dépasse 35 % de taux d'effort. 7,0 % dépasse 25 ans (A5).
- **Fin 2026.** Aucune modification trouvée. La réponse ministérielle publiée le 01/12/2026 décrit encore 35 %, 25 ans, 27 ans et 20 % (A3).
- **Incertitudes.**
  - Le texte intégral des décisions et la FAQ HCSF ne sont pas lus.
  - La séance HCSF de décembre 2026 n'est pas vérifiée.
  - Les « maintiens » de mars et juin 2026 ne viennent que de sources de presse spécialisée, et le communiqué du 09/06/2026 est en 403.
  - La FBF demande un assouplissement (courtier, secondary).

## 2. Taux d'usure immobilier

| id | statut | en vigueur | seuils (taux effectif moyen T3 2026 → seuil), % | sources | conf. |
|---|---|---|---|---|---|
| usure_immo_2026Q4 | implemented | 2026-10-01 → 2026-12-31 (fin déduite du caractère trimestriel) | Taux fixe < 10 ans : 3,07 → **4,09**. Taux fixe 10 à < 20 ans : 3,51 → **4,68**. Taux fixe ≥ 20 ans : 4,05 → **5,40**. Taux variable : 4,14 → **5,52**. Prêts-relais : 4,87 → **6,49**. Seuil = taux effectif moyen + 1/3 (art. L.314-6). | A1, A2 | official |

- **Dates.** La page de la Banque de France est mise en ligne le 28/09/2026 et mise à jour le 09/11/2026. La page est trimestrielle et ne mentionne aucun calcul mensuel.
- **TEG.** Il inclut les frais de dossier, les frais de courtier, l'assurance et les garanties obligatoires, et le coût de l'évaluation du bien (art. R.314-4, cité dans A2).
- **Changement au 20/11/2026.** Le seuil qui sépare « travaux » (crédit de trésorerie) et crédit immobilier passe de 75 000 € à 100 000 € (ordonnance 2025-880). Les LOA rejoignent les crédits de trésorerie.
- **Incertitudes.**
  - L'en-tête du tableau dit « applicable au 20 novembre ». La note (5) dit « 1er octobre ». Je retiens le 1er octobre.
  - La date de publication au JO n'est pas lue. La presse dit le 26 ou le 28/09 (secondary).
  - Le T1 2027 n'est pas encore publié.
  - L'historique d'une méthode mensuelle en 2023-2024 n'est pas vérifié.

## 3. Assurance emprunteur

| id | statut | validité | paramètres | sources | conf. |
|---|---|---|---|---|---|
| ae_cadre_lemoine | implemented | loi 2022-270 du 28/02/2022, en vigueur | Résiliation à tout moment : nouveaux contrats depuis 2022-06-01, contrats en cours depuis 2022-09-01. Le prêteur répond sous 10 jours ouvrés. Aucun questionnaire ni examen médical si la part assurée de l'encours cumulé est ≤ 200 000 € par assuré **et** si l'échéance précède les 60 ans. Droit à l'oubli du cancer ramené à 5 ans. Coût exprimé en TAEA (art. L.313-8), en € sur 8 ans, sur la durée totale et par période. Le coût est inclus dans le TAEG. | A6, A7, A8, A9 | official |
| ae_base_quotite | partial | — | La cotisation se calcule sur le capital initial (constante) ou sur le capital restant dû (décroissante), selon le contrat. Le décès ou la PTIA rembourse le capital restant dû. Quotité par co-emprunteur : couverture minimale 100 %, maximale 200 % (exemples ANIL : 100/100, 80/100, 70/30). | A10, A11 | official |
| ae_taux_ordre_grandeur | partial | millésime 2026 | Moyennes non-fumeur, Meilleurtaux : 25 ans 0,10 %, 35 ans 0,13 %, 45 ans 0,24 %, 55 ans 0,47 % (fumeur : 0,14 / 0,20 / 0,34 / 0,73). Cafpi : < 30 ans 0,10-0,25 %, 30-40 ans 0,25-0,40 %, 40-50 ans 0,40-0,70 %, > 50 ans 0,70-1,20 %. | A12, A13 | secondary |

- **Incertitudes.**
  - Les deux courtiers ne disent pas si le taux s'applique au capital initial ou au capital restant dû. Leurs fourchettes diffèrent d'un facteur d'environ 2 aux âges élevés.
  - Je n'ai trouvé aucun taux moyen officiel. Le CCSF donne 6,83 Md€ de cotisations pour 22,15 M de contrats en 2024, mais pas de taux.
  - L'engagement des assureurs de ne compter que les crédits immobiliers pour le seuil de 200 000 € est une proposition de l'avis CCSF du 26/05/2026, pas un texte de loi.
  - Service-Public (A9) est vérifié au 20/05/2025 et l'ANIL (A8) date de 2022.

## 4. Garanties, frais de dossier, courtage

| id | statut | paramètres | sources | conf. |
|---|---|---|---|---|
| garantie_caution | partial | Coût net après restitution ≈ **0,6 %** du montant emprunté (CCSF). Crédit Logement : paiement unique au 1er déblocage, avec une commission plafonnée par prêt et jamais remboursée, plus un versement au FMG. Le FMG est restitué à ~70 % : « dernier taux 70,38 % » (page non datée), révisé chaque trimestre. Restitution seulement au remboursement total. | A6, A14, A15 | official pour 0,6 % et 70,38 % ; barème brut **unverified** (non publié, simulateur seul) |
| garantie_hypotheque_ppd | partial | Ordre de grandeur CCSF : PPD ≈ 0,5 %, hypothèque conventionnelle ≈ 1,5 %, mainlevée ≈ 0,5 %. Taxe de publicité foncière 0,715 % du montant garanti pour l'hypothèque conventionnelle, exonérée pour PTZ, PAS et prêts conventionnés. Hypothèque légale spéciale du prêteur de deniers (nouveau nom du PPD depuis 2022) exonérée de TPF (art. 663 CGI). Contribution de sécurité immobilière (CSI) **0,1 %**, minimum 15 €. Le salaire du conservateur n'apparaît pas dans les pages lues. Émoluments du notaire : renvoyés à l'agent « notaire ». Frais de mainlevée non chiffrés. Frais de dossier PAS plafonnés à 500 €. | A6, A16, A17 | official |
| frais_dossier | partial | Moyenne **1 899,68 €** pour 200 000 € au 01/03/2026 (119 banques, de 0 à 2 500 €). | A18 | secondary |
| courtage | partial | Pretto 1 890 € + 0,3 % (2 490 € pour dossiers complexes). Cafpi ~1,3 %. Empruntis 1 à 4 %. Forfaits en ligne 1 500-2 500 €. Honoraires dus au déblocage. | A19 | secondary |

- **Incertitudes.** La CSI est vérifiée sur le calcul des frais d'acquisition. Sa base pour l'inscription hypothécaire (« sommes garanties ») n'est confirmée que par un extrait de recherche, sans page ouverte. Aucun barème brut de caution n'a été trouvé.

## 5. Investissement locatif (état fin 2026)

| id | statut | validité | avantage chiffré et conditions | sources | conf. |
|---|---|---|---|---|---|
| bailleur_prive_jeanbrun | partial | LF 2026 (loi 2026-103 du 19/02/2026, JO du 20/02/2026, art. 47 ; CGI art. 31 I-1° i et j). Acquisitions, VEFA ou permis du 2026-02-21 au 2028-12-31. | Location nue, résidence principale, engagement de 9 ans, locataire hors foyer fiscal. Amortissement sur 80 % du prix net de frais. Neuf : 3,5 % (intermédiaire), 4,5 % (social), 5,5 % (très social). Ancien avec travaux : 3 %, 3,5 %, 4 % (travaux ≥ 30 % du prix, réhabilitation lourde DPE A ou B). Plafond annuel de 8 000 € par foyer, +2 000 € si au moins 50 % de loyers sociaux, +4 000 € si au moins 50 % de loyers très sociaux. Déficit foncier : 10 700 € imputables sur le revenu global (21 400 € en rénovation énergétique jusqu'au 31/12/2027). Micro-foncier exclu. Option irrévocable. Reprise des amortissements en cas de manquement. Prix de cession minoré des amortissements. Hors plafonnement des niches. Plafonds de loyer intermédiaire 2026 en €/m² : A bis 19,71, A 14,64, B1 11,80, B2/C 10,26. | A20, A21, A22, A23 | official |
| pinel | out_of_scope | terminé : plus souscriptible depuis 2025-01-01 | Droits acquis seulement. | A20, A22, A25 | official |
| denormandie | partial | opérations du 2019-03-28 au 2027-12-31 | Réduction de 12 %, 18 % ou 21 % (6, 9 ou 12 ans) du prix de revient. Plafonds 300 000 € et 5 500 €/m². Travaux ≥ 25 % du coût total. Communes Cœur de ville, ORT ou à fort besoin. Non cumulable avec Jeanbrun. | A22, A24 | official |
| loc_avantages | partial | convention Anah jusqu'au 2027-12-31 | Réduction sur les revenus bruts : location directe 15 % (intermédiaire) et 35 % (social) ; avec intermédiation locative 20 %, 40 % et 65 % (très social). Engagement de 6 ans. | A20, A26 | official |
| lmnp_lmp | partial | en vigueur selon LF 2026 | Micro-BIC : abattement 50 %, plafond 83 600 € (recettes 2026) ; meublé non classé 30 % et 15 000 €. Régime réel avec amortissement. LMP au-delà de 23 000 € de recettes et si la location meublée représente 51 % du revenu. Plus-value : amortissements réintégrés pour les cessions depuis le 15/02/2025 (LF 2025, art. 84). Exonération d'IR après 22 ans, de prélèvements sociaux après 30 ans. | A22, A27, A28 | official |
| deficit_foncier | partial | doublement à 21 400 € jusqu'au 31/12/2027 | 10 700 € de droit commun. | A21, A22 | official |
| malraux | out_of_scope | pages impots.gouv de 2026 | 22 % ou 30 % selon la zone. 400 000 € sur 4 ans. Location nue de 9 ans. | A29 | official |
| monuments_historiques | out_of_scope | pages impots.gouv de 2026 | Déduction des charges du revenu global. Déficit sans limite de montant. Conservation de 15 ans. | A29 | official |
| demembrement | unverified | aucune source ouverte | Jeanbrun exclut nu-propriétaires et usufruitiers. | A21, A22 | unverified |

- **LMNP, projet de loi de finances 2027.**
  - Le PLF 2027 (n° 3210) n'est **pas** adopté au 11/12/2026. Il a été rejeté en 1re lecture à l'AN le 04/11, adopté au Sénat le 09/12, la commission mixte paritaire a échoué le 09/12, et la nouvelle lecture AN est prévue le 11/12 (A30).
  - Le contenu du plafonnement de l'amortissement n'est pas confirmé sur source officielle. Seule la presse cite un plafond de 2,5 % et 7 000 €. Il est **unverified**.
  - Il faut modéliser le LMNP selon la LF 2026 et avertir qu'il peut changer.
- **Incertitudes sur Jeanbrun.**
  - Service-Public annonce un projet de loi en discussion qui assouplirait l'accès au dispositif (A21).
  - Les plafonds de loyer et de ressources du social et du très social renvoient à Loc'Avantages et n'ont pas été lus.
  - Le cas des SCI n'est pas traité.
  - Pour Loc'Avantages, la cellule « très social en location directe » est vide dans la page BOFiP lue.
- **Ce qui peut être modélisé honnêtement.**
  - Une estimation indicative de l'économie d'impôt, avec la tranche marginale d'imposition saisie par l'utilisateur et les hypothèses affichées.
  - Les ratios de rendement et de trésorerie.
  - Les plafonds de loyer et d'amortissement.
  - Pas de choix de dispositif ni de conseil fiscal.
  - Les cas Malraux, Monuments historiques et démembrement sont à exclure.

## 6. Coût de construction, maison individuelle

SDES, enquête EPTB, millésime **2024**, publiée le 27/11/2025 (A31). Prix **TTC**, maison construite **hors terrain** (le terrain est traité à part), en €/m² de surface de plancher. Confiance : official.

| Région | €/m² | surface moyenne (m²) |
|---|---|---|
| Auvergne-Rhône-Alpes | 2 063 | 122 |
| Bourgogne-Franche-Comté | 1 922 | 123 |
| Bretagne | 2 010 | 112 |
| Centre-Val de Loire | 1 685 | 119 |
| Corse | 2 158 | 123 |
| Grand Est | 1 973 | 135 |
| Hauts-de-France | 1 795 | 126 |
| Île-de-France | 1 867 | 143 |
| Normandie | 1 759 | 118 |
| Nouvelle-Aquitaine | 1 863 | 113 |
| Occitanie | 1 796 | 116 |
| Pays de la Loire | 1 984 | 107 |
| PACA | 2 156 | 126 |
| DROM | 1 642 | 96 |
| **France** | **1 914** | **118** |

- **Valeurs nationales.**
  - Coût moyen d'une maison : 225 500 €, soit +2,1 % sur un an pour le prix au m².
  - Terrain : 95 000 €, 932 m², 102 €/m² (hors frais de notaire et d'agence).
  - Coût total terrain + maison : 313 700 €, dont 30 % pour le terrain.
- **Données ouvertes.** Le jeu SDES « Données détaillées du prix des terrains et du bâti » est servi par l'API DiDo (A32), identifiant 63b8281ec113d45936722df2.
  - La métadonnée indique la licence `fr-lo` (Licence Ouverte).
  - Il couvre 2006 à 2024, par région (COG 2021), avec les millésimes 2024-01 (publié le 2025-11-28) et 2023-01.
  - La page SDES annonce aussi un fichier XLSX d'environ 159 Ko (non ouvert).
  - La page SDES dit « sans licence ni redevance, source citée », ce qui diffère de la métadonnée.
- **Incertitudes.**
  - L'EPTB 2025 n'est pas publié. DiDo ne contient que le millésime 2024, avec `frequency_date` 2026-12-15.
  - L'introduction du document parle de « surface habitable » mais les tableaux et la définition disent « surface de plancher ».
  - L'API ne nomme pas de format CSV.
  - La recherche sur data.gouv.fr ne renvoie rien (0 jeu SDES).
  - Les données FFB, CAPEB, CERC, BT01 et ICC n'ont pas été consultées. Elles sont **unverified**.

## 7. Appels de fonds VEFA et CCMI, intérêts intercalaires

| id | statut | paramètres | sources | conf. |
|---|---|---|---|---|
| vefa_echeancier_r261_14 | implemented | Plafonds cumulés de l'art. R.261-14 CCH : **35 %** à l'achèvement des fondations, **70 %** à la mise hors d'eau, **95 %** à l'achèvement de l'immeuble. Solde de **5 %** payable à la mise à disposition (remise des clés), consignable en cas de non-conformité. Dépôt de garantie à la réservation : ≤ 5 % (acte dans l'année), ≤ 2 % (dans les deux ans), nul au-delà. Toute clause contraire à l'échelonnement est réputée non écrite. | A33, A36, A37 | official (texte cité par une réponse du ministre, JO 09/03/2021 p.2082) |
| ccmi_echeancier_r231_7 | partial | CCMI avec fourniture de plan, plafonds cumulés : 15 % à l'ouverture du chantier (sommes antérieures incluses), 25 % fondations, 40 % murs, 60 % hors d'eau, 75 % cloisons et hors d'air, 95 % équipements, solde à la réception (jusqu'à 5 % consignable en cas de réserves). Avant le chantier : 5 % à la signature et 10 % au permis avec garantie de remboursement, sinon dépôt ≤ 3 %. Rien ne peut être payé avant la signature (art. L.231-4). | A34, A35 | official pour 75 %, 95 % et L.231-4 ; secondary (ANIL, non daté) pour 15 %, 25 %, 40 %, 60 % et le pré-chantier |
| interets_intercalaires | partial | Intérêts calculés seulement sur les fonds déjà débloqués, de la première libération jusqu'à la livraison. Différé partiel : intérêts intercalaires + assurance, puis amortissement dès la livraison. Différé total : capital et intérêts reportés. Les intérêts intercalaires sont inclus dans le TAEG. Calcul : somme sur chaque mois de (capital débloqué cumulé × taux / 12) selon l'échéancier saisi. | A37, A3 | official |

- **Incertitudes.**
  - R.261-14 donne des maxima cumulés, pas un calendrier. Un calendrier « usuel » sourcé n'existe pas dans ce que j'ai lu.
  - Les durées usuelles de différé (12 mois total, 36 mois partiel) ne viennent que d'un extrait de recherche notarial non ouvert. Elles sont **unverified**.
  - R.231-7 n'est pas lu à la source (Légifrance 403).
  - La page Service-Public sur l'intérêt intercalaire et le TAEG n'a pas été lue.
  - Un extrait de recherche sur l'ANIL (non ouvert) évoque des pénalités de retard ≤ 1 %/mois. Elles sont **unverified**.

## Ce que je n'ai pas pu confirmer

- Les textes intégraux des décisions D-HCSF-2021-7, 2023-2 et 2023-6 et la FAQ HCSF.
- La séance HCSF de décembre 2026 et le communiqué du 09/06/2026.
- La date de publication au JO de l'avis d'usure du T4 et les taux d'usure T1 2027, non publiés.
- Le barème brut de Crédit Logement, le salaire du conservateur et les émoluments du notaire.
- Un taux moyen officiel d'assurance emprunteur et sa base de calcul.
- Les plafonds de ressources social et très social (Loc'Avantages), le contenu précis du PLF 2027 sur le LMNP, et le démembrement.
- Le texte R.231-7 intégral, les calendriers VEFA « usuels », et les sources FFB, CAPEB, CERC, BT01 et ICC.
- Toutes les pages « non datées » citées ci-dessous, dont la date de mise à jour est inconnue.

## Sources (toutes ouvertes avec succès)

**Taux d'usure et HCSF**
- A1 Banque de France, Taux d'usure 2026-Q4 : https://banque-france.fr/fr/statistiques/taux-et-cours/taux-dusure-2026-q4 (en ligne 28/09/2026, MAJ 09/11/2026).
- A2 Banque de France, tableau PDF : https://www.banque-france.fr/system/files/webstats/Taux_dusure_2026T4_20261109/FR_202610_RESULT_TABLEAU_INTERNET_USURE_20Oct26.pdf (fichier du 20/10/2026).
- A3 QE AN n° 17146, réponse JO du 01/12/2026 : https://questions.assemblee-nationale.fr/dyn/17/questions/QANR5L17QE17146.pdf
- A4 QE AN n° 13486, réponse JO du 09/01/2024 : https://www.assemblee-nationale.fr/dyn/16/questions/QANR5L16QE13486.pdf
- A5 ACPR, Analyses et synthèses n° 183 (juillet 2026) : https://acpr.banque-france.fr/system/files/2026-07/202607_AS183_Financement_habitat_2025.pdf
- A6 Rapport CCSF 2026 (Banque de France, en ligne 11/06/2026, MAJ 24/09/2026) : https://esurfi.banque-france.fr/system/files/2026-06/Rapport_CCSF_financement_acquisition_RP.pdf

**Assurance emprunteur**
- A7 Avis CCSF du 26/05/2026 : https://www.banque-france.fr/system/files/2026-06/CCSF_Avis_ADE_1_adopte_260526.pdf
- A8 ANIL, analyse (à jour 13/07/2022) : https://www.anil.org/aj-credit-immobilier-reforme-de-lassurance-emprunteur/
- A9 Service-Public F1671 (vérifié 20/05/2025) : https://www.service-public.gouv.fr/particuliers/vosdroits/F1671
- A10 ANIL, garanties d'assurance emprunteur (non daté) : https://www.anil.org/votre-besoin/acheter/financement/assurance-emprunteur/les-differents-types-de-garanties-dassurance-emprunteur/
- A11 ABE Infoservice (MAJ 06/01/2025) : https://www.abe-infoservice.fr/fr/assurance/assurance-emprunteur/que-faut-il-savoir-sur-lassurance-emprunteur
- A12 Meilleurtaux (MAJ 25/08/2026) : https://www.meilleurtaux.com/assurance-de-pret/le-guide-de-l-assurance-de-pret/taux-assurance-pret-immobilier/taux-d-assurance-emprunteur-selon-age.html
- A13 Cafpi (MAJ 12/02/2026) : https://www.cafpi.fr/assurance-emprunteur/guide-changement/taux-d-assurance-de-pret-immobilier-selon-l-age

**Garanties et frais**
- A14 Crédit Logement, restitution (non daté) : https://www.creditlogement.fr/particuliers/restitution/
- A15 Crédit Logement, tarification Classic (non daté) : https://www.creditlogement.fr/particuliers/tarification-classic/
- A16 notaires.fr (MAJ 10/08/2026) : https://www.notaires.fr/fr/immobilier-fiscalit%C3%A9/financement/pr%C3%AAt-immobilier-hypoth%C3%A8que-ou-caution-bancaire
- A17 impots.gouv.fr, frais au notaire (MAJ 17/07/2026) : https://www.impots.gouv.fr/particulier/questions/jachete-un-bien-immobilier-quaurai-je-payer-comme-frais-au-notaire
- A18 MoneyVox, frais de dossier (17/03/2026) : https://www.moneyvox.fr/credit/actualites/107963/pret-immobilier-ces-banques-facturent-jusqua-2-500-euros-de-frais-de-dossier
- A19 Pretto, courtage (MAJ 14/11/2026) : https://www.pretto.fr/courtier-immobilier/courtier-immobilier-comment-ca-marche/prix-courtier/

**Investissement locatif**
- A20 Service-Public F35782 (vérifié 15/04/2026) : https://www.service-public.gouv.fr/particuliers/vosdroits/F35782
- A21 Service-Public F39735 (vérifié 20/11/2026) : https://www.service-public.gouv.fr/particuliers/vosdroits/F39735
- A22 ANIL, analyse LF 2026 (20/02/2026) : https://www.anil.org/aj-loi-finances-2026/
- A23 AN, dossier PLF 2026 : https://www.assemblee-nationale.fr/dyn/17/dossiers/PLF_2026
- A24 Service-Public F35011 Denormandie (vérifié 11/03/2026) : https://www.service-public.gouv.fr/particuliers/vosdroits/F35011
- A25 ecologie.gouv.fr, Pinel (MAJ 26/08/2026) : https://www.ecologie.gouv.fr/politiques-publiques/dispositif-pinel
- A26 BOFiP Loc'Avantages (version du 06/03/2025) : https://bofip.impots.gouv.fr/bofip/13978-PGP.html/identifiant=BOI-IR-RICI-400-30-20250306
- A27 Service-Public F32744 (vérifié 15/04/2026) : https://www.service-public.gouv.fr/particuliers/vosdroits/F32744
- A28 impots.gouv.fr, plus-value (MAJ 07/07/2026) : https://www.impots.gouv.fr/particulier/questions/je-vends-mon-bien-immobilier-vais-je-payer-de-la-plus-value-immobiliere
- A29 impots.gouv.fr, immeubles spéciaux (MAJ 08/04/2026) : https://www.impots.gouv.fr/particulier/immeubles-speciaux-0
- A30 AN, dossier PLF 2027 (état au 11/12/2026) : https://www.assemblee-nationale.fr/dyn/17/dossiers/PLF_2027

**Construction et appels de fonds**
- A31 SDES, Datalab Essentiel, novembre 2025 : https://www.statistiques.developpement-durable.gouv.fr/media/8888/download?inline (page : https://www.statistiques.developpement-durable.gouv.fr/le-prix-des-terrains-et-du-bati-pour-les-maisons-individuelles-en-2024).
- A32 DiDo, API du jeu de données (métadonnée MAJ 2026-11-27) : https://data.statistiques.developpement-durable.gouv.fr/dido/api/v1/datasets/63b8281ec113d45936722df2
- A33 QE AN n° 24934, réponse JO du 09/03/2021 : https://www.assemblee-nationale.fr/dyn/15/questions/QANR5L15QE24934.pdf
- A34 QE AN n° 37144, réponse JO 2021 : https://www.assemblee-nationale.fr/dyn/15/questions/QANR5L15QE37144.pdf
- A35 ANIL, CCMI (non daté) : https://www.anil.org/ccmi/
- A36 Service-Public F2963, VEFA (vérifié 18/09/2026) : https://www.service-public.gouv.fr/particuliers/vosdroits/F2963
- A37 ABE Infoservice, VEFA (MAJ 08/07/2025) : https://www.abe-infoservice.fr/fr/banque/credit/credit-immobilier/que-faut-il-savoir-sur-le-credit-immobilier-dans-le-cadre-dune-vente-en-letat-futur-dachevement-vefa
