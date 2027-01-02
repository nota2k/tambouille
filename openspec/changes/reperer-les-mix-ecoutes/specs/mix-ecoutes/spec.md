# Spec Delta

## Purpose

Dit à un compte quels mix il a écoutés depuis 24 heures, et l'aide à trouver les autres.

## ADDED Requirements

### Requirement: Mix écouté

Un mix MUST devenir écouté pour un compte connecté après dix minutes de lecture, ou la moitié de sa durée
si elle est plus courte. Le temps MUST se cumuler d'une séance à l'autre. Les passages sautés MUST NOT compter.

#### Scenario: Dix minutes de lecture
- **WHEN** un compte connecté écoute dix minutes d'un mix de deux heures
- **THEN** ce mix est écouté pour ce compte

#### Scenario: Essai rapide
- **WHEN** il coupe un mix de deux heures après trente secondes
- **THEN** ce mix reste non écouté

#### Scenario: Mix court
- **WHEN** il écoute six minutes d'un mix de douze minutes
- **THEN** ce mix est écouté

#### Scenario: Durée inconnue
- **WHEN** il écoute dix minutes d'un mix dont la durée manque
- **THEN** ce mix est écouté

#### Scenario: Deux séances
- **WHEN** il écoute six minutes un jour, puis cinq le lendemain
- **THEN** ce mix est écouté

#### Scenario: Saut en avant
- **WHEN** il écoute une minute, puis saute à la fin du mix
- **THEN** ce mix reste non écouté

#### Scenario: Mix enchaîné
- **WHEN** le lecteur enchaîne sur un mix et le joue dix minutes
- **THEN** ce mix est écouté

#### Scenario: Lancement antérieur
- **WHEN** un mix a été lancé avant l'arrivée de cette fonction
- **THEN** il reste non écouté

### Requirement: Expiration après 24 heures

Un mix écouté MUST redevenir non écouté 24 heures après la pose de sa marque, et son temps MUST repartir de zéro.
Une réécoute pendant ces 24 heures MUST NOT repousser l'échéance. Une marque posée à la main MUST suivre la même règle.

#### Scenario: Avant l'échéance
- **WHEN** un mix est devenu écouté il y a 23 heures
- **THEN** il est toujours écouté

#### Scenario: Après l'échéance
- **WHEN** un mix est devenu écouté il y a 24 heures
- **THEN** sa carte ne porte plus la mention, et le tirage comme le filtre le tiennent pour non écouté

#### Scenario: Nouvelle écoute après l'échéance
- **WHEN** un compte écoute une minute d'un mix dont la marque a expiré
- **THEN** ce mix reste non écouté, et il faut de nouveau dix minutes pour le marquer

#### Scenario: Réécoute avant l'échéance
- **WHEN** il réécoute dix minutes d'un mix, 20 heures après la pose de la marque
- **THEN** la marque s'efface toujours 24 heures après sa pose

#### Scenario: Marque posée à la main
- **WHEN** il a marqué un mix à la main il y a 24 heures
- **THEN** ce mix redevient non écouté

### Requirement: Écoutes privées

Un compte MUST être seul à voir les mix qu'il a écoutés. Sans compte connecté, le site MUST NOT retenir d'écoute.
Un lecteur intégré sur un autre site MUST NOT marquer un mix.

#### Scenario: Autre compte
- **WHEN** un autre compte affiche un mix que le premier a écouté
- **THEN** rien ne lui dit que le premier l'a écouté

#### Scenario: Visiteur
- **WHEN** un visiteur sans compte écoute un mix en entier
- **THEN** aucune écoute n'est retenue, et aucune marque ne paraît

#### Scenario: Lecteur intégré
- **WHEN** un mix est joué vingt minutes dans un lecteur intégré
- **THEN** il reste non écouté

#### Scenario: Compte supprimé
- **WHEN** un compte est supprimé
- **THEN** ses écoutes sont effacées

### Requirement: Marque

La carte d'un mix écouté MUST porter une mention. Celle d'un mix non écouté MUST rester inchangée.

#### Scenario: Liste mêlée
- **WHEN** une liste contient un mix écouté et un mix non écouté
- **THEN** seul le premier porte la mention

### Requirement: Correction à la main

La page d'un mix MUST permettre à un compte connecté de poser ou de retirer la marque.

#### Scenario: Mix entendu ailleurs
- **WHEN** il marque un mix qu'il n'a jamais lancé ici
- **THEN** ce mix est écouté, et n'apparaît pas dans les mix lancés récemment

#### Scenario: Mix resté en fond
- **WHEN** il retire la marque d'un mix
- **THEN** ce mix redevient non écouté, et son temps repart de zéro

### Requirement: Tirage au hasard

Pour un compte connecté, « Au hasard » et l'enchaînement MUST tirer un mix écouté une fois sur dix en
moyenne. Le reste du temps, ils MUST tirer un mix non écouté. Si l'un des deux groupes est vide, le tirage MUST se
faire dans l'autre.

#### Scenario: Catalogue en partie écouté
- **WHEN** un compte tire cent mix, et que les deux groupes ne sont pas vides
- **THEN** environ quatre-vingt-dix sont non écoutés

#### Scenario: Tout est écouté
- **WHEN** un compte a écouté tout le catalogue
- **THEN** le tirage rend un mix écouté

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
