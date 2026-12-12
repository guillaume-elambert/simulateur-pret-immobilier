# ADR 025 — Exploration unique des sous-simulations de chaque durée

Statut : accepté (remplace les ADR 023 et 024)

## Contexte
Les ADR 023 et 024 ajoutaient les alternatives de financement et le choix automatique des aides comme des calculs séparés, chacun relancé à part, et laissaient à l'utilisateur la possibilité de forcer une liste d'aides. Le choix « retenu dans le plan » entrait en contradiction avec un moteur capable de tester toutes les possibilités.

## Décision
- Une seule exploration par simulation (`searchPlan`, `src/engine/compute.ts`). Pour chaque durée comparée, elle génère des sous-simulations en faisant varier : les combinaisons de prêts aidés (PTZ, Action Logement, PEL, éco-PTZ), les durées automatiques du PEL et d'Action Logement (grille de quelques valeurs), et la répartition du montant à emprunter (un prêt saisi seul, ou deux prêts mélangés jusqu'à la limite de mensualité). Étapes : combinaisons d'aides à durées par défaut, puis durées pour la meilleure combinaison de chaque durée, puis répartitions pour le meilleur plan de chaque durée.
- Pour chaque durée on garde les trois meilleures (`Computation.options[years]`) ; la première est la ligne du tableau « Comparaison par durée » (`Computation.rows`). Les mêmes options sont proposées dans « Répartition des prêts et mensualités » ; l'option choisie est recalculée en détail (`option.sim` : aides explicites, durées figées) pour le reste de la page, sans nouvelle exploration.
- Ordre (`compareRows`, `src/engine/ratios.ts`) : d'abord les plans viables (aucune alerte, rien au-dessus de la limite de mensualité), le moins cher sur toute la vie du crédit en premier ; ensuite les plans les plus proches des limites (plus petit écart relatif des alertes, puis moins de capital hors limite, puis coût).
- L'utilisateur ne choisit plus les aides : la section « Aides » est indicative (montants pris en compte, raisons d'éligibilité), sans interrupteur. Une ancienne liste `selectedAids` enregistrée est ignorée (`autoInput`). Le moteur accepte toujours une liste explicite : c'est ce qui décrit une sous-simulation.
- Le calcul peut durer quelques secondes avec le lissage : il tourne dans un Web Worker (`src/engine/worker.ts`) ; les pages le lisent par `useComputation` / `useSummaries` (`src/ui/engineClient.ts`) et affichent « Calcul en cours… ». Sans Worker (tests), le calcul est synchrone.

## Alternatives écartées
- Garder le choix manuel des aides : contredit la recherche automatique.
- Exploration complète du produit cartésien (toutes les durées PEL × Action Logement × répartitions) : plusieurs milliers de calculs ; la grille et l'exploration par étapes en gardent une centaine.

## Conséquences
Le résultat est une heuristique en trois étapes, pas un optimum prouvé ; les grilles de durées (pas de 4 ans) peuvent manquer l'optimum exact. Les répartitions proportionnelles autres que « un prêt seul » ou « mélange à la limite » ne sont pas explorées.
