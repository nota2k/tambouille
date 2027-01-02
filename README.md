# Tambouille

Un site de partage et d'écoute de mixs audio (inspiré de Mixcloud).

## Stack

- **Frontend** : Vue 3, TypeScript, Vite, Pinia, Vue Router, Tailwind CSS
- **Backend** : NestJS, Prisma (driver adapter `@prisma/adapter-pg`), JWT (Passport), Multer, `jose` (vérification des jetons OIDC du realm)
- **Base de données** : PostgreSQL (via Docker)
- **Stockage des fichiers** : Cloudflare R2 (stockage objet compatible S3, via `multer-s3`), fichiers publiquement lisibles, avec support natif des requêtes `Range` par R2 (scrubbing audio)

## Fonctionnalités

La page `/a-propos` en décrit l'usage côté visiteur ; cette liste-ci sert à
situer le code.

**Comptes** — inscription et connexion par JWT, avec Google et la carte de
membre du club (realm Keycloak `cartemembre.jeancloude.club`) comme portes
supplémentaires. Une carte dont l'adresse a déjà un compte ici ne le prend pas :
on se connecte comme d'habitude et elle s'y rattache ensuite.

**Déposer** — envoi d'un fichier audio, ou import depuis un lien. Les sources
branchées vivent dans `backend/src/imports/` : Mixcloud, SoundCloud,
Archive.org, Ouïedire, LYL Radio, The Brain, Emission Zéro, et tout flux RSS de podcast.
L'import rapporte titre, description, pochette, tags, tracklist et durée quand
la source les donne, et laisse le choix de copier l'audio ou de le laisser chez
elle. Une source déjà importée est refusée, avec un lien vers le mix existant.

**Écouter** — lecteur persistant en bas de page, qui survit aux navigations.
Le son ne s'arrête pas entre deux mix : la lecture continue dans le menu, la
playlist ou la fournée, puis avec des mix tirés au hasard. Chez un hôte, elle
s'arrête à la fin de la playlist ou du mix intégré.
Trois moteurs derrière la même barre : `<audio>` pour les fichiers adressables,
les widgets Mixcloud et SoundCloud pour le reste. Forme d'onde cliquable,
tracklist minutée, et commentaires accrochés à un instant du mix — le minutage
est obligatoire sur un commentaire de premier niveau, seules les réponses s'en
passent.

**Parcourir** — recherche plein texte sur les titres, descriptions, artistes et
tracklists, et sur les comptes. Filtres par tags cumulables, tri par date ou par écoutes.
Le nom d'un artiste ou d'une radio mène à tous ses mix (`/?artiste=…`), un tag à tous
ceux qui le portent (`/?tags=…`).

**Retrouver ce qu'on a écouté** — avec un compte, un mix joué à plus de la moitié devient
« écouté » pendant 24 heures. Sa carte porte alors une coche, visible de ce seul compte.
« Au hasard » et l'enchaînement ne le ressortent pas, sauf si tout le catalogue est écouté.
Le filtre « Non écoutés » le retire aussi des listes (`/?ecoute=non`).
Tous les mix lancés, eux, restent dans l'onglet « Historique » de la collection.

**Proposer** — l'accueil sert un menu du jour : six mix tirés au sort dans tout le
catalogue, les mêmes pour tout le monde jusqu'à minuit. Le premier est à la une. Les
places se partagent entre contributeurs, quel que soit leur nombre de mix. Les
nouveautés s'annoncent à côté, une ligne par dépôt.

**Rassembler** — favoris, playlists, abonnement à un compte.

**Tenir une playlist** — une playlist réunit des mix, les siens ou ceux des autres.
Elle a sa page, sa pochette, son flux RSS et ses abonnés. On la range à la main, ou
par date de parution : elle devient alors la page d'une émission. On peut aussi la
relier à l'endroit où l'émission paraît déjà. Les nouveaux épisodes arrivent alors
seuls, avec leur source citée et leur audio laissé chez elle. La source peut être un
membre du forum : ses nouveaux sujets avec un lecteur Mixcloud ou SoundCloud
deviennent alors des mix. Le fonctionnement est
décrit dans [`backend/README.md`](backend/README.md).

**Suivre** — chaque compte enregistre jusqu'à dix sources : page d'artiste ou
de label Bandcamp, compte Mixcloud, collection Archive.org, membre du forum, flux
de podcast, ou n'importe quelle page qui déclare un flux dans son HTML. Un
membre du forum se suit par les sujets qu'il ouvre avec un lecteur Mixcloud,
SoundCloud ou Bandcamp, pas par ses réponses. Son profil affiche
alors, sous sa présentation, **la dernière sortie parue chez chacune d'elles**,
avec sa date, les plus récentes en tête. Le code vit dans `backend/src/veille/` : les importeurs existants
servent de lecteurs de flux, un lecteur Bandcamp couvre le site qui n'en expose
pas, et chaque source garde son dernier instantané une heure avant d'être relue.
Bandcamp ne datant pas sa grille de sorties, la date est lue sur la page de
l'album — une requête de plus par source, pas une par sortie. Une précommande
pas encore parue ne prend pas la place : elle n'est pas une sortie.

**Fournées** — sélections éditoriales numérotées, montrées sur l'accueil à des
dates choisies. Elles vivent en base. Un administrateur les compose et les publie
dans Réglages → « Fournées », une section que les autres comptes ne voient pas.
Donner ce droit est décrit dans
[`backend/README.md`](backend/README.md#les-fournées-et-leurs-administrateurs).

**Administrer** — le backoffice est un second site, réservé aux administrateurs.
On y corrige et supprime des comptes et des mix, et son accueil montre les
statistiques du site. Voir [Backoffice](#backoffice).

**Diffuser** — quatre flux RSS podcast, lecteurs intégrables sous `/embed`,
aperçus de partage servis aux robots. Les trois sections plus bas les détaillent.

## Structure

```
tambouille/
├── backend/            # API NestJS
│   ├── prisma/          # schéma + migrations
│   └── src/
│       ├── auth/         # inscription, connexion, JWT, Google, Keycloak
│       ├── users/        # profils, abonnements
│       ├── mixes/        # dépôt, liste, détail, favoris, suppression
│       ├── playlists/    # playlists, leur ordre, abonnements et sources reliées
│       ├── comments/     # commentaires, avec leur minutage
│       ├── imports/      # un importeur par source (voir Fonctionnalités)
│       ├── veille/       # sources suivies et leur dernier instantané
│       ├── fournees/     # fournées : celle du jour, et leur gestion
│       ├── admin/        # routes du backoffice : comptes, mix, statistiques
│       ├── feeds/        # les cinq flux RSS
│       ├── seo/          # plan de site et aperçus de partage
│       ├── mail/         # envois transactionnels
│       ├── mixcloud/     # accès à l'API Mixcloud
│       ├── stored-files/ # fichiers déposés : rangement, remplacement, effacement
│       ├── scripts/      # reprises ponctuelles (`npm run backfill:*`), droit d'administrer
│       ├── prisma/       # service Prisma partagé
│       └── common/       # upload R2/S3, images, slugs, garde-fous réseau
├── frontend/           # application Vue 3 : le site et le backoffice
│   ├── admin/           # page d'entrée et fichiers statiques du backoffice
│   └── src/
│       ├── admin/        # le backoffice : écrans, routes, session
│       ├── api/          # client axios
│       ├── stores/       # Pinia (auth, player)
│       ├── router/       # table des routes, isolée pour être testable
│       ├── views/        # une par écran, y compris les lecteurs `/embed`
│       ├── components/   # barre de lecture, cartes, boutons d'action…
│       ├── composables/  # SEO, défilement, transitions, fournées
│       ├── content/      # l'encart « Écoutez ailleurs », en fichier
│       └── utils/        # logique pure, testée sans DOM
├── deploy/             # script exécuté sur le serveur
├── openspec/           # specs et changements en cours (voir OpenSpec)
├── docs/adr/           # décisions et conventions (voir Conventions)
├── docs/architecture/  # architecture (arc42) et son modèle LikeC4
├── mise.toml           # outils hors npm : gitleaks, zizmor, Vale
└── docker-compose.yml  # PostgreSQL
```

Les modules ne sont pas listés pour eux-mêmes : c'est la découpe qui dit où
chercher. Une fonctionnalité nouvelle qui ne trouve pas son dossier est le signe
qu'il en manque un.

## Démarrage

### 0. npm 12

```bash
npm install -g npm@12.2.3
```

npm 12 bloque les scripts d'installation des paquets, un chemin d'attaque
courant. Node 22 et 24 livrent une version qui les exécute encore : elle
fonctionne, mais affiche `EBADDEVENGINES`. Il faut Node 22.22.2, 24.15 ou plus
récent.

- **Un paquet a un script bloqué.** Les refus sont écrits dans `allowScripts`,
  au `package.json`. Aucun paquet n'a aujourd'hui besoin du sien. Si un nouveau
  paquet en ajoute un, la CI échoue : vérifier que l'application marche sans,
  puis lancer `npm deny-scripts <paquet>`. L'autoriser se décide à deux.
- **Une version est trop récente.** `.npmrc` écarte celles de moins de trois
  jours.

### 1. Base de données

```bash
docker compose up -d
```

### 2. Backend

```bash
cd backend
npm install
npx prisma migrate dev   # première fois seulement
npm run start:dev
```

L'API tourne sur `http://localhost:3000`, préfixée en `/api`.

Variables d'environnement (`backend/.env`) : `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `PORT`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `FRONTEND_URL`. `ADMIN_URL` est facultative : elle donne l'adresse du backoffice, que l'API accepte alors aussi.

L'API refuse de démarrer si `DATABASE_URL` ou `JWT_SECRET` manque, ou si `JWT_SECRET` garde la valeur de `backend/.env.example`. La commande pour en générer un est dans ce fichier.

Le déploiement en production est décrit dans [`backend/README.md`](backend/README.md) :
fusionner sur `main` ne suffit pas. La production sert une version, que l'on
publie en fusionnant la proposition tenue par release-please. Une fournée, elle,
se publie en base, sans déploiement. Le déclenchement manuel reste
disponible depuis *Actions › CI › Run workflow*, lancé depuis `main` : son entrée
`ref` est le retour arrière. Les migrations partent avec le déploiement,
avant le code : si elles échouent, l'ancien code reste en ligne.

### 3. Frontend

```bash
cd frontend
npm install
npm run dev
```

L'app tourne sur `http://localhost:5173`. En dev, Vite proxy `/api` vers le backend (voir `vite.config.ts`), donc pas besoin de configurer CORS côté frontend. En revanche, l'URL publique R2 doit être configurée explicitement : voir `frontend/.env.example` et renseigner `VITE_R2_PUBLIC_URL` avec l'URL publique du bucket R2.

## Backoffice

Le backoffice se sert à part du site, en local sur `http://localhost:5174` :

```bash
cd frontend
npm run dev:admin
```

Deux réglages le concernent en local :

| Fichier | Variable | Rôle |
|---|---|---|
| `frontend/.env` | `VITE_SITE_URL` | l'adresse du site public, pour les liens « Voir sur le site » et « Fournées » |
| `backend/.env` | `ADMIN_URL="http://localhost:5174"` | nécessaire si `VITE_API_BASE_URL` désigne l'API directement |

On s'y connecte avec l'adresse mail ou le nom d'utilisateur, et le mot de passe, d'un
[compte administrateur](backend/README.md#le-backoffice). Google et la carte de membre n'y
donnent pas accès.

`npm run build` construit les deux sites, `frontend/dist` et `frontend/dist-admin`. Il
vérifie ensuite que le site public ne contient rien du backoffice.

En production, le backoffice vit sur `https://admin-tambouille.pantagruweb.club`. Chaque
version le déploie avec le site.

### À faire une fois sur le serveur

Avant le premier déploiement :

1. Créer l'entrée DNS `A admin-tambouille` vers `167.86.109.6`.
2. Déclarer le sous-domaine dans Plesk, dans l’abonnement de Tambouille. Son dossier porte le nom `admin-tambouille.pantagruweb.club`. Créer ensuite son certificat Let’s Encrypt.
3. Donner au groupe le droit d'écriture sur le dossier du sous-domaine, pour que `nellybabtb`, le compte du déploiement, puisse y écrire.
4. Ajouter `ADMIN_URL=https://admin-tambouille.pantagruweb.club` au `.env` du serveur.

Il est aussi recommandé de sauvegarder la base régulièrement : une suppression du
backoffice ne se rattrape pas.

Sans ces réglages, le site public se met à jour normalement, mais le backoffice reste
inaccessible.

## OpenSpec

Une fonctionnalité peut se décrire avant de se coder, avec
[OpenSpec](https://github.com/Fission-AI/OpenSpec) : `openspec/specs/` dit ce que
le système fait, `openspec/changes/` ce qu'on veut y changer, et
`openspec/config.yaml` donne à l'agent le contexte du projet.

Les skills ne sont pas versionnés, chacun les installe sur sa machine (Node
22.20 ou plus) :

```bash
npm install -g @fission-ai/openspec@latest
openspec init --tools claude
```

Dans Claude Code, un changement suit ensuite trois étapes :

1. `/openspec-propose "l'idée"` rédige la proposition, les specs, le design et les tâches ;
2. `/openspec-apply-change` les réalise, une fois la proposition relue ;
3. `/openspec-archive-change` reporte les specs dans `openspec/specs/` et archive le changement.

`openspec list` montre les changements en cours, `openspec validate --all` les vérifie.

## Conventions

Les conventions du dépôt sont des ADR, une décision par fichier, dans
`docs/adr/ontrack-engineering/`. Elles viennent du catalogue
[ontrack-engineering](https://github.com/trivoallan/ontrack-engineering), et
`AGENTS.md` résume celles qui sont acceptées. Les autres, « proposed »,
n'imposent rien.

Une fois par clone, à la racine, pour refuser tout commit qui contient un secret :

```bash
mise trust && mise install --locked
npm install
npm run hooks
```

[mise](https://mise.jdx.dev/installing-mise.html) fournit gitleaks, zizmor et Vale, aux versions
fixées dans `mise.toml`. Sans lui, le hook refuse les commits.

`npm run conventions` lance le contrôle qui tourne aussi sur chaque proposition de
fusion. Il informe, sans retenir le déploiement. Si gitleaks prend une valeur
factice pour un secret, l'excepter dans `.gitleaks.toml`.

`mise exec -- npm run lint:docs` relit les textes avec Vale. Les mots du projet, et ceux à éviter,
sont dans [`docs/glossary.md`](docs/glossary.md).

Pour changer une décision, demander à un agent de suivre `npx ontrack review`.
Relancer ensuite `npx ontrack apply`, qui met `AGENTS.md` à jour.

## Flux de syndication

Quatre flux RSS podcast, publics, servis par l'API :

| URL | ce qu'elle contient |
|---|---|
| `/api/rss` | les mix les plus récents du site |
| `/api/users/:username/rss` | les mix d'un curateur |
| `/api/playlists/:id/rss` | une playlist, dans son ordre : ses derniers épisodes parus, ou ses derniers ajouts |
| `/api/fournees/:numero/rss` | une fournée publiée ou en veille, dans l'ordre choisi |

`/api/channels/:id/rss` rend le même document qu'une playlist. C'est l'adresse des
anciennes chaînes, devenues des playlists, et leurs abonnés la lisent toujours.

Chacun est plafonné à 50 items — un client de podcast tronque de lui-même au
delà, et le site en compte des milliers.

**Aucun mix n'en est omis.** Ceux qui viennent de Mixcloud y figurent sans
`enclosure` : Mixcloud n'expose qu'un lecteur embarqué, aucun fichier
téléchargeable. Leur item porte titre, description et lien vers la page du mix,
qui sait les jouer. Un client de podcast peut choisir de masquer ces items —
c'est sa décision, prise sur un flux complet.

Les `enclosure` pointent vers `/api/mixes/:id/audio`, qui redirige (302) vers R2
ou vers la source distante, jamais vers l'hébergement directement : ces URL
vivent des années dans la base locale de chaque abonné, et le stockage du projet
a déjà changé une fois.

Une variable les concerne, décrite dans [`backend/.env.example`](backend/.env.example) :
`R2_PUBLIC_URL`.

## Référencement

Le `<head>` est écrit à la navigation par `useSeo` (`frontend/src/composables/useSeo.ts`) :
titre, description, canonique, Open Graph, carte Twitter, et des données
structurées schema.org par type de page — `MusicRecording` sur un mix,
`ProfilePage` sur un profil, `MusicPlaylist` sur une playlist rangée à la main,
`PodcastSeries` sur une playlist par date, `WebSite` avec sa
recherche sur l'accueil. Les écrans de compte (connexion, réglages, upload,
collection, édition) portent `noindex`. Le calcul est isolé dans
`frontend/src/utils/seo.ts`, testé sans DOM comme le reste.

Le plan de site est servi par l'API — il se construit à partir de la base, quand
le front n'est qu'un paquet de fichiers statiques :

| URL | ce qu'elle contient |
|---|---|
| `/api/sitemap.xml` | l'accueil, `/a-propos`, tous les mix, les profils publics, les playlists qui ont un mix |

`frontend/public/robots.txt` le déclare et vit, lui, sur le domaine du site :
c'est cette déclaration qui autorise un plan hébergé ailleurs. Il faut donc y
tenir à jour l'URL de l'API, et déclarer le plan dans la Search Console, où la
propriété vérifiée est le domaine du site. Les URL publiées prennent pour base
`FRONTEND_URL`, comme les flux.

### Aperçus de partage

Googlebot exécute le JavaScript et voit donc les balises écrites par `useSeo`.
Les robots qui fabriquent l'aperçu d'un lien collé dans une conversation —
Facebook, Discord, WhatsApp, Slack, Twitter/X, LinkedIn, Telegram, Signal,
Mastodon, Bluesky — ne l'exécutent pas : ils ne verraient que la coquille vide
de `frontend/index.html`, et tout lien s'afficherait sous le même titre, sans
pochette.

`frontend/public/.htaccess` les reconnaît à leur `User-Agent` et les redirige
(302) vers l'API, qui écrit un vrai document pour eux :

| URL | ce qu'elle décrit |
|---|---|
| `/api/preview/mixes/:username/:slug` | un mix : titre, artiste, compte, pochette, `og:audio` quand un fichier est jouable |
| `/api/preview/mixes/:id` | la même chose par l'ancienne adresse, que des liens déjà partagés portent |
| `/api/preview/users/:username` | un membre : nom, bio, avatar |
| `/api/preview/playlists/:username/:slug` | une playlist : titre, auteur, description, pochette |
| `/api/preview/playlists/:id` | la même chose par l'ancienne adresse |
| `/api/preview/channels/:username/:slug` | la même chose par l'adresse d'une ancienne chaîne |

Ces documents portent `noindex` et renvoient tout de suite vers la page réelle,
que leur `og:url` désigne : l'aperçu reste attribué au domaine du site.

**Googlebot n'est pas dans cette liste et ne doit pas y entrer** : lui servir un
document différent de celui d'un visiteur est du cloaking, que Google
sanctionne. Il voit le vrai site, où les mêmes balises sont écrites.

L'URL de l'API est en dur dans `.htaccess`, qui est un fichier statique sans
accès aux variables d'environnement : elle doit rester alignée sur
`VITE_API_BASE_URL` de `frontend/.env.production`. Le redirection plutôt qu'un
proxy `[P]` : mod_proxy n'est pas garanti sur l'hébergement mutualisé, et ces
robots suivent tous les redirections.

## Notes techniques

- Prisma 7 nécessite un driver adapter explicite (`@prisma/adapter-pg`) et le générateur client est configuré en `moduleFormat = "cjs"` pour rester compatible avec la compilation CommonJS de NestJS.
- Le streaming audio avec possibilité de scrubbing (seek) fonctionne nativement grâce au support des en-têtes `Range` par Cloudflare R2 lui-même (les objets sont servis directement depuis R2, pas par le backend NestJS) — aucune logique de streaming custom n'a été nécessaire.
- La durée des morceaux (`durationSec`) n'est pas calculée côté serveur (pas de dépendance ffprobe) ; le lecteur récupère la durée directement depuis l'élément `<audio>` une fois les métadonnées chargées.
