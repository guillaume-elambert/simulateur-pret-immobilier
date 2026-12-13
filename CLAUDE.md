# Simulateur d'achat immobilier (France)

SPA 100 % front, hébergée sur GitHub Pages. Elle simule le coût d'un achat ou d'une construction, estime les aides (PTZ, Action Logement 1 %, éco-PTZ, MaPrimeRénov'…) et compare les plans de financement sur 10 à 27 ans. Les simulations sont multiples et comparables. Elles sont stockées dans le navigateur ou dans une base hébergée par l'utilisateur, avec synchro temps réel.

**Source de vérité fonctionnelle : `docs/SPEC.md`.** Lis-la avant toute tâche structurante.
Décisions techniques : `docs/adr/`. Inventaire réglementaire : `docs/rules-inventory.md`.

## Langues
- Échanges avec l'utilisateur et documentation : français.
- Code, identifiants, commits (Conventional Commits) : anglais.
- UI : i18n FR + EN dès le premier écran. Aucune chaîne en dur dans les composants.

## Commandes
`pnpm dev` · `pnpm build` · `pnpm typecheck` · `pnpm lint` · `pnpm test` · `pnpm format` · `pnpm snapshot` (régénère `public/data/communes.json` depuis geo.api.gouv.fr et la dernière liste du zonage ABC de data.gouv.fr ; lancé aussi avant `pnpm build`, sans échec si le réseau manque) · `pnpm test:e2e` (Playwright, voir ci-dessous). Base path : variable `VITE_BASE` (défaut `/`).

### Tests de bout en bout
`pnpm test:e2e` lance Vite et pilote un vrai navigateur. Les scripts de démarrage téléchargent la dernière version stable de chaque outil (`scripts/latest-release.sh`, API GitHub ; `SQLD_VERSION`, `SUPABASE_CLI_VERSION` ou `PB_VERSION` pour la figer) et vérifient son checksum publié. Les scénarios « base hébergée » exigent un PocketBase jetable (`PB_URL`, `PB_ADMIN_EMAIL`, `PB_ADMIN_PASSWORD`, comme pour `src/storage/pocketbase`) et sont ignorés sans lui. Les scénarios « base libSQL » exigent un `sqld` jetable (`LIBSQL_URL`, `LIBSQL_TOKEN`, et `LIBSQL_TOKEN_RO` pour les cas en lecture seule ; `bash scripts/start-sqld.sh` le télécharge, vérifie le binaire et l'exporte, voir son en-tête pour macOS) et sont ignorés sans lui. Les scénarios « base Supabase » exigent une pile locale jetable (`SUPABASE_URL`, `SUPABASE_ANON_KEY` = clé publique, `SUPABASE_DB_URL`, et `psql`; `bash scripts/start-supabase.sh` télécharge la CLI officielle, vérifie son checksum, démarre la pile avec Docker et exporte ces variables) et sont ignorés sans elle. `PW_BROWSER` désigne un navigateur Chromium déjà installé (sinon : `pnpm exec playwright install chromium`). Ils modifient la base de test (clé, schéma) : ne jamais les pointer vers une vraie base.

## Architecture cible
```
src/domain    types + schémas zod (foyer, simulation, résultats)
src/engine    calculs financiers purs (amortissement, frais, plan de financement)
src/rules     données réglementaires (JSON versionné) + évaluateurs d'aides
src/geo       recherche de commune + zonage ABC
src/storage   StorageAdapter, adaptateurs, migrations, synchro, conflits
src/ui        composants, pages, graphiques
src/i18n      fr.json, en.json
```
`domain`, `engine` et `rules` n'importent jamais `ui`, `storage` ni le DOM. Ils restent testables en Node pur.

## Règles non négociables
1. **Pas de backend maison.** Le navigateur parle directement aux API publiques et à la base de l'utilisateur.
2. **Aucun chiffre réglementaire en dur dans le code** (plafond, taux, barème, condition d'éligibilité). Tout vit dans `src/rules/data/*.json` avec `validFrom`, `verifiedAt`, `sources[]` et `confidence`. Pour ajouter ou modifier une valeur, utilise le skill `aides-immo-fr`.
3. **N'invente jamais une règle, un montant ou une URL.** Si tu ne peux pas le vérifier sur une source officielle, marque `confidence: "unverified"`, affiche-le comme tel dans l'UI et signale-le dans ton compte rendu.
4. **Moteur pur et déterministe.** Pas d'I/O, pas de `Date.now()` implicite (la date de référence est un paramètre). Les montants sont en centimes entiers ou en décimal exact, jamais en flottants naïfs.
5. **Chaque aide renvoie** `{ eligible, amount, reasons[], steps[], sources[], confidence, paidAt }`. L'UI explique toujours le pourquoi et le calcul.
6. **Trois niveaux de montants, ne jamais les mélanger :** coût du projet, besoin de financement, coût du crédit (voir SPEC §5.1).
7. **Persistance uniquement via `StorageAdapter`.** Aucun DDL ni appel base hors des migrations versionnées. Les migrations sont additives (expand/contract).
8. **Secrets :** les identifiants d'administration ne sont jamais persistés, loggés ni inclus dans un export. Ne lis jamais de fichier `.env*`.
9. **Vie privée :** pas d'analytics ni de tracking. Les seuls appels externes sont les API publiques de données géographiques/zonage.
10. **Avertissement légal visible :** simulation indicative, pas un conseil financier ni une offre de prêt.

## Façon de travailler
- Tâche touchant plus de 3 fichiers ou une décision d'architecture : plan d'abord (mode plan), puis ADR dans `docs/adr/` si une alternative a été écartée.
- Petits incréments, un commit par unité cohérente. Rien n'est « terminé » sans : typecheck + lint + tests + build verts.
- Tout calcul modifié ou ajouté a des tests : cas d'or (golden cases) sourcés, plus tests de propriétés pour l'amortissement. Après un changement du moteur ou des règles, lance le sous-agent `verif-calculs`.
- Toute UI modifiée est vérifiée dans le navigateur : desktop + mobile, thème clair + sombre, FR + EN. Prends des captures.
- Pose une question à l'utilisateur seulement pour une vraie décision produit. Les décisions techniques se tranchent avec une recommandation et un ADR.
- Compte rendu de fin de tâche : ce qui est fait, ce qui est vérifié, ce qui ne l'est pas, et les hypothèses réglementaires restant `unverified`.
