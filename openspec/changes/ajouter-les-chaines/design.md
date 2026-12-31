# Design

## Context

Motivation, décisions et suppositions : voir proposal.md. Ce que le code impose :

- **Pas de planificateur.** Ni `@nestjs/schedule`, ni file d'attente. La synchronisation
  Musiques Incongrues se rattrape à l'heure en pendant à `GET /mixes`
  (`mixes.controller.ts`), détachée de la réponse.
- **Les importeurs savent déjà lister.** `ImportsService.resolve` rend une liste de
  `SourceItem` pour un compte Mixcloud, une émission LYL, un flux de podcast ou un item
  Archive.org à plusieurs fichiers. SoundCloud ne liste pas un compte ; Bandcamp n'a qu'un
  lecteur de veille, qui rend des albums et non des mix.
- **`SourceItem.ref` identifie un épisode**, `Mix.sourcePageUrl` non : `PodcastImporter` y
  écrit l'adresse du flux, commune à tous les épisodes, et Archive.org celle de l'item.
- **`publishedAt` existe sur `SourceItem` mais se perd** : ni `MixImport` ni `Mix` ne le portent.
- **Mixcloud ne liste que 50 cloudcasts**, donc une liste est une fenêtre, pas un historique.
- **`findBySource` cherche dans tous les comptes**, et sert à la fois au formulaire et à la
  synchronisation du forum.
- **Un défaut à corriger avant** : `findBySource` compare aussi l'adresse de la page source. Pour un
  podcast c'est celle du flux : dès qu'un épisode est en ligne, le formulaire refuse tous les
  autres. Un item Archive.org à plusieurs fichiers est dans le même cas. Constaté à la lecture, pas
  reproduit. Ce défaut existe sans les chaînes et mérite sa propre PR.
- Au déploiement, l'ancien code tourne un instant sur le nouveau schéma.

### Si une supposition est refusée

| # | Ce qui change |
|---|---|
| S1 | Une table de liaison, et un choix de la chaîne affichée sur la page du mix |
| S2 | Un import de l'historique à concevoir : volume, étalement, accueil inondé |
| S3 | Une copie sur R2, avec son coût et la question des droits |
| S4 | Le premier à relier une émission la bloque pour son auteur |
| S5 | Ces mix sont exclus des listes du site, ou y sont signalés |
| S6 | D'autres plafonds, ou une contrainte d'unicité de moins |
| S7 | La règle de « Chez tes abonnements » est à revoir |
| S8 | Un refus par source, donc un rôle d'administration, qui n'existe pas |

## Goals / Non-Goals

**Goals :**

- Un seul mécanisme pour « déjà vu », « supprimé » et « en cours d'import ».
- Aucun appel sortant dans le chemin d'une réponse publique.
- Une migration que l'ancien code supporte.

**Non-Goals :**

- Import de l'historique, plusieurs sources par chaîne, plusieurs comptes par chaîne.
- Lecture automatique d'un flux déclaré dans le HTML d'une page : `VeilleResolver` le fait,
  mais rend des items sans `ref`, donc inimportables.
- Notifications par mail.
- Refonte de la synchronisation Musiques Incongrues, qui garde sa preuve de possession.

## Decisions

### 1. `Mix.channelId` nullable, pas une table de liaison

`Channel` porte `userId`, `title`, `slug`, `description`, `coverUrl`, avec
`@@unique([userId, slug])`. `Mix.channelId` est en `onDelete: SetNull`, ce qui donne sans code
la conservation des mix à la suppression. Une table comme `PlaylistItem` permettrait plusieurs
chaînes par mix, mais obligerait à choisir laquelle la page du mix affiche. La playlist couvre déjà ce besoin.

Étendre `Playlist` a été écarté : elle accepte les mix de tous les comptes, dans un ordre choisi
à la main, soit l'inverse d'une émission sur ses deux propriétés.

### 2. Slug figé à la création

`slugUnique` est repris tel quel, avec son repli paramétré (`chaine` au lieu de `mix`). Même
raison que pour les mix : corriger un titre ne doit pas casser un lien, ici un flux auquel des
clients sont abonnés.

### 3. `Mix.publishedAt` obligatoire, en `DEFAULT now()`

La migration ajoute la colonne puis la remplit avec `createdAt`. Obligatoire plutôt que nullable,
parce que Prisma ne sait pas trier sur un `COALESCE`. Le défaut en base laisse l'ancien code
insérer pendant le déploiement.

`MixImport` gagne `publishedAt`, que chaque importeur remplit s'il l'a. Seules la page et le flux
d'une chaîne trient dessus. L'accueil, les profils et les flux existants restent sur `createdAt` :
ils disent « ce qui vient d'arriver ici », et changer leurs dates ferait bouger des flux déjà suivis.

### 4. Un registre des épisodes vus

`ChannelSource` (`channelId` unique, `url`, `label`, `linkedAt`, `fetchedAt`, `lastError`) et
`ChannelSourceItem` (`channelSourceId`, `ref`, `status`, `attempts`), unique sur
`(channelSourceId, ref)`. `status` vaut `connu`, `en_cours`, `importe` ou `echec`.

- À la liaison, tous les items listés entrent en `connu`. Rien ne s'importe.
- À la relecture, un item absent du registre est candidat **et** doit ne pas être daté de plus
  de sept jours avant `linkedAt`. Cette seconde condition écarte l'ancien épisode qui rentre dans
  la fenêtre de Mixcloud. La marge tolère une source qui antidate un peu.
- Un mix supprimé reste `importe` : il ne revient pas, sans rien ajouter à la suppression.

`DeletedSource` a été écartée : sa clé est `sourcePageUrl`. Supprimer un épisode de podcast y
inscrirait l'adresse du flux, et la chaîne ne recevrait plus rien.

### 5. Réserver avant de créer

L'import écrit la ligne en `en_cours`, crée le mix, puis passe la ligne à `importe`. La contrainte
d'unicité arbitre deux relectures simultanées. Une ligne `en_cours` depuis plus d'une heure est
celle d'un processus mort et redevient candidate. Avant de créer, on cherche dans le **même
compte** un mix de même `sourceRef` : s'il existe, il rejoint la chaîne s'il n'en a pas, et rien
n'est créé. C'est aussi ce contrôle qui rattrape un arrêt survenu juste après la création.

### 6. Relecture au passage, comme le forum

Déclencheurs : `GET /mixes`, la page d'une chaîne et son flux. L'appel est détaché et ses erreurs
sont journalisées. Avant tout appel sortant, une mise à jour conditionnelle avance `fetchedAt`
seulement s'il a plus d'une heure : qui ne modifie aucune ligne renonce. La borne tient donc en
base, y compris avec plusieurs processus. Un passage traite dix sources au plus, les plus
anciennement relues d'abord, et cinq épisodes par source, du plus ancien au plus récent.

Un planificateur serait plus régulier, mais ajoute une dépendance et suppose un processus toujours
vivant, ce qui n'est pas vérifié ici : l'API tourne sous Passenger. Conséquence acceptée : sans visite
ni client RSS, rien n'arrive, et personne n'est là pour le voir.

### 7. Doublons : `Mix.importedAutomatically`

`findBySource` prend le compte appelant et ignore les mix `importedAutomatically` des **autres**
comptes. Un booléen sur le mix plutôt que l'existence d'une `ChannelSource` : délier la source
rendrait sinon le mix bloquant à nouveau. Tout le reste du contrôle est inchangé, y compris entre
dépôts manuels. La synchronisation du forum passe par la même fonction et en profite.

Conséquence : un épisode peut exister deux fois sur le site, chez son auteur et chez qui le relaie.

### 8. Abonnement dans sa propre table

`ChannelFollow` (`userId`, `channelId`), sur le modèle de `Follow`. `listFollowingFeed` devient un
`OR` entre comptes suivis et chaînes suivies : une seule requête, donc pas de doublon ni de
pagination à recoller. Son retour anticipé doit tester les deux listes. Rendre `Follow`
polymorphe ferait perdre les clés étrangères.

### 9. Routes et noms

Toutes sous `/api`. Le code et l'API disent `channels`, comme `Mix` et `Playlist` gardent leur nom
anglais ; le site dit `/chaines/:username/:slug`.

| Route | Accès | Effet |
|---|---|---|
| `GET /channels/by-slug/:username/:slug` | public | Une chaîne : titre, description, pochette, compte, nombre de mix et d'abonnés, `isFollowing`, `source` |
| `GET /channels/:id/mixes?page&limit` | public | Ses mix paginés, par date de parution |
| `GET /channels/:id/rss` | public | Son flux |
| `GET /preview/channels/:username/:slug` | public | Son aperçu de partage |
| `GET /users/:username/channels` | public | Les chaînes d'un compte |
| `GET /users/:username/followed-channels` | public | Les chaînes qu'il suit |
| `GET /channels/me` | connecté | Mes chaînes, sans pagination, pour le menu de dépôt |
| `POST /channels` | connecté | Créer : `title`, `description?`, `cover?` (multipart) |
| `PATCH /channels/:id` | titulaire | Modifier les mêmes champs |
| `DELETE /channels/:id` | titulaire | Supprimer, les mix restent (204) |
| `POST` et `DELETE /channels/:id/follow` | connecté | Suivre, ne plus suivre (204) |
| `PUT /channels/:id/source` | titulaire | Relier : `{ "url": "…" }`, 400 si l'adresse ne se lit pas ou si le plafond est atteint |
| `DELETE /channels/:id/source` | titulaire | Délier (204) |

| Route existante | Changement |
|---|---|
| `POST /mixes`, `PATCH /mixes/:id` | Acceptent `channelId` ; vide à l'édition, il sort le mix de sa chaîne |
| Toute réponse contenant un mix | Gagne `publishedAt` et `channel` (`id`, `title`, `slug`, ou `null`) |
| `GET /mixes/feed/following` | Ajoute les mix des chaînes suivies |
| `GET /mixes/by-source` | Ignore les imports automatiques des autres comptes |

- **`by-slug` en préfixe**, comme pour les mix : `/channels/:username/:slug` aurait la même forme que
  `/channels/:id/mixes`, et une chaîne intitulée « Mixes » ou « RSS » deviendrait inatteignable.
- **Le flux est désigné par l'identifiant**, comme celui d'une playlist : `/channels/:username/:slug/rss`
  serait aussi stable, mais ferait une seconde façon de désigner une chaîne dans l'API.
- **`PUT` pour la source**, parce qu'une chaîne en a une au plus. Relier ailleurs remplace la source
  et repart d'un registre neuf, donc sans importer l'historique de la nouvelle.
- **`source` rend `label` et `url` à tous**, `fetchedAt` et `lastError` au seul titulaire.
- Aucune route ne déclenche une relecture à la demande : elle contournerait la borne horaire.

Les entrées passent par `zodDto`, avec les bornes des playlists : `title` de 1 à 120 caractères,
`description` jusqu'à 2000. `CreateMixDto` et `UpdateMixDto` sont des `strictObject` : tant que
`channelId` n'y est pas déclaré, l'API refuse tout le formulaire. Le backend part donc avant ou avec
le frontend. Les réponses des sources sont déjà validées par les importeurs, et le registre ne lit
que des `SourceItem` : il n'ajoute aucun schéma de réponse tierce.

Le type `FeedChannel` des flux désigne le `<channel>` RSS et n'a pas de rapport ; il garde son nom. Le
flux est un cinquième résolveur dans `FeedsService`, sans toucher au constructeur XML. `toFeedItem`
date aujourd'hui sur `createdAt` : la date devient un paramètre, que seul ce périmètre fournit.

## Risks / Trade-offs

- [Relayer sans accord de l'auteur] → source nommée et liée, audio non copié, auteur jamais bloqué
  (décision 7). Il reste qu'aucun retrait n'existe dans l'outil (S8), et que ce choix s'écarte de la
  règle suivie pour le forum, où la preuve de possession est exigée.
- [Accueil inondé par des sources prolifiques] → cinq épisodes par passage et dix sources par compte
  ralentissent sans empêcher. Si cela se produit, `importedAutomatically` permet de filtrer (S5).
- [Appels sortants vers des adresses choisies par des tiers] → tout passe par `safeFetch`, avec ses
  bornes, et par la relecture horaire.
- [Une source change ses `ref`] → ses épisodes passeraient pour nouveaux. La date les écarte s'ils
  sont anciens ; une source sans dates ni identifiants stables peut produire des doublons.
- [Un épisode antidaté de plus de sept jours] → il n'arrive pas seul et s'importe à la main.
- [Cycle de modules] → `mixes` et `incongrues` ont déjà un `forwardRef`. `channels` dépend de `mixes`
  et `imports` ; le déclenchement depuis `GET /mixes` referme une boucle, traitée de la même façon.

## Migration Plan

1. La correction du contrôle de doublon part avec le reste (voir Context).
2. La migration est additive : tables neuves, `channelId` nullable, `publishedAt` et
   `importedAutomatically` avec défaut. L'ancien code continue de lire et d'écrire. Un mix déposé
   entre la migration et le nouveau code reçoit l'heure du dépôt, qui est la bonne valeur.
3. Retour arrière : redéployer l'ancien code suffit, il ignore ces colonnes. Ne pas annuler la migration.
