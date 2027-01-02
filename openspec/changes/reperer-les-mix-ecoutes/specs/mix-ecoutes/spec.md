# Spec Delta

## Purpose

Dit à un compte quels mix il a écoutés depuis 24 heures, et les écarte de l'aléatoire.

## ADDED Requirements

### Requirement: Mix écouté

Un mix MUST devenir écouté pour un compte connecté quand plus de la moitié de sa durée a été jouée. Si sa durée
est inconnue, le seuil MUST être de dix minutes. Le temps MUST se cumuler d'une séance à l'autre. Les passages
sautés MUST NOT compter. Le site MUST NOT proposer de poser ou de retirer ce statut à la main.

#### Scenario: Plus de la moitié
- **WHEN** un compte connecté écoute 61 minutes d'un mix de deux heures
- **THEN** ce mix est écouté pour ce compte

#### Scenario: Moins de la moitié
- **WHEN** il écoute 59 minutes d'un mix de deux heures
- **THEN** ce mix reste non écouté

#### Scenario: Durée inconnue
- **WHEN** il écoute dix minutes d'un mix dont la durée manque
- **THEN** ce mix est écouté

#### Scenario: Deux séances
- **WHEN** il écoute 40 minutes d'un mix de deux heures un jour, puis 30 le lendemain
- **THEN** ce mix est écouté

#### Scenario: Saut en avant
- **WHEN** il écoute une minute, puis saute à la fin du mix
- **THEN** ce mix reste non écouté

#### Scenario: Mix enchaîné
- **WHEN** le lecteur enchaîne sur un mix et en joue plus de la moitié
- **THEN** ce mix est écouté

#### Scenario: Lancement antérieur
- **WHEN** un mix a été lancé avant l'arrivée de cette fonction
- **THEN** il reste non écouté

### Requirement: Expiration après 24 heures

Un mix écouté MUST redevenir non écouté 24 heures après l'être devenu, et son temps MUST repartir de zéro.
Une réécoute pendant ces 24 heures MUST NOT repousser l'échéance.

#### Scenario: Avant l'échéance
- **WHEN** un mix est devenu écouté il y a 23 heures
- **THEN** il est toujours écouté

#### Scenario: Après l'échéance
- **WHEN** un mix est devenu écouté il y a 24 heures
- **THEN** sa carte perd son élément graphique, et l'aléatoire peut de nouveau le tirer

#### Scenario: Nouvelle écoute après l'échéance
- **WHEN** un compte écoute une minute d'un mix dont le statut a expiré
- **THEN** ce mix reste non écouté, et il faut de nouveau en jouer plus de la moitié

#### Scenario: Réécoute avant l'échéance
- **WHEN** il réécoute un mix en entier, 20 heures après qu'il est devenu écouté
- **THEN** le statut s'efface toujours à la même échéance

### Requirement: Écoutes privées

Un compte MUST être seul à voir les mix qu'il a écoutés. Sans compte connecté, le site MUST NOT retenir d'écoute.
Un lecteur intégré sur un autre site MUST NOT rendre un mix écouté.

#### Scenario: Autre compte
- **WHEN** un autre compte affiche un mix que le premier a écouté
- **THEN** rien ne lui dit que le premier l'a écouté

#### Scenario: Visiteur
- **WHEN** un visiteur sans compte écoute un mix en entier
- **THEN** aucune écoute n'est retenue, et aucun élément graphique ne paraît

#### Scenario: Lecteur intégré
- **WHEN** un mix est joué en entier dans un lecteur intégré
- **THEN** il reste non écouté

#### Scenario: Compte supprimé
- **WHEN** un compte est supprimé
- **THEN** ses écoutes sont effacées

### Requirement: Élément graphique

La carte d'un mix écouté MUST porter un élément graphique, accompagné d'un texte lisible par un lecteur d'écran.
Celle d'un mix non écouté MUST rester inchangée.

#### Scenario: Liste mêlée
- **WHEN** une liste contient un mix écouté et un mix non écouté
- **THEN** seule la carte du premier porte l'élément graphique

### Requirement: Aléatoire sans mix écouté

Pour un compte connecté, « Au hasard » et l'enchaînement MUST NOT tirer un mix écouté. Si tout le catalogue est
écouté, le tirage MUST se faire dans tout le catalogue. Une liste ou une playlist lancée exprès MUST se jouer
en entier, mix écoutés compris.

#### Scenario: Écoute prolongée
- **WHEN** un compte laisse l'aléatoire enchaîner les mix, et qu'il en reste de non écoutés
- **THEN** aucun mix écouté depuis moins de 24 heures ne revient

#### Scenario: Tout est écouté
- **WHEN** un compte a écouté tout le catalogue
- **THEN** la lecture continue avec un mix déjà écouté

#### Scenario: Playlist lancée exprès
- **WHEN** il lance une playlist qui contient un mix écouté
- **THEN** ce mix est joué à sa place

#### Scenario: Visiteur
- **WHEN** un visiteur sans compte tire un mix
- **THEN** tout le catalogue peut sortir, comme avant

#### Scenario: Menu du jour
- **WHEN** deux comptes aux écoutes différentes ouvrent l'accueil
- **THEN** ils voient le même menu du jour

### Requirement: Filtre des mix non écoutés

L'accueil MUST offrir à un compte connecté un filtre qui retire les mix écoutés de la liste. Il MUST être
éteint par défaut, et se combiner avec la recherche, les tags et le tri.

#### Scenario: Recherche filtrée
- **WHEN** il cherche « dub » avec le filtre allumé
- **THEN** la liste et son total ne comptent que les mix non écoutés

#### Scenario: Visiteur
- **WHEN** un visiteur sans compte ouvre l'accueil
- **THEN** le filtre n'apparaît pas

#### Scenario: Plus rien à découvrir
- **WHEN** tous les mix trouvés sont écoutés
- **THEN** la page le dit, et propose d'éteindre le filtre
