# ADR 029 — Différé présumé du prêt accession Action Logement

Statut : accepté (hypothèse `unverified`, signalée à l'utilisateur)

## Contexte
Action Logement indique, pour ses crédits à la consommation (section 7 de ses informations générales), que le contrat « peut prévoir » un différé d'amortissement, sans type ni durée maximale. La page ne parle pas du prêt accession. Le propriétaire du projet demande de partir du principe que les prêts Action Logement sont différables, avec une alerte sur l'incertitude.

## Décision
- `al_pret_accession.json` porte `optionalDeferral: true`, avec la source et une note qui dit ce que la page ne couvre pas. Aucun chiffre réglementaire n'est ajouté (ni durée ni type).
- L'évaluateur expose `loan.optionalDeferral` et une étape explicative. Le moteur applique à ce prêt le différé du projet (manuel, ou l'un des trois candidats de l'ADR 028) quand les prêts démarrent avant l'emménagement.
- Les résultats affichent une alerte « différé présumé » dans la carte « Avant l'emménagement » dès qu'un prêt aidé reçoit un différé par présomption (`deferralWindow.assumedDeferralAids`).
- Le remboursement anticipé du surplus (ADR 027) ne vise que les prêts bancaires.

## Alternatives écartées
- Un différé de durée propre à Action Logement : aucune source ; le différé du projet est le seul paramètre connu.
- Ne rien changer : écarté à la demande du propriétaire.

## Conséquences
- Un plan peut retenir un différé du prêt Action Logement qu'Action Logement n'accorde peut-être pas. L'alerte le dit ; à confirmer dans la FIPEN et l'offre.
