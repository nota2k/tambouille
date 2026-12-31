# sources-de-playlist Specification

## Purpose

Permet à une playlist de se remplir seule depuis l'endroit où l'émission paraît déjà,
en citant toujours cette source et sans bloquer son auteur.

## Requirements

### Requirement: Relier une source

Le titulaire d'une playlist MUST pouvoir la relier à une adresse que le système sait lister
en épisodes, sans avoir à prouver qu'elle lui appartient. Une playlist MUST avoir une source au
plus. Une playlist reliée MUST être ordonnée par date, et y passe à la liaison.

#### Scenario: Flux de podcast
- **WHEN** le titulaire donne l'adresse d'un flux de podcast lisible
- **THEN** la playlist est reliée et affiche le nom de la source

#### Scenario: Playlist en ordre manuel
- **WHEN** le titulaire relie une source à une playlist en ordre manuel
- **THEN** il est prévenu avant de valider que l'ordre passera par date

#### Scenario: Ordre manuel sur une playlist reliée
- **WHEN** le titulaire demande l'ordre manuel sans délier la source
- **THEN** le système refuse et dit qu'il faut d'abord la délier

#### Scenario: Adresse d'un seul épisode
- **WHEN** il donne l'adresse d'un épisode et non d'une émission
- **THEN** le système refuse en disant qu'il attend une liste d'épisodes

#### Scenario: Source illisible
- **WHEN** l'adresse ne répond pas ou n'est pas reconnue
- **THEN** le système refuse, dit pourquoi, et la playlist reste sans source

### Requirement: Plafond de sources

Un compte MUST NOT relier plus de dix sources, toutes playlists confondues.

#### Scenario: Onzième source
- **WHEN** un compte qui a dix sources reliées tente d'en relier une autre
- **THEN** le système refuse en indiquant le plafond

### Requirement: Citer la source

Une playlist reliée MUST indiquer publiquement qu'elle relaie une source, avec son nom et un
lien vers elle. Chaque épisode importé MUST garder un lien vers la source, même une fois la playlist déliée.

#### Scenario: Visiteur
- **WHEN** un visiteur sans compte ouvre une playlist reliée
- **THEN** il y lit le nom de la source et peut la rejoindre

#### Scenario: Playlist déliée
- **WHEN** la playlist est ensuite déliée
- **THEN** la page de chaque épisode déjà importé renvoie toujours vers la source

### Requirement: Importer les nouveaux épisodes

Le système MUST importer dans la playlist, sans intervention, les épisodes parus chez la source
après la liaison. Il MUST NOT importer ceux qui y paraissaient déjà.

#### Scenario: Au moment de la liaison
- **WHEN** une source de 76 épisodes est reliée
- **THEN** aucun mix n'est créé

#### Scenario: Nouvel épisode
- **WHEN** la source publie un 77e épisode, puis est relue
- **THEN** ce seul épisode paraît dans la playlist, avec les informations que la source en donne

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
- **WHEN** le titulaire a déjà importé l'épisode à la main, dans une autre playlist ou aucune
- **THEN** aucun mix n'est créé, et le mix existant rejoint la playlist sans quitter l'autre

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
- **THEN** la playlist et ses mix restent en ligne, et le titulaire voit que la dernière relecture a échoué

#### Scenario: Un épisode défectueux
- **WHEN** un épisode sur trois ne peut pas être importé
- **THEN** les deux autres paraissent et celui-là est retenté au passage suivant

### Requirement: Délier une source

Le titulaire MUST pouvoir délier sa playlist à tout moment. Les mix déjà importés MUST rester
dans la playlist, et le système MUST NOT en importer d'autres ensuite.

#### Scenario: Déliaison
- **WHEN** le titulaire délie une playlist qui a reçu huit épisodes
- **THEN** les huit restent dans la playlist et la mention de relais disparaît

### Requirement: Relier un membre du forum

Le système MUST accepter comme source la page d'un membre du forum Musiques Incongrues, ou l'un de
ses flux. Ses épisodes MUST être les sujets que ce membre ouvre avec un lecteur Mixcloud ou
SoundCloud. Une réponse MUST NOT compter pour un épisode.

#### Scenario: Nouveau sujet avec un mix

- **WHEN** le membre relié ouvre un sujet avec un lecteur SoundCloud, puis la source est relue
- **THEN** le mix paraît dans la playlist, et sa page renvoie vers le sujet du forum

#### Scenario: Sujet attribué à tort

- **WHEN** le forum range dans la liste du membre un sujet ouvert par un autre
- **THEN** ce sujet n'est pas importé

#### Scenario: Membre sans mix

- **WHEN** le membre n'a ouvert aucun sujet récent avec un de ces lecteurs
- **THEN** la liaison est refusée, et le message en donne la raison
