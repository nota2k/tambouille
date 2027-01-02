# Spec Delta

## Purpose

Dit à un compte quels mix il a déjà écoutés, et l'aide à trouver les autres.

## ADDED Requirements

### Requirement: Mix écouté

Un mix MUST devenir écouté pour un compte connecté après dix minutes de lecture, ou la moitié de sa durée
si elle est plus courte. Le temps MUST se cumuler d'une séance à l'autre. Les passages sautés MUST NOT compter.

#### Scenario: Dix minutes de lecture
- **WHEN** un compte connecté écoute dix minutes d'un mix de deux heures
- **THEN** ce mix est écouté pour ce compte

#### Scenario: Essai rapide
- **WHEN** il coupe un mix de deux heures après trente secondes
- **THEN** ce mix reste jamais écouté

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
- **THEN** ce mix reste jamais écouté

#### Scenario: Mix enchaîné
- **WHEN** le lecteur enchaîne sur un mix et le joue dix minutes
- **THEN** ce mix est écouté

#### Scenario: Lancement antérieur
- **WHEN** un mix a été lancé avant l'arrivée de cette fonction
- **THEN** il reste jamais écouté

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
- **THEN** il reste jamais écouté

#### Scenario: Compte supprimé
- **WHEN** un compte est supprimé
- **THEN** ses écoutes sont effacées

### Requirement: Marque

La carte d'un mix écouté MUST porter une mention. Celle d'un mix jamais écouté MUST rester inchangée.
La mention MUST NOT s'effacer avec le temps.

#### Scenario: Liste mêlée
- **WHEN** une liste contient un mix écouté et un mix jamais écouté
- **THEN** seul le premier porte la mention

### Requirement: Correction à la main

La page d'un mix MUST permettre à un compte connecté de poser ou de retirer la marque.

#### Scenario: Mix entendu ailleurs
- **WHEN** il marque un mix qu'il n'a jamais lancé ici
- **THEN** ce mix est écouté, et n'apparaît pas dans les mix lancés récemment

#### Scenario: Mix resté en fond
- **WHEN** il retire la marque d'un mix
- **THEN** ce mix redevient jamais écouté, et son temps repart de zéro

### Requirement: Tirage au hasard

Pour un compte connecté, « Au hasard » et l'enchaînement MUST tirer un mix tout juste écouté une fois sur
dix au plus. Les chances d'un mix écouté MUST remonter avec le temps. Un mois après sa dernière écoute, il MUST
avoir autant de chances de sortir qu'un mix jamais écouté. Si aucun mix inconnu ne reste, le tirage MUST se
faire parmi les mix écoutés.

#### Scenario: Écoutes récentes
- **WHEN** un compte tire cent mix, et que ses écoutes datent du jour même
- **THEN** environ quatre-vingt-dix lui sont inconnus

#### Scenario: Écoute de quinze jours
- **WHEN** deux mix semblables ont été écoutés, l'un hier et l'autre il y a quinze jours
- **THEN** le second a plus de chances de sortir que le premier

#### Scenario: Écoute d'un mois
- **WHEN** un mix a été écouté il y a plus d'un mois
- **THEN** il sort aussi souvent qu'un mix jamais écouté, et garde sa marque

#### Scenario: Nouvelle écoute
- **WHEN** un compte réécoute dix minutes d'un mix écouté il y a un mois
- **THEN** ce mix redevient rare dans le tirage

#### Scenario: Tout est écouté
- **WHEN** un compte a écouté tout le catalogue
- **THEN** le tirage rend un mix écouté

#### Scenario: Visiteur
- **WHEN** un visiteur sans compte tire un mix
- **THEN** tout le catalogue peut sortir, comme avant

#### Scenario: Menu du jour
- **WHEN** deux comptes aux écoutes différentes ouvrent l'accueil
- **THEN** ils voient le même menu du jour

### Requirement: Filtre des mix jamais écoutés

L'accueil MUST offrir à un compte connecté un filtre qui retire les mix écoutés de la liste. Il MUST être
éteint par défaut, et se combiner avec la recherche, les tags et le tri.

#### Scenario: Recherche filtrée
- **WHEN** il cherche « dub » avec le filtre allumé
- **THEN** la liste et son total ne comptent que les mix jamais écoutés

#### Scenario: Visiteur
- **WHEN** un visiteur sans compte ouvre l'accueil
- **THEN** le filtre n'apparaît pas

#### Scenario: Plus rien à découvrir
- **WHEN** tous les mix trouvés sont écoutés
- **THEN** la page le dit, et propose d'éteindre le filtre
