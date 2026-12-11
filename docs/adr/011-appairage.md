# ADR-011 — Appairage d'un appareil à une base (lien / QR)

- **Statut** : proposé · **Date** : 2026-12-11

## Contexte
Critère de réussite : un utilisateur non technique connecte sa base « par lien ou QR code » sur un nouvel appareil, sans créer de tables. Le lien contient donc de quoi se connecter, donc un secret.

## Décision
- Le lien d'appairage place **moteur + URL + clé d'accès d'exécution** dans le **fragment** de l'URL (`#…`), qui n'est jamais envoyé au serveur ni journalisé par lui. Il ne contient **jamais** d'identifiant d'administration.
- À la lecture, l'appli **nettoie l'URL** (`history.replaceState`) avant tout rendu.
- **Chiffrement optionnel** par phrase secrète : PBKDF2 + AES-GCM (WebCrypto) ; sans phrase, le lien est en clair et traité comme un secret (avertissement).
- Le QR code encode le même lien (`qrcode-generator`, chargé à la demande).
- L'appairage est distinct du **lien de partage d'une simulation** (ADR-005), qui ne contient que des entrées.

## Alternatives écartées
- **Paramètres de requête** : envoyés au serveur de l'appli (logs, référents).
- **Relais d'appairage côté serveur** : backend (interdit).

## Conséquences
- Un lien partagé donne l'accès à la base : la révocation passe par la rotation de la clé (PocketBase : règle ; Supabase : `revoked_at` + nouveau lien ; libSQL : expiration du jeton).
- La clé d'exécution est stockée localement ; elle n'apparaît dans aucun export (test de scan).
