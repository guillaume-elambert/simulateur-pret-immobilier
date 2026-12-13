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

## Avancement (2026-12-13) : appairage livré
- **Lien** `#/pair/<charge>` (`src/storage/pairing.ts`) : `p1.` + base64url de `{e, u, k}` (moteur, adresse, clé d'exécution) ; jamais d'identifiant d'administration (schéma strict, test). ~200 caractères : tient dans un QR code.
- **Chiffrement facultatif** : `p1e.` + base64url(sel 16 o | IV 12 o | chiffré), PBKDF2-SHA256 (600 000 itérations) puis AES-256-GCM avec donnée associée `sp-pairing-v1` ; sel et IV neufs à chaque lien ; une mauvaise phrase ou un lien abîmé échouent à l'authentification GCM (test). Sans phrase, l'interface avertit que le lien en clair est un accès complet.
- **Réception** (`src/ui/pairingEntry.ts`, lancé avant tout rendu) : la charge passe en mémoire et l'adresse est nettoyée par `history.replaceState` (un lien collé dans un onglet déjà ouvert est traité de même) ; un dialogue demande la phrase si besoin, **teste la base avec la clé du lien**, puis demande confirmation (avec avertissement si l'appareil est déjà connecté ailleurs, et choix de copier les simulations locales). Rien n'est connecté sans ce clic.
- **Émission** : carte « Connecter un autre appareil » de l'assistant Stockage (phrase facultative, lien, copie, QR code `qrcode-generator` chargé à la demande). Rien n'est stocké.
- **Révocation** : relancer « Préparer ma base » remplace la clé (les appareils appairés doivent se reconnecter). Pas de révocation d'un seul appareil : une clé partagée ne l'autorise pas.
