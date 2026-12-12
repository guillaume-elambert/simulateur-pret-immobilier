# Charte graphique de l'interface

Source de vérité des valeurs : `src/ui/tokens.css` (couleurs, thèmes, échelles). Les composants vivent dans `src/ui/kit/`. Les pages et les champs composent ces briques ; elles n'écrivent ni espacement, ni taille de texte, ni rayon en dur.

## Échelles (variables CSS)

| Jeu | Variables | Usage |
| --- | --- | --- |
| Espacements | `--space-1` 0,25 · `-2` 0,5 · `-3` 0,75 · `-4` 1 · `-5` 1,25 · `-6` 1,5 · `-7` 2 · `-8` 3 rem | `gap`, `padding`, `margin` uniquement |
| Texte | `--text-xs` 0,75 · `-sm` 0,875 · `-md` 1 · `-lg` 1,15 · `-xl` 1,5 · `-2xl` 1,75 · `-3xl` 2 rem | `font-size` uniquement |
| Formes | `--radius` (cartes), `--radius-sm` (champs, boutons), `--radius-pill` | `border-radius` |
| Gabarit | `--control-h` (hauteur des champs), `--page-max` (largeur de page) | |
| Couleurs | `--bg --surface --input --primary --fg --muted --sage --amber --red --blue --border` | thèmes clair/sombre dans `tokens.css` |

Règle : aucune valeur en `rem` ou `px` pour un espacement, une taille de texte ou un rayon dans `styles.css` ; on prend le cran de l'échelle le plus proche.

## Composants du kit (`src/ui/kit`)

- Pages : `PageHeader` (fil d'Ariane sur toutes les pages sauf l'accueil, titre, sous-titre, actions), `SectionTitle` (h2), `Section` (bloc repliable de l'éditeur), `Stepper`.
- Surfaces : `Card` (`title`, `note`, `flush`, `subtle`), `Disclosure` (carte repliable avec résumé d'une ligne, pour le détail), `EmptyState`, `Notice`, `Badge`, `Stat`.
- Tableaux : `DataTable` (carte + défilement + `.table`), `KeyValueTable` / `KeyValueCard` (libellé, détail, montant).
- Textes : `Note` (texte secondaire), `Hint` (aide d'un champ, `wide` pour toute la ligne), `SubTitle` (intertitre de formulaire).
- Mise en page : `Stack` (rythme vertical standard), classes `row`, `between`, `wrap`, `grid cards`, `form-grid`.
- Saisie : `Field`, `TextField`, `NumberField`, `MoneyField`, `SelectField`, `ToggleGroup`, `AutoToggle` (+ `AutoYears` dans `fields.tsx`), `TriState`, `Switch`, `Button`, `Menu`.

Règles d'usage
1. Un texte secondaire est un `Note`, jamais `<p className="muted">` ni `stat-sub`.
2. Un tableau de données est un `DataTable`, jamais une `<table>` dans une `Card` écrite à la main.
3. Un titre de carte passe par `Card title`, un titre de bloc de page par `SectionTitle`.
4. Un écran vide est un `EmptyState`.
5. Une valeur que le simulateur peut choisir seul se règle avec `AutoToggle` (« Auto » / « Non » + saisie dans la pastille), pas avec Oui/Non et un champ grisé.
6. Rythme vertical : dans une carte titrée et dans une ligne d'aide, les blocs sont séparés par `--space-2` ou `--space-3` (règles en fin de `styles.css`) ; ne pas ajouter de marges ponctuelles dans les pages.
7. Toute chaîne vient de `src/i18n` (FR + EN).

## Page de résultats (ADR 030)
Ordre de lecture : plan retenu, décisions expliquées, différés réglables, durées, détail du plan, puis blocs repliés (`Disclosure`). Les marques d'état d'une décision encodent l'information (pleine = retenu, creuse = écarté, triangle = à surveiller, i = information), jamais la décoration. Les liens internes de la page sont des boutons qui font défiler (le hash appartient au routeur) ; les blocs `grid` d'une page étroite déclarent `grid-template-columns: minmax(0, 1fr)` pour ne pas dépasser l'écran.

## Recalcul après modification
Un seul mécanisme : `useComputations(jobs, EDIT_SETTLE_MS)` (`src/ui/engineClient.ts`). Le recalcul ne démarre que lorsque les données de la simulation sont restées identiques pendant 600 ms ; toute modification (saisie, curseur, interrupteur, bouton) relance l'attente. La simulation est enregistrée immédiatement, seul le recalcul attend, et les anciens résultats restent affichés entre-temps. Les premiers calculs d'une page et les résultats déjà en cache ne sont pas retardés. Ne pas ajouter de délai propre à un champ.
