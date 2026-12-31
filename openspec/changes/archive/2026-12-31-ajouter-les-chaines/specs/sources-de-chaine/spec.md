# Spec Delta

## Purpose

Permet à une chaîne de se remplir seule depuis l'endroit où l'émission paraît déjà,
en citant toujours cette source et sans bloquer son auteur.

## ADDED Requirements

### Requirement: Relier une source

Le titulaire d'une chaîne MUST pouvoir la relier à une adresse que le système sait lister
en épisodes, sans avoir à prouver qu'elle lui appartient. Une chaîne MUST avoir une source au plus.

#### Scenario: Flux de podcast
- **WHEN** le titulaire donne l'adresse d'un flux de podcast lisible
- **THEN** la chaîne est reliée et affiche le nom de la source

#### Scenario: Adresse d'un seul épisode
- **WHEN** il donne l'adresse d'un épisode et non d'une émission
- **THEN** le système refuse en disant qu'il attend une liste d'épisodes

#### Scenario: Source illisible
- **WHEN** l'adresse ne répond pas ou n'est pas reconnue
- **THEN** le système refuse, dit pourquoi, et la chaîne reste sans source

### Requirement: Plafond de sources

Un compte MUST NOT relier plus de dix sources, toutes chaînes confondues.

#### Scenario: Onzième source
- **WHEN** un compte qui a dix sources reliées tente d'en relier une autre
- **THEN** le système refuse en indiquant le plafond

### Requirement: Citer la source

Une chaîne reliée MUST indiquer publiquement qu'elle relaie une source, avec son nom et un
lien vers elle. Chaque épisode importé MUST garder un lien vers la source, même une fois la chaîne déliée.

#### Scenario: Visiteur
- **WHEN** un visiteur sans compte ouvre une chaîne reliée
- **THEN** il y lit le nom de la source et peut la rejoindre

#### Scenario: Chaîne déliée
- **WHEN** la chaîne est ensuite déliée
- **THEN** la page de chaque épisode déjà importé renvoie toujours vers la source

### Requirement: Importer les nouveaux épisodes

Le système MUST importer dans la chaîne, sans intervention, les épisodes parus chez la source
après la liaison. Il MUST NOT importer ceux qui y paraissaient déjà.

#### Scenario: Au moment de la liaison
- **WHEN** une source de 76 épisodes est reliée
- **THEN** aucun mix n'est créé

#### Scenario: Nouvel épisode
- **WHEN** la source publie un 77e épisode, puis est relue
- **THEN** ce seul épisode paraît dans la chaîne, avec les informations que la source en donne

#### Scenario: Ancien épisode qui réapparaît
- **WHEN** la source ne liste que ses 50 derniers épisodes, en retire un, et un épisode plus ancien entre dans la liste
- **THEN** cet ancien épisode n'est pas importé

### Requirement: Audio laissé chez la source

Un épisode importé automatiquement MUST être écouté depuis la source. Le système MUST NOT en copier l'audio.

#### Scenario: Écoute
- **WHEN** un visiteur lance un épisode importé automatiquement
- **THEN** l'audio vient de la source, par le lecteur qui lui convient

### Requirement: Un épisode ne s'importe qu'une fois

Le système MUST NOT créer deux mix pour un même épisode dans un même compte par l'import
automatique, ni recréer un mix que son titulaire a supprimé.

#### Scenario: Relectures simultanées
- **WHEN** deux relectures de la même source ont lieu en même temps
- **THEN** le nouvel épisode donne un seul mix

#### Scenario: Déjà déposé à la main
- **WHEN** le titulaire a déjà importé l'épisode à la main, hors de toute chaîne
- **THEN** aucun mix n'est créé et le mix existant rejoint la chaîne

#### Scenario: Mix supprimé
- **WHEN** le titulaire supprime un épisode importé, puis la source est relue
- **THEN** l'épisode ne revient pas, et les épisodes suivants continuent d'arriver

### Requirement: Ne pas bloquer l'auteur

Un mix importé automatiquement par un compte MUST NOT empêcher un autre compte de publier le
même épisode, à la main ou par une synchronisation. Les autres doublons MUST rester refusés comme aujourd'hui.

#### Scenario: L'auteur arrive après le relais
- **WHEN** `nelly` a relayé une émission et que son auteur importe un des mêmes épisodes à la main
- **THEN** la publication est acceptée

#### Scenario: Doublon entre dépôts manuels
- **WHEN** un compte importe à la main un épisode qu'un autre a déjà importé à la main
- **THEN** la publication est refusée avec un lien vers le mix existant

### Requirement: Relecture bornée

Une source MUST être relue au plus une fois par heure, quel que soit le trafic, sans retarder
la page consultée. Un passage MUST importer au plus cinq épisodes par source ; les suivants MUST attendre le passage d'après.

#### Scenario: Trafic soutenu
- **WHEN** mille visites ont lieu dans la même heure
- **THEN** chaque source est relue une fois au plus

#### Scenario: Source lente
- **WHEN** une source met quinze secondes à répondre
- **THEN** la page qui a déclenché la relecture s'affiche sans l'attendre

#### Scenario: Salve d'épisodes
- **WHEN** une source publie douze épisodes d'un coup
- **THEN** ils arrivent en trois passages, les plus anciens d'abord

### Requirement: Source en panne

L'échec d'une source ou d'un épisode MUST NOT empêcher l'import des autres. Le titulaire, et
lui seul, MUST voir la dernière erreur de sa source. Un épisode en échec MUST être retenté, cinq fois au plus.

#### Scenario: Source injoignable
- **WHEN** une source répond une erreur
- **THEN** la chaîne et ses mix restent en ligne, et le titulaire voit que la dernière relecture a échoué

#### Scenario: Un épisode défectueux
- **WHEN** un épisode sur trois ne peut pas être importé
- **THEN** les deux autres paraissent et celui-là est retenté au passage suivant

### Requirement: Délier une source

Le titulaire MUST pouvoir délier sa chaîne à tout moment. Les mix déjà importés MUST rester
dans la chaîne, et le système MUST NOT en importer d'autres ensuite.

#### Scenario: Déliaison
- **WHEN** le titulaire délie une chaîne qui a reçu huit épisodes
- **THEN** les huit restent dans la chaîne et la mention de relais disparaît
