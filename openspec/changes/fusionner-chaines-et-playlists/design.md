# Design

## Context

Motivation et suppositions : voir `proposal.md`. Ce que le code impose :

- **Les chaînes sont en production** depuis la version 0.1.0. Des adresses et des flux ont pu circuler.
- **Une chaîne tient par une colonne** du mix, `channelId`. Une playlist tient par une table, `PlaylistItem`.
- **L'ancien code tourne un instant sur le nouveau schéma**, et les migrations d'une version passent d'un coup.
- **Les slugs se calculent en TypeScript**, jamais en SQL (voir la migration `mix_slug`).
- **L'import des archives du « Secret »** crée 191 mix dans une chaîne, par un script qui écrit `channelId`.

### Si une supposition est refusée

| # | Ce qui change |
|---|---|
| S1 | Un seul tri : une émission importée dans le désordre s'affiche mal, ou l'ordre choisi disparaît |
| S2 | Il faut garder deux objets : c'est la différence de fond entre eux |
| S3 | Il faut choisir quoi afficher quand dix playlists contiennent le mix |
| S4 | Un réglage de visibilité est à concevoir, et à appliquer aux flux et au plan de site |
| S5 | « Chez tes abonnements » garde sa requête actuelle, mais tait les ajouts de mix anciens |
| S6 | La place d'un épisode importé dans un ordre manuel est à définir |
| S7 | Les deux adresses coexistent, et le mot « chaîne » reste visible |

## Goals / Non-Goals

**Goals :**

- Aucun lien, flux ni lecteur intégré existant ne casse.
- Aucun mix, abonnement ou registre de source perdu.
- Une seule page à comprendre pour le visiteur.

**Non-Goals :**

- Playlists privées ou à plusieurs auteurs.
- Mise en avant des playlists sur l'accueil.
- Fusion avec les fournées ou les favoris.

## Decisions

### 1. La table `playlists` absorbe les chaînes

Le code garde ainsi un seul nom, celui du site. `Playlist` gagne `slug`, `coverUrl` et `order`
(`manual` par défaut, ou `date`). `ChannelFollow`, `ChannelSource` et `ChannelSourceItem` ont leur
équivalent `Playlist…`. Chaque chaîne est copiée **avec son identifiant**, donc son flux ne bouge pas. La date d'ajout de ses mix est celle de leur dépôt : rien ne
remonte chez les abonnés le jour de la bascule.

L'inverse, verser les playlists dans `channels`, laisserait en base un nom que le site n'emploie plus.
Renommer les tables casserait l'ancien code pendant le déploiement.

### 2. L'ordre est un réglage de la playlist

`position` existe toujours, et ne sert qu'au tri manuel. Le tri par date lit `Mix.publishedAt`, puis
l'identifiant. Passer au tri manuel renumérote les positions dans l'ordre affiché, pour que rien ne
saute à l'écran. Le déplacement se dit par rapport à un voisin, car la page est paginée.

### 3. `PlaylistItem.byOwner`

Vrai quand le mix et la playlist sont au même compte. Aucun des deux ne change de titulaire, donc la
valeur est fixée à l'ajout. Elle sert à nommer la playlist d'un mix (S3) sans charger toutes celles
qui le contiennent. Si plusieurs conviennent, la plus ancienne appartenance gagne.

Les listes personnelles restent en tri manuel, et n'apparaissent donc jamais sur la page d'un mix.

### 4. « Chez tes abonnements » par date d'arrivée

La date d'un mix y devient la plus récente entre son dépôt, si le compte est suivi, et son ajout, si la
playlist l'est. Prisma ne sait pas trier ainsi : une requête SQL paramétrée rend les identifiants d'une
page, puis `buildMixInclude` les complète. Le regroupement par mix évite les doublons. La réponse
porte `via`, la playlist qui l'amène, sans quoi un mix d'un compte non suivi surprendrait.

### 5. Adresses et routes

| Adresse | Devenir |
|---|---|
| `/playlists/:username/:slug` | L'adresse de référence |
| `/playlists/:id` | Mène à l'adresse de référence |
| `/chaines/:username/:slug` | Redirection permanente, posée dans `.htaccess` et dans le routeur |
| `/embed/playlists/:id` | Inchangée, et ouverte aux anciennes chaînes |

| Route de l'API | Rôle |
|---|---|
| `GET /playlists/by-slug/:username/:slug` | Une playlist, sans ses mix |
| `GET /playlists/:id` | La même, par identifiant, sans ses mix |
| `GET /playlists/:id/mixes` | Ses mix paginés, dans son ordre |
| `PUT /playlists/:id/mixes/:mixId/position` | Déplacer : `{ "before": "<mixId>" }`, ou `null` pour la fin |
| `POST` et `DELETE /playlists/:id/follow` | Suivre, ne plus suivre |
| `PUT` et `DELETE /playlists/:id/source` | Relier, délier |
| `GET /users/:username/followed-playlists` | Les playlists qu'il suit |
| `GET /channels/:id/rss` | Même document que `/playlists/:id/rss`, servi sans redirection |
| `GET /preview/channels/:username/:slug` | Même aperçu, pour les liens déjà partagés |

Le flux est servi sans redirection parce que tous les clients de podcast ne suivent pas un 301. Une
playlist sans slug se lit par son identifiant, sans redirection.

`channelId` au dépôt devient `playlistId`. À l'édition, le champ disparaît : le menu « Ajouter à une
playlist » suffit. Un onglet ouvert avant le déploiement devra être rechargé.

### 6. Le flux d'une playlist manuelle garde les 50 derniers ajouts

Il prend aujourd'hui les 50 premières positions : le 51e mix ajouté n'y paraît jamais. Il prendra les
50 derniers ajoutés, rendus dans l'ordre de la playlist. Jusqu'à 50 mix, rien ne change.

### 7. La source reste telle quelle

Bornes, registre et reprise sont inchangés. Seul l'effet change : l'épisode est ajouté à la playlist au
lieu de recevoir `channelId`. Le plafond de dix sources par compte demeure.

## Risks / Trade-offs

- [Écriture pendant le déploiement, dans l'ancienne table] → la fenêtre dure quelques secondes. Une commande compare ensuite les deux modèles et liste les écarts, avant toute suppression.
- [Import d'archives lancé pendant la bascule] → le finir avant, ou le lancer après avec le script adapté.
- [Deux playlists au même titre qu'une chaîne] → la chaîne garde son slug, la playlist reçoit un suffixe.
- [Abonnement à une playlist très active] → chaque ajout remonte. `via` dit d'où il vient, et on peut cesser de suivre.
- [Emprunter les mix des autres sous une pochette à soi] → chaque ligne garde le nom de son auteur, comme aujourd'hui.

## Migration Plan

1. **Première version.** La migration ajoute colonnes et tables, puis copie les chaînes en SQL. Le slug des playlists existantes reste nul.
2. Après déploiement, `npm run backfill:playlist-slugs` les remplit, puis la commande de comparaison est lancée.
3. **Version suivante.** Une seconde migration rend `slug` obligatoire et supprime `channelId` et les tables des chaînes.

Retour arrière avant l'étape 3 : redéployer l'ancien code. Il retrouve les chaînes telles qu'à la
bascule, sans les changements faits depuis. Après l'étape 3, il n'y en a plus.

## Open Questions

- Nelly est-elle d'accord avec S1 à S7, en particulier l'affichage du tri dans le formulaire ?
