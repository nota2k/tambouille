# Design

## Context

Motivation et suppositions : voir `proposal.md`. Ce que le code et les données imposent :

- **Deux contributeurs**, relevés en ligne le 31 décembre 2026 : 237 mix pour l'un, 33 pour l'autre.
- **Aucune tâche planifiée** dans le backend : rien ne peut préparer le menu à minuit.
- **Les nouveautés ne se groupent pas dans le navigateur** : il faudrait charger 226 mix pour trouver celui de Nelly.
- **Un mix nomme au plus une playlist**, celle par date de son propre auteur. C'est ce que ce document appelle son émission.
- **Les écoutes sont un simple compteur** sur le mix : on ne sait pas quand elles ont eu lieu.

### Si une supposition est refusée

| # | Ce qui change |
|---|---|
| S1 | Le nombre est une constante. Un tirage par visite supprimerait la table, et avec elle S4 |
| S2 | Un tirage sur les mix seuls donnerait près de neuf places sur dix au compte qui a importé ses archives |
| S3 | « Le Secret », 191 mix, éclipserait les 12 mix isolés du même compte |
| S4 | Un délai fixe ne tient pas : à trois mix par jour, les 33 de Nelly sont tous servis en onze jours |
| S5 | Le nombre est une constante. Plus de lignes repousseraient « Au hasard » vers le bas |
| S6 | L'onglet « Récents » disparaît, puisque l'accueil n'est plus chronologique |

## Goals / Non-Goals

**Goals :**

- Un dépôt en nombre ne change pas la part des autres contributeurs.
- Tout mix du catalogue finit par passer à l'accueil.
- Deux visiteurs voient le même menu le même jour.

**Non-Goals :**

- Un menu personnalisé, ou choisi à la main : la fournée joue déjà ce rôle.
- Une phrase de recommandation sur un mix. Idée gardée si le menu ne suffit pas à donner envie.
- Tenir compte des écoutes, des favoris ou de la pochette.

## Decisions

### 1. Le tirage

1. Mélanger les contributeurs qui ont au moins un mix, puis leur donner la parole à tour de rôle.
2. À son tour, un contributeur sert un mix d'une de ses émissions ou de ses mix isolés, elles aussi mélangées et prises à tour de rôle.
3. Dans ce groupe, tirer au sort parmi les mix jamais servis. S'il n'y en a plus, prendre le plus anciennement servi.
4. S'arrêter à six, ou quand il ne reste rien.

Le premier mix servi est à la une. À deux contributeurs, chacun a donc trois mix, et une chance sur deux
d'être à la une. À plus de six, chacun a la même chance d'être servi.

### 2. Le menu est enregistré, à la première visite du jour

`MenuItem` porte `day`, `position`, `mixId` et `playsBefore`, avec une seule ligne par jour et par
position, et une seule par jour et par mix. La première requête du jour tire et enregistre le menu en
une transaction. Si deux arrivent ensemble, la contrainte d'unicité refuse la seconde, qui relit le
menu de la première.

Calculer le menu depuis la date, sans table, éviterait la migration. Mais un dépôt ou une suppression
le changerait en pleine journée, et S4 demande de savoir ce qui a déjà été servi.

### 3. Trois routes

| Route | Rôle |
|---|---|
| `GET /mixes/menu` | Les mix du jour, dans l'ordre du tirage |
| `GET /mixes/random` | Un mix, tiré avec la même égalité, sans rien enregistrer |
| `GET /mixes/arrivals` | Les cinq derniers dépôts groupés |

Elles se déclarent avant `GET /mixes/:id`, qui les prendrait sinon pour des identifiants.

Une visite de l'accueil relève aujourd'hui le forum et les sources des playlists, par `GET /mixes`. L'accueil
ne lit plus cette route. `GET /mixes/arrivals` prend donc le relais.

### 4. Un dépôt groupé

Même compte, même jour à Paris, et même émission ou absence d'émission. Le regroupement se fait en SQL.
Un dépôt d'un seul mix porte son titre et y mène. Au-delà, la ligne dit « Tristan a ajouté 34 mix à
Trafic d'Influences » et mène à la playlist, ou au profil pour des mix isolés.

### 5. À l'écran

La colonne principale enchaîne « À la une », « Au menu aujourd'hui », puis les sections du compte connecté.
Celle de droite s'ouvre sur « Nouveautés », avant « Au hasard », les tags et les contributeurs. Sous le
menu, les nouveautés seraient en bas de page, et un nouveau dépôt passerait inaperçu. Sur téléphone, où
il n'y a qu'une colonne, elles suivent directement le menu.

« À la une » et le menu viennent de la même requête : aucun mix ne peut y être deux fois. Les onglets deviennent « Au
menu », « Récents » et « Plus écoutés ». Le menu garde les lignes actuelles : même
format avec ou sans pochette. Si une des routes échoue, seules ses sections disparaissent.

Le paramètre `sinceDays` de `GET /mixes` ne servait qu'à l'ancienne une. Il est retiré dans la version
suivante, pour ne pas casser les pages ouvertes pendant le déploiement.

### 6. Savoir si le menu donne envie

`playsBefore` retient le compteur d'écoutes au moment du tirage. Après un mois, on compare pour chaque
mix ses écoutes par jour avant et après son passage. Seuls comptent les mix hébergés ici : le site ne
compte pas les écoutes de ceux qui viennent de Mixcloud ou d'ailleurs. Si rien ne bouge, il manque une accroche.

## Risks / Trade-offs

- [Un contributeur n'a qu'un mix] → il revient presque chaque jour tant que les contributeurs sont peu nombreux. C'est le prix de l'égalité, et un accueil pour les nouveaux.
- [Un mix à la une n'a ni pochette ni écoute] → il y reste : c'est le même tirage, avec les mêmes chances.
- [Une émission n'a qu'un épisode] → même effet, au sein de son compte.
- [Les archives importées sont peu attirantes : pas de pochette, un numéro pour titre] → décision de Tristan, elles gardent leur chance.
- [Un mix du menu est supprimé dans la journée] → il disparaît, sans être remplacé. Si c'est celui à la une, le suivant prend sa place.
- [Trop peu d'écoutes pour conclure après un mois] → le dire, et prolonger la mesure.

## Migration Plan

La migration ne fait qu'ajouter une table : l'ancien code l'ignore pendant le déploiement. Pour revenir
en arrière, il suffit de remettre l'ancienne version. La table peut rester.

## Open Questions

- S1 à S6 conviennent-elles à Tristan et à Nelly ?
