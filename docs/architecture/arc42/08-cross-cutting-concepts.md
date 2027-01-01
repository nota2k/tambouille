# 8. Concepts transversaux

## Identité et accès

L'API signe un JWT à la connexion, quel que soit le chemin : mot de passe, Google ou Keycloak.
Le site l'envoie dans l'en-tête `Authorization`. `JwtAuthGuard` exige un compte,
`OptionalJwtAuthGuard` l'accepte sans l'exiger.

## Validation

Tout ce qui entre est validé par un schéma `zod`
([ADR locale 0001](../../adr/local/ADR-0001-validation-zod.md)).

- **Requêtes de l'API :** `ZodValidationPipe` lit le schéma du DTO et refuse tout champ inconnu.
- **Réponses des sites tiers :** `validateResponse` arrête l'import si LYL, SoundCloud, Archive.org
  ou le forum change de format. Mixcloud et Bandcamp n'ont pas encore de schéma.
- **Variables d'environnement :** `checkEnv` arrête l'API si `DATABASE_URL` ou `JWT_SECRET` ne
  convient pas. Le déploiement fait le même contrôle avant de remplacer l'ancienne version.

## Lire une adresse donnée par un membre

`common/safe-fetch.ts` refuse les adresses privées ou locales, après résolution du nom. Sans lui,
un membre pourrait faire lire à l'API le réseau interne du serveur.

## Fichiers

- **Audio :** envoyé vers R2 au fil de l'eau, 250 Mo au plus, sans conversion.
- **Images :** converties en WebP et réduites, 5 Mo au plus. Le détail est dans
  [`backend/README.md`](../../../backend/README.md#images--tout-entre-du-webp-sort).
- **Effacement :** les mix, les playlists et les comptes passent par `stored-files/`. La base change
  d'abord, le fichier part ensuite. Une demande refusée efface d'office ce qu'elle avait envoyé.
- La base ne garde que la clé de l'objet. `R2_PUBLIC_URL` en fait une adresse.

## Lecture

Une seule barre pilote trois moteurs : `<audio>`, le widget Mixcloud et le widget SoundCloud. Le
store `player` choisit d'après le `sourceType` du mix.

## Données

`backend/prisma/schema.prisma` fait foi. En base, la suppression d'un compte
entraîne celle de ses mixs, de ses playlists et de ses commentaires. `DeletedSource` retient les mixs supprimés, pour que la synchronisation ne les
recrée pas.

## Pannes des voisins

Une source en panne n'empêche pas d'afficher une page. Le module `veille` garde le dernier
instantané de chaque source pendant une heure, et note l'erreur. Le module `playlists` fait de même
pour les sources reliées, et son verrou est en base.
