# Design

## Context

Motivation et décisions : voir `proposal.md`. Ce que le code et le serveur imposent :

- **Le droit existe.** `User.isAdmin` se donne par `set-admin`, et `AdminGuard` le relit à chaque appel.
- **Les services comparent le titulaire au compte connecté.** Aucun chemin ne laisse agir sur le mix d'un autre.
- **La session est propre à une adresse.** Elle vit dans le `localStorage` du navigateur : le sous-domaine ne voit pas celle du site.
- **L'API n'accepte qu'une origine**, `FRONTEND_URL`. Les flux et les courriels lisent aussi cette variable : elle doit rester une seule adresse.
- **Les écoutes n'ont pas d'historique.** `playsCount` est un total par mix, et ignore les mix lus depuis une autre plateforme. `PlayHistory` ne garde que la dernière écoute d'un compte pour un mix.

## Goals / Non-Goals

**Goals :**

- Retrouver un compte ou un mix, le corriger ou le supprimer, en quelques gestes et sans toucher à la base.
- Voir d'un coup d'œil la taille du site et son évolution.
- Ne rien ajouter au code que reçoivent les visiteurs.

**Non-Goals :**

- Donner le droit d'administrer depuis l'écran : la commande du serveur reste le seul chemin.
- Suspendre un compte, prévenir la personne, ou changer le titulaire d'un mix.
- Gérer les playlists, les commentaires ou les fournées.
- Mesurer les écoutes dans le temps, ou relire Google Analytics.

**À ne pas faire :** ouvrir un chemin qui contourne les règles des services, comme l'effacement des fichiers, la
source audio unique ou l'adresse figée d'un mix.

## Approaches

| Approche | Avantage | Prix |
|---|---|---|
| **Site à part, même dépôt (retenue)** | Composants partagés, code absent du site public, publié avec chaque version | Une construction et un dossier de plus à déployer |
| Pages dans le site actuel | Le plus rapide | Le sous-domaine ne serait qu'un raccourci, tout serait mêlé au site public |
| Projet séparé | Indépendance totale | Composants et règles en double |

## Decisions

### 1. L'accès

L'écran de connexion demande l'adresse mail ou le nom d'utilisateur, et le mot de passe, par
`POST /auth/login`. Si le compte n'est pas administrateur, la session est refermée aussitôt et l'écran dit
« Ce compte n'a pas accès au backoffice. » Un compte créé par Google ou par la carte de membre se donne d'abord
un mot de passe dans les réglages du site.

Le site ne fait que masquer : chaque route de `/api/admin/*` passe par `JwtAuthGuard` puis `AdminGuard`. Une
session expirée ou un droit retiré ramène à la connexion. Les autres refus, comme un mauvais mot de passe ou la
suppression d'un administrateur, s'affichent sur place : le refus d'`AdminGuard` porte donc un code qui le distingue.
La connexion recouvre alors l'écran sans le fermer : une saisie en cours est là au retour. La page demandée s'ouvre
après connexion.

### 2. Les écrans

Disposition validée sur maquette cliquable le 1er janvier 2027.

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ Tambouille backoffice   Accueil  Utilisateurs  Mixs  Fournées ↗  nota2k Quitter│  bandeau noir
└──────────────────────────────────────────────────────────────────────────────┘

/                  Statistiques                                    Au 1 janv. 2027
  ┌ Comptes ──┬ Mixs ─────────┬ Écoutes ──┬ Auditeurs récents ──┐
  ├ Playlists ┼ Commentaires ─┼ Favoris ──┼ Mixs sans pochette ─┤   deux colonnes sur téléphone
  └───────────┴───────────────┴───────────┴─────────────────────┘
  Nouveaux mixs par mois               Nouveaux comptes par mois
  Les mixs les plus écoutés            Les comptes les plus actifs

/utilisateurs      Rechercher, Trier par
  photo  nom affiché [admin]  @nom   adresse mail   inscription   mixs   Modifier

/utilisateurs/:id  ← Utilisateurs     nom affiché [admin]            [Enregistrer]
  Nom affiché                        │ Nom d'utilisateur, adresse mail
  Bio                                │ Inscription, connexion par
  Photo        [Retirer la photo]    │ Contenu, avec un lien vers ses mixs
  Bannière     [Retirer la bannière] │ [Supprimer le compte…]

/mix               Rechercher, Titulaire, Pochette, Trier par
  pochette  titre / artiste   @titulaire   ajouté le   écoutes   Modifier

/mix/:id           ← Mixs     titre                                  [Enregistrer]
  Le formulaire du titulaire         │ Titulaire, ajouté le, écoutes
                                     │ Fournée, adresse
                                     │ [Voir sur le site ↗]
                                     │ [Supprimer le mix…]
```

- « Enregistrer » reste inactif tant que rien n'a changé.
- Les cases « Comptes », « Mixs » et « Mixs sans pochette » ouvrent la liste correspondante.
- Un compte sans nom d'utilisateur porte la mention « inscription inachevée ».
- Un mix lu depuis une autre plateforme montre un tiret à la place de ses écoutes.
- Tris des comptes : inscription récente, nom, nombre de mixs. Tris des mixs : ajout récent, titre, écoutes.

- Les listes gardent la recherche, le tri et la page dans l'adresse.
- L'apparence reprend les couleurs, les polices et les champs de Tambouille, en plus dense, sans les traits décoratifs.
- Tout s'emploie au clavier et sur téléphone. Les tableaux y deviennent des lignes empilées.
- Quitter un formulaire modifié demande confirmation.

### 3. Les routes

| Route | Rôle |
|---|---|
| `GET /admin/stats` | Les statistiques |
| `GET /admin/users` | Liste : `q`, `sort`, `page` |
| `GET`, `PATCH`, `DELETE /admin/users/:id` | Lire, corriger, supprimer |
| `GET /admin/mixes` | Liste : `q`, `userId`, `cover=none`, `sort`, `page` |
| `GET`, `PATCH`, `DELETE /admin/mixes/:id` | Lire, corriger, supprimer |
| `POST /admin/mixes/:id/source` | Relire la source, sans enregistrer |

La recherche d'un compte porte sur le nom d'utilisateur, le nom affiché et l'adresse mail. Elle montre aussi les
comptes qui n'ont pas encore choisi de nom d'utilisateur. Celle d'un mix porte sur le titre et l'artiste.

Aucune route ne rend de mot de passe, même haché, ni de jeton du forum. L'adresse mail ne sort que par les
routes d'administration.

### 4. Les mêmes règles que le titulaire

Les contrôleurs d'administration appellent les mêmes services que le site. Chaque méthode concernée sépare
deux questions : « qui a le droit ? » et « que faire ? ». Le contrôle du titulaire reste sur les routes actuelles,
inchangées. Ces points demandent de l'attention :

- La trace d'un mix supprimé, `DeletedSource`, s'enregistre au nom du **titulaire**. Au nom de l'administrateur, la synchronisation du forum recréerait le mix.
- Supprimer un compte passe par `eraseWithAccount`, qui efface ses fichiers.
- Retirer une photo ou une bannière efface aussi son fichier. Ce geste n'existe pas encore.
- Les méthodes du profil refusent un compte sans nom d'utilisateur et rendent le profil public. La correction par un administrateur a donc les siennes, sans cette limite.
- Une partie des règles de modification d'un mix vit dans le contrôleur : pochette envoyée ou relue, effacement si l'enregistrement échoue, avertissement `pochetteNonImportee`. Cet enchaînement est extrait et partagé, pas recopié.

Le formulaire de mix sort de `EditMixView` et sert aux deux sites. L'écran du titulaire ne change pas : il
garde son contrôle du titulaire, sa route de retour et ses balises.

### 5. Les suppressions

- **Un mix :** une confirmation donne son titre et son titulaire. Elle signale les fournées qui le citent, par leur numéro, car elles perdraient ce mix.
- **Un compte :** la confirmation annonce le nombre de mix et de playlists qui partent avec lui, et celui des commentaires, ceux des autres sur ses mix compris. Elle signale aussi les fournées touchées : à moins de trois mix, une fournée quitte l'accueil. Il faut retaper son nom d'utilisateur, ou son adresse mail s'il n'en a pas encore.
- **Un administrateur :** l'API refuse par un 403. L'écran ne propose pas le bouton, et dit pourquoi.

Chaque suppression laisse une ligne au journal du serveur : l'administrateur, la nature, l'identifiant et le
titulaire, sans adresse mail.

Le jeton d'un compte supprimé reste signé sept jours au plus. Il n'ouvre les données de personne, mais l'API doit
répondre 401 à ses demandes, et non une erreur 500, pour que le site le déconnecte.

### 6. Les statistiques

| Bloc | Définition |
|---|---|
| Comptes, mix, playlists, commentaires, favoris | nombre total, et ajouts des 30 derniers jours |
| Écoutes | somme de `playsCount`, avec la mention « hors mix lus depuis une autre plateforme » |
| Auditeurs récents | comptes connectés ayant écouté un mix depuis 30 jours |
| Mixs sans pochette | mixs dont la pochette est absente |
| Nouveautés | mix et comptes ajoutés par mois, sur 12 mois, mois en cours compris, à l'heure de Paris |
| Les plus écoutés | 10 mix au plus, par `playsCount`, sans ceux qui n'ont aucune écoute |
| Les plus actifs | 10 comptes, par nombre de mix, avec leurs écoutes |

Un mois sans ajout vaut zéro et se montre. Les courbes ne comptent que ce qui existe encore : supprimer un mix le
retire aussi du passé. L'écran le dit. Les barres sont en HTML et CSS, sans bibliothèque, et chaque valeur se lit
aussi en texte. Les chiffres sont calculés à chaque visite : le catalogue compte quelques centaines de mix.

### 7. La construction

- Le code du backoffice vit dans `frontend/src/admin/`. Les tests, la couverture et les types le prennent sans réglage. `dist-admin` rejoint les dossiers ignorés par git, prettier, oxlint et eslint.
- Une seconde configuration de Vite construit `frontend/dist-admin`. `npm run build` produit les deux sites.
- Le site public ne reçoit rien de `src/admin/`, ni code ni style. Tailwind lit tout le dossier par défaut : la feuille publique exclut `src/admin/`, et celle du backoffice déclare aussi les composants partagés. Un contrôle sur les fichiers construits le vérifie à chaque `npm run build`.
- L'adresse du site public est une variable de construction, pour « Voir sur le site » et « Fournées ».
- Le backoffice ne charge ni Google Tag Manager ni Google Analytics.
- Il a son `.htaccess` : repli sur sa page d'entrée, même cache que le site, et trois en-têtes, `X-Robots-Tag: noindex`, `X-Frame-Options: DENY` et `Referrer-Policy: same-origin`. Son `robots.txt` interdit tout. Ceux du site public ne doivent pas s'y retrouver.
- Les polices de `public/fonts/` sont livrées avec lui.

### 8. La livraison

`ADMIN_URL` est une variable facultative de l'API. Présente, elle s'ajoute aux origines acceptées ; absente, le
site public marche comme avant. Elle n'entre pas dans `check-env`.

L'archive emporte `frontend/dist-admin`, sauf pour une version qui n'en a pas. `plesk-deploy.sh` le
pose après le site public, dans `/var/www/vhosts/tambouille.pantagruweb.club/admin.tambouille.pantagruweb.club`. Le
dossier n'est jamais supprimé lui-même.

Si ce dossier manque ou ne s'écrit pas, le reste se déploie et la livraison affiche un avertissement : le backoffice ne
doit jamais bloquer un correctif du site. La dernière étape vérifie que le backoffice répond, avec la même règle.

Revenir à une version sans backoffice laisse l'ancien dossier en place : ses appels échouent, et l'écran dit que
l'API ne répond pas à cette demande.

## Left to the builder

La découpe des composants et des services, les textes exacts, la manière de livrer les polices, et le détail de
l'apparence dans le style existant.

## Risks / Trade-offs

- [Un compte administrateur volé peut tout supprimer] → le droit se retire aussitôt par la commande du serveur. La connexion n'a aujourd'hui aucune limite d'essais : à traiter à part, et un mot de passe unique et long est à conseiller.
- [Une suppression ne se rattrape pas] → confirmations, nom à retaper, et sauvegarde régulière de la base à mettre en place. La seule connue date du 1er janvier 2027. Les fichiers effacés ne sont dans aucune sauvegarde connue.
- [Modifier le contenu d'un autre sans le prévenir] → accepté pour un seul administrateur, à revoir s'il y en a deux.
- [Toucher aux services des mix peut casser l'écran du titulaire] → ses tests restent inchangés et doivent passer.

## Migration Plan

1. Créer l'entrée DNS `admin.tambouille` vers `167.86.109.6`, puis le certificat dans Plesk.
2. Rendre le dossier du sous-domaine accessible en écriture à `nellybabtb`, le compte du déploiement. Le 1er janvier 2027, il ne peut que le lire.
3. Ajouter `ADMIN_URL` au `.env` du serveur.
4. Publier la version, puis se connecter et essayer chaque écran.

Sans les étapes 1 à 3, le site public se met à jour normalement, mais le backoffice reste inaccessible.

La capacité `administration` vient d'`editer-les-fournees`, qui n'est pas archivé : il doit l'être avant ce changement.
