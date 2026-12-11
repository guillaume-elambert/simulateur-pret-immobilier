# PTZ et prêts réglementés

> Rapport brut du sous-agent de recherche (« PTZ et prêts réglementés »), extrait tel quel de sa transcription le 2026-12-11. Non réécrit. Les chiffres sont des synthèses de pages lues par l'agent ; ils restent à contrôler à la source (voir `docs/rules-inventory.md`).

# Rapport de recherche réglementaire : PTZ, PAS/PC, PEL/CEL, prêts liés (lecture 2026-12-11)

**Accès et méthode.** Légifrance, economie.gouv.fr et financement-logement-social.logement.gouv.fr ont renvoyé HTTP 403, et deux URL anil.org ont renvoyé 404. Je n'ai donc jamais lu le CCH consolidé.
- Le texte de référence du PTZ est une copie du Journal officiel du 3 avril 2024 (décret 2024-304), hébergée par lesepl.fr. Je l'ai lue via PDFKit, après un échec de WebFetch sur ce PDF binaire.
- Les tableaux PTZ ont été recoupés avec Service-Public et l'ANIL, et ils sont identiques.
- Le résumeur de WebFetch peut déformer les pages. Les chiffres non recoupés sont signalés.
- J'ai écrit un script temporaire `pdftxt.js` dans le scratchpad (hors projet). Le harnais a aussi sauvegardé deux PDF dans `tool-results`. Aucun fichier du projet n'est touché.

## 1. PTZ (`ptz`)

**Statut proposé : `implemented`.** Les paramètres sont officiels et recoupés. Les champs `unverified` sont listés en section 5.

**En vigueur.** Les offres de prêt émises du 2025-04-01 au 2027-12-31 relèvent de la version 2025. Les offres du 2024-04-01 au 2025-03-31 relèvent de la version 2024, à conserver comme entrée distincte. En 2024, le neuf était limité au collectif en zones A, A bis et B1, avec des exceptions : PSLA, BRS, accession sociale en ANRU ou QPV, et local transformé en logement.

**La loi de finances 2026 (loi 2026-103 du 19/02/2026) n'a pas modifié le PTZ.** Trois sources concordent, aucune n'est le texte de loi :
- L'analyse ANIL de la LF 2026 (« À jour au 20 février 2026 ») ne liste aucune mesure PTZ.
- Le Sénat a publié une réponse ministérielle le 11/02/2026. Elle écarte l'extension aux acquéreurs successifs en BRS et dit rester « aux dispositifs tels qu'ils existent ».
- Service-Public F10871 (vérifié le 15/09/2026) ne mentionne aucune nouveauté 2026.

**Conditions clés.**
- **Usage :** résidence principale, occupée 8 mois par an au moins. Elle doit le devenir au plus tard 1 an après l'achat ou la fin des travaux, ou à la retraite (6 ans au plus).
- **Occupation :** 6 ans minimum à compter du premier déblocage, sinon remboursement anticipé. Une vente ou donation entraîne le remboursement intégral, sauf transfert vers un nouvel achat éligible. Pas de location saisonnière ni meublée.
- **Primo-accédant :** ne pas avoir été propriétaire de sa résidence principale (ni titulaire de droits BRS) dans les 2 ans précédant l'offre. Exceptions :
  - usufruit ou nue-propriété ;
  - invalidité (CMI invalidité, carte d'invalidité 2e ou 3e catégorie, AAH, AEEH) ;
  - sinistre ayant rendu le logement inhabitable.
- **Neuf :** toutes zones, collectif ou individuel, depuis le 2025-04-01. Le logement est achevé depuis moins de 5 ans pour une première occupation, ou en construction (VEFA, CCMI).
- **Ancien :**
  - Il doit être en zone B2 ou C, sauf achat d'un logement du parc social.
  - Les travaux représentent au moins 25 % du coût total. Les travaux de chauffage fossile et ceux financés par éco-PTZ ou PAM sont exclus.
  - DPE : si un DPE antérieur au 30/06/2021 est encore valide, il doit indiquer moins de 331 kWh/m²/an. Sinon, le DPE après travaux doit atteindre la classe D.
  - Les travaux démarrent après l'offre (sauf VIR et PSLA) et s'achèvent dans les 3 ans.
- **Revenu retenu :** le plus élevé entre la somme des RFR N-2 de tous les occupants et le coût TTC de l'opération divisé par 9. Pour une offre en 2026, N-2 est 2024.
- **Calcul :** PTZ = min(coût, plafond de coût) × quotité.
  - Le coût inclut :
    - charge foncière ;
    - honoraires de géomètre ;
    - viabilisation ;
    - négociation à la charge de l'acquéreur ;
    - assurances décennale et dommages-ouvrage ;
    - taxe d'aménagement ;
    - travaux.
  - Il exclut frais de notaire et droits d'enregistrement sur le terrain et l'ancien.

**Plafonds de ressources** (JO 2024-04-01, identiques à Service-Public). Les zones A et A bis ont le même plafond.

| Pers. | A / A bis | B1 | B2 | C |
|---|---|---|---|---|
| 1 | 49 000 | 34 500 | 31 500 | 28 500 |
| 2 | 73 500 | 51 750 | 47 250 | 42 750 |
| 3 | 88 200 | 62 100 | 56 700 | 51 300 |
| 4 | 102 900 | 72 450 | 66 150 | 59 850 |
| 5 | 117 600 | 82 800 | 75 600 | 68 400 |
| 6 | 132 300 | 93 150 | 85 050 | 76 950 |
| 7 | 147 000 | 103 500 | 94 500 | 85 500 |
| 8+ | 161 700 | 113 850 | 103 950 | 94 050 |

**Plafonds de coût d'opération** (neuf et ancien).

| Pers. | A / A bis | B1 | B2 | C |
|---|---|---|---|---|
| 1 | 150 000 | 135 000 | 110 000 | 100 000 |
| 2 | 225 000 | 202 500 | 165 000 | 150 000 |
| 3 | 270 000 | 243 000 | 198 000 | 180 000 |
| 4 | 315 000 | 283 500 | 231 000 | 210 000 |
| 5+ | 360 000 | 324 000 | 264 000 | 240 000 |

**Tranches** (revenu divisé par le coefficient familial, bornes incluses « ≤ »).

| Tranche | A / A bis | B1 | B2 | C |
|---|---|---|---|---|
| 1 | ≤ 25 000 | ≤ 21 500 | ≤ 18 000 | ≤ 15 000 |
| 2 | ≤ 31 000 | ≤ 26 000 | ≤ 22 500 | ≤ 19 500 |
| 3 | ≤ 37 000 | ≤ 30 000 | ≤ 27 000 | ≤ 24 000 |
| 4 | ≤ 49 000 | ≤ 34 500 | ≤ 31 500 | ≤ 28 500 |

**Quotités** (tranches 1 à 4).

| Cas | T1 | T2 | T3 | T4 |
|---|---|---|---|---|
| Neuf collectif, ancien avec travaux, et exceptions neuf (location-accession, BRS, accession sociale à TVA réduite, local transformé) | 50 % | 40 % | 40 % | 20 % |
| Neuf maison individuelle (offres ≥ 2025-04-01) | 30 % | 20 % | 20 % | 10 % |
| Parc social vendu à ses occupants | 20 % | 20 % | 20 % | 20 % |

**Remboursement** (JO 2024, art. 8). Les mensualités sont constantes.

| Tranche | Capital différé | Différé | Remboursement | Total |
|---|---|---|---|---|
| 1 | 100 % | 10 ans | 15 ans | 25 ans |
| 2 | 100 % | 8 ans | 12 ans | 20 ans |
| 3 | 100 % | 2 ans | 13 ans | 15 ans |
| 4 | 0 % | aucun | 10 ans | 10 ans |

L'emprunteur peut raccourcir la durée de 2 ans maximum, et la durée ne peut pas dépasser celle des autres prêts (ANIL).

**Coefficient familial (ANIL).** 1 / 1,5 / 1,8 / 2,1 / 2,4 / 2,7 / 3,0 / 3,3 pour 1 à 8+ personnes. Service-Public donne 2,4 pour « à partir de 5 » (divergence, voir section 5).

**Plafonnement par les autres prêts.** Le PTZ ne dépasse pas les autres prêts d'au moins 2 ans. Avec une quotité de 50 %, il peut les dépasser d'un quart au plus.

**Cumul et exclusions.**
- Un seul PTZ par opération, obligatoirement complété par un autre prêt : PAS, PC, prêt bancaire, PEL ou prêt complémentaire.
- Cumulable avec les aides Anah depuis le 21/03/2025, et avec MaPrimeRénov' (ancien) depuis le 01/04/2025.
- Les travaux financés par éco-PTZ ou PAM à 0 % sont exclus du coût.

**Versement (`paidAt`).** Non sourcé. Seule trace : la période de 6 ans court « à compter du premier déblocage ». À marquer `closing` avec la mention `unverified` (déblocage par étapes possible en construction).

**Sources** (toutes lues le 2026-12-11).

| Source | Date de la page |
|---|---|
| Service-Public F10871 (PTZ) | Vérifié 15/09/2026 |
| Service-Public F34966/1 (PTZ ancien) | Vérifié 15/09/2026 |
| ANIL `aj-offres-pret-ptz-2025` | À jour 01/04/2025 |
| Copie JO du décret 2024-304 (lesepl.fr, tierce) | JO du 03/04/2024 |
| ANIL `aj-loi-finances-2025` | À jour 10/03/2025 |
| ANIL `aj-loi-finances-2026` | À jour 20/02/2026 |
| Sénat, question 0797S | Réponse du 11/02/2026 |
| ecologie.gouv.fr (communiqué décret 2025-299) | 31/03/2025, mise à jour 02/12/2026 |
| ecologie.gouv.fr/pret-taux-zero | 15/05/2025, mise à jour 19/06/2025 |
| Service-Public A17337 | 07/03/2025, mise à jour 01/04/2025 |

- URL : service-public.gouv.fr/particuliers/vosdroits/F10871 et /F34966/1, et .../actualites/A17337?lang=en
- URL : anil.org/aj-offres-pret-ptz-2025/, /aj-loi-finances-2025/, /aj-loi-finances-2026/
- URL : lesepl.fr/wp-content/uploads/2024/04/PTZ-Decret-2024-304-du-2-avril-2024.pdf
- URL : senat.fr/questions/base/2025/qSEQ25110797S.html
- URL : ecologie.gouv.fr/presse/decret-pret-taux-zero-ptz-publie-avancee-primo-accedants et ecologie.gouv.fr/pret-taux-zero

**Confiance :** official pour les tableaux et la logique de calcul. Le décret 2025-299 lui-même n'a pas été lu. Ses quotités individuelles viennent d'ANIL et Service-Public.

**Zonage ABC.** L'arrêté du 5 septembre 2025 (JO du 6/09/2025, environ 450 communes reclassées) s'applique aux offres émises depuis le 30/09/2025, selon la page Service-Public du simulateur PAS. Cette date n'est pas confirmée spécifiquement pour le PTZ. Autres sources lues : ecologie.gouv.fr (communiqué arrêté) et le simulateur `zonagePretAccessionSociale`.

## 2. PAS (`pas`) et PC (`pc`)

**Statuts proposés.**
- **PAS : `partial`.** Les plafonds de ressources viennent d'une seule source.
- **PC : `partial`.** Il n'a pas de condition de ressources, et seul son plafond de taux est chiffrable.

**Conditions communes.**
- Prêt pour résidence principale, qui doit le devenir dans l'année suivant l'achat ou la fin des travaux (6 ans au plus si retraite).
- Durée de 5 à 30 ans, jusqu'à 35 ans par contrat.
- Le prêt ne finance pas les frais de notaire, d'hypothèque ni d'instruction.
- Objets finançables :
  - neuf, y compris terrain avec construction ;
  - ancien avec travaux éventuels ;
  - travaux d'amélioration (au moins 4 000 €, logement de 10 ans au moins) ;
  - travaux d'économie d'énergie (au moins 4 000 €, logement existant au 01/07/1981) ;
  - local transformé en logement.
- Cumul possible avec apport, PTZ, PEL, prêt CEL à taux fixe, prêt Action Logement (cité par l'ANIL pour le PAS), prêt complémentaire, prêt relais. Jamais avec un prêt immobilier « classique ».

**PAS seulement.**
- Ressources : plus élevé entre la somme des RFR N-2 et coût/9.
- Montant jusqu'à 100 % du coût du projet.
- Frais de dossier plafonnés à 500 € (ANIL), sans supplément pour le prêt modulable. Service-Public confirme un plafond mais sans montant.
- Plafonds de ressources (ANIL, tableau identique au PTZ ci-dessus, zone « A » sans colonne A bis séparée).
- Service-Public F22158 ne contient pas ce tableau et renvoie à un simulateur non lisible.

**Taux maximums** (Service-Public F22158 et F10793, tableau commun PC et PAS, recoupé par l'ANIL pour novembre 2026).

| Offre émise | Variable | Fixe ≤ 12 ans | Fixe > 12 à 15 ans | Fixe > 15 à 20 ans | Fixe > 20 ans |
|---|---|---|---|---|---|
| À partir de nov. 2026 | 6,45 % | 6,45 % | 6,65 % | 6,80 % | 6,90 % |
| Sept. à oct. 2026 | 6,10 % | 6,10 % | 6,30 % | 6,45 % | 6,55 % |
| Juin à août 2026 | 5,95 % | 5,95 % | 6,15 % | 6,30 % | 6,40 % |
| Déc. 2025 à mai 2026 | 5,80 % | 5,80 % | 6,00 % | 6,15 % | 6,25 % |

Ces taux évoluent avec le taux de référence de la SGFGAS. Les dates exactes de changement (jour du mois) ne sont pas données : il faut seulement le mois.

**Sources lues.**
- Service-Public F22158 et F10793 : vérifiés 02/10/2026.
- ANIL « prêt accession sociale » : non daté.
- Simulateur Service-Public : vérifié 30/09/2025.
- URL : service-public.gouv.fr/particuliers/vosdroits/F22158, /F10793, et /simulateur/calcul/zonagePretAccessionSociale
- URL : anil.org/votre-besoin/acheter/financement/prets-reglementes/pret-accession-sociale/

**Confiance :** official pour les taux, secondary pour les plafonds PAS.

## 3. Épargne-logement (`pel_loan`, `cel_loan`)

**Statuts proposés.** `pel_loan` : `implemented`. `cel_loan` : `partial`.

**PEL (plans ouverts depuis 2018).**
- **Conditions :**
  - plan arrivé à son terme contractuel de 4 ans, prolongeable ;
  - prêt utilisable 1 an après la clôture, et jamais plus de 5 ans après l'échéance ;
  - financement exclusif de la résidence principale (achat, construction, travaux), sauf parts de SCPI ;
  - cession des droits possible à un proche si les deux plans sont à terme.
- **Droits à prêt :** égaux aux intérêts acquis.
- **Intérêts totaux à rembourser :** droits × 2,5 (× 1,5 pour des parts de SCPI). La banque calcule le capital dont les intérêts, sur la durée choisie, égalent ce total.
- **Montant :** maximum 92 000 €. Le minimum de 5 000 € ne s'applique qu'aux plans ouverts de mars 2011 à décembre 2017.
- **Durée :** de 2 à 15 ans.
- **Prime d'État :** aucune pour les plans ouverts depuis 2018.

| Ouverture du plan | Taux du prêt | Taux d'épargne |
|---|---|---|
| Depuis 01/01/2026 | 3,20 % | 2,00 % |
| 2025 | 2,95 % | 1,75 % |
| 2024 | 3,45 % | 2,25 % |
| 2023 | 3,20 % | 2,00 % |
| 08/2016 à 2022 | 2,20 % | 1,00 % |

- **Rémunération :** versement initial 225 €, versement annuel 540 € au moins, plafond 61 200 €, durée de 4 à 10 ans.
- **Clôture avant 4 ans :** perte des droits à prêt (3 à 4 ans : droits diminués).

**CEL.**
- Plafond de dépôt 15 300 €. Rémunération de 1,25 % brut du 01/08/2026 au 31/01/2027 (1 % avant, depuis le 01/02/2026).
- Prêt CEL ouvert depuis 18 mois au moins, avec des intérêts minimaux de 75 €, 37 € ou 22,5 € selon l'objet. Maximum 23 000 €.
- Cumul PEL + CEL plafonné à 92 000 € dans la même banque, durée de 2 à 15 ans.
- Taux du prêt = taux de rémunération + 1,5 point, soit 2,75 % pour un CEL ouvert depuis le 01/02/2025. Le tableau par période n'est pas sur la page.
- Le coefficient de calcul des droits à prêt CEL est `unverified` : il n'est ni sur Service-Public ni sur l'ANIL.

**Sources lues.**

| Source | Date de la page |
|---|---|
| Service-Public F16142 (prêt PEL) | Vérifié 01/01/2026 |
| Service-Public F16140 (PEL) | Vérifié 09/10/2026 |
| Service-Public F16136 (CEL) | Vérifié 01/08/2026 |
| Service-Public A16217 | 23/12/2025 |
| Banque de France, épargne-logement | Mise à jour 15/09/2026 |

- URL : service-public.gouv.fr/particuliers/vosdroits/F16142, /F16140, /F16136, et /actualites/A16217?lang=en
- URL : banque-france.fr/fr/a-votre-service/particuliers/connaitre-pratiques-bancaires-assurance/epargne/epargne-logement

La table des taux de prêt de la Banque de France est périmée (« depuis août 2016 : 2,20 % », ligne dupliquée). Il faut lui préférer Service-Public. Le taux de prêt vaut le taux d'épargne + 1,2 pt pour les 5 millésimes, ce qui rend la table cohérente (déduction personnelle, non sourcée).

**Confiance :** official pour le PEL, official/partial pour le CEL.

## 4. Autres prêts encadrés rencontrés

| Id | Statut | Remarque |
|---|---|---|
| `pam_zero` (PAM à taux zéro) et PAR+ | `out_of_scope` | Rénovation énergétique. Plafonds de ressources 2026 (ANIL « À jour 01/01/2026 » et Service-Public A17657, 16/12/2025) : 29 253 € (1 pers. IdF) / 22 259 € (autres). Offres du 01/09/2024 au 31/12/2027. |
| PAR classique | `out_of_scope` | Sans condition de ressources depuis le 21/06/2024, garantie publique 75 %. Page ecologie.gouv.fr mise à jour le 19/09/2024. |
| PSLA, BRS, accession sociale à TVA réduite (QPV/ANRU) | `out_of_scope` ici | Plafonds ANIL 2026 : 38 844 € (1 pers., A/A bis/B1), 33 771 € (B2/C). Seul le PTZ associé est dans le périmètre. |
| Prêt Action Logement | `out_of_scope` | Cité comme complément du PAS. |
| Éco-PTZ | `out_of_scope` | Autre agent. |
| `ptz_parentalite` (PLF 2027, art. 7) | `unverified`, ne pas implémenter | Voir ci-dessous. |

**PTZ parentalité.** Projet gouvernemental de PTZ pour un enfant à naître ou de moins de 3 ans, même pour un ménage ayant déjà eu un PTZ. Le texte est en cours : l'AN a rejeté le PLF 2027 le 04/11/2026, le Sénat l'a adopté le 09/12/2026, et la CMP a échoué le même jour. La nouvelle lecture à l'AN est en cours (page Sénat mise à jour le 11/12/2026). Ni conditions ni date d'application ne sont lisibles. Pas dans le droit en vigueur.

Sources lues : senat.fr/dossier-legislatif/pjlf2027.html, senat.fr/travaux-parlementaires/textes-legislatifs/la-loi-en-clair/projet-de-loi-de-finances-pour-2027.html et senat.fr/rap/l26-156-35-2/l26-156-35-218.html.

## 5. Non confirmé, divergences et pièges de test

**Non confirmé (`unverified`).**
1. **Coefficient familial pour 6, 7 et 8+ personnes.**
   - Divergence entre deux sources officielles : l'ANIL donne 2,7 / 3,0 / 3,3, Service-Public donne 2,4 pour « à partir de 5 ».
   - Argument pour l'ANIL (déduction personnelle) : la table des plafonds du JO vaut exactement 49 000 × le coefficient ANIL. Un foyer de 6 personnes à 130 000 € serait sinon sous le plafond mais au-dessus de la tranche 4.
   - Le CCH L31-10-12 n'a pas pu être lu.
2. **Plafond de PTZ par les autres prêts :**
   - ANIL : majoration d'un quart si la quotité est de 50 %.
   - Service-Public : majoration d'un quart pour la tranche 1.
   - Cas limite : maison neuve en tranche 1 (quotité 30 %).
3. **Revenu plancher coût/9 :** on ne sait pas si le « coût » est le coût réel ou le coût plafonné.
4. **Plafond de ressources :** la comparaison est probablement « ≤ ». Le JO n'écrit « ≤ » que pour les tranches.
5. **Versement du PTZ**, outre-mer (PTZ possible en Guadeloupe, Guyane, Martinique et à La Réunion, Mayotte non mentionnée, règles de zone et de plafonds non lues), et date d'effet du zonage 2025 pour le PTZ.
6. **Décret 2025-299 :** non lu. Un communiqué ministériel (ecologie.gouv.fr) le date du 31/03/2025. Les autres sources divergent sur la date de publication au JO.
7. **Prochains millésimes :**
   - Les taux PEL 2027, PAS/PC après novembre 2026 et CEL après le 31/01/2027 ne sont pas encore publiés.
   - La mise à jour de la page ecologie.gouv.fr du 02/12/2026 est sans précision.
   - Un site secondaire (Pretto) affiche « mis à jour le 9 décembre 2026 » et appuie l'absence de changement des barèmes PTZ en 2026.
8. **Coefficient de droits à prêt du CEL** et tableau de taux CEL par période.

**Cas limites à tester.**
- **Seuils :**
  - Zone A, 1 personne, revenu 25 000 € → T1 (50 %). À 25 001 € → T2 (40 %).
  - Zone B1, 1 personne : 34 500 € éligible, 34 501 € non.
  - 2 personnes, 37 500 € → 25 000 € après coefficient 1,5 → T1.
  - Zone C, 1 personne : 28 500 € éligible, 28 501 € non.
- **Taille du foyer :** 1 personne, 5 personnes (plafond de coût « 5+ »), 6, 7 et 8+ (coefficient divergent).
- **Plancher coût/9 :** RFR 20 000 € et coût 300 000 € (revenu retenu 33 333 €). Coût 450 000 € en zone A, 1 personne → 50 000 € supérieur au plafond de 49 000 €.
- **Plafond de coût :** maison neuve en B2, 1 personne, coût 120 000 € → min(120 000 ; 110 000) × 30 % = 33 000 €. C'est l'exemple du communiqué ministériel (31/03/2025, Albi). Deux autres exemples du même communiqué :
  - Granville, B1 : appartement neuf à 150 000 € → 60 000 € (40 %).
  - Narbonne, B2 : T3 neuf à 190 000 € → 76 000 € (40 %).
  - Les revenus de ces deux exemples sont approximatifs : s'en servir comme sanity-check, pas comme cas d'or stricts.
- **Ancien :** travaux à 25,0 % exactement et à 24,9 % ; zone B1 non éligible ; DPE classe D ou valeur de 331 kWh/m² ; chauffage fossile exclu du coût.
- **Dates :** offre au 2025-03-31 contre 2025-04-01 (changement de version) ; offre au 2027-12-31 contre 2028-01-01 (fin du dispositif).
- **Primo-accédant :** propriétaire il y a exactement 2 ans, et chaque exception (invalidité, sinistre, usufruit).
- **Usage :** résidence secondaire non éligible, y compris pour le PAS.
- **PAS/PC :** plafond de taux aux bornes de durée (12, 15, 20 ans) et à la date d'offre (octobre contre novembre 2026) ; PAS + prêt classique interdit ; frais de dossier à 500 €.
- **PEL :** plan ouvert le 2025-12-31 (2,95 %) ou le 2026-01-01 (3,20 %) ; plan de 3 ans 11 mois sans droits ; SCPI avec coefficient 1,5 ; PEL + CEL plafonnés à 92 000 €.

Pas de modification faite dans le projet. Les URL citées sont toutes des pages ouvertes avec succès (le PDF lesepl.fr par extraction locale).
