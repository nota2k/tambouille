# Spec Delta

## Purpose

Donne envie d'écouter dès l'arrivée sur le site, en laissant à chaque contributeur la même place, quel
que soit le nombre de mix qu'il dépose.

## ADDED Requirements

### Requirement: Menu du jour

L'accueil MUST proposer chaque jour six mix tirés au sort dans tout le catalogue, ou tous les mix s'il y
en a moins. Le menu MUST être le même pour tous les visiteurs, connectés ou non, et MUST rester le même
jusqu'à minuit, heure de Paris. Un mix MUST NOT y figurer deux fois.

#### Scenario: Deux visiteurs le même jour
- **WHEN** deux personnes ouvrent l'accueil à 9 h et à 21 h
- **THEN** elles voient les mêmes mix, dans le même ordre

#### Scenario: Le lendemain
- **WHEN** un visiteur ouvre l'accueil après minuit, heure de Paris
- **THEN** un nouveau tirage lui est servi

#### Scenario: Premières visites simultanées
- **WHEN** deux visiteurs sont ensemble les premiers du jour
- **THEN** ils voient le même menu

#### Scenario: Dépôt en cours de journée
- **WHEN** un mix est déposé après le tirage
- **THEN** le menu du jour est inchangé

#### Scenario: Mix supprimé
- **WHEN** un mix du menu est supprimé
- **THEN** il quitte le menu, et les autres y restent

### Requirement: Mix à la une

Le premier mix du menu du jour MUST être mis en avant « À la une », et les autres listés dessous. Les écoutes
MUST NOT intervenir dans ce choix.

#### Scenario: Une nouvelle une chaque jour
- **WHEN** un visiteur ouvre l'accueil deux jours de suite
- **THEN** la une vient chaque jour d'un nouveau tirage

#### Scenario: Aucun dépôt récent
- **WHEN** aucun mix n'a été déposé depuis un mois
- **THEN** un mix du catalogue est tout de même à la une

#### Scenario: Mix à la une supprimé
- **WHEN** le mix à la une est supprimé dans la journée
- **THEN** le suivant du menu prend sa place

### Requirement: Égalité entre contributeurs

Le tirage MUST répartir les places à tour de rôle entre les contributeurs qui ont au moins un mix, dans
un ordre tiré au sort. La part d'un contributeur MUST NOT dépendre du nombre, de la date, des écoutes ni
de la pochette de ses mix. Une place MUST revenir aux autres quand un contributeur n'a plus de mix à servir.

#### Scenario: Catalogues inégaux
- **WHEN** un contributeur a 237 mix et un autre 33, sans troisième
- **THEN** le menu contient trois mix de chacun

#### Scenario: Import massif
- **WHEN** un contributeur importe 200 mix
- **THEN** sa part des menus suivants est inchangée

#### Scenario: Contributeur d'un seul mix
- **WHEN** un contributeur n'a qu'un mix et un autre en a 50, sans troisième
- **THEN** le menu contient le mix du premier et cinq du second

### Requirement: Égalité entre les émissions d'un contributeur

Les places d'un contributeur MUST être réparties à tour de rôle entre ses playlists par date et
l'ensemble de ses mix hors de ces playlists, dans un ordre tiré au sort.

#### Scenario: Une émission bien plus fournie
- **WHEN** un contributeur a trois places, une émission de 191 mix, une autre de 34 et 12 mix isolés
- **THEN** le menu contient un mix de chacun des trois ensembles

### Requirement: Rotation du catalogue

Au sein d'une émission, ou des mix isolés d'un contributeur, un mix MUST NOT revenir au menu tant qu'un
autre n'y est jamais passé. Quand tous y sont passés, le plus anciennement servi MUST venir en premier.

#### Scenario: Mix déjà servi
- **WHEN** un contributeur a dix mix isolés, dont neuf déjà servis
- **THEN** le prochain servi parmi eux est le dixième

#### Scenario: Tous servis
- **WHEN** les dix ont été servis
- **THEN** le prochain est celui dont le passage est le plus ancien

### Requirement: Nouveautés groupées

L'accueil MUST annoncer les cinq derniers dépôts, du plus récent au plus ancien. Sur grand écran, ils
MUST être en haut de la colonne de droite. Sur téléphone, ils MUST suivre directement le menu. Les mix
déposés le même jour par un même compte dans une même émission MUST tenir sur une seule ligne, comme ceux
qu'il dépose le même jour hors de toute émission.

#### Scenario: Import et dépôt le même jour
- **WHEN** un compte importe 34 mix dans une émission et qu'un autre dépose un mix
- **THEN** les nouveautés montrent une ligne pour l'import, avec le nombre de mix, et une pour le mix

#### Scenario: Visible dès l'arrivée
- **WHEN** un visiteur ouvre l'accueil sur un ordinateur
- **THEN** il voit les nouveautés sans faire défiler la page

#### Scenario: Suivre une ligne
- **WHEN** un visiteur choisit une ligne
- **THEN** il arrive sur le mix s'il est seul, sur la playlist pour une émission, sinon sur le profil du compte

### Requirement: Mix au hasard

Le bouton « Au hasard » MUST pouvoir servir n'importe quel mix du catalogue, avec la même égalité entre
contributeurs, puis entre leurs émissions. Il MUST NOT modifier le menu ni sa rotation.

#### Scenario: Mix absent de la page
- **WHEN** un visiteur appuie plusieurs fois sur « Au hasard »
- **THEN** des mix absents de l'accueil peuvent lui être servis

### Requirement: Liste chronologique

L'accueil MUST donner accès à la liste de tous les mix, du plus récent au plus ancien, page par page.

#### Scenario: Onglet Récents
- **WHEN** un visiteur choisit « Récents »
- **THEN** il voit les derniers mix déposés, et peut passer à la page suivante

### Requirement: Accueil résistant aux pannes

L'échec d'une section de l'accueil MUST NOT empêcher les autres de s'afficher.

#### Scenario: Menu indisponible
- **WHEN** le menu ne peut pas être chargé
- **THEN** les nouveautés et le reste de l'accueil s'affichent
