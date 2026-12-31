## ADDED Requirements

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
