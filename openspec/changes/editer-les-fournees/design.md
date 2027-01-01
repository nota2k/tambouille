# Design

## Context

Motivation et décisions : voir `proposal.md`. Ce que le code impose :

- **Aucun rôle n'existe.** Le jeton de connexion ne porte que l'identifiant du compte.
- **Le texte du bandeau s'affiche sans attendre l'API.** Il est dans le paquet du site ; seuls les mix arrivent ensuite. Quand il l'attendait, toute la page sautait : 0,77 de décalage cumulé, pour un seuil de 0,1.
- **Deux analyseurs lisent le même format**, un pour l'accueil et un pour le flux RSS.
- **Une fournée a son propre déploiement** : `main` fournit les fournées, l'étiquette fournit le code.

## Goals / Non-Goals

**Goals :**

- Publier, corriger ou retirer une fournée sans commit ni déploiement, y compris depuis un téléphone.
- Voir le vrai bandeau avant de publier.
- Garder les numéros et les adresses des flux.

**Non-Goals :**

- Gérer les comptes ou les mix, qui viendront ensuite.
- Un rôle de rédaction distinct, ou donner le droit d'administrer depuis l'écran.
- Un historique des modifications, ou l'édition à plusieurs : la dernière écriture l'emporte.
- Une page publique d'archives, et le gabarit `carousel`.

**À ne pas faire :** dégrader nettement l'accueil pour le confort de l'éditeur. La décision 5 fixe les limites.

## Approaches

| Approche | Avantage | Prix |
|---|---|---|
| **En base (retenue)** | Publication immédiate, socle pour la suite | Le plus gros chantier, plus d'historique git |
| Commit sur GitHub par l'éditeur | Accueil et flux inchangés | Déploiement à chaque correction, jeton d'écriture sur le serveur |
| Simple générateur de fichier | Le plus léger | Toujours un commit, rien de réutilisable |

La base a été choisie parce que les comptes et les mix suivront.

## Decisions

### 1. Le droit d'administrer

`User.isAdmin`, faux par défaut. Une garde relit cette colonne à chaque requête sur `/api/admin/*` : un
droit retiré cesse aussitôt, sans attendre la fin du jeton. Sans session, la réponse est 401 ; sans le
droit, 403.

`GET /auth/me` rend `isAdmin`, pour afficher la section « Fournées » dans les réglages du compte. Le site
ne fait que masquer : c'est l'API qui protège. Un compte sans droit voit la page introuvable.

Un script, `set-admin`, donne ou retire le droit à un compte. En production, il se lance par `node` sur
le fichier compilé, comme le README du backend le décrit pour les autres. Aucune route ne modifie cette
colonne.

### 2. Le modèle

`Fournee` porte les champs actuels du fichier, plus son état. `FourneeMix` relie une fournée à un mix,
avec sa position.

| Champ | Règle à la publication |
|---|---|
| `number` | entier positif, unique |
| `layout` | `large`, quatre mix, ou `tall`, cinq mix |
| `title`, `period`, `curator`, `intro` | non vides |
| `color` | `#RRGGBB` |
| `inverted` | vrai ou faux |
| `startsOn`, `endsOn` | jours sans heure, la fin n'est pas avant le début |
| `status` | `draft`, `published` ou `paused` |

Le lien se fait par l'identifiant du mix, et non plus par son adresse : on est dans la même base. Un mix
ne figure qu'une fois par fournée. Un mix supprimé quitte la fournée.

### 3. Les états

| État | Accueil | Flux RSS | Actions |
|---|---|---|---|
| Brouillon | non | 404 | enregistrer, publier, supprimer |
| Publiée | pendant ses dates | oui, même hors dates | enregistrer, mettre en veille |
| En veille | non | oui | enregistrer, republier |

Un brouillon s'enregistre incomplet : seul le numéro est exigé. Les autres états exigent toutes les
règles à chaque enregistrement. Une fournée déjà publiée ne se supprime pas et garde son numéro, car des
abonnés détiennent l'adresse de son flux.

Exception : si un mix a été supprimé, la fournée reste en ligne avec ceux qui restent. L'éditeur le
signale, et demande de compléter au prochain enregistrement.

### 4. Les routes

| Route | Rôle |
|---|---|
| `GET /fournees/current` | La fournée du jour avec ses mix, ou `{ "fournee": null }` |
| `GET /admin/fournees` | Toutes, la plus récente en tête |
| `POST /admin/fournees` | Créer un brouillon |
| `GET`, `PATCH`, `DELETE /admin/fournees/:id` | Lire, enregistrer, supprimer un brouillon |
| `POST /admin/fournees/:id/publish` et `/pause` | Changer d'état |

Le jour est celui de Paris, comme pour le menu du jour. Si plusieurs fournées conviennent, celle qui a
commencé le plus récemment l'emporte ; à égalité, le plus grand numéro. Avec moins de trois mix, la
réponse est `null`, comme aujourd'hui : elle ne cède pas la place à la précédente.

Un conflit de numéro rend 409. Une règle non tenue rend 400, avec le champ en cause.

### 5. L'accueil ne saute pas

L'accueil demande la fournée avant le menu, sans attendre le code de la page : le document ouvre déjà la
connexion à l'API, et la demande part avec la première navigation. Tant que la fournée n'a pas répondu, il ne montre que la
navigation du site et un fond vide : ni titre, ni onglets, ni squelette, que le bandeau pousserait vers
le bas. Puis tout s'installe d'un coup. Au bout d'une seconde et demie, ou en cas d'échec,
la page s'affiche sans bandeau, et il n'apparaît plus pendant cette visite.

Une recherche n'attend pas la fournée. Deux limites, mesurées avec et sans fournée, contre l'accueil
actuel et dans les mêmes conditions :

- le décalage cumulé reste sous 0,1 ;
- le plus grand élément visible n'arrive pas plus de 200 ms plus tard.

### 6. L'éditeur

```text
/settings, section « Fournées », pour un administrateur seulement
  [ Nouvelle fournée ]
  N°21  Sous la neige     Brouillon                       Modifier
  N°20  I want WANT !     Publiée · terminée le 12 déc.   Modifier

/settings/fournees/:id
  ← Réglages   Fournée n°21  [Brouillon]      Supprimer  [Enregistrer]  [Publier]
  ───────────────────────────────────────────────────────────────────────────────
  Le propos                     Aperçu                          Voir en grand
   numéro, choisie par,         ┌──────────────────────────────────────────┐
   titre, texte                 │                                          │
  Les mix    « 3 mix sur 5 »    │   le vrai bandeau, réduit à la colonne   │
   monter, descendre, retirer,  │                                          │
   ajouter par recherche        └──────────────────────────────────────────┘
  L'allure
   gabarit, couleur, fond
  Les dates
   du, au, période affichée
```

- La gestion des fournées vit dans l'espace personnel, sans écran d'administration à part (demandé le 1er janvier 2027, après la maquette). Un autre compte ne voit ni la section ni l'éditeur.
- L'aperçu emploie `FourneeBanner` et suit la saisie, sans enregistrer. Un champ vide y laisse un texte d'attente.
- L'aperçu reste visible à droite pendant la saisie. « Voir en grand » le passe en pleine largeur. Sur téléphone, il suit le formulaire.
- Les actions restent en haut de l'écran. Une fournée publiée propose « Mettre en veille » au lieu de « Publier », et une fournée en veille « Republier ».
- Une règle non tenue s'affiche sous son champ, et l'écran y défile.
- La recherche de mix emploie `GET /mixes?q=`.
- Passer de cinq à quatre mix ne retire rien : l'écran demande d'en enlever un.
- « Choisie par » reprend le nom du compte connecté, et reste modifiable.
- « Publier » enregistre d'abord la saisie. Avec des dates à venir, le bouton dit « Programmer ».
- Quitter avec une saisie non enregistrée demande confirmation. Supprimer aussi.
- Ces écrans sont chargés à part, hors index, et n'alourdissent pas l'accueil.

### 7. La reprise

La migration crée les tables et insère les fournées 18, 19 et 20. Elle retrouve les mix par compte et
adresse, sans tenir compte de la casse du compte. Un mix introuvable est omis.

Les adresses ont été essayées sur le site le 1er janvier 2027. Les mix que la 18 attribue à `djnelly` sont
aujourd'hui chez `nota2k` : la migration emploie ce compte.

| N° | Source | Mix trouvés en ligne | État |
|---|---|---|---|
| 18 | `_archived/2026-hiver.md` | 4 sur 5 | en veille |
| 19 | `2026-violence.md` au commit `ff80e70` | 5 sur 5 | en veille |
| 20 | `2026-want.md` | 4 sur 4 | publiée, terminée |

Le cinquième mix de la 18, celui de `Lenta-po`, n'est plus sur le site. Les flux de la 18 et de la 19
répondent 404 aujourd'hui ; la reprise les rouvre.

Le fichier de la 19 a été remplacé en novembre par un exemple numéroté 99, qui n'est pas repris.

## Left to the builder

La découpe des composants et des services, les textes exacts, l'apparence des écrans dans le style
existant, et la façon de tester la migration.

## Risks / Trade-offs

- [L'accueil dépend d'une réponse de plus] → demandée avant le menu, bornée dans le temps, mesurée avant la fusion.
- [L'historique git des fournées s'arrête] → la base est la seule source : aucune sauvegarde n'est décrite dans le dépôt. Son existence est à confirmer avant la mise en ligne.
- [Un compte administrateur volé peut changer l'accueil] → portée limitée aux fournées, et droit retiré sans délai.

## Migration Plan

1. Fusionner. Ne plus modifier de fichier de fournée entre la fusion et la version suivante.
2. Publier la version : la migration ne fait qu'ajouter, l'ancien code l'ignore.
3. Donner le droit au compte choisi, par la commande du serveur.

Pour revenir en arrière, redéployer l'ancienne version : elle contient encore ses fichiers, et son script
de déploiement les exige. L'archive préparée par `ci.yml` joint donc le dossier des fournées quand la
version choisie en a un. Ce cas est à tester avant la fusion. Les fournées créées entre-temps restent en
base, mais ne s'affichent plus.

Pour le reste, `version.sh`, `plesk-deploy.sh`, leurs tests et `ci.yml` perdent leur cas particulier. L'ADR-0002 dit que
la production est « une version, plus les fournées de `main` » : une nouvelle décision la remplace, à
faire accepter. L'ADR-0001 cite la relecture des
fichiers de fournée par les tests. Son texte est figé : l'ADR-0003 dit que ce passage ne vaut plus.
