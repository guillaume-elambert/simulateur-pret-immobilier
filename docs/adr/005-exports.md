# ADR-005 — Exports et partage

- **Statut** : proposé · **Date** : 2026-12-11

## Contexte
SPEC §9 : CSV, JSON (avec import), XLSX, PDF, PNG/SVG, Markdown, impression, lien de partage compressé et QR. Contrainte : bundle initial ≤ 200 Ko gz, aucun backend.

## Décision
- **CSV, JSON, Markdown** : écrits à la main (aucune dépendance).
- **XLSX** : écriture minimale (fflate + XML), faite (voir Avancement).
- **PDF** : écrivain à la main (voir Avancement ; `pdfmake` ≈ 307 Ko gz écarté) + feuille de style d'impression pour « imprimer / enregistrer en PDF ».
- **PNG** : canvas depuis le SVG des graphiques (ADR-004).
- **QR** : `qrcode-generator` (≈ 7 Ko gz).
- **Lien de partage d'une simulation** : `fflate` (deflate) + base64url dans le **fragment** de l'URL (jamais envoyé à un serveur), garde-fou de longueur ; il ne contient que des **entrées** (ADR-016).

## Alternatives écartées
- `xlsx` (npm 0.18.5) : abandonné et vulnérable.
- `exceljs` : ≈ 900 Ko.
- `jspdf` : ≈ 30 Mo installés, rendu texte moins fiable.
- `pdfmake` : ≈ 307 Ko gz et polices à embarquer, pour un rapport de tableaux et de texte latin ; écarté le 2026-12-13 (voir Avancement).

## Conséquences
- **Un export est la façon de « figer » un résultat** : il porte la date de calcul et la version des barèmes (« calculé le … · barèmes au … »). Les exports et liens ne contiennent jamais d'identifiant d'administration ni de clé d'exécution (règle 8) : test automatisé qui scanne les exports.
- À l'import JSON, tout champ dérivé est ignoré ; la migration `data_version` s'applique ; détection de doublons par UUID.

## Avancement (2026-12-13)
- **JSON export/import fait** (`src/exports/portable.ts`, boutons sur l'accueil) : fichier `{ format, dataVersion, exportedAt, simulations[] }` ne contenant que des entrées ; à l'import, champs de premier niveau inconnus ignorés, upcasters `dataVersion` (aucun à ce jour), validation stricte par simulation avec rapport par position et par champ, détection de doublons par UUID corbeille comprise (contenu identique : ignoré ; même id, contenu différent : copie sous de nouveaux ids, y compris ceux des prêts et leurs réglages de différé).
- **CSV, Markdown et impression faits** (`src/exports/report.ts`, `src/ui/results/report.ts`, menu « Exporter » de la page de résultats) : plan de financement, tableau par durée, aides (statut, montant, confiance, sources), date de calcul et avertissement. CSV : `;` et virgule décimale en français, `,` et point en anglais, BOM UTF-8, CRLF, cellules commençant par `= + - @` neutralisées (injection de formule). Markdown : téléchargement ou copie dans le presse-papiers. Impression : le bouton existant, feuille d'impression complétée (avertissement conservé, cartes et lignes non coupées, couleurs conservées, menus masqués).
- **Lien de partage + QR faits** (`src/exports/share.ts`, `qr.ts`, dialogue « Partager » sur l'accueil et la page de résultats, route `#/shared/<charge>`) : une simulation (entrées seules, enveloppe de l'export JSON), `fflate` (deflate brut, niveau 9) + base64url, préfixe de version `1.`, placée dans le fragment (jamais envoyée à un serveur). La charge est non fiable : longueur bornée (12 000 car.), décompression plafonnée (256 Ko), puis les règles de l'import (schéma strict, champs dérivés ignorés). Le lien tient en ~500 caractères pour une simulation courante ; au-delà de 2 300 caractères il n'y a plus de QR (capacité version 40, niveau M), au-delà de 12 000 plus de lien (repli : export JSON). La page ouverte par le lien ne **sauvegarde rien** : elle calcule et propose « Ajouter à mes simulations » (doublon de contenu : ouvre l'existante). Le dialogue avertit que le lien contient toutes les données saisies. QR dessiné par l'application (chemin SVG, noir sur blanc dans tous les thèmes), `qrcode-generator` et `fflate` chargés à la demande.
- **XLSX fait** (`src/exports/xlsx.ts`) : classeur écrit à la main (zip `fflate` de quelques parties XML, ≈ 2 Ko gz, aucune bibliothèque). Une feuille par section du rapport plus une feuille « Informations » (titre, date, avertissement). Les montants et taux sont de **vrais nombres** avec format (euro, pourcentage), un montant inconnu (« à confirmer ») reste du texte, tout texte est stocké comme texte (`inlineStr`) donc jamais interprété comme formule, ligne d'en-tête figée, noms de feuilles normalisés (31 car., sans `[]:*?/\`, uniques). Relu dans Microsoft Excel : types réels, formats `0.00 %` et monétaire, `=1+1` resté du texte.
- **PDF fait** (`src/exports/pdf.ts`, `pdfFonts.ts`) : **alternative `pdfmake` écartée** au profit d'un écrivain PDF 1.4 à la main (≈ 3 Ko gz contre ≈ 307 Ko). Polices standard Helvetica et Helvetica-Bold, non embarquées ; leurs largeurs (WinAnsi, 32 à 255) sont mesurées sur la police système et figées dans `pdfFonts.ts`, donc les retours à la ligne calculés correspondent à ce que le lecteur dessine. A4, paysage dès 6 colonnes, colonnes dimensionnées sur le contenu, montants alignés à droite, mots plus larges que la colonne (URL de sources) coupés par caractères, en-tête de tableau répété à chaque page, titre de section jamais seul en bas de page, avertissement et « n / N » en pied de chaque page, titre, langue et date dans les métadonnées. Déterministe : la date de création est un paramètre. Relu dans PDFKit (macOS) : 2 pages, texte extractible, rendu vérifié à l'œil sur données réelles.
- **Limites du PDF** : seuls les caractères Windows-1252 sont rendus ; `≤ ≥ → −` deviennent `<= >= -> -` et tout autre caractère `?` (aucun cas dans les textes actuels français et anglais) ; pas de graphiques (le bouton Imprimer reste la voie pour un document illustré) ; pas de PDF balisé (accessibilité) ; non testé dans Acrobat, Chrome ni Firefox. Si le rapport devait un jour contenir d'autres alphabets ou des graphiques, rouvrir `pdfmake` (polices embarquées) ou passer par l'impression.
- Reste : PNG/SVG des graphiques.
