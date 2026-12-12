# Prompt de lancement (à coller dans Claude Code, mode plan)

```text
<contexte>
Tu démarres un projet from scratch dans ce dossier : un simulateur d'achat immobilier français, 100 % front, hébergé sur GitHub Pages. Le cahier des charges complet est dans docs/SPEC.md et les règles de travail dans CLAUDE.md. Ce sont tes références : lis-les en entier maintenant. Le skill `aides-immo-fr` et les sous-agents `verif-calculs` et `veille-reglementaire` sont disponibles.
</contexte>

<mission>
Réaliser le projet décrit dans docs/SPEC.md, jalon par jalon (M0 à M6), en produisant un résultat fiable : les montants d'aides et de financement doivent être vérifiables et sourcés, jamais approximés de mémoire.
</mission>

<phase_0 mode="plan, aucun code applicatif">
Objectif : transformer le cahier des charges en plan exécutable, sur des faits vérifiés.
1. Vérifie EMPIRIQUEMENT (appels réels, pas de supposition) les deux API tabulaires data.gouv, geo.api.gouv.fr et, si pertinent, la base des codes postaux : schémas, pagination, filtres, volumétrie, en-têtes CORS depuis une origine github.io, latence, millésime du zonage. Compare-les et tranche la source de recherche de commune et de zonage (ADR). Rappel : le COG ne contient pas de codes postaux.
2. Établis l'inventaire réglementaire (docs/rules-inventory.md) en utilisant le skill `aides-immo-fr` : pour chaque aide, dispositif et barème du catalogue §6.1, le statut, les conditions, la source officielle, la date de vérification, la confiance. Complète le catalogue avec ce que tu trouves d'autre. Travaille en parallèle avec des sous-agents de recherche si utile.
3. Établis la matrice des capacités réelles de PocketBase, libSQL/Turso et Supabase appelés depuis un navigateur : CORS, création de schéma (DDL), écriture conditionnelle atomique, temps réel, type de clé requis, contenu mixte. Si possible, teste avec de vraies instances locales en conteneur. Propose la stratégie d'auto-provisionnement par moteur, en particulier pour Supabase (ADR).
4. Propose les choix techniques (framework UI, graphiques, exports, IndexedDB, i18n) avec une recommandation et une alternative écartée par ADR.
5. Livre un plan détaillé par jalon : tâches, ordre, critères de fin, risques, et la liste STRICTE des questions qui bloquent réellement (les autres décisions, tu les prends et tu les consignes).
Termine par un résumé court et ATTENDS ma validation avant toute ligne de code applicatif.
</phase_0>

<règles>
- Un fait réglementaire non vérifié sur une source officielle est marqué `unverified` et visible comme tel dans l'UI. N'invente jamais un chiffre, un plafond, un taux ou une URL.
- Respecte les trois niveaux de montants du §5.1. L'assurance emprunteur n'entre pas dans le coût du projet mais entre dans tous les calculs de financement.
- Le moteur reste pur et testé. Chaque aide expose son explication (conditions, étapes, sources).
- Avance par petits incréments commités. Rien n'est terminé sans typecheck, lint, tests et build verts, et sans vérification visuelle dans le navigateur pour l'UI.
- Ne me pose une question que pour une vraie décision produit. Donne alors ta recommandation.
</règles>

<critères_de_réussite>
- Un utilisateur sans compétence technique peut utiliser l'application en local dès l'ouverture, puis connecter sa base avec un lien ou un QR code, sans créer de table lui-même.
- Deux appareils modifiant la même simulation ne perdent jamais de données et voient les changements en direct.
- Le tableau « en un coup d'œil » montre coût du projet, chaque aide chiffrée et expliquée, reste à financer, puis mensualité, coût total et endettement pour 10/15/20/25/27 ans (la dernière durée est personnalisable).
- Les cas d'or du moteur concordent avec des simulateurs officiels ou publics, avec date et source consignées.
</critères_de_réussite>
```
