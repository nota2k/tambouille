# sources-suivies Specification

## Purpose

Décrit ce que la veille sait suivre sur le forum et dans les flux Atom. Un membre y compte pour la
musique qu'il partage, pas pour ses réponses.

## Requirements

### Requirement: Suivre un membre du forum

La veille MUST accepter la page d'un membre du forum Musiques Incongrues et ses flux. Elle MUST ne
retenir que les sujets ouverts par ce membre avec un lecteur Mixcloud, SoundCloud ou Bandcamp, du
plus récent au plus ancien. La page et les flux d'un même membre MUST désigner la même source.

#### Scenario: Flux des messages d'un membre

- **WHEN** un compte suit `https://www.musiques-incongrues.net/atom/u/mbertier/posts`
- **THEN** la source montre le dernier sujet musical ouvert par `mbertier`, et aucune réponse

#### Scenario: Sujet attribué à tort

- **WHEN** le forum range dans la liste d'un membre un sujet récent ouvert par un autre
- **THEN** ce sujet n'est pas retenu comme dernière sortie

#### Scenario: Membre sans musique

- **WHEN** le membre n'a ouvert aucun sujet récent avec un de ces lecteurs
- **THEN** l'ajout est refusé, et le message en donne la raison

### Requirement: Suivre un flux Atom

La veille MUST accepter un flux Atom, donné directement ou déclaré par une page, même si ses entrées
n'ont pas de fichier audio. Une entrée sans page en `https` MUST être écartée.

#### Scenario: Flux d'une chaîne YouTube

- **WHEN** un compte suit `https://www.youtube.com/feeds/videos.xml?channel_id=…`
- **THEN** la source montre la dernière vidéo, avec son titre, sa vignette et sa date
