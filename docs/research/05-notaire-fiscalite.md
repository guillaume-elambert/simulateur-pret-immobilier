# Frais de notaire et fiscalité d'acquisition

> Rapport brut du sous-agent de recherche (« Frais de notaire et fiscalité »), extrait tel quel de sa transcription le 2026-12-11. Non réécrit. Les chiffres sont des synthèses de pages lues par l'agent ; ils restent à contrôler à la source (voir `docs/rules-inventory.md`).

# Rapport de recherche réglementaire : frais d'acquisition et de construction (état au 2026-12-11)

Je n'ai créé aucun fichier dans le projet. J'ai seulement compilé un petit extracteur de texte PDF (`pdftxt.swift`) dans le dossier scratchpad de la session, pour lire les tableaux DGFiP.

**Légifrance est inaccessible** : il renvoie 403 (Cloudflare) à WebFetch et à curl. Dans le navigateur intégré il affiche un défi anti-robot, que je n'ai pas contourné. Aucun texte du Code de commerce, du CGI ou de l'arrêté n'a donc été lu à la source. Les valeurs viennent des pages ministérielles, de BOFiP, de service-public et de notaires.fr, toutes lues le 2026-12-11.

## 1. Barèmes

| id | statut | en vigueur | texte de référence | confiance |
|---|---|---|---|---|
| `notary_emoluments_sale` | implemented (barème) / partial (le reste) | barème depuis 2021-01-01 ; tarifs arrêté du 25/02/2026 : 2026-03-01 → 2028-02-29 | C. com. A444-91 (barème), A444-53 (durée), A444-174 (remise), R444-9 | official, indirect |
| `dmto_ancien` | implemented | hausse à 5 % : actes du 2025-04-01 au 2028-03-31 ; tableau « au 1er juin 2026 » | CGI 1594 D ; LFI 2025 art. 116 ; LFI 2026 art. 121 | official |
| `tpf_neuf_vefa` | implemented (taux) / partial (émoluments) | en vigueur | CGI 1594-0 G A (non lu) ; pages impots/notaires | official |
| `terrain_a_batir_fees` | partial | en vigueur | CGI 268, 278 ; doctrine citée par notaires.fr | official |
| `taxe_amenagement_2026` | implemented | valeurs 2026 (révisées chaque 1er janvier selon l'ICC) | CGI 1635 quater H, J, K | official |
| `tva_acquisition` | partial | en vigueur | CGI 257, 278, 278 sexies, 268 | official |
| `other_build_costs` | unverified / out_of_scope | n.a. | voir §6 | mixte |

### 1.1 `notary_emoluments_sale`

Le barème proportionnel est dégressif par tranche, hors taxes, avec TVA à 20 % en plus :

| Tranche | Taux |
|---|---|
| 0 – 6 500 € | 3,870 % |
| 6 500 – 17 000 € | 1,596 % |
| 17 000 – 60 000 € | 1,064 % |
| au-delà de 60 000 € | 0,799 % |

- **Reconduction.** L'arrêté du 25/02/2026 (NOR ECOC2604872A) fixe les tarifs du 2026-03-01 au 2028-02-29. Le service-public (A18834) confirme la date et la durée mais ne donne aucun taux. notaires.fr indique que le tarif 2021 est reconduit sans changement. impots.gouv.fr, mis à jour le 17/07/2026, donne les mêmes taux.
- **Remise** : 20 % maximum, sur la part d'émoluments calculée sur les tranches d'assiette supérieures ou égales à 100 000 € (economie.gouv.fr, notaires.fr). Le notaire n'est pas obligé de l'appliquer.
- **Plancher et plafond** : minimum 90 € et maximum 10 % de la valeur du bien (R444-9, selon notaires.fr).
- **Formalités** : forfait de 339,58 € HT pour la publication (notaires.fr, 11/02/2026).
- **Outre-mer** : le simulateur notarial indique une majoration de 25 % (Guadeloupe, Guyane, Martinique) et de 40 % (La Réunion). Mayotte n'est pas mentionnée.
- **Contribution de sécurité immobilière (CSI)** : 0,10 % du prix, minimum 15 €.

**Débours et formalités, ordre de grandeur.** Le simulateur notarial applique 850 € HT de formalités et 400 € de débours dans tous ses calculs, soit environ 1 250 € HT forfaitaires. Ce sont ses constantes, non un texte.

Sources :
- [economie.gouv.fr, frais de notaire, 06/06/2025](https://www.economie.gouv.fr/particuliers/frais-notaire-achat-immobilier)
- [notaires.fr, frais d'acquisition, 11/02/2026](https://www.notaires.fr/fr/immobilier-fiscalite/financement/les-frais-dacquisition)
- [notaires.fr, tarif du notaire](https://www.notaires.fr/index%2Ephp/fr/profession-notaire/le-tarif-du-notaire-emoluments-et-honoraires)
- [service-public A18834, 09/03/2026](https://www.service-public.gouv.fr/particuliers/actualites/A18834?lang=fr)
- [impots.gouv.fr, frais chez le notaire, 17/07/2026](https://www.impots.gouv.fr/particulier/questions/jachete-un-bien-immobilier-quaurai-je-payer-comme-frais-au-notaire)
- [justice.fr, 12/09/2024](https://www.justice.fr/fiche/frais-notaire-agit)

### 1.2 `dmto_ancien`

**Paramètres.**
- Taux de base du département : 3,80 %. Le département peut voter entre 1,20 % et 4,50 %, ou jusqu'à 5,00 % pour les actes du 2025-04-01 au 2028-03-31. Ensuite, le taux en vigueur au 31/01/2025 s'applique de nouveau.
- Taxe communale additionnelle : 1,20 %.
- Frais d'assiette : 2,37 % de la **part départementale seulement**.
- Taux global : 5,09006 % avec un taux départemental de 3,80 %. 5,80665 % avec 4,50 %. 6,3185 % avec 5,00 %.
- **Primo-accédants** : la hausse ne s'applique pas à l'achat d'une première propriété destinée à devenir la résidence principale. Condition : ne pas avoir été propriétaire de sa résidence principale dans les 2 ans. Le bien doit être occupé 8 mois par an. Le taux est alors celui voté au titre de 1594 D, soit 4,50 % pour les 88 départements à 5 %.

**Table départementale** (DGFiP, « applicables au 1er juin 2026 », PDF créé le 27/05/2026) :
- **5,00 % (88 entités)** : 01-04, 08-15, 17-25 (dont 20 Corse), 27-35, 37-47, 49-59, 61-64, 66, 67/68 (Alsace), 69 (Métropole de Lyon et Rhône), 70, 72-95 (dont 75 Paris), 972, 973, 974.
- **4,50 % seulement (11)** : 05, 06, 07, 16, 26, 48, 60, 65, 71, 971, 976.
- **3,80 % (1)** : 36 Indre.
- **Cas particuliers** :
  - 65 Hautes-Pyrénées : 3,80 % pour les ventes par lots avec préemption du locataire.
  - 73 Savoie : 4,00 % pour une première propriété.
  - 14 Calvados : abattement de 46 000 €, colonne et conditions non précisées.
  - Réduction de la taxe communale : Lamentin (971) à 0,70 % et Tsingoni (976) à 0,50 %.
- **Mayotte (976)** : 3,80 % dans le tableau « au 1er mai 2026 », 4,50 % dans le tableau « au 1er juin 2026 ». Un seul tableau antérieur au 1er juin a été lu pour cette comparaison, et le tableau du 1er juin n'est pas encore suffisant pour trancher (voir §7).

**Validité de la table au 11 décembre 2026.** Le calendrier de BOFiP (version du 17/06/2026) prévoit que les délibérations notifiées du 16/04 au 30/11/2026 s'appliquent à partir du 2027-01-01. Le tableau du 1er juin vaut donc jusqu'au 31/12/2026. Un tableau « au 1er janvier 2027 » n'existait pas à ma lecture (essais `dmto_2026-07` à `-12` : 404).

Sources :
- [DGFiP, tableau au 1er juin 2026](https://www.impots.gouv.fr/sites/default/files/media/1_metier/3_partenaire/notaires/dmto/dmto_2026-06.pdf)
- [DGFiP, tableau au 1er mai 2026](https://www.impots.gouv.fr/sites/default/files/media/1_metier/3_partenaire/notaires/dmto/dmto_2026-05.pdf)
- [BOFiP BOI-ENR-DMTOI-10-20, 17/06/2026](https://bofip.impots.gouv.fr/doctrine/BOI-ENR-DMTOI-10-20)
- [collectivites-locales.gouv.fr, droits de mutation, sans date](https://www.collectivites-locales.gouv.fr/gerer-les-finances-publiques-locales/fiscalite-locale/fiscalite-indirecte-locale/droits-de-mutation)
- Recoupement secondaire : [WebLex, 12/06/2026](https://www.weblex.fr/weblex-actualite/vente-d-immeubles-les-taux-et-exonerations-applicables-au-1er-juin-2026-sont-connus)

### 1.3 `tpf_neuf_vefa` et `terrain_a_batir_fees`

**Neuf et VEFA.** Le bien est « neuf » s'il est achevé depuis moins de 5 ans, jamais habité, ou rénové à l'équivalent d'une reconstruction.
- La TVA de 20 % est incluse dans le prix. La taxe de publicité foncière au taux réduit s'applique sur le **prix HT**.
- Taux réduit : 0,70 % de part départementale, plus 2,14 % de frais d'assiette sur cette part, soit **0,715 %**. Il n'y a pas de droit fixe.
- La CSI est de 0,10 %, minimum 15 €.
- Les émoluments restent au barème du Code de commerce et le taux réduit ne les touche pas (notaires.fr).
- Exemple officiel (impots.gouv.fr) : 100 000 € de neuf donnent 700 € de taxe de publicité foncière, 15 € de frais d'assiette et 100 € de CSI, soit 815 €.

**Terrain à bâtir**, trois régimes selon le vendeur :
- **Vendeur particulier** : pas de TVA, DMTO au taux plein de l'ancien (§1.2).
- **Professionnel, TVA sur le prix total** : TVA 20 % sur le prix total, DMTO réduit à 0,715 %.
- **Professionnel, TVA sur la marge (CGI 268)** : le prix affiché inclut la TVA sur la marge, mais les droits sont au **taux plein**.

Sources :
- [notaires.fr, frais réduits dans le neuf, 25/11/2025](https://www.notaires.fr/fr/immobilier-fiscalite/financement/acquerir-en-frais-de-notaire-reduits)
- [notaires.fr, TVA immobilière, 24/03/2026](https://www.notaires.fr/index%2ephp/fr/immobilier-fiscalite/fiscalite-et-gestion-du-patrimoine/tva-immobiliere)
- [impots.gouv.fr, immeuble à bâtir, 07/01/2026](https://www.impots.gouv.fr/particulier/achat-dun-immeuble-batir)
- impots.gouv.fr, 17/07/2026 (déjà cité en §1.1)

### 1.4 `tva_acquisition`
- **20 %** : taux normal, appliqué par défaut au neuf et au terrain vendus par un professionnel.
- **5,5 %** :
  - accession sociale (PSLA, et assimilés selon notaires.fr) ;
  - résidence principale en quartier prioritaire (QPV) ou zone ANRU. Conditions : revenus sous le plafond PLS majoré de 11 %, prix plafonné, bien situé dans le quartier ou à moins de 300 m (impots.gouv.fr).
- **10 %** : certaines livraisons de logements sociaux.
- L'ancien entre particuliers est hors champ de la TVA.
- La TVA du neuf est incluse dans le prix. Les frais de notaire et la CSI s'ajoutent en plus.

### 1.5 `taxe_amenagement_2026`

Elle est due par m² de surface taxable, close et couverte, supérieure à 5 m² et de hauteur sous plafond d'au moins 1,80 m.

| Élément | Valeur 2026 | 2025 |
|---|---|---|
| Valeur au m² hors Île-de-France | 892 € | 930 € |
| Valeur au m² Île-de-France | 1 011 € | 1 054 € |
| Piscine, par m² de bassin | 251 € | 262 € |
| Stationnement extérieur, par place | 2 928 €, jusqu'à 5 857 € par délibération | 3 052 € |
| Tente, caravane ou résidence mobile de loisirs, par emplacement | 3 000 € | 3 000 € |
| Habitation légère de loisirs, par emplacement | 10 000 € | 10 000 € |
| Éolienne de plus de 12 m | 3 000 € | 3 000 € |
| Panneau photovoltaïque au sol, par m² | 10 € | 10 € |

- **Calcul** : surface × valeur au m² × taux communal, plus surface × valeur × taux départemental, plus en Île-de-France surface × valeur × taux régional.
- **Taux communal** : 1 % à 5 %, jusqu'à 20 % dans certains secteurs, et 1 % par défaut quand la taxe s'applique de plein droit sans délibération.
- **Taux départemental** : 2,5 % maximum.
- **Taux régional** (Île-de-France) : 1 % maximum.
- **Taux d'un projet à cheval sur deux secteurs** : le plus bas des deux.
- **Abattement de 50 % sur la valeur forfaitaire**, qui ne s'applique pas aux piscines ni aux places de stationnement extérieures :
  - les 100 premiers m² de résidence principale et de ses annexes ;
  - les logements aidés ;
  - les locaux industriels, artisanaux et commerciaux listés.
- **Exonérations de plein droit** : constructions de 5 m² ou moins, reconstruction à l'identique après sinistre de moins de 10 ans, logements financés par PLAI, entre autres.
- **Exonérations facultatives** : surface financée par un PTZ (dans la limite de 50 % de la surface au-delà des 100 premiers m²), abris de jardin de 20 m² ou moins, entre autres.
- **Taxe ou redevance d'archéologie préventive** : 0,40 % × surface × valeur forfaitaire, avec le même abattement. Cette source est secondaire. La redevance « travaux avec impact » à 0,69 €/m² ne concerne que les grands projets.
- **Déclaration et paiement** (demandes déposées depuis le 1er septembre 2022) :
  - déclaration dans les 90 jours après l'achèvement des travaux ;
  - paiement unique à partir de 90 jours après l'achèvement si la taxe est inférieure à 1 500 € ;
  - au-dessus de 1 500 €, paiement en deux fois, à 90 jours puis 6 mois plus tard.
- **Où trouver le taux d'une commune** : la délibération communale (mairie ou service urbanisme). Je n'ai trouvé aucun fichier national unique des taux. Il existe un simulateur impots.gouv.fr que je n'ai pas ouvert.

Sources :
- [economie.gouv.fr, taxe d'aménagement, 20/01/2026](https://www.economie.gouv.fr/particuliers/impots-et-fiscalite/gerer-mes-impots-locaux/tout-savoir-sur-la-taxe-damenagement)
- [service-public A15416, 07/01/2026](https://www.service-public.gouv.fr/particuliers/actualites/A15416)
- [BOFiP 10-30-10, 26/08/2026](https://bofip.impots.gouv.fr/bofip/14042-PGP.html/identifiant=BOI-IF-TU-10-30-10-20260826)
- [BOFiP 10-30-30, 26/08/2026](https://bofip.impots.gouv.fr/bofip/14044-PGP.html/identifiant=BOI-IF-TU-10-30-30-20260826)
- [BOFiP 10-30-20, 26/08/2026](https://bofip.impots.gouv.fr/bofip/14043-PGP.html/identifiant=BOI-IF-TU-10-30-20-20260826)
- [BOFiP 10-40-30, 31/12/2025](https://bofip.impots.gouv.fr/bofip/14049-PGP.html/identifiant=BOI-IF-TU-10-40-30-20251231)
- [justice.fr, 01/01/2026](https://www.justice.fr/fiche/taxe-amenagement)
- [entreprendre.service-public F22286](https://entreprendre.service-public.gouv.fr/vosdroits/F22286?lang=en) (vérifiée le 20/11/2026) pour la redevance d'archéologie. Cette page mélange des valeurs 2025 (262 €, 3 052 €) et 2026 : à ne pas utiliser pour les valeurs forfaitaires.

### 1.6 `other_build_costs`

| Poste | Règle sourcée | Montant sourcé |
|---|---|---|
| Étude de sol G1 | Obligatoire pour toute vente de terrain constructible non bâti en zone d'argile à aléa (depuis le 2020-10-01), à la charge du vendeur. Facultative ailleurs, à la charge de l'acheteur. En lotissement, doit être jointe à l'avant-contrat. | aucun |
| Étude G2 (conception) | Citée par le ministère de la Transition écologique dans des résultats de recherche seulement (page non ouverte). | aucun |
| Géomètre et bornage | En lotissement, le vendeur fait borner avant la vente. Hors lotissement, bornage non imposé, coût à la charge de qui le demande, partageable avec les voisins. | aucun |
| Permis de construire | Aucun frais de dépôt mentionné. Délai d'instruction de 2 mois pour une maison. Valable 3 ans. | gratuit, hors taxes |
| Architecte | Obligatoire au-delà de 150 m² de surface de plancher, pour un particulier. Jamais obligatoire en déclaration préalable. | aucun |
| Dommages-ouvrage | Obligatoire pour le maître d'ouvrage, à souscrire avant l'ouverture du chantier (ANIL). | aucun montant récent |
| CCMI | Garantie de livraison à prix convenu obligatoire. Remboursement si acompte avant ouverture. Dépôt de garantie plafonné à 3 %. Échelonnement des paiements : 5 % à la signature, 10 % au permis, 15 % à l'ouverture, 25 % aux fondations, 40 % aux murs, 60 % hors d'eau, 75 % hors d'air, 95 % équipements, solde à la réception. | pourcentages sourcés (ANIL) |
| Raccordement électricité | Enedis facture études et travaux. | moyenne de 490 € TTC (terrain viabilisé) ; 1 910 € TTC (coffret à implanter) ; 1 910 € plus part variable si réseau éloigné |
| Assainissement | Participation (PFAC) plafonnée à 80 % du coût de fourniture et pose de l'installation qu'elle évite. Raccordement obligatoire sous 2 ans. | plafond sourcé ; taux fixés localement |

Sources :
- [ANIL, achat de terrain](https://www.anil.org/votre-besoin/construire/les-etapes-de-la-construction/achat-du-terrain/)
- [ANIL, CCMI](https://www.anil.org/votre-besoin/construire/les-etapes-de-la-construction/differents-contrats-de-construction/maison-individuelle/)
- [service-public F20568](https://www.service-public.gouv.fr/particuliers/vosdroits/F20568) (vérifiée le 07/09/2026)
- [service-public F1986](https://www.service-public.gouv.fr/particuliers/vosdroits/F1986) (vérifiée le 13/02/2026)
- [service-public F2484](https://www.service-public.gouv.fr/particuliers/vosdroits/F2484?lang=en) (vérifiée le 14/10/2026)
- [service-public F447](https://www.service-public.gouv.fr/particuliers/vosdroits/F447?lang=en) (vérifiée le 12/12/2025)
- [Enedis, prix et délais](https://www.enedis.fr/informations-generales-sur-le-prix-et-les-delais-dun-raccordement)

## 2. Cas d'or

Simulateur : [immobilier.notaires.fr](https://www.immobilier.notaires.fr/fr/frais-de-notaire), lu le 2026-12-11, sans emprunt ni mobilier, vendeur particulier pour l'ancien.

**Écart à connaître.** Ce simulateur calcule encore les émoluments avec l'ancien barème d'avant 2021 (3,945 % / 1,627 % / 1,085 % / 0,814 %). Je l'ai vérifié sur 5 prix : les émoluments affichés tombent à l'euro près sur l'ancien barème. Il surestime donc de 1,9 % environ les émoluments. Les colonnes DMTO, CSI et TVA du simulateur sont cohérentes avec le §1. La colonne « barème en vigueur » ci-dessous est mon calcul à la main, sur le barème actuel et les forfaits du simulateur.

| # | Cas | Simulateur (résultat) | Calcul avec barème en vigueur |
|---|---|---|---|
| 1 | Ancien, Gironde (5,00 %), 250 000 € | émoluments 2 440 €, formalités 850 €, DMTO 15 796 €, CSI 250 €, TVA 658 €, débours 400 € → 20 394 € (affiché 20 400 €) | émoluments 2 394,75 € ; DMTO 15 796,25 € ; TVA 648,95 € ; **total 20 339,95 €** |
| 2 | Ancien, Alpes-Maritimes (4,50 %), 200 000 € | émoluments 2 033 €, DMTO 11 613 €, CSI 200 €, TVA 577 € → 15 673 € (affiché 15 700 €) | émoluments 1 995,25 € ; DMTO 11 613,30 € ; TVA 569,05 € ; **total 15 627,60 €** |
| 3 | Ancien, Indre (3,80 %), 150 000 € | DMTO 7 635 €, CSI 150 €, TVA 495 € → 11 156 € (affiché 11 200 €) | émoluments 1 595,75 € ; DMTO 7 635,09 € ; TVA 489,15 € ; **total 11 119,99 €** |
| 4 | Neuf (VEFA), Alpes-Maritimes, 200 000 € TTC, 25-99 lots | émoluments 1 355 €, taxe de publicité foncière 1 192 €, CSI 200 €, TVA 441 €, formalités 850 €, débours 400 € → 4 438 € (affiché 4 500 €) | taxe de publicité foncière 0,715 % × 166 666,67 € = 1 191,67 € (confirmé). Émoluments VEFA : règle non lue. |
| 5 | Terrain, Alpes-Maritimes, 80 000 € (vendeur supposé particulier) | DMTO 4 645 €, CSI 80 €, émoluments 1 057 € | émoluments 1 036,45 € ; DMTO 4 645,32 € |

Valeurs de référence officielles, sans simulateur :
- notaires.fr (11/02/2026) : 200 000 € donnent 1 995,25 € HT, soit 2 394,30 € TTC d'émoluments.
- impots.gouv.fr : 100 000 € de neuf donnent 815 € de droits et CSI.
- notaires.fr : 6,3185 % de DMTO à 5 %, contre 5,80665 % à 4,50 %.

**Taxe d'aménagement, à la main** (aucun simulateur lu) : maison principale de 120 m² hors Île-de-France, commune à 3 %, département à 2,5 %. Assiette : 892 × (100 × 0,5 + 20) = 62 440 €. Taxe = 62 440 × 5,5 % = **3 434,20 €**. Archéologie préventive (0,40 %, source secondaire) : 249,76 €.

## 3. Ce que je n'ai pas pu confirmer

1. **Textes sources.** Arrêté du 25/02/2026, A444-91, A444-174, CGI 1594 D et 1635 quater H, LFI 2025 art. 116 : jamais lus (Légifrance bloqué). Tout est « official, indirect ».
2. **Date de fin de la hausse à 5 %.** 31/03/2028 selon BOFiP, impots.gouv.fr, collectivités-locales et economie.gouv.fr. 30/04/2028 sur service-public A18183 (page marquée « ancienne ») et sur notaires.fr (TVA immobilière). Je retiens le 31/03/2028.
3. **Pages notaires.fr obsolètes.** La version anglaise « cost-buying-house » (maj 11/02/2026, non retenue) affiche l'ancien barème 3,945 %, une remise de 10 % au-dessus de 150 000 € et 5,5 % de TPF pour Indre/Isère/Morbihan/Mayotte. Elle contredit toutes les autres sources.
4. **DMTO après le 1er janvier 2027** : tableau non publié à ma lecture.
5. **Mayotte** :
   - le taux passe de 3,80 % (tableau du 1er mai) à 4,50 % (tableau du 1er juin 2026) ;
   - BOFiP dit qu'aucune taxe n'est perçue à la publication à Mayotte (CGI 665) ;
   - la valeur forfaitaire de la taxe d'aménagement à Mayotte et dans les DOM est introuvable ;
   - les majorations d'émoluments des DOM ne viennent que d'une phrase du simulateur ;
   - l'Alsace-Moselle (régime du livre foncier) n'est pas traitée.
6. **Neuf** : règle d'émoluments VEFA (le simulateur donne environ 2/3 du barème ancien pour 25-99 lots, effet du nombre de lots non testé) ; base de la CSI en HT ou TTC (le simulateur prend le TTC).
7. **Taxe d'aménagement** : quelle année de valeur s'applique (année de l'autorisation selon economie.gouv.fr, année de fait générateur selon l'intitulé BOFiP) ; abattement de 46 000 € du Calvados (colonne et conditions) ; taux de redevance d'archéologie (source secondaire, seuils incohérents).
8. **Coûts de construction** : aucun montant officiel pour G1, G2, géomètre ni dommages-ouvrage. La page DGCCRF sur les dommages-ouvrage a renvoyé 403. Les chiffres Enedis (490 € et 1 910 € TTC) sont des moyennes indicatives. Un nouveau barème Enedis aurait pris effet le 28/10/2026 (+11,3 % sur les branchements, d'après un extrait de recherche) : non vérifié, document non ouvert.
9. **Constantes du simulateur** (formalités 850 € et débours 400 €) : forfaits d'un outil, sans texte les justifiant.
