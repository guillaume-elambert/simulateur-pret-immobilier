# ADR-005 — Exports et partage

- **Statut** : proposé · **Date** : 2026-12-11

## Contexte
SPEC §9 : CSV, JSON (avec import), XLSX, PDF, PNG/SVG, Markdown, impression, lien de partage compressé et QR. Contrainte : bundle initial ≤ 200 Ko gz, aucun backend.

## Décision
- **CSV, JSON, Markdown** : écrits à la main (aucune dépendance).
- **XLSX** : écriture minimale (fflate + XML) ou `write-excel-file`, tranché par un spike de taille en M6.
- **PDF** : `pdfmake` chargé à la demande (≈ 307 Ko gz, jamais dans le bundle initial) + feuille de style d'impression pour « imprimer / enregistrer en PDF ».
- **PNG** : canvas depuis le SVG des graphiques (ADR-004).
- **QR** : `qrcode-generator` (≈ 7 Ko gz).
- **Lien de partage d'une simulation** : `fflate` (deflate) + base64url dans le **fragment** de l'URL (jamais envoyé à un serveur), garde-fou de longueur ; il ne contient que des **entrées** (ADR-016).

## Alternatives écartées
- `xlsx` (npm 0.18.5) : abandonné et vulnérable.
- `exceljs` : ≈ 900 Ko.
- `jspdf` : ≈ 30 Mo installés, rendu texte moins fiable.

## Conséquences
- **Un export est la façon de « figer » un résultat** : il porte la date de calcul et la version des barèmes (« calculé le … · barèmes au … »). Les exports et liens ne contiennent jamais d'identifiant d'administration ni de clé d'exécution (règle 8) : test automatisé qui scanne les exports.
- À l'import JSON, tout champ dérivé est ignoré ; la migration `data_version` s'applique ; détection de doublons par UUID.

## Avancement (2026-12-13)
- **JSON export/import fait** (`src/exports/portable.ts`, boutons sur l'accueil) : fichier `{ format, dataVersion, exportedAt, simulations[] }` ne contenant que des entrées ; à l'import, champs de premier niveau inconnus ignorés, upcasters `dataVersion` (aucun à ce jour), validation stricte par simulation avec rapport par position et par champ, détection de doublons par UUID corbeille comprise (contenu identique : ignoré ; même id, contenu différent : copie sous de nouveaux ids, y compris ceux des prêts et leurs réglages de différé).
- **CSV, Markdown et impression faits** (`src/exports/report.ts`, `src/ui/results/report.ts`, menu « Exporter » de la page de résultats) : plan de financement, tableau par durée, aides (statut, montant, confiance, sources), date de calcul et avertissement. CSV : `;` et virgule décimale en français, `,` et point en anglais, BOM UTF-8, CRLF, cellules commençant par `= + - @` neutralisées (injection de formule). Markdown : téléchargement ou copie dans le presse-papiers. Impression : le bouton existant, feuille d'impression complétée (avertissement conservé, cartes et lignes non coupées, couleurs conservées, menus masqués).
- **Lien de partage + QR faits** (`src/exports/share.ts`, `qr.ts`, dialogue « Partager » sur l'accueil et la page de résultats, route `#/shared/<charge>`) : une simulation (entrées seules, enveloppe de l'export JSON), `fflate` (deflate brut, niveau 9) + base64url, préfixe de version `1.`, placée dans le fragment (jamais envoyée à un serveur). La charge est non fiable : longueur bornée (12 000 car.), décompression plafonnée (256 Ko), puis les règles de l'import (schéma strict, champs dérivés ignorés). Le lien tient en ~500 caractères pour une simulation courante ; au-delà de 2 300 caractères il n'y a plus de QR (capacité version 40, niveau M), au-delà de 12 000 plus de lien (repli : export JSON). La page ouverte par le lien ne **sauvegarde rien** : elle calcule et propose « Ajouter à mes simulations » (doublon de contenu : ouvre l'existante). Le dialogue avertit que le lien contient toutes les données saisies. QR dessiné par l'application (chemin SVG, noir sur blanc dans tous les thèmes), `qrcode-generator` et `fflate` chargés à la demande.
- Reste : XLSX, PDF dédié (`pdfmake`), PNG/SVG des graphiques.
