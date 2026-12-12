# Inventaire réglementaire

Date de lecture de toutes les sources : **2026-12-11**. Établi en phase 0 (M0) à partir de huit rapports de recherche conservés **tels quels** dans [`docs/research/`](research/). Aucune valeur ci-dessous n'est encore codée : le passage en `src/rules/data/*.json` se fait en M3 par le skill `aides-immo-fr`, une aide à la fois, avec cas d'or.

## Comment lire ce document

- **Statut** : `implemented` (règle complète, à coder), `partial` (une partie modélisable, le reste en saisie libre ou `unverified`), `unverified` (rien de fiable : jamais de valeur par défaut), `out_of_scope` (inventorié, non calculé en v1).
- **Confiance** : `official` = **page officielle lue** (BOFiP, Service-Public, ministères, Banque de France, JORF en PDF…) ; `secondary` = ANIL, presse, courtier, simulateur tiers, ou page non recoupée ; `unverified` = non lu ou contradictoire. **Légifrance, economie.gouv.fr et le site du HCSF répondent 403 aux robots** : aucun article de loi n'a été lu à la source. `official` ne veut donc pas dire « texte de loi relu » ; cette relecture humaine est le point de contrôle de M3.
- **`paidAt`** : `closing` (à l'acte), `after_works` (après travaux, avance de trésorerie), `at_invoice`, `unknown`.
- **Les outils de lecture produisent des résumés**, pas du texte verbatim : les chiffres clés ont été recoupés sur au moins deux pages quand c'était possible, sinon c'est noté.
- **Rappel du principe ADR-016** : seules les entrées de l'utilisateur sont stockées ; tout ce qui découle des règles ci-dessous est **recalculé à chaque ouverture** avec la date du jour.
- Le détail (tableaux complets, URL de chaque source, cas limites à tester) est dans le rapport d'origine, référencé en tête de chaque section.

## 0. Dates charnières (le moteur reçoit la date de référence)

| Date | Événement | Effet |
|---|---|---|
| 2026-12-31 | Fin de validité de la table DMTO « au 1er juin 2026 » ; dernier jour pour déposer le permis dans un ancien QPV (TVA 5,5 %) ; fin de la rémunération CEL à 1,25 % (31/01/2027) | Passer en « barème à confirmer » dès le 2027-01-01 si rien n'est publié |
| 2027-01-01 | Plafonds PSLA/BRS/TVA QPV révisés, valeurs forfaitaires de la taxe d'aménagement révisées, coefficient DPE électricité 1,9 → 1,7, tables DMTO 2027, taux PEL 2027, seuils d'usure du T1 2027, **éventuels effets du PLF 2027 (non adopté)** | Aucune valeur 2027 n'est connue au 2026-12-11 |
| 2027-03 | Révision des plafonds Action Logement | |
| 2027-12-31 | Fin des offres PTZ v2025, éco-PTZ, Denormandie, Loc'Avantages ; fin du doublement du déficit foncier | |
| 2028-03-31 | Fin de la hausse optionnelle des DMTO à 5 % (le 30/04/2028 sur deux pages : on retient le 31/03) | |

Au-delà de la dernière `validTo` lue, l'UI affiche « barème à confirmer » : jamais de silence.

---

## 1. Zonage ABC — rapport [01](research/01-zonage-abc.md)

| id | statut | validité | confiance |
|---|---|---|---|
| `zonage_abc` | implemented | **en vigueur depuis le 2026-06-26** (arrêté du 23 juin 2026) | official |

- **Texte** : arrêté du 23 juin 2026 modifiant l'arrêté du 1er août 2014 (art. D. 304-1 CCH), NOR `VLOL2614851A`, JORF du 25 juin 2026 (texte 49/162), lu en PDF sur static.data.gouv.fr. Une seule commune change : **Alfortville (94002), A → A bis**. Entrée en vigueur « le lendemain de la publication ». Précédents : 5 sept. 2025 (NOR `ATDL2524318A`, 468 reclassées / 19 déclassées), 5 juil. 2024 (865).
- **Données** : jeu data.gouv `656715871172d08f8f680063` (licence `lov2`), ressource CSV `13f7282b-8a25-43ab-9713-8bb4e476df55`, 34 875 communes, SHA-256 `6c66990d9d21571727f232545a86022b0ceb46a5c10524df9585a26ff134b18c`. Répartition A bis 134 · A 870 · B1 2 383 · B2 3 162 · C 28 326. Contrôle indépendant (JORF 2025 + changement 2026) : **0 écart**.
- **Pièges** : 4e colonne au nom daté (lire par position, tolérer le BOM) ; `last-modified` HTTP faux (artefact de recopie du 2026-10-20) ; ressource remplacée 3 fois à URL logique constante → figer le fichier + SHA-256 ; le simulateur Service-Public est en retard (Alfortville encore A) : **pas un oracle** ; code de zone du jeu `Abis` → interne `A_bis`.
- **Portée** : DOM 971–976 présents (129 communes, 10 en A, le reste B1) ; **COM (975, 977, 978, 984, 986–989) absentes → `unsupported`, jamais « C »** ; Paris/Lyon/Marseille zonées à la commune (arrondissements à ramener à la commune parente) ; zone ABC ≠ zones tendues (TLV) ≠ zonage I/II/III.
- **Non confirmé** : date d'effet pour les offres de prêt PTZ/PAS de la modification 2026 (clause absente de l'arrêté) → `unverified` ; zonage d'une commune nouvelle entre deux arrêtés ; applicabilité aux COM ; texte consolidé de l'arrêté de 2014.
- Où la zone intervient : PTZ, PAS, Loc'Avantages, Denormandie, LLI, PSLA/BRS/PLS, décote du foncier public, plafonds Action Logement et plafonds de prix/ressources BRS/PSLA/TVA QPV.

## 2. Prêts réglementés — rapport [02](research/02-ptz-prets-reglementes.md)

### `ptz` — PTZ v2025 · implemented · official (recoupé JO 2024 / Service-Public / ANIL)
- **Versions** : offres **2025-04-01 → 2027-12-31** (v2025) ; offres 2024-04-01 → 2025-03-31 (v2024, conservée). **La loi de finances 2026 n'a pas modifié le PTZ** (ANIL LF 2026, réponse ministérielle Sénat 11/02/2026, Service-Public F10871 vérifié 15/09/2026 — aucun n'est le texte de loi).
- **Conditions** : résidence principale (8 mois/an, au plus tard 1 an après l'achat/les travaux) ; occupation 6 ans ; primo-accédant (pas propriétaire de sa résidence principale dans les 2 ans, exceptions invalidité/sinistre/usufruit) ; neuf toutes zones, collectif ou individuel ; **ancien en B2/C seulement**, travaux ≥ 25 % du coût, DPE après travaux ≥ D, chauffage fossile exclu.
- **Calcul** : PTZ = min(coût, plafond de coût) × quotité ; revenu retenu = max(Σ RFR **N-2**, coût/9) ; tranche = revenu ÷ coefficient familial (bornes « ≤ »).
- **Plafonds de ressources** (€, zones A et A bis identiques) — 1 pers. : 49 000 / 34 500 / 31 500 / 28 500 (A/B1/B2/C) ; 2 : 73 500 / 51 750 / 47 250 / 42 750 ; 3 : 88 200 / 62 100 / 56 700 / 51 300 ; 4 : 102 900 / 72 450 / 66 150 / 59 850 ; 5 : 117 600 / 82 800 / 75 600 / 68 400 ; 6 : 132 300 / 93 150 / 85 050 / 76 950 ; 7 : 147 000 / 103 500 / 94 500 / 85 500 ; 8+ : 161 700 / 113 850 / 103 950 / 94 050.
- **Plafonds de coût** — 1 pers. : 150 000 / 135 000 / 110 000 / 100 000 ; 2 : 225 000 / 202 500 / 165 000 / 150 000 ; 3 : 270 000 / 243 000 / 198 000 / 180 000 ; 4 : 315 000 / 283 500 / 231 000 / 210 000 ; 5+ : 360 000 / 324 000 / 264 000 / 240 000.
- **Tranches (revenu ÷ coefficient)** — T1 ≤ 25 000 / 21 500 / 18 000 / 15 000 ; T2 ≤ 31 000 / 26 000 / 22 500 / 19 500 ; T3 ≤ 37 000 / 30 000 / 27 000 / 24 000 ; T4 ≤ 49 000 / 34 500 / 31 500 / 28 500.
- **Quotités T1/T2/T3/T4** : collectif neuf, ancien avec travaux, exceptions neuf = 50/40/40/20 % ; **maison neuve = 30/20/20/10 %** ; parc social vendu = 20 % partout.
- **Différés/durées** : T1 10 ans + 15 = 25 ans ; T2 8 + 12 = 20 ; T3 2 + 13 = 15 ; T4 0 + 10 = 10. Mensualités constantes.
- **Autres prêts** : le PTZ ne dépasse pas les autres prêts d'au moins 2 ans ; avec une quotité de 50 %, il peut les dépasser d'un quart au plus (conditions divergentes ANIL / Service-Public). Un seul PTZ par opération, toujours complété par un autre prêt. Cumulable Anah (depuis 21/03/2025) et MaPrimeRénov' (ancien, depuis 01/04/2025). Le coût exclut les travaux financés par éco-PTZ / PAM.
- **Coefficient familial (ANIL)** : 1 / 1,5 / 1,8 / 2,1 / 2,4 / 2,7 / 3,0 / 3,3 pour 1 à 8+ personnes.
- **`paidAt`** : non sourcé → `closing`, `unverified`.
- **Sources** : service-public.gouv.fr/particuliers/vosdroits/F10871 et /F34966/1 ; anil.org/aj-offres-pret-ptz-2025/ ; anil.org/aj-loi-finances-2026/ ; copie du JO du décret 2024-304 (lesepl.fr, tierce) ; senat.fr/questions/base/2025/qSEQ25110797S.html ; ecologie.gouv.fr/pret-taux-zero. Le décret 2025-299 n'a pas été lu.
- **`unverified` / divergences** : coefficient familial 6/7/8+ (**ANIL 2,7/3,0/3,3 retenu, `secondary`**, Service-Public 2,4 ; la grille du JO vaut 49 000 × coefficient ANIL) ; majoration d'un quart (cas maison neuve en tranche 1) ; coût/9 sur coût réel ou plafonné ; comparaison « ≤ » du plafond de ressources ; versement ; outre-mer (Mayotte) ; date d'effet du zonage 2025 pour le PTZ (offres ≥ 2025-09-30 selon la page PAS).

### `pas` et `pc` — PAS / prêt conventionné · partial · official (taux) / secondary (plafonds PAS)
- Résidence principale ; durée 5 à 30 ans (35 par contrat) ; finance jusqu'à 100 % du coût (PAS) ; **ne se cumule pas avec un prêt immobilier classique** ; frais de dossier PAS ≤ 500 € (ANIL).
- **Taux maximaux par mois d'offre** (variable / fixe ≤ 12 ans / > 12–15 / > 15–20 / > 20) : **≥ nov. 2026** 6,45 / 6,45 / 6,65 / 6,80 / 6,90 % ; sept.–oct. 2026 6,10 / 6,10 / 6,30 / 6,45 / 6,55 ; juin–août 2026 5,95 / 5,95 / 6,15 / 6,30 / 6,40 ; déc. 2025–mai 2026 5,80 / 5,80 / 6,00 / 6,15 / 6,25. Granularité = mois d'offre.
- Plafonds de ressources PAS : mêmes valeurs que le PTZ (ANIL, une seule source → `secondary`). Service-Public F22158/F10793 (vérifiés 02/10/2026), anil.org « pret-accession-sociale ».

### `pel_loan` / `cel_loan` · implemented / partial · official
- **PEL** (plans ouverts depuis 2018) : droits à prêt = intérêts acquis ; intérêts totaux = droits × 2,5 (× 1,5 pour des parts de SCPI) ; **max 92 000 €**, 2–15 ans, plan ≥ 4 ans ; aucune prime d'État. Taux du prêt par millésime d'ouverture : **depuis 2026-01-01 : 3,20 %** (épargne 2,00 %) ; 2025 : 2,95 % ; 2024 : 3,45 % ; 2023 : 3,20 % ; 08/2016–2022 : 2,20 % ; 02/2016–07/2016 : 2,70 % ; 02/2015–01/2016 : 3,20 % ; 03/2011–01/2015 : 4,20 % ; 08/2003–02/2011 : 4,20 % (relu le 2026-12-11, trois familles de plans). Service-Public F16142 (vérifié 01/01/2026), F16140, F16136.
- **CEL** : plafond de dépôt 15 300 €, prêt max 23 000 €, PEL+CEL ≤ 92 000 € ; taux du prêt = rémunération + 1,5 pt (2,75 % pour un CEL ouvert depuis 01/02/2025) ; rémunération 1,25 % du 01/08/2026 au 31/01/2027. **Coefficient de calcul des droits CEL : `unverified`** ; tableau de taux par période non lu.
- La table de la Banque de France est périmée : préférer Service-Public.

### `ptz_parentalite` · **unverified, ne pas coder**
Mesure du PLF 2027 non adoptée (rejeté à l'AN le 04/11/2026, adopté au Sénat le 09/12, CMP échouée le 09/12, nouvelle lecture le 11/12/2026). Ni conditions ni date d'application lisibles.

### Hors périmètre rencontrés
PAM à taux zéro et PAR+ (plafonds 2026 : 29 253 € IdF / 22 259 € ailleurs pour 1 personne, ANIL), PAR classique, PSLA/BRS/TVA réduite (plafonds au §4).

## 3. Action Logement et prêts locaux — rapport [03](research/03-action-logement-structurels.md)

### `al_pret_accession` · implemented · official (la directive est hébergée hors actionlogement.fr)
- **En vigueur** : directive applicable depuis le 2025-11-20 ; taux 1 % depuis le 2023-09-01 ; plafonds de ressources depuis le **2026-03-10**. « Droit ouvert : non » → enveloppe nationale limitée, refus possible.
- **Conditions** : salarié ou préretraité d'une entreprise privée non agricole d'au moins 10 salariés ; résidence principale ; primo-accédant au sens de L.31-10-3 **et** ni propriétaire ni titulaire de droits BRS depuis 10 ans ; pas de SCI ; demande avant l'acte, dossier complet 30 jours ouvrés avant. **Opérations finançables : construction ou achat de neuf (VEFA, RE2020), accession sociale sécurisée, BRS, vente HLM (DPE A–E). L'ancien privé est exclu.**
- **Montant** = min(30 000 € ; 40 % du coût total ; coût total − autres concours) ; le plafond de 40 % ne s'applique pas au BRS, à la vente HLM, à l'accession sociale sécurisée. **1 % fixe hors assurance, durée libre ≤ 25 ans**, assurance décès/PTIA/ITT obligatoire. Le coût total inclut acquisition, honoraires, fiscalité, frais d'acquisition et de garantie.
- **Plafonds RFR N-2** (A bis / A / B1 / B2 et C) — 1 pers. : 44 344 / 44 344 / 36 144 / 32 530 ; 2 : 66 276 / 66 276 / 48 268 / 43 439 ; 3 : 86 878 / 79 666 / 58 043 / 52 239 ; 4 : 103 727 / 95 427 / 70 073 / 63 066 ; 5 : 123 415 / 112 968 / 82 432 / 74 189 ; 6 : 138 874 / 127 122 / 92 900 / 83 611 ; par personne en plus : +15 471 / +14 164 / +10 364 / +9 325. (BOFiP BAREME-000017 du 10/03/2026 et PDF Action Logement mars 2026.)
- **Cumul** : prêt travaux AL, PTZ, PAS, prêt conventionné, PSLA, BRS ; une seule aide AL par ménage et par projet.
- **`paidAt`** : « au plus tard 3 mois après l'acquisition » (guide non daté) → `closing`, `secondary`.
- **Cas d'or de la page AL** : 35 ans, 30 000 €, 25 ans → **117,23 €/mois assurance comprise (4,17 €)**, TAEG 1,31 % (recalculé à la main par l'agent).
- **Divergence** : l'ANIL évoque jusqu'à 20 % de bénéficiaires au-dessus des plafonds et un employeur libre de ses conditions ; la directive dit plafond strict et 4 critères → on suit la directive. Le tableau ANIL (A bis 43 475…) est périmé.

### `al_pret_travaux` · implemented · official
Taux **1,5 %** (depuis 2023-03-01), 100 % du coût plafonné à **10 000 €**, ≤ 10 ans, assurance facultative ; propriétaire occupant ; plafonds de ressources respectés par ≥ 80 % des bénéficiaires (non bloquant pour un dossier individuel) ; extensions exclues ; **versé après travaux** (demande ≤ 3 mois après la fin, sur factures) → `after_works`. Exemple : 10 000 € sur 120 mois = 89,79 €/mois. Cumulable avec le prêt accession une fois l'acquisition faite ; encours cumulé plafonné à 10 000 €.

### `al_agri_accession` · out_of_scope v1
Salarié agricole, 1,5 %, ≤ 25 ans, ≤ 40 % du coût ; 25 000 € (< 30 ans) / 20 000 € (≥ 30 ans) sous plafonds PLS, 15 000 € au-dessus (fiche juin 2026).

### `local_employer_loans` · partial (saisie libre)
Pas de dispositif général hors Action Logement ; les aides locales sont des **prêts ou subventions libres** saisis avec source. Exemples réels : Toulouse (Pass Accession : 6 000 € ancien / 10 000 € neuf en QPV, 01/01/2026), Bordeaux Métropole (prêt 0 % 10–20 k€, 21/04/2025, à revérifier), CC Saint-Marcellin (100 €/m², 22/06/2026), Rennes Métropole (BRS). Aucune aide régionale à l'accession trouvée ; plusieurs fiches ont plus de 12 mois.

### Autres (catalogue)
`vente_hlm` (partial : seule la compatibilité AL est confirmée), `accession_sociale_securisee` (partial), `tva_terrain_10pct` (partial : terrains à bâtir à 10 %, `secondary`), `pass_foncier` (out_of_scope), `apl_accession` (unverified : fermeture aux nouveaux accédants depuis 2018, non lue).

## 4. Dispositifs structurels — rapport [03](research/03-action-logement-structurels.md)

### `tva_reduite_qpv` · implemented · official (dates d'effet `secondary`)
- Prix TTC = HT × 1,055 au lieu de × 1,20 (CGI 278 sexies I-7° et III-2°). Neuf, résidence principale (8 mois/an), acquéreur sous plafonds de ressources (RFR N-2, à la date de l'avant-contrat), prix sous les plafonds PSLA.
- **Situation** : dans un QPV avec contrat de ville, ou à ≤ 300 m de ses limites ; ensemble immobilier éligible s'il est en partie à ≤ 300 m et entièrement à ≤ 500 m, sous convention de renouvellement urbain ; apprécié à la date de dépôt du permis. **Anciens QPV : convention ≤ 2023-12-31 et permis déposé au plus tard le 2026-12-31.**
- Taux 2,10 % en Guadeloupe, Martinique, Réunion. Reprise du taux réduit sur 10 ans (complément = écart de taux diminué d'un dixième par année de détention ; exceptions décès, mobilité > 70 km, chômage > 1 an, invalidité, divorce/PACS).
- Plafonds de ressources alignés PSLA/BRS depuis le 2026-02-21 (LF 2026 art. 95, loi 2026-103) ; prix plafonds depuis le 2026-03-08. BOFiP BAREME-000016 (21/10/2026), BOFiP TVA QPV (21/10/2026).
- **Incertitudes** : date d'effet exacte (20/02 vs 21/02/2026), décret éventuel ; recodification au CIBS le 2027-01-01 (ordonnance 2026-671) ; bande des 300 m non vérifiée dans SIGVILLE.

### `brs` · partial · official / secondary (redevances)
- Droits réels sur le bâti 18–99 ans, sol propriété de l'OFS qui perçoit une **redevance foncière mensuelle hors prêt** (exemples 1,5 €/m²/mois ; 0,15 €/m²/mois à Rennes) → charge mensuelle, évolution du moteur nécessaire. TVA 5,5 % (CGI 278 sexies III-4°). Taxe foncière : abattement 30–100 % sur délibération (CGI 1388 octies). Cumulable PTZ, PAS, éco-PTZ, prêt accession AL.
- **Plafonds de ressources 2026** (A et A bis / B1 / B2 et C) — 1 pers. : 38 844 / 38 844 / 33 771 ; 2 : 58 057 / 58 057 / 45 100 ; 3 : 76 105 / 69 786 / 54 235 ; 4 : 90 863 / 83 594 / 65 476 ; 5 : 108 107 / 98 956 / 77 023 ; 6 : 121 650 / 111 359 / 86 805 ; +1 : +13 557 / +12 408 / +9 683.
- **Plafonds de prix** (€ HT/m² de surface utile, depuis 2026-03-08) : A bis 5 837 ; A 4 423 ; B1 3 542 ; B2 3 269 ; C 2 857.
- Non lu : régime TVA de la redevance ; plafonds 2027.

### `psla_location_accession` · partial
Seule la levée d'option est modélisée comme un achat. Fraction locative max 2026 (€/m²/mois, `secondary`) : A bis 15,46 ; A 11,87 ; B1 10,24 ; B2 9,83 ; C 9,09. TVA 5,5 % ; exonération de taxe foncière 15 ans (CGI 1384 A-III) ; rachat et relogement garantis 15 ans. Baisse de prix 1 %/an d'occupation : fiche ANIL 2025 seule.

### `tfpb_*` — exonérations de taxe foncière · partial · official (**décision communale : saisie utilisateur, aucune valeur en dur**)
| id | Durée | Conditions |
|---|---|---|
| `tfpb_neuf_2ans` (CGI 1383 I) | 2 ans après l'achèvement | de droit sauf délibération (limitation 40–90 %) ; TEOM non exonérée ; déclaration sous 90 jours |
| `tfpb_neuf_performance` (1383-0 B bis) | ≥ 5 ans | délibération 50–100 % ; critères de l'art. 1384 A I bis à la date du permis ; cumul 2 + 5 ans |
| `tfpb_renovation_energetique` (1383-0 B) | 3 ans, non renouvelable pendant 10 ans | délibération 50–100 % ; logement de plus de 10 ans ; > 10 000 € TTC l'année précédente ou > 15 000 € sur 3 ans |
| `tfpb_psla` (1384 A-III) | 15 ans | de droit |
| `tfpb_brs` (1388 octies) | durée du bail | abattement 30–100 % sur délibération |
Sources : BOFiP TFB-10-180-10 (15/04/2026), DGCL notice 1387 TF 2026, Service-Public F59 (vérifié 25/09/2026). Les délibérations antérieures sont caduques (29/02/2024, 28/02/2025). Divergence sur « achevé avant 1989 » vs « plus de 10 ans » : on suit BOFiP.

## 5. Rénovation — rapport [04](research/04-renovation.md)

| id | statut | validité | confiance |
|---|---|---|---|
| `maprimerenov_ampleur` | partial | 2026-02-23 → ouvert | official (barème, taux, plafonds) ; avance % et règles 2027 `unverified` |
| `maprimerenov_geste` | partial | 2026-02-23 → 2026-12-08 | official (forfaits) ; **fermeture = presse seule (`secondary`)** |
| `cee_coup_de_pouce_chauffage` / `_ampleur` | **unverified** (montants) | — | official (conditions) |
| `eco_ptz` | implemented | offres jusqu'au **2027-12-31** | official |
| `pret_avance_renovation` | partial | — | official (structure) / secondary (barème 2026) |
| `tva_reduite_travaux` | implemented | en vigueur | official |
| `maprimeadapt` | partial | — | official / secondary |
| `anc_agence_eau`, aides locales, MPR copro, Ma Prime Logement Décent | out_of_scope (règle nationale) | — | saisie manuelle sourcée |

- **MaPrimeRénov' ampleur** : guichet fermé du 2026-01-01 au 2026-02-22 puis rouvert. Résidence principale (8 mois/an, métropole), logement > 15 ans classé E/F/G, gain ≥ 2 classes DPE, ≥ 2 postes d'isolation (≥ 25 % de surface chacun), RGE, France Rénov' + accompagnateur obligatoires ; **plus de chauffage fossile en maison depuis 2026-09-01** ; RFR N-1. Taux sur dépense HT : **Bleu 80 / Jaune 60 / Violet 45 / Rose 10 %**, plafond 30 000 € HT (2 classes) ou 40 000 € HT (≥ 3) ; total des aides plafonné à 100 / 90 / 80 / 50 % du TTC. **Versement après travaux** (avance existante, % inconnu). Acheteur : dépôt dès le compromis, justificatif de propriété au solde. Barème RFR hors IdF (Bleu / Jaune / Violet) 1 pers. : 17 363 / 22 259 / 31 185 ; 2 : 25 393 / 32 553 / 45 842 ; 3 : 30 540 / 39 148 / 55 196 ; 4 : 35 676 / 45 735 / 64 550 ; 5 : 40 835 / 52 348 / 73 907 ; +1 : 5 151 / 6 598 / 9 357. IdF : 1 pers. 24 031 / 29 253 / 40 851 ; 2 : 35 270 / 42 933 / 60 051 ; 3 : 42 357 / 51 564 / 71 846 ; 4 : 49 455 / 60 208 / 84 562 ; 5 : 56 580 / 68 877 / 96 817 ; +1 : 7 116 / 8 663 / 12 257. Sources : service-public.gouv.fr F35083 (vérifié 2026-09-01), france-renov.gouv.fr (ampleur, barème), ecologie.gouv.fr (réouverture 2026-02-23), AIDA (décret 2026-822, arrêté du 2026-08-25).
- **MaPrimeRénov' geste** : forfaits (PAC géothermique 11 000/9 000/6 000 € ; PAC air/eau 5 000/4 000/3 000 € ; réseau de chaleur 1 200/800/400 € ; dépose cuve fioul 1 200/800/400 € ; audit 500/400/300 €) ; plafond 20 000 € sur 5 ans ; prime < 80 € non versée. Le conseil d'administration de l'Anah du 2026-12-09 transfère le geste vers les CEE ; l'absence de nouveaux dossiers 2027 n'est rapportée que par l'AFP/Batiweb → `validTo = 2026-12-08`, `secondary`.
- **CEE / Coups de pouce** : aucun montant en euros publié (dépend de l'offre du signataire) ; arrêté du 2026-12-10 (forfaits kWh cumac) non ouvert → **saisie utilisateur, jamais de barème en dur**.
- **Éco-PTZ** : plafonds 7 000 (vitrage) / 15 000 (1 action) / 25 000 (2) / 30 000 (3+) / 50 000 (globale) / 10 000 (ANC) ; 15 ans (20 globale) ; sans condition de ressources ; logement > 2 ans ; RGE ; **le coût d'opération du PTZ exclut les travaux financés par l'éco-PTZ** ; demande possible pendant le montage d'un achat. Sources : Service-Public F19905, BOFiP BOI-BIC-RICI-10-110, ANIL.
- **TVA travaux** : 5,5 % (rénovation énergétique) / 10 % / 20 % ; chaudières fossiles 20 % depuis 2025-03-01 ; équipement acheté par le client reste à 20 %. impots.gouv.fr (14/10/2026).
- **MaPrimeAdapt'** : Bleu/Jaune, ≥ 70 ans ou 60–69 ans avec GIR/handicap ; 70 / 50 % sur 22 000 € HT ; avance incertaine.
- **DPE** : coefficient électricité 2,3 → 1,9 → **1,7 au 2027-01-01** (arrêté du 2026-08-19) ; calendrier de location G (2025), F (2028), E (2034).
- **`unverified`** : texte Légifrance du décret 2026-822 (lu via AIDA) ; avance % ampleur/MaPrimeAdapt' ; montants CEE ; plafonds PAR+ 2026 ; règles MPR 2027 pour F/G ; aides ANC (Adour-Garonne, RMC, Seine-Normandie : erreurs de connexion).
- **Pièges de test** : dates 2026-01-01, 02-23, 09-01, 12-09, 2027-01-01 ; RFR juste sous/sur un seuil (22 259 € Jaune / 22 260 € Violet ; Rose dès 31 186 €) ; assiette HT plafonnée vs plafond global en % du TTC ; trésorerie décalée.

## 6. Frais d'acquisition et fiscalité — rapport [05](research/05-notaire-fiscalite.md)

| id | statut | validité | confiance |
|---|---|---|---|
| `notary_emoluments_sale` | implemented | tarifs **2026-03-01 → 2028-02-29** (arrêté du 25/02/2026, NOR ECOC2604872A) | official, indirect |
| `dmto_ancien` | implemented | table « au 2026-06-01 » valable **jusqu'au 2026-12-31** ; hausse à 5 % : actes 2025-04-01 → 2028-03-31 | official |
| `tpf_neuf_vefa` | implemented (taux) / partial (émoluments) | en vigueur | official |
| `terrain_a_batir_fees` | partial | en vigueur | official |
| `taxe_amenagement_2026` | implemented | valeurs 2026 (révisées chaque 1er janvier) | official |
| `tva_acquisition` | partial | en vigueur | official |
| `other_build_costs` | unverified / out_of_scope | — | mixte |

- **Émoluments** : 0–6 500 € **3,870 %** · 6 500–17 000 € **1,596 %** · 17 000–60 000 € **1,064 %** · > 60 000 € **0,799 %**, HT, + TVA 20 % ; remise ≤ 20 % sur les tranches ≥ 100 000 € (facultative) ; CSI 0,10 % (min 15 €) ; plancher 90 €, plafond 10 % de la valeur. Formalités/débours ≈ 1 250 € HT = constantes d'un simulateur, **pas un texte** → paramètre modifiable `secondary`. Outre-mer : majorations 25 % / 40 % issues d'une phrase du simulateur seulement. Sources : economie.gouv.fr (06/06/2025), notaires.fr (11/02/2026), service-public A18834, impots.gouv.fr (17/07/2026).
- **DMTO ancien** : taux départemental de base 3,80 % ; **88 départements à 5,00 %, 11 à 4,50 % (05, 06, 07, 16, 26, 48, 60, 65, 71, 971, 976), 1 à 3,80 % (36 Indre)** ; + 1,20 % communal ; frais d'assiette 2,37 % de la part départementale seule. Taux globaux : 5,09006 % (3,80), 5,80665 % (4,50), **6,3185 % (5,00)**. **Primo-accédants : hausse non applicable** (4,50 % dans les départements à 5 %). Cas particuliers : 65 (3,80 % ventes par lots), 73 (4,00 % première propriété), 14 (abattement 46 000 €, conditions non lues), Lamentin 971 (0,70 %), Tsingoni 976 (0,50 %). Mayotte : 3,80 % (1er mai) puis 4,50 % (1er juin), pas de taxe perçue à la publication (CGI 665) → à signaler. Source : DGFiP `dmto_2026-06.pdf`, BOFiP BOI-ENR-DMTOI-10-20 (17/06/2026). **Table 2027 non publiée.**
- **Neuf / VEFA** : TVA 20 % incluse dans le prix ; taxe de publicité foncière **0,715 %** (0,70 % + 2,14 % de frais d'assiette) sur le **prix HT** ; CSI 0,10 % ; exemple officiel : 100 000 € de neuf → 700 + 15 + 100 = **815 €** (impots.gouv.fr). Règle d'émoluments VEFA non lue ; base de la CSI HT ou TTC non tranchée.
- **Terrain à bâtir** : vendeur particulier (pas de TVA, DMTO plein) ; professionnel TVA totale (TVA 20 %, DMTO réduit 0,715 %) ; professionnel TVA sur la marge (DMTO au taux plein).
- **Taxe d'aménagement 2026** : 892 €/m² (IdF 1 011 €) ; piscine 251 €/m² ; stationnement extérieur 2 928 €/place (jusqu'à 5 857 €) ; abattement 50 % sur les 100 premiers m² de résidence principale (pas piscines/stationnement) ; taux communal 1–5 % (jusqu'à 20 % en secteur), départemental ≤ 2,5 %, régional IdF ≤ 1 % → **taux saisis par l'utilisateur, aucun fichier national** ; archéologie 0,40 % (`secondary`). Cas à la main : 120 m², commune 3 %, département 2,5 % → 892 × (100 × 0,5 + 20) × 5,5 % = **3 434,20 €**. Année de valeur applicable (autorisation vs fait générateur) non tranchée.
- **Autres coûts de construction** : permis gratuit ; étude G1 obligatoire en zone d'argile (à la charge du vendeur) ; architecte obligatoire > 150 m² ; CCMI dépôt de garantie ≤ 3 % ; raccordement Enedis moyennes indicatives (490 € / 1 910 € TTC) ; **aucun montant officiel** pour G1, G2, géomètre, dommages-ouvrage → champs libres avec « ordre de grandeur » `unverified`.
- **Alerte oracle** : le simulateur de notaires.fr applique encore l'**ancien** barème d'émoluments (3,945 / 1,627 / 1,085 / 0,814 %) → ne pas l'utiliser pour les émoluments. Références retenues : notaires.fr « 200 000 € → 1 995,25 € HT d'émoluments » ; impots.gouv.fr « 100 000 € neuf → 815 € » ; taux globaux DMTO publiés.
- **Cas d'or à refaire indépendamment** (calcul à la main, barème actuel et forfaits du simulateur) : ancien Gironde 250 000 € = **20 339,95 €** ; ancien Alpes-Maritimes 200 000 € = **15 627,60 €** ; ancien Indre 150 000 € = **11 119,99 €** ; TPF neuf 200 000 € TTC = **1 191,67 €** ; terrain Alpes-Maritimes 80 000 € (émoluments 1 036,45 €, DMTO 4 645,32 €).

## 7. Contraintes bancaires — rapport [06](research/06-contraintes-locatif-construction.md)

### `hcsf_octroi` · implemented · official (indirect : texte HCSF en 403)
Décision D-HCSF-2021-7 (effective 2022-01-01), reconfirmée par la réponse ministérielle du 2026-12-01 : taux d'effort **≤ 35 % assurance incluse**, durée **≤ 25 ans** ; **jusqu'à 27 ans au total** si entrée en jouissance décalée (neuf, VEFA, gros travaux) avec différé analogue — **correction de la SPEC** (plafond, pas « +2 ans » forfaitaire) ; marge de flexibilité 20 % de la production de la banque (non modélisable côté ménage) ; prêts relais hors taux d'effort. Modélisé comme **alerte indicative, jamais bloquante**. Sources : QE AN 17146 (JO 01/12/2026), QE 13486, ACPR AS 183, rapport CCSF 2026.

### `usure_immo_2026Q4` · implemented · official
**Trimestriel (correction de la SPEC)**. Du **2026-10-01 au 2026-12-31** : fixe < 10 ans **4,09 %** · 10 à < 20 ans **4,68 %** · ≥ 20 ans **5,40 %** · variable **5,52 %** · prêt-relais **6,49 %** (seuil = taux effectif moyen + 1/3). TEG = dossier + courtage + assurance + garanties obligatoires + évaluation du bien. Seuil crédit travaux/immobilier 75 k → 100 k€ depuis 2026-11-20. **T1 2027 non publié** → « à confirmer » dès le 2027-01-01. Source : banque-france.fr/fr/statistiques/taux-et-cours/taux-dusure-2026-q4.

### Assurance emprunteur
- `ae_cadre_lemoine` (implemented, official) : résiliation à tout moment ; **sans questionnaire médical si encours assuré ≤ 200 000 € par assuré et échéance avant 60 ans** ; droit à l'oubli 5 ans ; coût en TAEA, inclus dans le TAEG.
- `ae_base_quotite` (partial) : cotisation sur capital initial (constante) ou capital restant dû ; quotité 100–200 % par co-emprunteur.
- `ae_taux_ordre_grandeur` (partial, **secondary**) : non-fumeur Meilleurtaux 25 ans 0,10 % · 35 ans 0,13 % · 45 ans 0,24 % · 55 ans 0,47 % ; Cafpi 0,10–1,20 % selon l'âge. **Aucun taux moyen officiel** : le défaut de 0,30 % de la SPEC reste un défaut modifiable `secondary`, la base (initial/CRD) n'est pas précisée par les courtiers.

### Garanties et frais
- `garantie_caution` (partial) : coût net après restitution ≈ **0,6 %** (CCSF) ; FMG restitué ≈ 70,38 % (page non datée) ; barème brut Crédit Logement `unverified`.
- `garantie_hypotheque_ppd` (partial, official) : PPD ≈ 0,5 %, hypothèque conventionnelle ≈ 1,5 % (+ TPF 0,715 %, exonérée PTZ/PAS/conventionnés), mainlevée ≈ 0,5 %, CSI 0,10 % (min 15 €).
- `frais_dossier` (secondary) : moyenne 1 899,68 € pour 200 000 € au 2026-03-01 (119 banques, 0–2 500 €). `courtage` (secondary) : ≈ 1 500–2 500 € ou 1–1,3 %.

## 8. Investissement locatif — rapport [06](research/06-contraintes-locatif-construction.md)
Modélisé uniquement comme **économie d'impôt indicative** (tranche marginale saisie, hypothèses affichées), jamais de choix de dispositif ni de conseil.

| id | statut | validité | Points structurants |
|---|---|---|---|
| `bailleur_prive_jeanbrun` | partial | LF 2026 (loi 2026-103, art. 47) ; acquisitions/permis **2026-02-21 → 2028-12-31** | location nue ≥ 9 ans ; amortissement 80 % du prix (neuf 3,5/4,5/5,5 % ; ancien + travaux 3/3,5/4 %) ; plafond 8 000 €/an (+2 000/+4 000) ; déficit foncier 10 700 € (21 400 € jusqu'au 2027-12-31) ; plafonds de loyer social/très social **non lus** |
| `pinel` | out_of_scope | clos depuis 2025-01-01 | — |
| `denormandie` | partial | jusqu'au **2027-12-31** | 12/18/21 % (6/9/12 ans), plafonds 300 000 € et 5 500 €/m², travaux ≥ 25 % ; non cumulable avec Jeanbrun |
| `loc_avantages` | partial | jusqu'au 2027-12-31 | 15/35 % direct (20/40/65 % avec intermédiation), engagement 6 ans |
| `lmnp_lmp`, `deficit_foncier` | partial | LF 2026 ; **PLF 2027 non adopté** : plafonnement d'amortissement LMNP `unverified` | micro-BIC 50 % / 83 600 € ; LMP > 23 000 € de recettes ; plus-values : amortissements réintégrés depuis 15/02/2025 |
| `malraux`, `monuments_historiques`, `demembrement` | out_of_scope / unverified | — | — |

## 9. Construction — rapport [06](research/06-contraintes-locatif-construction.md)
- `construction_cost_sdes_eptb_2024` · implemented · official : €/m² TTC **hors terrain**, maison individuelle, SDES EPTB millésime 2024 (publié 2025-11-27) — ARA 2 063 · BFC 1 922 · Bretagne 2 010 · CVL 1 685 · Corse 2 158 · Grand Est 1 973 · HdF 1 795 · IdF 1 867 · Normandie 1 759 · N-Aquitaine 1 863 · Occitanie 1 796 · PdL 1 984 · PACA 2 156 · DROM 1 642 · **France 1 914** (118 m² en moyenne) ; terrain moyen 95 000 € / 932 m². Jeu DiDo `63b8281ec113d45936722df2` (licence `fr-lo`). EPTB 2025 non publié ; FFB/CAPEB/CERC/BT01 non consultés (`unverified`).
- `vefa_echeancier_r261_14` · implemented · official : plafonds cumulés **35 %** fondations · **70 %** hors d'eau · **95 %** achèvement · **5 %** à la remise des clés (consignable) ; dépôt de garantie ≤ 5 % (acte < 1 an) / 2 % (< 2 ans). **Maxima, pas un calendrier** : le calendrier par défaut du simulateur est une hypothèse modifiable et affichée comme telle.
- `ccmi_echeancier_r231_7` · partial : 5 % signature, 10 % permis (avec garantie de remboursement), puis 15/25/40/60/75/95 % ; 75 % et 95 % `official`, les autres `secondary` (ANIL).
- `interets_intercalaires` · partial · official : Σ mensuel (capital débloqué cumulé × taux/12) ; différé partiel (intérêts + assurance) ou total ; inclus dans le TAEG ; durées usuelles (12/36 mois) `unverified`.

## 10. Points `unverified` à reporter dans l'UI et dans chaque compte rendu
1. Coefficient familial PTZ 6/7/8+ (ANIL retenu, Service-Public diverge).
2. Majoration d'un quart du plafond « autres prêts » du PTZ ; coût/9 réel ou plafonné ; versement du PTZ ; date d'effet du zonage 2025/2026 pour les offres PTZ/PAS.
3. Coefficient des droits à prêt CEL ; taux PEL 2027 ; taux PAS/PC après novembre 2026.
4. Montants CEE ; avance % MaPrimeRénov' ampleur et MaPrimeAdapt' ; fermeture du geste 2027 ; règles MPR 2027 ; plafonds PAR+ 2026.
5. Table DMTO 2027 ; Mayotte ; émoluments VEFA ; base de la CSI ; année de valeur de la taxe d'aménagement ; majorations d'émoluments outre-mer.
6. Taux d'usure T1 2027 ; taux moyen d'assurance emprunteur ; barème brut de la caution ; frais de mainlevée.
7. Plafonds de loyer/ressources social et très social (Jeanbrun, Loc'Avantages) ; contenu du PLF 2027 (LMNP, PTZ parentalité) ; démembrement.
8. Plafonds 2027 PSLA/BRS/TVA QPV/Action Logement ; date d'effet exacte de la LF 2026 art. 95 ; régime TVA de la redevance BRS.
9. Montants officiels G1/G2/géomètre/dommages-ouvrage ; calendrier VEFA « usuel » ; durées usuelles de différé ; sources FFB/CAPEB/CERC/BT01.
10. Tous les articles de loi (Légifrance 403) : relecture humaine en M3.

## Suivi d'implémentation (2026-12-11, M2)
- `notary_emoluments_sale` → `src/rules/data/notary_emoluments_sale.json` (versions 2026-03-01 → 2028-02-29) ; évaluateur `src/rules/fees.ts`. Forfait formalités/débours 1 420 € = valeur déduite des totaux de ce document (forfait de simulateur, `secondary`, modifiable) : les cas d'or ci-dessus sont donc cohérents mais **pas indépendants** sur ce poste.
- `dmto_ancien` → `src/rules/data/dmto_ancien.json` (2026-06-01 → 2026-12-31) ; au-delà, l'évaluateur renvoie `null` (« à confirmer »). Départements 65, 73, 14, 976 : régimes particuliers **non modélisés**, résultat marqué `unverified`.
- Non implémentés : TPF neuf/VEFA, terrain à bâtir, taxe d'aménagement, garantie, dossier/courtage, intérêts intercalaires.
- `tpf_neuf_vefa` → `src/rules/data/tpf_neuf_vefa.json` + `newDwellingFees` : taxe de publicité foncière 0,715 % sur le prix HT et CSI (base TTC retenue). **Partiel** : émoluments VEFA non modélisés (règle non lue), CSI HT/TTC non tranchée ; `validFrom` = date de première vérification (2026-12-11), pas une date légale. Terrain + construction : toujours non modélisé.
- `ptz` (M3) → `src/rules/data/ptz.json` (version 2025 : offres 2025-04-01 → 2027-12-31) ; évaluateur `src/rules/ptz.ts` ; 8 cas d'or calculés à la main depuis les tableaux relevés (aucun simulateur officiel recoupé). **Non appliqué** : plafonnement par les autres prêts (conditions divergentes), coût d'opération complet (charge foncière, viabilisation, taxe d'aménagement, assurances), version 2024. Versement `closing` = `unverified`. Coefficient familial 6/7/8+ : valeurs ANIL (`secondary`). Un PTZ coché et éligible entre dans le plan comme prêt à 0 % avec différé total du capital.
- `al_pret_accession` (M3) → `src/rules/data/al_pret_accession.json` (plafonds de ressources depuis 2026-03-10) ; évaluateur `src/rules/actionLogement.ts` ; cas d'or : montant = min(30 000 €, 40 % du coût, coût moins autres concours), plafonds par zone et taille de foyer (bornes incluses, 6+ personnes avec majoration), exemple de la page officielle (113,06 € hors assurance sur 25 ans à 1 %). **Non vérifié / à confirmer** : sens exact d'« autres concours » (apport exclu), plafond « sous » ou « ≤ », assurance obligatoire non modélisée, enveloppe nationale limitée, ancien en vente HLM non modélisé, versement `secondary`. `al_pret_travaux` : pas encore implémenté.
- `eco_ptz` (M3) → `src/rules/data/eco_ptz.json` (offres jusqu'au 2027-12-31 ; `validFrom` = première vérification) ; évaluateur `src/rules/ecoPtz.ts` : montant = min(coût des travaux, plafond de la catégorie 7 000 / 15 000 / 25 000 / 30 000 / 50 000 / 10 000 €), 0 %, 15 ans (20 ans en globale), sans condition de ressources ; les travaux qu'il finance sont retirés du coût d'opération du PTZ. **Non vérifié / non modélisé** : lecture « bailleur » (usage locatif accepté), conditions de la rénovation globale saisies en une case, couplage avec MaPrimeRénov' (jusqu'à 50 000 €), éco-PTZ complémentaire sous 5 ans, versement `closing` non sourcé précisément.
- `al_pret_accession` : deux points corrigés après `verif-calculs` — aide éligible à 0 € expliquée (« rien à financer »), et un prêt Action Logement saisi à la main n'est ni compté comme « autre concours » ni ajouté une seconde fois au plan.
- `maprimerenov_ampleur` (M3) → `src/rules/data/maprimerenov_ampleur.json` (depuis 2026-02-23, sans fin) ; évaluateur `src/rules/maprimerenov.ts` : catégorie de revenu (RFR N-1, Île-de-France ou non, 1 à 5 personnes + majoration par personne en plus), montant = taux (80/60/45/10 %) × min(travaux HT, 30 000 € pour 2 classes ou 40 000 € dès 3 classes) ; conditions : résidence principale, existant de plus de 15 ans, DPE E/F/G avant travaux, gain ≥ 2 classes, ≥ 2 postes d'isolation, RGE, pas de chauffage fossile conservé (maison). Versée après travaux : **avance de trésorerie affichée, jamais déduite de l'emprunt**. **Non vérifié / non modélisé** : barème de ressources lu sur une seule page pour 2 à 5 personnes (seul le seuil d'une personne est recoupé), composition de l'Île-de-France (fait géographique), plafond du total des aides en % du TTC, prise en charge de Mon Accompagnateur Rénov', pourcentage d'avance, étape 2, règles 2027 (budget voté, règles non confirmées), DPE : coefficient électricité 1,7 au 2027-01-01. `maprimerenov_geste` : non implémenté (fermeture 2027 rapportée par la presse seulement).
- `eco_ptz` : après `verif-calculs` (aucun écart de calcul), le montant est plafonné au budget travaux du projet. Non sourcé : la règle de plafonnement du coût d'opération du PTZ à 25 % de travaux après retrait de l'éco-PTZ.
- `al_pret_travaux` (M3) → `src/rules/data/al_pret_travaux.json` (directive applicable au 2025-11-20) ; évaluateur `src/rules/actionLogementWorks.ts` : montant = min(coût des travaux, 10 000 €), 1,5 % fixe, jusqu'à 10 ans (89,79 €/mois sur 10 ans, recalculé en Python Decimal ; 173,10 €/mois sur 5 ans). Versé sur factures après travaux : **somme à avancer, jamais déduite de l'emprunt, échéances non incluses dans le plan** (limite connue). **Non vérifié / non modélisé** : type de travaux (une seule case déclarative), plafond de capital restant dû cumulé avec le prêt accession (10 000 €), assurance facultative, plafond de ressources (non bloquant en dossier individuel), qualité de primo-accédant (non exigée par la source lue).
- Après `verif-calculs` (MaPrimeRénov' + prêt travaux Action Logement, aucun écart de calcul) : (1) MaPrimeRénov' hors métropole (97x, 98x) → « à confirmer », jamais de montant ; (2) travaux de la prime plafonnés au budget travaux du projet, et avance de trésorerie cumulée plafonnée aux travaux ; (3) mensualité du prêt travaux Action Logement ajoutée à la charge du taux d'endettement (`postWorksMonthly`), sans toucher au plan, au coût du crédit ni au TAEG (approximation prudente, signalée à l'écran).
- `pel_loan` (M3) → `src/rules/data/pel_loan.json` (taux par date d'ouverture, 92 000 € max, 2 à 15 ans) ; évaluateur `src/rules/pel.ts` : capital dont les intérêts d'une annuité sur la durée choisie égalent 2,5 × droits à prêt (linéaire en capital : intérêts = capital × (n × facteur − 1)), arrondi à l'euro-centime inférieur, plafonné à 92 000 € ; cas d'or recalculés en Python Decimal (ex. droits 2 000 €, 3,20 %, 15 ans → 19 198,71 € ; 134,44 €/mois). Le PEL choisi réduit le reste à emprunter et compte comme « autre concours » pour Action Logement. **Non vérifié / non modélisé** : droits à prêt saisis (non estimés), plans ouverts avant le 2003-08-01 (taux non lu → « à confirmer »), prime d'État et taux d'usure des plans d'avant 2018, minimum de 5 000 € appliqué seulement aux plans de 03/2011 à 12/2017, délai d'utilisation (1 an après clôture, 5 ans après l'échéance) en une seule case, parts de SCPI (× 1,5), cession des droits, CEL (coefficient des droits `unverified`, non implémenté), cumul PEL + CEL à 92 000 €, interprétation exacte du calcul par la banque (arrondis).
- `pel_loan` après `verif-calculs` (34 cas identiques) : le capital est abaissé de quelques centimes au besoin pour que les intérêts réels de l'échéancier arrondi ne dépassent jamais 2,5 × droits (ex. 1 500 € / 2,95 % / 12 ans : 19 879,30 € au lieu de 19 879,43 €, vérifié par recherche indépendante en Python Decimal) ; la mensualité du prêt travaux Action Logement est affichée même sans prêt bancaire.
- `financing_costs` (M2) → `src/rules/data/financing_costs.json` (`confidence: secondary`, validFrom 2026-12-11 = première vérification) ; helpers `src/rules/financingCosts.ts` ; intégration `src/engine/compute.ts` (`financingCosts`). Garantie estimée = taux indicatif × capital des prêts de type « Prêt bancaire » : caution ≈ 0,6 % (coût net après restitution du FMG, CCSF), PPD ≈ 0,5 %, hypothèque conventionnelle ≈ 1,5 % (ordres de grandeur CCSF, pas un barème) ; remplaçable par le montant réel de l'offre. La garantie dépendant du capital emprunté, qui dépend des frais, le plan est résolu par point fixe entier (ex. 250 000 €, apport 30 000 €, caution : 1 327,97 € ; avec dossier 1 500 € et courtage 2 000 € : 1 349,09 €, vérifié en Python Decimal). Les frais de financement s'ajoutent au besoin de financement, jamais au coût du projet. TAEG : garantie + frais de dossier inclus, courtage exclu (3,5567 % → 3,7058 % dans l'exemple). **Non vérifié / non modélisé** : taxe de publicité foncière (0,715 %) et CSI possiblement déjà comprises dans l'ordre de grandeur de l'hypothèque, mainlevée, exonération de TPF pour PTZ/PAS/prêts conventionnés, barème brut de Crédit Logement (non publié), garantie des prêts aidés (hypothèse : non garantis), frais de dossier plafonnés à 500 € pour le PAS, inclusion du courtage dans le TAEG si le prêteur l'impose, plafond des frais de dossier. Les moyennes de marché (dossier 1 899,68 € pour 200 000 € au 01/03/2026 ; courtage forfaitaire 1 500 à 2 500 €) ne sont affichées qu'à titre indicatif, jamais appliquées d'office.
- `financing_costs` après `verif-calculs` (14 scénarios de point fixe, TAEG à 0,00004 point) : le coût du crédit inclut désormais la garantie et les frais de dossier (SPEC §5.1 point 3), le courtage est affiché à part comme dans le TAEG (écart assumé avec la SPEC, qui range tous les « frais » dans le coût du crédit : à trancher) ; un reste à emprunter sans prêt « reste à financer » pour le couvrir est signalé à l'écran ; le taux estimé n'est plus renvoyé quand un montant de garantie est saisi. Point connu : le point fixe de la garantie n'est pas toujours unique (g et g+1 dans ~0,7 % des cas) ; le moteur retient la plus petite valeur.


## Contrôle des sources au 2026-12-11 (navigateur)
Relu : PTZ (ANIL « offres depuis le 1er avril 2025 » + Service-Public F10871 vérifié le 15/09/2026), éco-PTZ (F19905, 01/09/2026), MaPrimeRénov' Rénovation d'ampleur (F35083, 01/09/2026, deux tableaux de ressources), PEL (F16142), Action Logement (taux, prêt accession), droits de mutation (liste des 101 départements au 01/06/2026), frais de notaire (Service-Public A18834 + tarif 2026), HCSF (aucune modification en 2026 trouvée), TPF du neuf (impots.gouv.fr).
Écarts constatés : lien TPF mort (corrigé) ; aucun écart de valeur dans les données relues. Hors périmètre actuel : taux d'usure (5,40 % pour les prêts à taux fixe de 20 ans et plus au T4 2026 selon la presse, à lire sur la Banque de France), PTZ « ancien » élargi aux zones A bis, A et B1 pour les moins de 35 ans (amendement au budget 2027, non voté), table DMTO 2027.
Non relus à la source : arrêté du 25 février 2026 (Légifrance 403), décision HCSF, rapport CCSF, barèmes de garantie Crédit Logement.

### Taux d'usure (ajouté le 2026-12-11)
`usury_immobilier` → `src/rules/data/usury_immobilier.json`, évaluateur `src/rules/usury.ts`. Source officielle lue : Banque de France, « Taux d'usure 2026-Q4 » (applicable au 1er octobre 2026) : taux fixe < 10 ans 4,09 %, 10 à < 20 ans 4,68 %, 20 ans et plus 5,40 % (variable 5,52 % : non modélisé). Alerte indicative dans le tableau des durées : taux effectif des seuls prêts bancaires (intérêts, assurance, garantie, frais de dossier et **courtage**, art. R314-4 cité par la Banque de France) comparé au plafond de la durée du prêt bancaire le plus long. Valeurs de test recalculées en Python Decimal (240 339,95 €, 240 mois, 5,20 % nominal : 5,3257 % ; avec 3 000 € de courtage financé : 5,4829 %). **Non couvert** : trimestres autres que le 4e 2026 (« à confirmer », aucune alerte), taux variables, seuil 75 000 € / 100 000 € entre crédit immobilier et crédit de trésorerie, comparaison prêt par prêt.

## Taux proposés à l'ajout d'un prêt (2026-12-12)
- `loan_rate_averages` → `src/rules/data/loan_rate_averages.json`, accès `src/rules/loanDefaults.ts`. Source officielle lue : Banque de France, « Taux d'usure 2026-Q4 », colonne **taux effectif moyen pratiqué au 3e trimestre 2026** (prêts à taux fixe) : < 10 ans **3,07 %**, 10 à < 20 ans **3,51 %**, ≥ 20 ans **4,05 %**. Confiance **secondaire** : ce sont des taux *effectifs* (frais, assurance, garantie compris), un peu au-dessus du taux nominal affiché par une banque. Valide du 2026-10-01 au 2026-12-31 ; au-delà, aucun taux n'est proposé (« à confirmer »).
- `borrower_insurance_default` → `src/rules/data/borrower_insurance_default.json` : **0,30 %** du capital initial par an, confiance **secondaire**. Aucune source officielle ni API publique d'un taux moyen d'assurance emprunteur trouvée. Trois pages non officielles concordantes sur l'ordre de grandeur : Meilleurtaux 2026 (non-fumeur : 0,10 % à 25 ans, 0,13 % à 35 ans, 0,24 % à 45 ans, 0,47 % à 55 ans), Macif/Securimut 2025 (< 35 ans 0,10 à 0,40 % ; 35-50 ans 0,20 à 0,60 %), Selectra (0,15 % à 25-35 ans ; 2,09 % au-delà de 60 ans). Le taux réel dépend surtout de l'âge : à remplacer par le contrat.
- **API** : Banque de France Webstat (séries MIR1) ne s'obtient que via un « developer portail » avec compte et clé ; ses séries sont par tranche de montant ou de durée de fixation, pas par durée de prêt. Aucune API sans clé n'a été trouvée pour les taux par durée : la page HTML du taux d'usure reste la source, relue à la main chaque trimestre (règle projet : pas de clé ni de backend).

## Relecture PTZ / éco-PTZ (2026-12-12)
- **PTZ** (Service-Public F10871, F34966 neuf et ancien, ANIL offres 2025) : plafonds de revenus par zone et nombre de personnes recoupés avec nos tranches × coefficients (identiques, y compris 6/7/8+ personnes : divergence levée) ; coût d'opération ÷ 9, ancien en B2/C avec travaux ≥ 25 %, DPE D ou moins de 331 kWh/m², un seul PTZ par opération, complément d'au moins un prêt, cumul avec l'Anah depuis le 2025-03-21 : conformes. Tranches de durée (25/20/15/10 ans, différé 10/8/2/0) : conformes à ANIL.
- **Durée automatique** : fixée par la tranche ; le simulateur prend la plus longue autorisée (0 % : mensualité minimale, aucun coût), la raccourcit si les autres prêts sont plus courts (ANIL, niveau secondaire, `ptz_shortened`). La réduction volontaire de 2 ans n'est jamais utilisée : elle ne ferait qu'alourdir la mensualité.
- **Éco-PTZ** (Service-Public F19905) : plafonds, conditions, absence de condition de ressources conformes. Durée : 15 ans maximum sur la page ; 20 ans pour la rénovation globale non retrouvés : à confirmer.


### `differe_prets_standards` · implemented (indicatif) · unverified
Différé d'amortissement des prêts bancaires (ADR-027) : partiel (intérêts + assurance) ou total (assurance, intérêts capitalisés), 12 à 24 mois en VEFA, jusqu'à 36 mois selon des courtiers (non officiel). **Non vérifié** : (1) le loyer entre-t-il dans les 35 % ? plan-immobilier.fr dit non (taux d'effort HCSF = charges de crédit), Pretto dit oui (loyer + mensualités) : traité par une option par simulation ; (2) calcul du ratio pendant le différé (intérêts intercalaires comptés selon Pretto) ; (3) remboursement anticipé pendant le différé et indemnités ; (4) plafond de durée du différé. Sources lues le 2026-12-12 : Pretto « différé d'amortissement » et « prêt immobilier VEFA », plan-immobilier.fr « taux d'effort » ; SeLoger : 403 ; décision HCSF non lue à la source.


### Différé de remboursement par aide · constat du 2026-12-12 · secondary
Question : quelles aides permettent légalement un différé ? Lu : Service-Public F19905 (éco-PTZ), ANIL « éco-prêt à taux zéro », Service-Public F16142 (PEL), actionlogement.fr « le prêt accession », ANIL « prêt accession Action Logement », Service-Public F10871 (PTZ). Les pages longues (éco-PTZ, ANIL, PTZ) n'ont été lues qu'en partie ; le reste vient d'un résumé, donc `secondary`.
- **PTZ** : différé prévu, **imposé par la tranche de revenus** (10, 8, 2 ou 0 an, déjà dans `ptz.json`), jamais inférieur à 2 ans quand il existe ; ce n'est pas un choix libre de l'emprunteur. Déjà modélisé.
- **Éco-PTZ, prêt PEL/CEL, prêt accession Action Logement** : **aucun différé mentionné** (durées seules : 15/20 ans, 2 à 15 ans, 25 ans max). Non modélisé : aucune règle ne l'autorise dans les sources lues. À reconfirmer auprès de l'établissement prêteur ; non lues : fiche CEL F16139 et pages des prêts travaux Action Logement.
- Un différé obtenu hors de ces règles (prêt de collectivité, d'employeur, offre particulière) relève de l'offre de prêt, pas d'une règle du simulateur.


### Différé du prêt accession Action Logement · 2026-12-12 · unverified (présomption demandée)
Source ajoutée : [Informations générales sur les crédits à la consommation](https://www.actionlogement.fr/informations-generales-sur-les-credits-a-la-consommation), section 7 : le contrat « peut prévoir une période de différé d'amortissement » (type, durée maximale et conditions non précisés ; renvoi à la FIPEN et à l'offre). Cette page présente le prêt travaux, l'avance Loca-Pass (différé de 3 mois max dans son exemple) et le prêt LPE ; **elle ne mentionne pas le prêt accession**. Sur demande du propriétaire du projet, le simulateur **présume** que le prêt accession est différable et le signale par un avertissement (`optionalDeferral` dans `al_pret_accession.json`, étape `al.step_deferral`, notice « différé présumé »). Il prend le différé du projet (partiel/total, durée avant emménagement) et n'agit que si les prêts démarrent avant l'emménagement. Le prêt travaux Action Logement (remboursé après travaux) n'est pas concerné.
