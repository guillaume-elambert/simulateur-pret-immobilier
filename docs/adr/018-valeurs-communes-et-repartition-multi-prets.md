# ADR-018 — Valeurs communes et répartition entre plusieurs prêts

- **Statut :** accepté (2026-12-11).
- **Contexte :** l'utilisateur négocie souvent plusieurs prêts (par exemple 15 ans à 3 % et 25 ans à 4 %) et veut les mêmes informations de foyer, de PEL, de frais et de prêts dans toutes ses simulations. Il veut aussi viser une mensualité (en taux d'endettement ou en euros) et laisser le simulateur répartir le montant à emprunter entre les prêts. Jusqu'ici, seul le premier prêt « reste à financer » recevait le montant, les autres étaient ignorés.

## Décisions

### 1. Valeurs communes : copie à la création, réalignement à la demande
- Un jeu unique de **valeurs communes** (`SharedDefaults`, `src/domain/defaults.ts`) : revenus et dettes du foyer, personnes, RFR (N-2 et N-1), primo-accédant et autres conditions, apport, frais de courtage et de dossier, type de garantie, PEL, prêts, mensualité souhaitée, durées comparées. **Aucune donnée de projet** (prix, commune, travaux, nom) : le schéma est `.strict()`.
- À la création d'une simulation, les valeurs renseignées sont **copiées** dedans (les prêts reçoivent de nouveaux identifiants). Le bouton « Réaligner sur les valeurs communes » de l'éditeur les recopie à nouveau ; il est inactif quand la simulation est déjà alignée.
- Stockage via `StorageAdapter` (`getDefaults`, `putDefaultsIfRev`, comparaison-échange sur `rev`), enregistrement `meta/defaults` de l'IndexedDB. Entrées seulement (ADR-016).
- **Alternative écartée : héritage par champ** (la simulation pointe vers la valeur commune tant qu'elle ne la redéfinit pas). Plus « vivant », mais chaque champ de l'éditeur aurait trois états (hérité, redéfini, vide), les simulations partagées ou exportées dépendraient d'un état extérieur, et la synchro multi-appareils devrait fusionner deux documents pour une seule simulation. La copie garde une simulation autonome et lisible hors contexte ; le réalignement couvre le besoin de « revenir aux valeurs communes ».

### 2. Mensualité souhaitée
- `targetMonthly` : soit `{kind:'ratio', percent}` (taux d'endettement **total**, dettes existantes comprises), soit `{kind:'euros', cents}` (mensualité des nouveaux prêts). L'UI affiche l'autre mesure à titre indicatif.
- Elle ne peut **jamais dépasser le taux d'endettement maximum** (HCSF, lu dans `hcsf_octroi.json`, jamais écrit en dur) : le champ en pourcentage est borné, le champ en euros est ramené au plafond (revenu × taux maximum − dettes existantes), et le moteur plafonne dans tous les cas (`resolveTarget`, avertissement `target_capped`).

### 3. Répartition entre prêts « reste à financer »
- Le montant à emprunter est la somme des capitaux ; la mensualité (assurance comprise) de chaque prêt est **proportionnelle** à son capital. Le coût mensuel par centime emprunté (`monthlyFactor`) est tiré d'un amortissement de référence ; la répartition est donc **exacte et linéaire** (`splitRemaining`, `src/engine/allocation.ts`).
- Avec deux prêts, la solution est unique ; avec plus, on parcourt les prêts du moins coûteux au plus coûteux par mois et deux voisins se partagent le montant.
- Hors de portée : tout sur le prêt le moins coûteux par mois (cible trop basse) ou le plus coûteux (cible trop haute), avec l'avertissement `target_unreachable`. Sans cible : parts égales et avertissement `split_equal`.
- La cible des prêts répartis est la cible totale moins ce que coûtent déjà les autres prêts (fixes, PEL, aides) ; trois passes de correction au plus ajustent l'écart dû aux arrondis. Les frais de garantie et de courtage, qui augmentent le montant à répartir, restent dans le point fixe existant.
- Avec ≥ 2 prêts répartis, **une seule ligne** de résultat (chaque prêt garde sa durée) ; avec un seul, la comparaison par durée est inchangée.
- Un prêt du même type saisi à la main (PTZ, Action Logement, PEL, éco-PTZ) empêche l'ajout automatique de l'aide correspondante : le montant n'est jamais compté deux fois.

### 4. Lecture des résultats
- Chaque ligne expose `loans` (capital, durée, taux, mensualité de chaque prêt) et `timeline` (mensualité de chaque prêt au début de chaque année). La page de résultats affiche le tableau de répartition, une barre de répartition du capital et un graphique de la mensualité année après année, empilée par prêt, où l'on voit la baisse quand un prêt s'éteint (`TimelineChart`, SVG, ADR-017).

### 5. Parts en % et comparaison des durées avec plusieurs prêts (ajout)
- Un prêt peut être réglé en **part du reste à emprunter** (`amountMode: 'share'`, `sharePercent`) : l'utilisateur recopie les taux de sa banque par durée (par exemple 5 % sur 10 ans, 5 % sur 20 ans, 90 % sur 25 ans). Les parts sont prélevées d'abord ; les prêts « reste à financer » se répartissent le solde (cible de mensualité comprise). Parts < 100 % sans prêt « reste à financer » : le solde est signalé comme non couvert ; > 100 % : avertissement, les dernières parts sont réduites.
- Les durées comparées s'appliquent au **plus long des prêts dont le montant est calculé** (il garde son taux) ; les autres gardent leur durée. Le plan tel que saisi est toujours une ligne du tableau. La répartition vers la cible est refaite pour chaque durée comparée.
- **Alternative écartée :** faire varier toutes les durées ensemble (un prêt de 10 ans resterait à 10 ans, puis 15, 20…) : cela contredit des taux saisis par durée.
- **Limite :** le plan de financement (frais de garantie) est calculé avec les durées saisies ; si un prêt calculé n'est pas un prêt bancaire, la base de la garantie ne suit pas la durée comparée.

## Limites connues
- La répartition vise le **pic** de mensualité. Avec un différé ou un prêt travaux remboursé plus tard, la mensualité varie dans le temps et la cible porte sur le maximum.
- La chronologie omet la mensualité du prêt remboursé après travaux (`postWorksMonthly`), comme le tableau de comparaison la sépare.
