# Aides à la rénovation

> Rapport brut du sous-agent de recherche (« Aides à la rénovation et éco-PTZ »), extrait tel quel de sa transcription le 2026-12-11. Non réécrit. Les chiffres sont des synthèses de pages lues par l'agent ; ils restent à contrôler à la source (voir `docs/rules-inventory.md`).

# Rapport de recherche réglementaire : aides à la rénovation (état au 2026-12-11)

Je n'ai créé ni modifié aucun fichier. Toutes les pages ont été lues le 2026-12-11. WebFetch renvoie un résumé produit par un petit modèle, pas le texte verbatim. J'ai donc recoupé les chiffres clés sur au moins deux pages, sauf mention contraire. Dans le rapport, O = official, S = secondary, U = unverified.

## Points clés
- **MaPrimeRénov' (MPR).** Le guichet a été fermé du 2026-01-01 au 2026-02-22, faute de budget, et a rouvert le 2026-02-23 [S4].
- **Parcours par geste.**
  - Le décret n° 2026-822 et son arrêté du 2026-08-25, en vigueur le 2026-09-01, ont supprimé presque tous les forfaits [S7].
  - Le 2026-12-09, le conseil d'administration de l'Anah a voté un budget 2027 d'« un peu plus de 3 Md€ ». Il y transfère le financement du geste vers les CEE [S6].
  - L'AFP et Batiweb rapportent aussi qu'aucun nouveau dossier par geste ne sera déposé en 2027. Seuls 133,5 M€ iront au reliquat des dossiers 2026 [S9].
  - Aucun texte officiel ne le confirme. Le communiqué de l'Anah ne le dit pas.
- **DPE.** Le coefficient de conversion de l'électricité passe de 1,9 à 1,7 le 2027-01-01 [S19]. Cela peut sortir un logement des classes E, F, G et donc le rendre inéligible à la rénovation d'ampleur.

## 1. `maprimerenov_ampleur` (parcours accompagné / rénovation d'ampleur)
- **Statut : partial.** Les taux, les plafonds et le barème sont officiels. Le pourcentage d'avance et les règles 2027 ne sont pas confirmés.
- **En vigueur :** du 2026-02-23 à aujourd'hui, validTo null. Depuis le 2026-09-01, les maisons individuelles ne peuvent plus garder ni installer un chauffage ou une eau chaude fossile. Les PAC hybrides à appoint fossile ne sont plus financées. Seul un raccordement à un réseau de chaleur reste admis.
- **Conditions [S1, S2] :**
  - résidence principale occupée au moins 8 mois par an, en métropole ;
  - logement de plus de 15 ans, classé E, F ou G avant travaux ;
  - gain d'au moins 2 classes DPE et au moins 2 postes d'isolation parmi murs, planchers bas, toiture et fenêtres, chacun couvrant au moins 25 % de la surface ;
  - étape 2 facultative : classe C minimum si le logement était F ou G, B s'il était E ; deux étapes possibles en 5 ans au maximum ;
  - audit avant et après travaux, entreprises RGE ;
  - rendez-vous France Rénov' obligatoire avant le dépôt, puis Mon Accompagnateur Rénov' (MAR) obligatoire ;
  - propriétaire occupant : 3 ans d'occupation ;
  - bailleur : location en résidence principale pendant 6 ans, 3 logements au maximum, 1/6 de l'aide à rembourser par année non louée.
- **Revenu :** RFR de l'année N-1, soit 2025 pour les demandes de 2026.
- **Montants :**
  - taux sur la dépense HT : Bleu 80 %, Jaune 60 %, Violet 45 %, Rose 10 % ;
  - plafond de dépense : 30 000 € HT pour un gain de 2 classes, 40 000 € HT pour 3 classes ou plus ;
  - total des aides plafonné en % du TTC : 100 %, 90 %, 80 %, 50 % ;
  - prise en charge du MAR : 100 %, 80 %, 40 %, 20 %, dans la limite de 2 000 € (4 000 € pour un très modeste en logement indigne ou en précarité énergétique) ;
  - aucun bonus mentionné [S1].
- **Barème RFR (S1, 1 personne recoupé sur S3).** Au-dessus du Violet, le ménage est en Rose.

| Pers. | Bleu hors IdF | Jaune hors IdF | Violet hors IdF | Bleu IdF | Jaune IdF | Violet IdF |
|---|---|---|---|---|---|---|
| 1 | 17 363 | 22 259 | 31 185 | 24 031 | 29 253 | 40 851 |
| 2 | 25 393 | 32 553 | 45 842 | 35 270 | 42 933 | 60 051 |
| 3 | 30 540 | 39 148 | 55 196 | 42 357 | 51 564 | 71 846 |
| 4 | 35 676 | 45 735 | 64 550 | 49 455 | 60 208 | 84 562 |
| 5 | 40 835 | 52 348 | 73 907 | 56 580 | 68 877 | 96 817 |
| par pers. en plus | +5 151 | +6 598 | +9 357 | +7 116 | +8 663 | +12 257 |

- **Cumul :**
  - compatible avec l'éco-PTZ, le prêt avance rénovation, les autres aides Anah, les aides locales et la TVA à 5,5 % [S1] ;
  - le CEE n'est pas demandé par le ménage : l'Anah le valorise elle-même [S1] ;
  - pas de cumul avec MaPrimeAdapt' pour les mêmes travaux (ANIL).
- **Versement : after_works.** Virement unique après la demande de solde.
  - L'avance existe mais son pourcentage n'est pas donné pour l'ampleur : U. ANIL cite 50 % pour le geste, très modestes seulement.
  - Délai de travaux : 3 ans, ou 1 an si avance.
- **Acheteur [S1] :**
  - le dépôt est possible dès la promesse synallagmatique (compromis) ;
  - le justificatif de propriété est exigé pour toucher la prime ;
  - le devis ne se signe qu'après notification, et les travaux ne commencent qu'après l'accusé de réception de l'Anah ;
  - l'occupation en résidence principale doit commencer dans l'an suivant la demande de solde.
  - Le financement des travaux doit donc être avancé, avec un décalage de plusieurs mois.
- **Confiance : official.** Les sources sont S1, S2, S3, S4 et S7.
- **Incertitudes :**
  - le délai d'instruction (environ 6 mois, S) ;
  - les conditions 2027 (le budget est voté, pas les règles) ;
  - ANIL distingue « accompagné » (modestes) et « globale » (intermédiaires et supérieurs), alors que S1 présente un seul tableau.

## 2. `maprimerenov_geste`
- **Statut : partial.** Les forfaits 2026 sont officiels. La fermeture de décembre 2026 n'est confirmée que par la presse. La valeur par défaut recommandée est validTo = 2026-12-08, en `secondary`.
- **En vigueur :** du 2026-02-23 au 2026-12-08 (secondaire). Les murs et la biomasse sont exclus depuis le 2026-01-01.
- **Conditions :**
  - ménages Bleu, Jaune et Violet seulement ; Rose uniquement en outre-mer ;
  - logement de plus de 15 ans, ou 2 ans pour les PAC et le réseau de chaleur ;
  - la dépose de cuve fioul doit accompagner une PAC ou un raccordement ;
  - dépôt avant devis, accord de principe de l'Anah avant travaux ;
  - acquisition en cours : possible dès le compromis ;
  - plafond de 20 000 € de primes sur 5 ans ;
  - prime inférieure à 80 € non versée.
- **Forfaits (métropole) [S1, S7] :**

| Geste | Plafond de dépense | Bleu | Jaune | Violet |
|---|---|---|---|---|
| PAC géothermique / solarothermique | 18 000 € | 11 000 | 9 000 | 6 000 |
| PAC air/eau | 12 000 € | 5 000 | 4 000 | 3 000 |
| Raccordement réseau de chaleur | 1 800 € | 1 200 | 800 | 400 |
| Dépose cuve fioul | 4 000 € | 1 200 | 800 | 400 |
| Audit énergétique | 800 € | 500 | 400 | 300 |

- **Plancher de reste à charge (ANIL, S) :** 10 %, 25 %, 40 %, 60 % selon la catégorie.
- **Cumul :** éco-PTZ, CEE, prêt avance rénovation, TVA à 5,5 %.
- **Versement :** after_works, avec avance possible jusqu'à 50 % (S1). Délai de travaux de 2 ans, ou 1 an si avance.
- **Le DPE devient obligatoire en 2028 :** l'arrêté du 2026-08-25 reporte l'obligation du 2027-01-01 au 2028-01-01. L'accès F/G est prolongé jusqu'au 2027-12-31 [S7].
- **Confiance :** official pour les forfaits (S1 et S7 concordent). La fermeture de décembre est S.
- **Incertitude :** la date exacte de fermeture du guichet.

## 3. CEE et coups de pouce
- **Ids proposés :** `cee_coup_de_pouce_chauffage` et `cee_coup_de_pouce_ampleur`.
- **Statut : unverified pour les montants.** Les conditions sont officielles.
  - Aucun montant en euros n'est publié. Les anciens minimums sont caducs pour les opérations engagées depuis le 2026-01-01.
  - Le PDF « Les offres Coup de pouce – Chauffage » (mis à jour le 2026-12-03) est une liste de signataires, sans montants.
  - Les montants dépendent donc de l'offre du signataire. Je n'invente aucun barème.
- **Conditions [S10, S11] :**
  - logement de plus de 2 ans, résidence principale pour le Coup de pouce, RGE ;
  - offre à accepter avant la signature du devis ;
  - dépose de l'ancien équipement fioul, charbon ou gaz sur la facture ;
  - une seule prime par opération.
- **Coefficients de volume CEE (O) :**
  - ×5 pour une PAC air/eau ou eau/eau et pour la biomasse ;
  - ×2 pour le solaire combiné ;
  - réseau de chaleur : ×2 (modestes) ou ×1,5 (autres) ;
  - poêle à bois remplaçant du charbon : ×5 ou ×4.
- **Plafond « modestes » = Jaune 2026.** 1 personne : 22 259 € hors IdF, 29 253 € en IdF (barème Jaune 2026, identique à celui de l'ampleur).
- **Depuis le 2026-09-01 :** la PAC doit figurer sur la liste des modèles agréés (arrêté du 2026-10-06) [S12].
- **Fin 2026 :** un arrêté publié le 2026-12-10 instaure de nouveaux forfaits en kWh cumac pour la PAC air/eau (Kohen, S, texte non ouvert). Les forfaits restent U.
- **Coup de pouce rénovation d'ampleur :** exclut les ménages éligibles à MPR parcours accompagné. Il exige 2 classes de gain, 2 gestes d'isolation, le traitement de la ventilation, pas de chaudière fioul conservée et pas de chaudière gaz installée [S10]. Non évalué dans le détail.
- **Cumul :** compatible avec MPR et éco-PTZ. Non cumulable avec les aides de l'ADEME ni avec une autre offre CEE pour la même opération.
- **Versement :** variable selon le signataire (prime ou déduction sur facture). U.
- **Fin du dispositif :** non précisée. Le Coup de pouce Isolation a pris fin en juin 2022.

## 4. `eco_ptz`
- **Statut : implemented** pour la structure et les plafonds.
- **En vigueur :** offres émises jusqu'au 2027-12-31, soit validTo = 2027-12-31 (BOFiP, O). Un éco-PTZ complémentaire est possible dans les 5 ans suivant l'offre initiale.
- **Conditions :**
  - résidence principale, logement achevé depuis plus de 2 ans, sans condition de ressources ;
  - propriétaire occupant ou bailleur (location dans les 6 mois) ;
  - entreprises RGE, sauf pour l'assainissement non collectif ;
  - rénovation globale : audit avec gain d'au moins 2 classes ; depuis le 2026-09-01, la maison individuelle doit inclure la décarbonation du chauffage ou de l'eau chaude ;
  - la demande peut se faire pendant le montage du financement d'un achat ;
  - travaux à terminer dans les 3 ans.
- **Plafonds :**
  - 7 000 € pour un vitrage seul ;
  - 15 000 € pour 1 action ;
  - 25 000 € pour 2 actions ;
  - 30 000 € pour 3 actions ou plus ;
  - 50 000 € pour une performance globale ;
  - 10 000 € pour l'assainissement non collectif ;
  - durée de 15 ans, 20 ans pour la globale ;
  - couplé à MPR : jusqu'à 50 000 €, limité au reste à charge, sur 20 ans (ANIL, S).
- **Cumul :** MPR, PTZ (le PTZ ignore le coût des travaux financés par l'éco-PTZ), aides de l'Anah, aides locales, CEE.
- **Versement :** sur devis (une fois) ou sur factures. Dans le simulateur : `closing` ou `after_works` selon la banque.
- **Confiance : official** (S14).
- **Incertitude :** l'ordre de grandeur de la mensualité dépend du taux zéro, aucun taux n'est à saisir.

## 5. `pret_avance_renovation` (PAR / PAR+)
- **Statut : partial.**
- **Conditions :**
  - PAR+ : prêt sans intérêts pendant 10 ans, remboursement à la vente ou au décès, hypothèque sur le logement ;
  - logement de plus de 2 ans, résidence principale ;
  - plafonds de travaux identiques à l'éco-PTZ ;
  - cumul avec l'éco-PTZ possible sur des travaux différents.
- **Plafonds de ressources 2026 :** 22 259 € hors IdF et 29 253 € en IdF pour 1 personne, soit le barème Jaune (ANIL, S, à jour au 2026-01-01). La page officielle (ecologie.gouv.fr, 2024) donne l'ancien barème 2024.
- **Confiance :** official pour la structure, secondary pour le barème 2026.

## 6. `tva_reduite_travaux`
- **Statut : implemented.**
- **En vigueur :** pas d'évolution 2026 ou 2027 annoncée (impots.gouv.fr, modifié le 2026-10-14).
- **Conditions :**
  - logement d'habitation achevé depuis plus de 2 ans ;
  - travaux posés et facturés par l'entreprise (un équipement acheté par le client reste à 20 %) ;
  - exclusion des travaux concourant à la production d'un immeuble neuf, y compris une extension de plus de 10 % de la surface de plancher.
- **Taux :** 5,5 % pour la rénovation énergétique (isolation, chauffage ou eau chaude à énergie renouvelable, VMC, régulation), 10 % pour les autres travaux d'amélioration et d'entretien, 20 % sinon.
- **Chaudières à combustible fossile :** 20 % depuis le 2025-03-01 (l'entretien reste à 10 %).
- **Justificatif :** mention du client sur le devis ou la facture. La loi de finances 2026 étend le 5,5 % aux PAC air/air, avec date d'effet non précisée (ANIL, S).
- **Versement :** à la facture.
- **Confiance : official.**

## 7. `maprimeadapt` et autres aides de l'Anah
- **Statut :** `maprimeadapt` est partial.
  - Public : ménages Bleu ou Jaune, de 70 ans ou plus, ou de 60 à 69 ans avec GIR, ou handicap (taux d'incapacité d'au moins 50 % ou PCH).
  - Taux : 70 % (très modestes) ou 50 % (modestes), sur un plafond de 22 000 € HT.
  - Avance : le pourcentage est incertain (30 % selon Bercy dans des extraits, non ouvert).
  - Un accompagnateur (AMO) est obligatoire. Les propriétaires bailleurs relèvent d'une aide distincte.
  - Occupation de 3 ans après les travaux (ANIL, S).
- **Ma Prime Logement Décent :** `out_of_scope`. Plafond de 70 000 € HT, taux de 80 % (très modestes) ou 60 % (modestes) [S18].
- **MPR Copropriété :** `out_of_scope` pour un achat individuel.
- **Aides locales** (régions, départements, communes, Action Logement, CAF, caisses de retraite) : `out_of_scope` comme règle calculée. Les saisir comme montant manuel, sans barème national. Les sites de l'ANIL et de France Rénov' permettent de les trouver (S18).
- **Confiance :** official pour les barèmes France Rénov', secondary pour ANIL.

## 8. `anc_agence_eau`
- **Statut : out_of_scope** en tant que règle nationale. À modéliser comme une aide locale saisie par l'utilisateur.
- **Principe :** les agences de l'eau n'aident pas directement les particuliers. L'aide passe par la collectivité ou le SPANC, en opération groupée ou en zone prioritaire.
- **Exemples réels :**
  - Rhin-Meuse, 12e programme (2025-2030), page du 2025-10-15 : forfait de 4 000 € en zone PAOT et de 2 000 € ailleurs, pour 20 équivalents-habitants. L'installation doit avoir été déclarée non conforme par un SPANC.
  - Seine-Normandie, via la CC d'Oulchy-le-Château (17 communes) : 80 % de l'étude, forfait de 7 200 € plafonné au coût réel. Conditions : maîtrise d'ouvrage privée, entreprise sous garantie décennale, convention signée avant travaux.
  - Artois-Picardie, page du 2024-11-20 : les particuliers des zones prioritaires sont aidés « via les collectivités ».
  - Loire-Bretagne : la FAQ indique que l'agence ne traite pas en direct les demandes de particuliers.
- **Aides cumulables :** éco-PTZ de 10 000 € maximum, aides de l'Anah sous conditions.
- **Confiance :** official pour Rhin-Meuse, mais valable pour ce bassin seulement. Les autres sont S ou U.

## 9. Règles DPE utiles
- **Conditions d'aide :**
  - DPE E, F ou G avant travaux pour l'ampleur ;
  - audit de gain d'au moins 2 classes ;
  - un DPE réalisé reste valable 10 ans (S19).
- **Calendrier de location :** classe G interdite depuis 2025, F en 2028, E en 2034 (France Rénov', O).
- **Coefficient de conversion de l'électricité :** 2,3 jusqu'au 2026-01-01, puis 1,9, puis 1,7 au 2027-01-01 (arrêté du 2026-08-19). Les DPE réalisés jusqu'au 2026-12-31 restent valables et peuvent être mis à jour gratuitement. Aucun logement ne voit sa classe baisser.

## Ce que je n'ai pas pu confirmer
- Le texte Légifrance du décret n° 2026-822 : je l'ai lu via AIDA (INERIS), pas sur Légifrance.
- La date de fermeture du guichet par geste, et le texte de la délibération de l'Anah du 2026-12-09.
- Le pourcentage d'avance pour l'ampleur et pour MaPrimeAdapt'.
- Les montants CEE en euros et le barème de l'arrêté du 2026-12-10.
- Les plafonds PAR+ 2026 (ANIL seulement).
- Les aides ANC de Adour-Garonne, Rhône-Méditerranée-Corse et Seine-Normandie (erreurs de certificat ou de connexion sur ces sites). Tricel indique que Loire-Bretagne et RMC ont supprimé l'aide.
- Le taux de TVA applicable à un assainissement non collectif.
- Les conditions MPR 2027 pour les logements F et G.

## Pièges pour les tests
- **Dates à tester :** 2026-01-01 (guichet fermé), 2026-02-23 (réouverture), 2026-09-01 (gaz exclu, forfaits supprimés), 2026-12-09, 2027-01-01, 2027-12-31.
- **Seuils :** RFR juste sous et juste au-dessus d'un plafond. Par exemple, 1 personne hors IdF à 22 259 € est Jaune et à 22 260 € est Violet. La catégorie Rose commence à 31 186 €. Tester aussi un foyer de 5 personnes et plus, et l'Île-de-France.
- **Assiette :** le taux s'applique au montant HT plafonné, alors que le plafond global est en % du TTC.
- **Acheteur :** le DPE doit être E, F ou G (donc sans classe A à D), le logement doit avoir plus de 15 ans, et le RDV France Rénov' doit précéder le dépôt.
- **Trésorerie :** le décalage entre travaux et versement doit apparaître dans le plan de financement.
- **Cumul PTZ + éco-PTZ :** le coût d'opération du PTZ exclut les travaux financés par l'éco-PTZ.
- **Géste vs ampleur :** une isolation ou une VMC seule n'est plus éligible au geste depuis 2026-09-01, uniquement en ampleur.
- **Pas de montant CEE en dur :** le laisser en `unverified`.

## Sources ouvertes (lues le 2026-12-11)
- **S1.** Service-Public, MPR : https://www.service-public.gouv.fr/particuliers/vosdroits/F35083 (vérifié le 2026-09-01).
- **S2.** France Rénov', ampleur : https://france-renov.gouv.fr/aides/maprimerenov-renovation-ampleur (sans date).
- **S3.** France Rénov', barème : https://france-renov.gouv.fr/bareme (sans date ; seuls les seuils pour 1 personne ont été extraits).
- **S4.** Ministère, réouverture : https://www.ecologie.gouv.fr/actualites/reouverture-du-guichet-maprimerenov (2026-02-23).
- **S5.** Ministère, communiqué : https://www.ecologie.gouv.fr/presse/maprimerenov-reouverture-du-guichet-promulgation-loi-finances (2026-02-06).
- **S6.** Anah, budget 2027 : https://www.anah.gouv.fr/presse/budget-2027-anah (2026-12-09).
- **S7.** AIDA, décret : https://aida.ineris.fr/node/46374 ; arrêté NOR VLOL2620603A : https://aida.ineris.fr/reglementation/arrete-250826-modifiant-larrete-14-janvier-2020-relatif-a-prime-transition (JO du 2026-08-27).
- **S8.** ANIL, MPR : https://www.anil.org/aj-prime-renov/ (à jour au 2026-09-01) ; ANIL, parcours accompagné : https://www.anil.org/aj-maprimerenov-parcours-accompagne/ (partiellement périmée).
- **S9.** AFP/Boursorama (2026-12-09) : https://www.boursorama.com/immobilier/actualites/logement-le-budget-de-maprimerenov-pour-des-renovations-globales-rabote-de-30-en-2027-a-1-8-md-euros-28229783c34196783861e2b5c09260cc ; Batiweb (2026-12-10) : https://www.batiweb.com/actualites/renovation-energetique/maprimerenov-2027-baisse-budget-cee-btp-49755.
- **S10.** CEE : https://france-renov.gouv.fr/aides/cee ; offre intégrée PAC : https://france-renov.gouv.fr/aides/PAC-offre-integree (sans date).
- **S11.** Ministère, Coup de pouce chauffage : https://www.ecologie.gouv.fr/coup-pouce-chauffage et https://www.ecologie.gouv.fr/politiques-publiques/coup-pouce-chauffage (date affichée « 23/07/2025 », mais liste d'offres du 2026-12-03).
- **S12.** Service-Public, agrément PAC : https://www.service-public.gouv.fr/particuliers/actualites/A19057?lang=fr (2026-09-02, mis à jour le 2026-10-14).
- **S13.** Kohen Avocats, arrêté de décembre 2026 : https://kohenavocats.fr/2026/12/11/coup-de-pouce-chauffage-nouveaux-forfaits-pompe-a-chaleur-air-eau/ (article de cabinet).
- **S14.** Éco-PTZ :
  - Service-Public : https://www.service-public.gouv.fr/particuliers/vosdroits/F19905 (2026-09-01) ;
  - Ministère : https://www.ecologie.gouv.fr/politiques-publiques/eco-pret-taux-zero-eco-ptz (2026-08-25) ;
  - BOFiP : https://bofip.impots.gouv.fr/doctrine/BOI-BIC-RICI-10-110 (2024-11-27) ;
  - ANIL : https://www.anil.org/aj-eco-pret-a-taux-zero/ (2026-09-02).
- **S15.** PAR : https://www.ecologie.gouv.fr/politiques-publiques/pret-avance-renovation (2024-09-19) ; ANIL, PAM : https://www.anil.org/aj-pret-avance-mutation-a-taux-zero/ (2026-01-01).
- **S16.** TVA :
  - impots.gouv.fr : https://www.impots.gouv.fr/professionnel/questions/quel-taux-de-tva-appliquer-pour-les-travaux-realises-dans-les-logements (2026-10-14) ;
  - Service-Public Entreprendre : https://entreprendre.service-public.gouv.fr/vosdroits/F23568?lang=fr (2026-02-21) ;
  - ANIL, loi de finances 2026 : https://www.anil.org/aj-loi-finances-2026/ (2026-02-20).
- **S17.** MaPrimeAdapt' : https://france-renov.gouv.fr/aides/maprimeadapt (sans date) ; ANIL : https://www.anil.org/aj-maprimeadapt/ (2026-09-03).
- **S18.** Ma Prime Logement Décent : https://france-renov.gouv.fr/aides/ma-prime-logement-decent ; autres aides : https://france-renov.gouv.fr/aides/autres-aides-financieres ; copropriété : https://france-renov.gouv.fr/aides/maprimerenov-copropriete.
- **S19.** DPE :
  - ministère : https://www.ecologie.gouv.fr/presse/dpe-audits-energetiques-publication-larrete-abaissant-facteur-conversion-lelectricite-17-1er (2026-08-31) ;
  - Service-Public : https://www.service-public.gouv.fr/particuliers/actualites/A18446?lang=en (2026-09-01) ;
  - Banque des Territoires : https://www.banquedesterritoires.fr/renovation-energetique-les-grands-changements-du-dpe-et-de-maprimerenov-parus-cet-ete.
- **S20.** ANC :
  - Rhin-Meuse : https://www2.eau-rhin-meuse.fr/actualites/fiscalite-assainissement-agriculture-lagence-de-leau-rhin-meuse-ajuste-ses-leviers (2025-10-15) ;
  - Artois-Picardie : https://www.eau-artois-picardie.fr/12eme-programme-dintervention-2025-2030 (2024-11-20) ;
  - Loire-Bretagne : https://agence.eau-loire-bretagne.fr/home/faq.html (sans date) ;
  - CC Oulchy-le-Château : https://www.cc-oulchylechateau.fr/articles/rehabilitation-avec-subventions/ (sans date, fichiers de février 2026).
