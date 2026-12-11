---
name: aides-immo-fr
description: Ajouter, mettre à jour ou vérifier une règle d'aide, de prêt aidé, de frais ou de barème immobilier français (PTZ, Action Logement 1 %, éco-PTZ, MaPrimeRénov', CEE, PEL, frais de notaire, droits de mutation, taxe d'aménagement, zonage ABC, limites HCSF, taux d'usure). À utiliser dès qu'une valeur réglementaire est ajoutée, modifiée ou contrôlée dans le simulateur. Ne jamais écrire un montant, plafond, taux ou condition réglementaire sans passer par ce skill.
---

# Règles d'aides immobilières (France)

Les règles changent chaque année et plusieurs fois par an. Ta mémoire n'est pas une source. Chaque valeur doit venir d'une source officielle lue pendant cette tâche.

## Workflow (dans l'ordre)

1. **Cadrer** : quelle aide ou quel barème, pour quelle date de référence (par défaut aujourd'hui), pour quels usages (principale/secondaire/locatif).
2. **Chercher** dans les sources de `references/sources.md`, en commençant par les textes officiels et les sites ministériels. Lis la page elle-même (WebFetch), pas seulement l'extrait d'un moteur de recherche. Les sites de courtiers ou de banques servent uniquement de recoupement.
3. **Relever** pour chaque règle : conditions d'éligibilité, paramètres chiffrés (par zone, par taille de foyer, par tranche de revenus), calcul, durée et différé le cas échéant, moment du versement, cumul et exclusions, dates de début et de fin.
4. **Écrire la donnée** dans `src/rules/data/<id>.json` selon le schéma ci-dessous. Un nouveau millésime = une **nouvelle entrée** dans `versions[]`, sans modifier l'ancienne.
5. **Écrire l'évaluateur** (si nouvelle logique) dans `src/rules/` : fonction pure qui retourne `{ eligible, amount, reasons[], steps[], sources[], confidence, paidAt }`.
6. **Tester** : au moins 3 cas d'or par aide (éligible, non éligible par chaque condition clé, cas limite). Chaque cas note son origine (simulateur officiel, exemple d'un texte, calcul à la main) et la date. Cas à ne pas oublier : zone la plus favorable et la moins favorable, revenu juste sous et juste au-dessus d'un plafond, foyer de 1 et de 5+ personnes, neuf et ancien, usage secondaire.
7. **Mettre à jour** `docs/rules-inventory.md` (statut, source, `verifiedAt`).
8. **Lancer** le sous-agent `verif-calculs` sur les cas modifiés.

## Schéma d'une règle (JSON)

Les valeurs ci-dessous sont des marqueurs. Elles doivent être remplacées par des valeurs sourcées. Une valeur absente reste `null` avec `confidence: "unverified"`.

```jsonc
{
  "id": "ptz",
  "kind": "loan",                     // loan | grant | tax_relief | cost_table | constraint
  "label": { "fr": "<à renseigner>", "en": "<to fill>" },
  "versions": [
    {
      "validFrom": "YYYY-MM-DD",
      "validTo": null,
      "verifiedAt": "YYYY-MM-DD",
      "confidence": "official",       // official | secondary | unverified
      "sources": [{ "title": "<texte>", "url": "<URL lue>", "retrievedAt": "YYYY-MM-DD" }],
      "eligibility": {
        "usage": ["principal"],
        "firstTimeBuyer": null,
        "propertyCondition": ["new", "existing_with_works"],
        "propertyType": ["individual", "collective"],
        "zones": ["A_bis", "A", "B1", "B2", "C"],
        "incomeCeilings": { "<zone>": { "<occupants>": null } }
      },
      "parameters": { },
      "cumulWith": [],
      "excludes": [],
      "paidAt": "closing"            // closing | after_works | monthly | tax_year
    }
  ]
}
```

## Niveaux de confiance
- `official` : lu sur un texte officiel ou un site de l'administration à jour.
- `secondary` : confirmé par au moins deux sources sérieuses non officielles, officiel introuvable.
- `unverified` : non confirmé. Affiché comme tel dans l'UI et listé dans ton compte rendu.

## Pièges connus (à vérifier à chaque fois)
- Revenu à utiliser (RFR de quelle année, coefficient familial, nombre de personnes occupantes).
- Définition du « neuf », de l'« ancien avec travaux » (part minimale des travaux dans le coût total) et du primo-accédant (et ses exceptions).
- Communes à régime particulier (outre-mer, Paris/Lyon/Marseille, communes nouvelles).
- Une aide à la rénovation n'est pas une aide à l'achat : elle exige souvent un logement de plus de 15 ans, une résidence principale et des travaux éligibles réalisés par des professionnels qualifiés.
- Versement différé (subvention payée après travaux) : l'avance de trésorerie doit apparaître dans le plan de financement.
- Dispositifs suspendus, plafonnés ou remplacés en cours d'année : tout dispositif a un `validTo` possible.
- Les taux départementaux des droits de mutation et les valeurs forfaitaires de taxe d'aménagement changent chaque année.

## Compte rendu attendu
Liste des règles ajoutées ou modifiées avec source et date, des cas d'or ajoutés, et de tout ce qui reste `unverified`, avec la raison.
