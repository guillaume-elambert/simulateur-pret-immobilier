# ADR 030 — Page de résultats : plan retenu, décisions expliquées, différés réglables par prêt

Statut : accepté

## Contexte
La page de résultats empilait une quinzaine de blocs (7 000 px) dans l'ordre où les fonctions avaient été ajoutées : frais, aides, tableau des durées, options avancées, fenêtre avant emménagement, prêts, graphiques, saisie. Elle donnait beaucoup de chiffres mais peu de raisons : pourquoi cette durée, pourquoi cette aide écartée, pourquoi ce différé. Les réglages de différé étaient éclatés (éditeur, « Options avancées », tableau d'aides) et un seul réglage commun s'appliquait à tous les prêts bancaires.

## Décision
**Lecture en trois temps.** Le plan retenu d'abord (phrase de synthèse, limites respectées ou non, trois montants), puis les raisons, puis le détail replié.

1. **Plan retenu** : « 27 ans, 1 421 € par mois au plus haut », badge dans/au-dessus des limites, composition des prêts, endettement, différé. Filet sage (limites tenues) ou ambre (dépassées).
2. **Décisions prises** (`src/ui/results/decisions.ts`, fonction pure) : durée retenue et durées écartées avec leur motif, chaque aide retenue / non retenue (avec le surcoût mesuré sur une alternative de la même durée quand elle existe) / à vérifier / non éligible, durées automatiques PEL et Action Logement, répartition entre prêts, différé retenu (automatique ou réglé), lissage, tolérance. Chaque ligne a une marque d'état (pleine = retenu, creuse = écarté, triangle = à surveiller, i = information) et un lien « Modifier » qui fait défiler vers le bloc concerné. Les liens sont des boutons : le routage utilise le hash.
3. **Différés** (`DeferralsCard`) : un seul encart. Il liste toutes les aides qui peuvent être différées (PTZ : imposé par la tranche de revenus, non modifiable ; prêt accession Action Logement : présumé, ADR 029) et chaque prêt bancaire saisi. Réglage par ligne : Auto / Aucun / Partiel / Total + durée en mois, et ce que le plan affiché retient (avec l'origine : règles, réglé ici, saisi avec le prêt, choix automatique, réglage commun). Sous la liste : la fenêtre avant emménagement et le réglage commun (mêmes champs que l'éditeur), le résultat sur le plan affiché, le lissage et la tolérance.
4. **Durées** : tableau de comparaison, sélecteur de durée, alternatives. **Détail du plan** : prêts, répartition, mensualité année après année.
5. **Repliés** (`Disclosure`) : aides (éligibilité, étapes, sources), frais (notaire + financement), graphiques, données saisies. Une barre de navigation collante (`ResultsNav`) mène à chaque section et marque celle qui est lue.

**Moteur.** `bankDeferral.items` (`src/domain/simulation.ts`) : réglage par prêt, clé = id du prêt bancaire saisi ou `aid:<id>`, valeur `{kind: 'none'|'partial'|'total', months?}`. Priorité : réglage par prêt > différé du prêt > différé du projet (`kind`/`months` ou exploration automatique, ADR 028). Le différé que les règles imposent (PTZ) n'est pas modifiable. Chaque ligne de prêt d'un résultat porte `deferral {kind, months, source}` ; `deferralWindow.kind` peut valoir `mixed`. La signature de dédoublonnage des alternatives compare les différés effectifs de chaque prêt (sinon trois alternatives identiques apparaissent quand tous les prêts sont réglés à la main).

**Éditeur.** Le bloc « Avant l'emménagement » n'y garde que la fenêtre (mois, charges) ; le choix du différé de chaque prêt et de chaque aide se fait sur la page des résultats (`BankDeferralFields compact`).

## Alternatives écartées
- Garder l'ordre actuel et seulement replier des blocs : n'explique pas les décisions.
- Un différé par prêt saisi dans l'éditeur : le bon moment pour le régler est quand on voit le plan et ses conséquences.
- Onglets sur la page des résultats : empêchent l'impression et la lecture d'une traite ; la navigation collante suffit.
- Calculer les raisons côté moteur : elles sont déjà déductibles des lignes et des alternatives ; un journal de décisions dans le moteur dupliquerait la logique de classement.

## Conséquences
- Le surcoût d'une aide écartée n'est affiché que si une des trois meilleures alternatives de la durée la retient ; sinon la raison reste générale.
- Un nouveau champ de saisie (`items`) est additif (migration inutile : champ optionnel).
- Le différé réglé à la main sur un prêt peut dépasser ce qu'une banque accorde (36 mois max, règle non vérifiée, ADR 027).
