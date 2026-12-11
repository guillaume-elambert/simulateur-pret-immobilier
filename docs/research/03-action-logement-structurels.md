# Action Logement et dispositifs structurels

> Rapport brut du sous-agent de recherche (« Action Logement et dispositifs structurels »), extrait tel quel de sa transcription le 2026-12-11. Non réécrit. Les chiffres sont des synthèses de pages lues par l'agent ; ils restent à contrôler à la source (voir `docs/rules-inventory.md`).

# Rapport de recherche réglementaire (lecture seule)

Date de lecture : 2026-12-11. Aucun fichier du projet n'a été créé ni modifié.

**Méthode.**
- `S#` renvoie à la liste de sources en fin de rapport. Toutes les pages ont été ouvertes et lues le 2026-12-11.
- `official` : texte ou site de l'administration ou de l'organisme, lu directement. `secondary` : ANIL, presse, ou résumé de page non recoupé.
- Légifrance (403) et Service-Public F34990 (404) n'ont pas pu être ouverts. Les références d'articles viennent de BOFiP, de la DGCL et de Service-Public F59.
- Les valeurs viennent des pages lues, pas de ma mémoire. Elles ont été relevées via WebFetch, qui résume parfois la page, sauf pour les PDF que j'ai lus en entier.

## 1. Action Logement

### `al_pret_accession` : proposé `implemented`
- **En vigueur :** directive applicable depuis le 20/11/2025, sans date de fin connue.
  - Taux de 1 % depuis le 01/09/2023 (S5, page mise à jour le 20/11/2026).
  - Plafonds de ressources depuis le 10/03/2026.
  - La directive indique « droit ouvert : non », donc une enveloppe nationale annuelle limitée. Un refus ou une suspension reste possible.
- **Conditions :**
  - Salarié ou préretraité d'une entreprise privée non agricole de 10 salariés et plus (S2).
  - Résidence principale, avec RFR N-2 sous les plafonds ci-dessous.
  - Primo-accédant au sens de L.31-10-3 I CCH (pas propriétaire de sa résidence principale depuis 2 ans). Il faut en plus n'avoir été ni propriétaire, ni titulaire de droits réels BRS, d'une résidence principale depuis 10 ans.
  - Opérations finançables : construction ou achat de neuf, VEFA incluse (RE2020). Aussi l'accession sociale sécurisée, le BRS, et l'ancien uniquement en vente HLM (DPE A à E). L'ancien privé est exclu (S1, S2).
  - Pas de SCI. Remboursement anticipé en cas de revente (S7). Demande avant l'acte authentique, dossier complet au moins 30 jours ouvrés avant.
- **Paramètres :**
  - Montant = min(30 000 € ; 40 % du coût total ; coût total moins autres concours).
  - Le coût total inclut l'acquisition, les honoraires (techniques, diagnostics, transaction), la fiscalité, les frais d'acquisition et de garantie.
  - Le plafond de 40 % ne s'applique pas au BRS, à la vente HLM ni à l'accession sociale sécurisée (30 000 € sans plafonnement).
  - Durée libre jusqu'à 25 ans. Taux fixe de 1 % hors assurance. Assurance décès/PTIA/ITT obligatoire.
  - Cas d'or de la page AL (S1) : 35 ans, 30 000 €, 25 ans, soit 117,23 €/mois assurance comprise (4,17 €), TAEG 1,31 %. J'ai recoupé ce calcul à la main.
- **Plafonds RFR N-2, depuis le 10/03/2026** (S4, identiques à S12 § 270) :

| Foyer | A bis | A | B1 | B2 et C |
|---|---|---|---|---|
| 1 personne | 44 344 | 44 344 | 36 144 | 32 530 |
| 2 personnes | 66 276 | 66 276 | 48 268 | 43 439 |
| 3 pers. ou 1+1 à charge | 86 878 | 79 666 | 58 043 | 52 239 |
| 4 pers. ou 1+2 | 103 727 | 95 427 | 70 073 | 63 066 |
| 5 pers. ou 1+3 | 123 415 | 112 968 | 82 432 | 74 189 |
| 6 pers. ou 1+4 | 138 874 | 127 122 | 92 900 | 83 611 |
| Par personne en plus | +15 471 | +14 164 | +10 364 | +9 325 |

- **Cumul :** prêts travaux AL après l'acquisition, PTZ, PAS, prêt conventionné, PSLA et BRS (S9, S11). Une seule aide AL par ménage et par projet.
- **Versement :** « au plus tard 3 mois après l'acquisition » (S11, guide non daté). À traiter comme `paidAt: closing`, en `secondary`.
- **Sources :** S1, S2, S4, S5, S7, S12. **Confiance :** `official`, mais S2 est hébergée hors actionlogement.fr (annexe ELI d'un média social).
- **Incertitudes :**
  - L'ANIL (S9) évoque jusqu'à 20 % de bénéficiaires au-dessus des plafonds et un employeur libre de fixer ses conditions. S2 ne dit rien de tel : plafond strict, et accord de l'employeur limité à 4 critères (ancienneté, nature du contrat, mobilité, rémunération maximale). Je suis S2.
  - Le tableau ANIL (A bis 43 475, etc.) est périmé.

### `al_pret_travaux` : proposé `implemented`
- **En vigueur :** directive du 20/11/2025. Taux de 1,5 % depuis le 01/03/2023 (S5 ; S10 : « au 1er janvier 2026 »).
- **Conditions :**
  - Même bénéficiaire que l'accession, propriétaire occupant, résidence principale.
  - Plafonds : au moins 80 % des bénéficiaires doivent être sous les plafonds du tableau ci-dessus. Pour un dossier individuel, ce plafond n'est donc pas bloquant.
  - Travaux éligibles : performance énergétique (titres I et II de l'arrêté éco-PTZ), amélioration/accessibilité/adaptation/entretien (PALULOS), travaux Anah, copropriétés dégradées, matériaux si la pose est faite par une entreprise.
  - Extensions exclues (S6, page AL).
- **Paramètres :** 100 % du coût (travaux, honoraires, diagnostics), plafonné à 10 000 €. Durée libre jusqu'à 10 ans, taux fixe de 1,5 %, assurance facultative. Exemple : 10 000 € sur 120 mois donne 89,79 €/mois (recalculé à la main).
- **Cumul :** possible avec le prêt accession une fois l'acquisition faite. Un nouveau prêt travaux est possible si les échéances sont à jour, capital restant dû cumulé plafonné à 10 000 €.
- **Versement :** déblocage à demander au plus tard 3 mois après la fin des travaux, sur factures, dans l'année suivant l'offre. C'est donc `paidAt: after_works`, avec avance de trésorerie.
- **Sources :** S3, S5, S6, S10. **Confiance :** `official`.
- **Incertitudes :** les variantes « performance énergétique » (S11b) et « handicap » relèvent de la même directive et des mêmes montants.

### `al_agri_accession` : proposé `out_of_scope` pour la v1 (manquant au catalogue)
Source officielle disponible (S8), mais c'est une niche.
- Salarié agricole (cotisant PEAEC), primo-accédant au sens des 2 dernières années. Taux de 1,5 %, 25 ans maximum, plafonné à 40 % du coût total, associé à un prêt bancaire principal.
- Montant :
  - 25 000 € si moins de 30 ans et sous les plafonds PLS.
  - 20 000 € si 30 ans et plus et sous les plafonds PLS.
  - 15 000 € au-dessus des plafonds PLS (S8b, au 01/01/2026).
- Visale : hors sujet, non étudié.

## 2. Prêts employeurs et collectivités

### `local_employer_loans` : proposé `partial`
Saisie libre : prêt additionnel (taux, durée, différé, assurance) et subvention. Aucun chiffre réglementaire dans le code.

**Employeur.** Il n'existe pas de dispositif général hors Action Logement. L'employeur ne peut que soumettre le prêt AL à son accord, sur 4 critères (S2). Aucun prêt d'entreprise encadré trouvé : `unverified`.

**Typologie et exemples :**

| Type | Exemple (source, date de page) | Paramètres |
|---|---|---|
| Prêt sans intérêt, commune | Toulouse, Pass Accession Toulousain (S31a, 01/01/2026) | 6 000 € dans l'ancien de plus de 5 ans, 10 000 € dans le neuf en QPV. Remboursement sur 10, 12 ou 15 ans. Primo-accédant, RFR sous les plafonds PTZ. Complète un prêt bancaire. |
| Prêt 0 % pris en charge par l'EPCI | Bordeaux Métropole (S31b, 21/04/2025, à revérifier) | 10 000 € (1 personne), 15 000 € (2 à 3), 20 000 € (4 et plus). 14 ans, intérêts payés par la Métropole. Bénéficiaire du PTZ, bien « labellisé », banque partenaire. |
| Prime forfaitaire EPCI | CC Saint-Marcellin Vercors Isère (S31c, 22/06/2026) | 100 €/m², plafond contradictoire (500 € ou 5 000 € selon la fiche). Plafonds Denormandie, valable jusqu'au 31/12/2026, occupation 6 ans. |
| Encadrement des prix (BRS local) | Rennes Métropole (S31d, 07/04/2026) | 2 800 à 4 200 € TTC/m², redevance 0,15 €/m²/mois. |
| Département, avance 0 % | Puy-de-Dôme, Fonds Colibri (S31e, 02/06/2021) | 1 000 à 5 000 €, probablement caduque. |

- Exemple supplémentaire ancien : Lens, 4 000 € dans le neuf (S31f, 29/06/2022).
- **Régions :** aucune aide régionale à l'accession dans la base ANIL (14 régions parcourues). Le niveau région reste `unverified`.
- **Confiance :** `official` pour Toulouse et Bordeaux, `secondary` pour les fiches ANIL. Plusieurs fiches ont plus de 12 mois.

## 3. BRS et PSLA

### `brs` (bail réel solidaire) : proposé `partial`
Le prix et la TVA sont modélisables. La redevance mensuelle hors prêt demande une évolution du moteur.
- **En vigueur :** CCH L.255-1 et suivants. Plafonds 2026 révisés chaque 1er janvier. Sans date de fin.
- **Principe :**
  - Le preneur achète les droits réels sur le bâti, pour 18 à 99 ans. L'OFS reste propriétaire du sol et perçoit une redevance foncière mensuelle.
  - Le bail est rechargé à chaque mutation, la revente est plafonnée, le logement est une résidence principale.
  - Plafonds de prix et de ressources identiques au PSLA (S20).
- **Plafonds de ressources 2026** (RFR N-2, mêmes valeurs pour PSLA et TVA QPV, S13) :

| Foyer | A et A bis | B1 | B2 et C |
|---|---|---|---|
| 1 personne | 38 844 | 38 844 | 33 771 |
| 2 personnes | 58 057 | 58 057 | 45 100 |
| 3 personnes | 76 105 | 69 786 | 54 235 |
| 4 personnes | 90 863 | 83 594 | 65 476 |
| 5 personnes | 108 107 | 98 956 | 77 023 |
| 6 personnes | 121 650 | 111 359 | 86 805 |
| Personne en plus | +13 557 | +12 408 | +9 683 |

- **Plafonds de prix** (€ HT par m² de surface utile, depuis le 08/03/2026, S13) : A bis 5 837 ; A 4 423 ; B1 3 542 ; B2 3 269 ; C 2 857. La surface utile compte la surface habitable plus la moitié des annexes, avec au plus 6 m² de garage (S18).
- **TVA :** 5,5 % sur la cession des droits réels (CGI 278 sexies III 4°, S15). Résidence principale occupée au moins 8 mois par an. Remise en cause possible dans les 5 ans suivant le fait générateur, ou dans les 15 ans si les conditions cessent d'être remplies (S15).
- **Redevance :** fixée par l'OFS, sans barème légal. Exemples : 1,5 €/m²/mois (soit 99 €/mois pour 66 m², S22) et 0,15 €/m²/mois (Rennes). Elle s'ajoute aux charges mensuelles et ne se finance pas.
- **Taxe foncière :** abattement de la base de 30 à 100 %, par pas de 10 points, sur délibération (CGI 1388 octies, S24).
- **Cumul :** PTZ, PAS, éco-PTZ (S21) et prêt accession AL (S2).
- **Effet sur le coût du projet :** le coût du projet est le prix des droits réels TTC (à 5,5 %), plus les frais, plus des charges mensuelles de redevance.
- **Sources :** S13, S15, S20, S21, S22, S24. **Confiance :** `official`, sauf les exemples de redevance (`secondary`).
- **Incertitudes :**
  - TVA ou régime fiscal de la redevance : non trouvé.
  - Frais de notaire spécifiques au BRS : hors périmètre.
  - Plafonds 2027 non publiés à la date de lecture.

### `psla_location_accession` : proposé `partial`
La phase locative n'est pas modélisée. Seule la levée d'option est traitable comme un achat.
- **Principe :**
  - Redevance = fraction locative plafonnée + fraction acquisitive.
  - Après la levée d'option, le ménage rembourse un prêt dont la charge ne dépasse pas la redevance (S23).
  - Plafonds de ressources identiques au tableau BRS, avec un revenu plancher = max(RFR N-2 ; coût total ÷ 9) (S18).
  - Prix plafonds identiques au BRS (S13).
- **Fraction locative maximale 2026** (€/m²/mois) : A bis 15,46 ; A 11,87 ; B1 10,24 ; B2 9,83 ; C 9,09 (S18 seule, `secondary`).
- **TVA :** 5,5 %. La vente est soumise à la TVA si la levée d'option intervient dans les 5 ans de l'achèvement (S16 § 130).
- **Taxe foncière :** exonération de 15 ans de droit, à compter de l'année suivant l'achèvement (CGI 1384 A-III, S24 ; l'acquéreur garde la durée restante, S23).
- **Garanties :** rachat dans les 15 ans suivant la levée d'option, relogement (S23).
- **Cumul :** PTZ et prêt accession AL.
- **Incertitudes :**
  - La baisse de prix de 1 % par an d'occupation ne figure que dans la fiche ANIL 2025.
  - La clause de reprise de la TVA (15 ans en général, 10 ans pour les personnes physiques) est lue dans S16 § 310-320, non recoupée.

## 4. TVA 5,5 % en QPV et dans la bande des 300 m

### `tva_reduite_qpv` : proposé `implemented`
Prix TTC = prix HT × 1,055 au lieu de × 1,20.
- **En vigueur :** taux de 5,5 % (CGI 278 sexies I-7° et III-2°). Alignement des plafonds de ressources sur PSLA et BRS depuis le 21/02/2026 (LF 2026, loi n° 2026-103 art. 95). Prix plafonds depuis le 08/03/2026. BOFiP mis à jour le 21/10/2026.
- **Conditions :**
  - Logement neuf, résidence principale occupée au moins 8 mois par an, acquéreur sous plafonds (S14).
  - **Situation :** dans un QPV avec contrat de ville, ou entièrement à 300 m ou moins de ses limites. Un ensemble immobilier est éligible s'il est en partie à 300 m ou moins et entièrement à 500 m ou moins, sous réserve d'une convention de renouvellement urbain. Appréciée à la date de dépôt du permis.
  - **Anciens QPV :** convention signée au plus tard le 31/12/2023 et permis déposé au plus tard le 31/12/2026. La fenêtre se ferme dans 20 jours.
  - **QPV actuels :** permis déposé du 01/01/2024 jusqu'au 31/12 de l'année d'échéance du contrat de ville.
  - Ressources appréciées à la date de l'avant-contrat (RFR N-2 des occupants, S17). Prix de vente sous les plafonds PSLA (tableaux § 3).
- **Taux :** 5,5 % en métropole, 2,10 % en Guadeloupe, Martinique et Réunion (S14 § 350). Terrains à bâtir à 10 % (S14 § 220, `secondary`).
- **Reprise du taux réduit :** 10 ans (livraisons depuis 2014, CGI 278 sexies III 2°). Le complément = écart de taux diminué d'un dixième par année de détention. Exceptions : décès, mobilité de plus de 70 km, chômage de plus d'un an, invalidité, divorce ou dissolution de PACS (S14 § 410-430).
- **Cumul et exclusions :** compatible PTZ et prêt AL. Exclus : résidence secondaire et locatif.
- **Versement :** intégré au prix, au moment de l'acte.
- **Sources :** S13, S14, S17, S19, S30, S34. **Confiance :** `official`, sauf les dates d'effet (ANIL, `secondary`).
- **Incertitudes :**
  - La loi est datée du 19/02/2026 et publiée au JO du 20/02/2026. L'ANIL retient le 21/02/2026 comme date d'effet. CMS évoque un décret possible : non confirmé.
  - Les références CGI sont recodifiées dans le CIBS au 01/01/2027 (ordonnance 2026-671, S30). Prévoir un renvoi.
  - Une carte QPV existe (SIGVILLE, S33), mais je n'ai pas vérifié qu'elle donne la bande des 300 m.

## 5. Exonérations de taxe foncière (TFPB)

Un ménage ne connaît pas la décision de sa commune : saisie utilisateur (taux et durée), jamais de valeur codée en dur. Chaque exonération est proposée en `partial`.

| id | Durée | Conditions et décision | Sources |
|---|---|---|---|
| `tfpb_neuf_2ans` (CGI 1383 I) | 2 ans après l'année d'achèvement | De droit, sauf délibération contraire. La commune peut limiter à 40, 50, 60, 70, 80 ou 90 %, l'EPCI peut supprimer sa part. Une délibération peut maintenir l'exonération pour les immeubles financés en prêts aidés ou conventionnés. Déclaration sous 90 jours. TEOM non exonérée. | S24, S26, S27 |
| `tfpb_neuf_performance` (1383-0 B bis) | 5 ans minimum | Délibération, 50 à 100 %. Critères de l'art. 1384 A I bis, appréciés à la date du permis. Cumul avec le 1383 I : 2 + 5 = 7 ans si non limité (S25 § 450). Note technique à joindre. Déclaration avant le 1er janvier. | S24, S25, S27 |
| `tfpb_renovation_energetique` (1383-0 B) | 3 ans, non renouvelable pendant 10 ans | Délibération, 50 à 100 %. Logement achevé depuis plus de 10 ans. Dépenses supérieures à 10 000 € TTC l'année précédente, ou à 15 000 € sur les 3 ans précédents. Déclaration avant le 1er janvier avec justificatifs. | S24, S25, S28 |
| `tfpb_psla` (1384 A-III) | 15 ans | De droit. | S24, S23 |
| `tfpb_brs` (1388 octies) | Durée du bail | Abattement de 30 à 100 % sur délibération. | S24, S27 |

- **Mise à jour :** BOFiP au 15/04/2026, DGCL de juin 2026, Service-Public vérifié le 25/09/2026. Les critères ont été actualisés par la LF 2024, art. 143. Les anciennes délibérations sont caduques depuis le 01/01/2024 pour le 1383-0 B bis et le 01/01/2025 pour le 1383-0 B. Une commune doit avoir redélibéré (échéances 29/02/2024 et 28/02/2025).
- **Confiance :** `official`.
- **Incertitudes :**
  - S28 dit « achevé avant le 01/01/1989 » alors que S25 dit « depuis plus de 10 ans » ; je suis S25, plus récent.
  - S29 cite encore le label BBC 2005, obsolète.
  - « Prêts aidés » : la définition (PTZ, PAS, prêt AL inclus ou non) n'est pas précisée.
  - Le transfert de la part départementale aux communes (2021) n'est pas évoqué dans S26.

## 6. Autres dispositifs absents du catalogue

| id | Statut proposé | Raison |
|---|---|---|
| `pas` et `pret_conventionne` (déjà en SPEC) | `unverified` | S32 indique des taux plafonds de 6,45 %, 6,65 %, 6,80 % et 6,90 % « à partir du 01/11/2026 », une durée de 5 à 30 ans (jusqu'à 35) et un revenu retenu = max(RFR N-2 ; coût ÷ 9). Aucun avis officiel trouvé. Garantie FGAS non confirmée. |
| `vente_hlm` (acquisition auprès d'un bailleur social) | `partial` | Seule la compatibilité avec le prêt AL est confirmée (S2). Prix et décote non lus. |
| `accession_sociale_securisee` | `partial` | Terme employé par S2, adossé au PSLA. Conditions non lues. |
| `tva_terrain_10pct` | `partial` | Terrains à bâtir à 10 % (S14 § 220, S16 § 175). |
| `pass_foncier` (acquisition différée du terrain, prêt à remboursement différé) | `out_of_scope` | Seuls les titres de sections de BOI-TVA-IMM-20-20 ont été lus. |
| `apl_accession` | `unverified` | Un résultat de recherche indique la fermeture aux nouveaux accédants depuis 2018. Non lu sur page officielle. |

## Ce que je n'ai pas pu confirmer

- Les textes consolidés de Légifrance (CGI 278 sexies, 1383, 1388 octies ; arrêtés du 26/03/2004 modifié et du 24/02/2026), faute d'accès. Je me suis appuyé sur BOFiP et la DGCL.
- Le moment exact du versement du prêt accession AL (S11 seul, non daté).
- Les plafonds de ressources et de prix de 2027. Ils sont révisés chaque 1er janvier et ne sont pas publiés au 2026-12-11. Les plafonds AL sont révisés en mars.
- Le régime TVA de la redevance BRS, la bande des 300 m dans les outils cartographiques, la définition des « prêts aidés » du 1383.
- Aucune aide régionale à l'accession. Des fiches de collectivités ont plus de 12 mois (Bordeaux, Puy-de-Dôme, Lens, Aisne).
- Aucun prêt d'employeur général hors Action Logement.
- Le détail d'application de l'art. 95 de la LF 2026 : date d'effet exacte et décret éventuel.

## Sources (lues le 2026-12-11)

| # | Titre | URL | Date de page |
|---|---|---|---|
| S1 | AL, prêt accession | https://actionlogement.fr/le-pret-accession | sans date (exemple au 20/11/2026) |
| S2 | AL, directive Accession PP_ACC_2_DIR | https://www.lemediasocial.fr/hulkStatic/EL/ELI/2025/12/f43bb36b3-415c-4e45-b8ba-79711167ccb6/sharp_/ANX/action-logement-accession.pdf | appl. 20/11/2025 |
| S3 | AL, directive Travaux PP_TRV_2_DIR | https://www.lemediasocial.fr/hulkStatic/EL/ELI/2025/12/f43bb36b3-415c-4e45-b8ba-79711167ccb6/sharp_/ANX/action-logement-travaux.pdf | appl. 20/11/2025 |
| S4 | AL, plafonds Accession et Travaux | https://www.actionlogement.fr/sites/default/files/2026-03/20260312_Plafonds_de_ressources_PLI_Mars26.pdf | dès 10/03/2026 |
| S5 | AL, taux | https://www.actionlogement.fr/guides/taux-action-logement | MAJ 20/11/2026 |
| S6 | AL, prêt travaux amélioration | https://actionlogement.fr/le-pret-travaux-amelioration | sans date |
| S7 | AL, FAQ prêt accession | https://www.actionlogement.fr/faq/pret-accession?page=2 | sans date |
| S8 | AL, Agri-accession | https://www.actionlogement.fr/sites/default/files/2026-06/20260630_Fiche_AGRI-ACCESSION_Juin26.pdf | juin 2026 |
| S8b | AL, plafonds PLS agricoles | https://www.actionlogement.fr/sites/default/files/2026-01/20260106_Plafonds_de_ressources_PLS_Janv26.pdf | 01/01/2026 |
| S9 | ANIL, prêt accession AL | https://www.anil.org/votre-besoin/acheter/financement/prets-reglementes/pret-accession-action-logement/ | sans date |
| S10 | ANIL, prêt travaux AL | https://www.anil.org/aj-pret-travaux-action-logement/ | 13/03/2026 |
| S11 | AL, prêt patronal | https://www.actionlogement.fr/guides/acheter-un-bien-immobilier/pret-patronal | sans date |
| S11b | AL, rénovation énergétique | https://www.actionlogement.fr/actualites/renovation-energetique-ameliorer-performance-logement | 09/10/2026 |
| S12 | BOFiP BAREME-000017 | https://bofip.impots.gouv.fr/bofip/10130-PGP.html/identifiant=BOI-BAREME-000017-20260310 | 10/03/2026 |
| S13 | BOFiP BAREME-000016 | https://bofip.impots.gouv.fr/bofip/9971-PGP.html/identifiant=BOI-BAREME-000016-20261021 | 21/10/2026 |
| S14 | BOFiP TVA QPV | https://bofip.impots.gouv.fr/bofip/2504-PGP.html | 21/10/2026 |
| S15 | BOFiP TVA BRS | https://bofip.impots.gouv.fr/bofip/10982-PGP.html | 21/10/2026 |
| S16 | BOFiP TVA PSLA | https://bofip.impots.gouv.fr/bofip/2506-PGP.html | 21/10/2026 |
| S17 | BOFiP RES-TVA-000003 | https://bofip.impots.gouv.fr/bofip/11427-PGP.html/identifiant=BOI-RES-TVA-000003-20261021 | 21/10/2026 |
| S18 | ANIL, PSLA et zones ANRU 2026 | https://www.anil.org/aj-accession-sociale-psla-zones-anru-plafonds-2026/ | 12/03/2026 |
| S19 | ANIL, loi de finances 2026 | https://www.anil.org/aj-loi-finances-2026/ | 20/02/2026 |
| S20 | Ministère du Logement, OFS et BRS | https://www.ecologie.gouv.fr/sites/default/files/documents/ofs_brs_2026.pdf | mai 2026 |
| S21 | ANIL, BRS | https://www.anil.org/votre-besoin/acheter/types-dachat/achat-dun-logement-en-bail-reel-solidaire-brs/ | sans date |
| S22 | AL, guide BRS | https://www.actionlogement.fr/guides/acheter-un-bien-immobilier/comprendre-bail-reel-solidaire | sans date |
| S23 | ANIL, PSLA | https://www.anil.org/votre-besoin/acheter/financement/prets-reglementes/pret-social-location-accession/ | sans date |
| S24 | DGCL, notice 1387 TF | https://www.collectivites-locales.gouv.fr/files/files/2.%20G%C3%A9rer%20les%20finances%20publiques%20locales/3.%20La%20fiscalit%C3%A9%20locale/Fiscalit%C3%A9%20directe%20locale/D%C3%A9mat%C3%A9rialisation/Notice%201387%20TF%202026.pdf | juin 2026 |
| S25 | BOFiP TFB 10-180-10 | https://bofip.impots.gouv.fr/bofip/2677-PGP.html | 15/04/2026 |
| S26 | BOFiP TFB 10-60 | https://bofip.impots.gouv.fr/bofip/1881-PGP.html | 20/12/2021 |
| S27 | Service-Public F59 | https://www.service-public.gouv.fr/particuliers/vosdroits/F59 | vérifié le 25/09/2026 |
| S28 | impots.gouv.fr, économies d'énergie | https://www.impots.gouv.fr/particulier/questions/ai-je-droit-pour-ma-taxe-fonciere-lexoneration-en-faveur-des-economies | 20/07/2026 |
| S29 | impots.gouv.fr, haut niveau de performance | https://www.impots.gouv.fr/particulier/questions/ai-je-droit-lexoneration-haut-niveau-de-performance-energetique-pour-ma-taxe | 20/07/2026 |
| S30 | BOFiP, recodification TVA dans le CIBS | https://bofip.impots.gouv.fr/bofip/15140-PGP.html/ACTU-2026-00126 | 07/10/2026 |
| S31a | Toulouse Métropole, Pass Accession | https://metropole.toulouse.fr/demarches/beneficier-du-pass-accession-toulousain | 01/01/2026 |
| S31b | Ville de Bordeaux, prêt 0 % | https://www.bordeaux.fr/financer-lachat-de-son-premier-logement | 21/04/2025 |
| S31c | ANIL, CC Saint-Marcellin Vercors Isère | https://www.anil.org/aides-locales-accession-propriete/details/isere-aide-a-laccession-a-la-propriete-2026-2085/ | 22/06/2026 |
| S31d | ANIL, Rennes Métropole BRS | https://www.anil.org/aides-locales-accession-propriete/details/ille-et-vilaine-laccession-sociale-en-bail-reel-solidaire-2132/ | 07/04/2026 |
| S31e | ANIL, Puy-de-Dôme Colibri | https://www.anil.org/aides-locales-accession-propriete/details/puy-de-dome-avance-remboursable-en-faveur-des-accedants-a-la-propriete-porteurs-dun-projet-de-construction-fonds-habitat-colibri-2006/ | 02/06/2021 |
| S31f | ANIL, Lens | https://www.anil.org/aides-locales-accession-propriete/details/pas-de-calais-aide-aux-primo-accedants-en-neuf-2170/ | 29/06/2022 |
| S32 | ANIL, PAS | https://www.anil.org/pret-accession-sociale | sans date |
| S33 | SIGVILLE (ANCT) | https://sig.ville.gouv.fr/ | sans date |
| S34 | LégiFiscal (`secondary`) | https://www.legifiscal.fr/actualites-fiscales/4701-tva-55-accession-sociale-propriete-commentaires-bofip.html | 27/10/2026 |
