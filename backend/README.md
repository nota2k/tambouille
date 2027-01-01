# Backend Tambouille

API NestJS. Pour l'installation et le démarrage en local, voir le
[README racine](../README.md).

Ce fichier documente le **déploiement**, parce que c'est ici que vivent les
détails qui le contraignent : Passenger, le Node de l'hébergeur, et les
migrations Prisma.

## Comment une version arrive en production

Fusionner sur `main` ne met rien en ligne. **La production est une version, et rien
ne s'y ajoute** ([ADR-0003 locale, livraison par version seule](../docs/adr/local/ADR-0003-livraison-par-version-seule.md),
proposée, qui remplacerait l'[ADR-0002, livraison par version](../docs/adr/local/ADR-0002-livraison-par-version.md)).
Un déclenchement manuel peut toutefois y mettre une autre référence.

| Pour                          | Faire                                                                                                                       |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| publier ce qui attend         | fusionner la proposition « version X.Y.Z », que release-please tient à jour                                                 |
| publier une fournée           | Réglages → « Fournées », avec un compte administrateur : aucun déploiement                                                  |
| corriger en urgence           | fusionner le correctif, puis la proposition de version                                                                      |
| corriger sans le reste        | tirer une branche de l'étiquette en ligne, corriger, la donner à `ref`, puis fusionner aussi le correctif dans `main`       |
| revenir en arrière            | _Actions › CI › Run workflow_, depuis `main`, avec l'étiquette précédente dans `ref`                                        |
| savoir ce qui tourne en ligne | ouvrir <https://tambouille.pantagruweb.club/version.txt>                                                                    |

Un correctif parti par une branche et pas encore dans `main` disparaît à la
version suivante.

La proposition de version est ouverte par GitHub Actions. Sa CI attend donc un
clic sur « Approve workflows to run », en bas de la proposition, et de nouveau à
chaque mise à jour. Il faut le droit d'écriture sur le dépôt.

```
push sur main ──▶ backend · frontend · e2e          les trois vérifications
                  construire                        en même temps, pour une version :
                    │                                 assemble (deploy/version.sh), construit
                    │                                 les deux paquets, garde l'archive
                    ▼  needs
              release              tient la proposition de version,
                    │              crée l'étiquette si elle est fusionnée
                    ▼  si une version est créée, ou par Run workflow
              deploy
                    │
     reprend l'archive de `construire`, y écrit version.txt
                    │
     tar czf - (artefacts + deploy/plesk-deploy.sh)
                    │
     ssh nellybabtb@serveur ──▶ commande forcée de la clé :
                    │           ~/bin/tambouille-deploy-entry.sh
                    │             vide ~/tambouille-deploy/transit, y déballe l'archive
                    │             exécute transit/deploy/plesk-deploy.sh :
                    │               vérifie que l'archive est complète
                    │               npm ci --omit=dev DANS l'archive (si le verrou a changé)
                    │               vérifie le .env du serveur  (s'arrête s'il est refusé)
                    │               prisma migrate deploy   (s'arrête s'il échoue)
                    │               remplace prisma, dist, generated
                    │               échange node_modules    (un mv)
                    │               remplace le front dans httpdocs
                    │               puis le backoffice  (avertit, sans s'arrêter)
                    │               touch tmp/restart.txt
                    │◀──── code de sortie du script ─┘
                    │
     vérifie que l'API et le site répondent, et version.txt
     puis le backoffice  (avertit, sans faire échouer)
```

Le serveur est un Plesk mutualisé (pastis-hosting). Tambouille y a son propre
abonnement, `tambouille.pantagruweb.club`, dont l'utilisateur système est
`tambouille` :

- l'API vit dans `/var/www/vhosts/tambouille.pantagruweb.club/api.tambouille.pantagruweb.club/`,
  démarrée par le Node.js Toolkit de Plesk (Passenger) via `app.js`, qui charge
  `dist/src/main.js` ; Node 22 dans `/opt/plesk/node/22/bin` ;
- le front est servi depuis `httpdocs/`.

La CI se connecte en **`nellybabtb`**, l'utilisateur de l'abonnement
`nellybabillon.fr`, qui a les droits sur ce dossier par ACL. `tambouille`
n'a pas de clé autorisée, et son dossier — en 770 pour cette ACL — ferait
refuser toute clé par sshd.

## La clé de déploiement est bridée

La CI tient une clé dédiée, `tambouille-deploy`. Dans
`~/.ssh/authorized_keys` de `nellybabtb`, elle est déclarée ainsi :

```
restrict,command="/var/www/vhosts/nellybabillon.fr/bin/tambouille-deploy-entry.sh" ssh-ed25519 … tambouille-deploy
```

Quoi que demande la connexion, c'est ce point d'entrée qui s'exécute : pas de
shell, pas de redirection de port, et aucun accès aux autres sites de
l'abonnement. Il est la copie de [`deploy/plesk-entry.sh`](../deploy/plesk-entry.sh)
et ne change presque jamais : toute la logique vit dans
[`deploy/plesk-deploy.sh`](../deploy/plesk-deploy.sh), qui **arrive avec
chaque archive**. Le script exécuté est donc toujours le dernier publié.

Le revers est à savoir : qui peut pousser sur `main` peut faire exécuter du
code sur ce serveur, avec les droits de `nellybabtb`. C'est le niveau de
confiance déjà accordé au code applicatif — dit ici plutôt que tenu par la
structure.

Si `plesk-entry.sh` change, la copie du serveur ne suit pas d'elle-même : la
recopier en `~/bin/tambouille-deploy-entry.sh` (mode 700).

## Entrées du déclenchement manuel

| Entrée | Effet                                                                                                                       |
| ------ | --------------------------------------------------------------------------------------------------------------------------- |
| `ref`  | Déploie une étiquette, une branche ou un commit. **C'est le retour arrière**. Vide, redéploie la dernière version           |

Les trois vérifications testent la même référence que celle déployée.

**Toujours lancer depuis `main`, et choisir la version dans `ref`.** Deux autres
gestes semblent équivalents, et ne marchent pas pour la v0.6.0 et les versions d'avant :

- choisir l'ancienne étiquette dans le sélecteur de branche de GitHub ;
- relancer l'ancienne exécution qui avait publié cette version.

Tous deux emploient l'ancien workflow, qui prend les fournées dans les fichiers de
`main`, où elles ne sont plus. S'il envoie une archive, elle est incomplète et le
serveur la refuse : la production ne bouge pas.

Trois limites au retour arrière :

- **Les migrations ne reviennent pas.** Redéployer un ancien commit remet
  l'ancien code sur le schéma actuel. Sûr tant que les migrations ne font
  qu'ajouter ; pour une migration qui retire ou renomme, prévoir le retour à
  la main.
- **Les fournées récentes disparaissent de l'affichage** en revenant à la v0.6.0 ou
  avant : ces versions lisent leurs propres fichiers. Rien n'est perdu en base.
- **Un commit antérieur au passage à Plesk ne se déploie pas** : il ne contient
  pas `deploy/plesk-deploy.sh`. Le point d'entrée le refuse sans rien toucher.

## Les règles de sûreté à ne pas défaire

Elles sont écrites aussi dans `deploy/plesk-deploy.sh`, à côté des commandes
qu'elles justifient, et son test ([`deploy/plesk-deploy.test.sh`](../deploy/plesk-deploy.test.sh),
lancé par la CI) les garde.

- **Nommer un par un les répertoires remplacés, jamais de joker, et jamais le
  répertoire de l'API lui-même.** À sa racine vivent `.env`, `public/`, `tmp/`,
  et 222 Mo d'`uploads/` sauvegardés nulle part ailleurs. C'est la seule
  opération irréversible du déploiement.
- **Rien ne bouge sur le serveur avant les migrations.** Les dépendances
  s'installent dans l'archive, les migrations tournent depuis l'archive ; si
  l'une ou l'autre échoue, le script s'arrête et l'ancien code continue de
  tourner, sur un `node_modules` intact.
- **Le `.env` du serveur est contrôlé avant les migrations.** Le script lance
  `check-env`, le contrôle que l'API fait au démarrage. S'il refuse, l'ancien
  code reste en ligne et le journal de la CI nomme la variable à corriger.
- **`node_modules` s'échange, il ne se vide pas.** Un `npm ci` en place
  laisserait l'appli sans dépendances pendant l'installation, et à moitié
  installée en cas d'échec.
- **Le Node de Plesk, pas celui du `PATH`.** Le script préfixe
  `/opt/plesk/node/22/bin`, celui que Passenger exécute.
- **npm 12, pas celui de Plesk.** Node 22 livre npm 10, qui exécute les scripts
  d'installation des paquets. Le script lance npm 12 par `npx`, à la version
  `NPM_VERSION`. La CI porte la même, et le test vérifie qu'elles concordent.
  Il demande Node 22.22.2 au moins.

## Migrations : le déploiement les applique

Sur o2switch, la CLI Prisma 7 ne tenait pas dans la limite mémoire que
CloudLinux imposait aux processus lancés par cPanel, et les migrations se
lançaient à la main. Sur ce serveur, elle tourne — vérifié avec
`prisma migrate status` le 14 novembre 2026 —, et le script lance
`prisma@<version du package.json> migrate deploy` par npm 12, avec le `DATABASE_URL`
du `.env` de l'API.

Il passe `--config deploy/prisma.deploy.config.mjs`, livré dans l'archive, et
non `backend/prisma.config.ts` : celui-ci importe `prisma/config` et `dotenv`,
des dépendances de développement que `npm ci --omit=dev` ne pose pas.

Prisma télécharge son moteur de migration à ce moment-là, et non plus à
l'installation, dont les scripts sont bloqués. Sans réseau, la migration échoue
et l'ancien code reste en ligne.

Une migration en échec est notée comme telle dans `_prisma_migrations`, et
Prisma refuse ensuite tout `migrate deploy` (erreur P3009) tant qu'on ne l'a
pas tranchée en SSH : corriger la base à la main, puis
`npx prisma@7 migrate resolve --applied <nom>` — ou `--rolled-back <nom>` si
la migration doit être rejouée —, avec la même option `--config`.

Si une reprise de données doit s'intercaler entre deux migrations — une colonne
à remplir avant qu'un `NOT NULL` ne la ferme —, la découper en deux
versions : tout ce qui attend sur `main` part d'un coup.

## Secrets

Trois : `PLESK_SSH_KEY` (la moitié privée de `tambouille-deploy`),
`PLESK_SSH_HOST` (`167.86.109.6`) et `PLESK_SSH_KNOWN_HOSTS` (l'empreinte
ed25519 du serveur, `ssh-keyscan -t ed25519 167.86.109.6`). Sans cette
empreinte, la CI refuse de se connecter plutôt que d'accepter l'hôte à la volée.
Les trois tâches de vérification n'en lisent aucun — elles restent donc
exécutables depuis un fork.

`backend/.env` vit sur le serveur et n'est jamais transféré : le déploiement ne
peut pas l'écraser, et ne peut pas non plus le renseigner. Une variable nouvelle
demande un geste manuel. L'absence de `DATABASE_URL` ou de `JWT_SECRET` arrête le
déploiement ; celle des autres ne se voit qu'en empruntant le chemin qui les lit.

`INCONGRUES_WEBHOOK_SECRET` est de cette famille. Il garde la sonnette qui
prévient Tambouille qu'un mix vient d'être posté sur le forum Musiques
Incongrues. Le générer :

```
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

puis le poser dans `backend/.env` en production, sous ce nom. Tant qu'il est
absent, la route répond 404 : le dispositif est inactif, ce n'est pas une
panne.

**Sonner par en-tête, pas par URL.** La route s'ouvre de deux façons :

```
POST /api/webhooks/musiques-incongrues        Authorization: Bearer <secret>
POST /api/webhooks/musiques-incongrues/<secret>
```

La seconde est historique et n'est gardée que pour ne rien casser. Elle vient
de FoF Webhooks, qui ne laissait configurer qu'une adresse — extension
abandonnée depuis, sa validation d'URL exigeant un hôte Discord, Slack ou
Teams qu'aucune adresse Tambouille ne peut satisfaire.

Préférer l'en-tête n'est pas une élégance : un secret dans un chemin finit
**en clair dans les journaux d'accès** de l'hébergeur — constaté chez o2switch,
non supposé —, et il y reste dans les archives mensuelles compressées. Un secret ayant transité par
une URL doit être considéré comme lu dès que ces journaux sont partagés.

**Ce qui sonne aujourd'hui**, c'est un workflow n8n à deux nœuds : un
déclencheur RSS sur `https://www.musiques-incongrues.net/atom`, interrogé
toutes les minutes, et une requête `POST` vers la route ci-dessus. Il ne
transporte rien — la route ne lit jamais sa charge utile —, ce qui rend le
déclencheur interchangeable : un cron, un bouton ou une autre extension
prendraient sa place sans qu'une ligne de Tambouille ne bouge.

Le filet reste en place derrière : si la sonnette se tait, la synchronisation
repart à la visite du fil dès que le dernier passage remonte à plus d'une
heure.

La liaison d'un pseudo forum ne repose sur aucune variable d'environnement :
l'inscription au forum est ouverte, donc la simple saisie d'un pseudo ne prouve
rien — n'importe qui pourrait saisir celui d'un membre prolifique et faire
paraître ses mix sous son propre compte. `IncongruesVerificationService` exige
donc une preuve de possession avant d'autoriser la synchronisation :

1. Le membre saisit son pseudo forum (`POST /users/me/incongrues/token`) ;
   Tambouille enregistre le lien comme non vérifié et rend un jeton court, du
   genre `tambouille-7f3a9c`.
2. Le membre dépose ce jeton **dans le champ « Tambouille » de son profil**
   (extension Masquerade), ou à défaut le publie dans un message n'importe où
   sur le forum. Puis il revient cliquer sur « vérifier »
   (`POST /users/me/incongrues/verify`).
3. Tambouille cherche le jeton par l'API publique de Flarum, et ne marque le
   lien vérifié qu'en le trouvant.

Les deux chemins tiennent la même promesse — ni un champ de profil ni un
message ne peuvent être écrits par quelqu'un d'autre que le titulaire du
compte. Le profil est essayé **en premier** : rien à publier, rien à
supprimer, rien qui traîne sur le forum ensuite.

Le message reste en second recours, et il a sa raison d'être. `/api/users` en
liste répond `403` en anonyme et `/api/users/<pseudo>` répond `404` : seul
`/api/users/<id>` est ouvert, et l'identifiant ne se résout que par un message
de l'auteur. Un membre qui n'a jamais rien publié n'a donc pas de profil
atteignable — et si Masquerade est un jour désinstallée, le dispositif ne
meurt pas avec elle.

Un échec de lecture du profil n'est jamais remonté au membre : profil vide,
champ non public, extension absente ou forum en panne ne sont pas des erreurs,
ce sont des « pas de preuve ici », et l'autre chemin garde sa chance.

Le jeton expire au bout de 24 h — passé ce délai, une vérification en attente
échoue et le membre doit en redemander un. Seuls les liens vérifiés sont
synchronisés ; `DELETE /users/me/incongrues` délie et remet tout à zéro, à
tout moment, vérifié ou non.

## Les playlists reliées à une source

Une playlist peut se remplir seule depuis une émission publiée ailleurs. Le module
`playlists` s'en charge, sans planificateur : ce sont les visites qui relancent la
lecture, sans l'attendre. `GET /mixes` et `GET /mixes/arrivals`, que lit l'accueil, relisent toutes les sources en retard, la page
et le flux d'une playlist ne relisent que la sienne.

| Borne | Valeur | Constante |
|---|---|---|
| Relecture d'une source | une fois par heure au plus | `REFRESH_INTERVAL_MS` |
| Sources lues par passage | 10 | `MAX_SOURCES_PER_PASS` |
| Épisodes importés par source et par passage | 5 | `MAX_ITEMS_PER_PASS` |
| Essais pour un épisode en échec | 5 | `MAX_ATTEMPTS` |
| Sources reliées par compte | 10 | `MAX_SOURCES_PER_USER` |

Relier une source inscrit ses épisodes actuels au registre `playlist_source_items`
sans rien importer, et range la playlist par date. Seuls les suivants deviennent des mix. Un épisode daté de plus
de sept jours avant la liaison est tenu pour ancien : il s'importe à la main.

Le verrou est en base, et non en mémoire. Deux processus peuvent donc lire la même
source sans créer deux fois le même mix. Un mix supprimé ne revient pas, puisque son
épisode reste au registre.

Un mix arrivé par ce chemin porte `importedAutomatically`. Il ne bloque pas les autres
comptes : l'auteur de l'émission peut toujours publier son épisode.

## Les fournées et leurs administrateurs

Les fournées vivent en base. Un administrateur les compose et les publie dans
Réglages → « Fournées ». Les autres comptes ne voient pas cette section, et l'API
leur refuse ses routes. Une publication ou une correction se voit à la visite
suivante, sans déploiement.

**La base est la seule copie des fournées : il faut donc la sauvegarder.** Ce dépôt
ne décrit aucune sauvegarde. Vérifier qu'il en existe une avant de compter dessus.

| État      | Accueil            | Flux `/api/fournees/:numero/rss` |
| --------- | ------------------ | -------------------------------- |
| Brouillon | non                | 404                              |
| Publiée   | pendant ses dates  | oui, même hors dates             |
| En veille | non                | oui                              |

Le droit d'administrer se donne sur le serveur, et par aucune route. En root, depuis
le dossier de l'API :

```
sudo -u tambouille /opt/plesk/node/22/bin/node dist/src/scripts/set-admin.js <compte>
```

Ajouter `--revoke` pour le retirer. L'API relit ce droit à chaque appel : le retrait
vaut aussitôt. En local, la commande est `npm run admin:set -- <compte>`.

**Garder `FOURNEES_DIR` dans le `.env` du serveur** tant qu'un retour à la v0.6.0 ou
avant reste possible. La version actuelle l'ignore, mais l'ancien flux RSS la lit.

## Le backoffice

Le droit d'administrer ouvre les fournées et le [backoffice](../README.md#backoffice).
Il se donne avec la commande ci-dessus. Les routes `/api/admin/*` permettent :

| Sur | Ce qu'un administrateur peut faire |
| --- | --- |
| un compte | corriger le nom affiché et la bio, retirer la photo ou la bannière, le supprimer |
| un mix | le corriger comme son titulaire, relire sa source, le supprimer |
| le site | lire les statistiques |

Un compte administrateur ne se supprime pas par ces routes. Aucune ne modifie le droit
d'administrer, l'adresse mail ou le nom d'utilisateur.

Une suppression est définitive. Elle laisse une ligne au journal de l'API, sur la sortie
standard du processus, sans adresse mail :

```
suppression admin=<identifiant> nature=<mix|compte> id=<identifiant> titulaire=<nom d'utilisateur>
```

Le titulaire sans nom d'utilisateur est désigné par son identifiant. Pour retrouver une
suppression, chercher `suppression admin=` dans ce journal. Ce dépôt ne dit pas où
Passenger le range : le vérifier sur le serveur avant d'en avoir besoin.

`ADMIN_URL`, dans le `.env` du serveur, autorise le sous-domaine à appeler l'API. Son
dossier, `admin-tambouille.pantagruweb.club`, reçoit `frontend/dist-admin`. S'il manque ou
ne s'écrit pas, le déploiement avertit et continue. Les réglages à faire une fois sont
dans le [README racine](../README.md#à-faire-une-fois-sur-le-serveur).

## L'adresse publique des fichiers

Le backend ne stocke que des clés d'objet. C'est `R2_PUBLIC_URL` qui les rend
absolues dans les `enclosure`. Sa valeur est celle de `VITE_R2_PUBLIC_URL` côté frontend.

## Images : tout entre, du WebP sort

Toute image stockée par l'API est convertie en WebP et réduite au plafond de
son usage — 1400 px pour une pochette, 512 pour un avatar, 2000 pour une
bannière (`src/common/image.ts`). Une seule taille est conservée par image : le
site n'a pas de variantes, donc chaque plafond est celui du plus grand
affichage.

Les deux chemins d'entrée y passent, pour que ce qui est stocké ne dépende pas
du chemin emprunté :

- le formulaire d'upload, via le moteur de stockage de `src/common/upload.utils.ts` ;
- les pochettes que le serveur va chercher lui-même à la source, via `CoverImportService` et `StoredFilesService`.

**L'audio n'est pas concerné et ne doit pas l'être** : le moteur n'intercepte
que les types `image/*` et laisse le reste à `multer-s3`, qui streame le fichier
vers R2. Un mix pèse jusqu'à 250 Mo ; le charger en mémoire pour l'inspecter
mettrait le serveur à genoux à deux dépôts simultanés. Les images, elles, sont
plafonnées à 5 Mo à l'entrée du moteur — plus strict que la limite de la requête
sur le dépôt d'un mix, qui n'a de sens que pour l'audio.

L'orientation EXIF est appliquée aux pixels avant l'encodage : le WebP produit
ne porte plus la consigne, et une photo prise de travers resterait couchée pour
toujours.

### Effacer les fichiers que rien ne désigne

Avant le module `src/stored-files/`, un compte supprimé, une photo remplacée ou un envoi refusé
laissaient leurs fichiers sur R2. `src/scripts/clean-stored-files.ts` les retrouve. **Il ne fait que
les lister sans `--apply`**, et un fichier effacé ne se récupère pas. En root sur le serveur, depuis
le dossier de l'API :

```
sudo -u tambouille /opt/plesk/node/22/bin/node dist/src/scripts/clean-stored-files.js
```

Lire la liste, puis relancer avec `--apply`. Le script garde les fichiers de moins de 24 heures. Il
refuse `--apply` si `FRONTEND_URL` n'est pas en `https`, et s'arrête si la base ne désigne aucun
fichier. Un site local qui partage le stockage de la production verra ses propres essais dans la
liste.

### Comparer deux buckets

`src/scripts/compare-buckets.ts` vérifie que tout un bucket R2 est bien arrivé dans un autre, par le
nom et la taille de chaque fichier. Il sert à changer de compte Cloudflare, avant de supprimer
l'ancien bucket, et ne fait que lire. Depuis `backend/`, sur son poste :

```
export SOURCE_R2_ACCOUNT_ID=… SOURCE_R2_ACCESS_KEY_ID=… SOURCE_R2_BUCKET_NAME=…
export TARGET_R2_ACCOUNT_ID=… TARGET_R2_ACCESS_KEY_ID=… TARGET_R2_BUCKET_NAME=…
read -rs SOURCE_R2_SECRET_ACCESS_KEY && export SOURCE_R2_SECRET_ACCESS_KEY
read -rs TARGET_R2_SECRET_ACCESS_KEY && export TARGET_R2_SECRET_ACCESS_KEY
npm run compare:buckets
```

Il sort en erreur si un fichier est absent ou de taille différente. Les fichiers déposés depuis la
bascule sont comptés à part : ils ne sont que dans le nouveau bucket.

### Importer des archives dans une playlist

`src/scripts/import-archives.ts` remplit une playlist depuis un dossier de mp3, local ou
WebDAV. Il écrit directement sur R2, donc sans la limite de 250 Mo d'un dépôt.
**Il ne fait rien sans `--apply`** : à blanc, il lit le forum et ouvre chaque fichier
sans l'envoyer. En root sur le serveur, depuis le dossier de l'API :

```
export ARCHIVES_USER=…                          # WebDAV seulement
read -rs ARCHIVES_PASSWORD && export ARCHIVES_PASSWORD
sudo -u tambouille --preserve-env=ARCHIVES_USER,ARCHIVES_PASSWORD \
  /opt/plesk/node/22/bin/node dist/src/scripts/import-archives.js \
  --manifest=/tmp/manifeste.json \
  --source=https://nuage.exemple/remote.php/dav/files/moi/dossier \
  --user=compte --playlist="Le Secret" --limit=3
```

Le manifeste est un tableau JSON. `post` désigne le message du forum qui présente
l'épisode, `<discussion>/<numéro>` : le titre, le texte et la tracklist en viennent.

```json
[
  {
    "file": "Le_Secret_6.1.mp3",
    "title": "Le Secret 6.1",
    "publishedAt": "2015-09-21",
    "post": "9537/1"
  }
]
```

Relancé, le script saute les épisodes de même titre et de même date déjà dans la playlist.
Il affiche l'adresse de chaque mix créé. S'il crée la playlist, elle est rangée par date.
`--channel` reste accepté à la place de `--playlist`.

### Importer toute une source

`src/scripts/import-source.ts` crée un mix par épisode que liste une adresse : un site, une
émission, un flux. L'audio reste chez la source, sauf avec `--copy-audio`, qui le
copie sur R2. L'adresse de la page passe alors dans la description. **Il ne fait rien sans
`--apply`** : à blanc, il lit chaque épisode et affiche ce qu'il créerait. En root sur le serveur, depuis le
dossier de l'API :

```
sudo -u tambouille /opt/plesk/node/22/bin/node dist/src/scripts/import-source.js \
  --url=https://emissionzero.be/ \
  --user=compte --playlist="Emission Zéro" --copy-audio --limit=3 \
  --cover=https://tambouille.pantagruweb.club/pochette-emission-zero.png
```

`--cover`, un fichier ou une adresse https, habille la playlist créée et les épisodes sans
pochette.

Relancé, il ne recrée pas un mix que le compte a déjà : il le range dans la playlist, et
son audio reste où il est.

### Retrouver les durées manquantes

`src/scripts/backfill-durations.ts` remplit la durée des mix qui n'en ont pas. Mixcloud la
donne par son API. Un mp3 l'annonce dans son en-tête, ou se mesure si son débit est
constant. **Il n'écrit rien sans `--apply`.** En root sur le serveur, depuis le dossier de
l'API :

```
sudo -u tambouille /opt/plesk/node/22/bin/node dist/src/scripts/backfill-durations.js
sudo -u tambouille /opt/plesk/node/22/bin/node dist/src/scripts/backfill-durations.js --apply
```

Il finit par la liste des mix sans durée retrouvée, dont tous ceux de SoundCloud. Un mp3
déposé à la main arrive sans durée : relancer le script la pose.

### Reprendre les images déjà stockées

`src/scripts/backfill-webp.ts` convertit l'existant : les pochettes de mix, les
avatars et les bannières, aussi bien les objets R2 que les fichiers d'avant la
migration (`/uploads/...`). **Il ne fait rien sans `--apply`.**

```
npm run backfill:webp -- --limit 5              # à blanc, cinq lignes par cible
npm run backfill:webp -- --apply --keep-original
npm run backfill:webp -- --apply
```

En production, `ts-node` n'est pas installé (`npm install --omit=dev`) et `node` n'est pas
dans le chemin de root. Tout script déjà déployé se lance ainsi, en root, depuis le dossier
de l'API :

```
sudo -u tambouille /opt/plesk/node/22/bin/node dist/src/scripts/backfill-webp.js --apply
```

Pour chaque image : écrire la nouvelle, PUIS mettre à jour la colonne, PUIS
effacer l'ancienne. Interrompu entre deux étapes, ce qui reste est au pire un
objet que plus rien ne référence ; l'ordre inverse laisserait une colonne
pointant vers un objet effacé, c'est-à-dire une pochette disparue du site. Le
script est donc reprenable : relancé, il saute ce qui est déjà en WebP.

`--keep-original` n'efface pas les anciens objets — une première passe prudente,
au prix d'objets orphelins à nettoyer ensuite. `--only=covers,avatars,banners`
restreint le périmètre, `--limit N` le nombre de lignes par cible. Un échec sur
une image est signalé et compté sans arrêter les autres ; le code de sortie vaut
1 s'il y en a eu.

Mesuré sur les données de développement : 9,2 Mo d'images ramenés à 485 ko.

`sharp` est une dépendance native : `npm install --omit=dev` télécharge le
binaire de la plateforme au déploiement, comme pour toute autre dépendance.

## Ce qui reste manuel

- Ajouter une variable d'environnement en production.
- Donner ou retirer le droit d'administrer.
- Sauvegarder la base.
- Tout ce qui touche à Plesk : la clé bridée et son point d'entrée, les droits
  du dossier, la version de Node de l'appli.
- Générer `INCONGRUES_WEBHOOK_SECRET` et déclarer le webhook côté Flarum, voir
  la section Secrets.
