# ADR 021 — Charte graphique et composants communs de l'interface

Statut : accepté

## Contexte
L'interface avait grossi écran par écran : des dizaines de valeurs d'espacement (0,2 à 3 rem), quinze tailles de texte, des rayons variés, et des motifs recopiés dans les pages (`<p className="muted stat-sub">`, `<Card flush className="table-scroll"><table>`, `<h3 className="sub-title">`, écrans vides écrits à la main).

## Décision
- Échelles de tokens (`--space-*`, `--text-*`, `--radius-*`, `--control-h`, `--page-max`) dans `src/ui/tokens.css`, avec les couleurs et les thèmes. `styles.css` ne contient plus de valeur d'espacement, de texte ou de rayon en dur.
- Composants génériques ajoutés au kit : `Note`, `Hint`, `SubTitle`, `DataTable`, `KeyValueCard`, `SectionTitle`, `EmptyState`, `Stack`, et `Card` accepte `title` / `note`. Les pages les utilisent à la place des classes ad hoc.
- Fil d'Ariane sur toutes les pages hors accueil (corbeille et stockage s'y ajoutent).
- Documentation et règles d'usage : `docs/charte-graphique.md`.

## Alternatives écartées
- Framework CSS utilitaire (Tailwind) : déplace le problème dans le JSX et alourdit la chaîne de build pour une application de cette taille.
- Garder les classes ad hoc et se contenter d'un guide : n'empêche pas la dérive.

## Conséquences
Quelques écarts visuels de quelques pixels (les valeurs voisines sont ramenées au cran le plus proche). Les nouveaux écrans se composent avec le kit ; une nouvelle valeur de mise en page demande d'ajouter un cran à l'échelle, pas une valeur locale.
