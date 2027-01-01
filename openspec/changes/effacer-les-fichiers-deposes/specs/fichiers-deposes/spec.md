## Purpose

Décrit quand l'audio et les images déposés par un compte quittent le stockage. Ce que la personne
supprime ou remplace ne reste pas en ligne, et une panne du stockage ne bloque aucune demande.

## ADDED Requirements

### Requirement: Effacer ce qui est supprimé ou remplacé

Le système MUST effacer du stockage les fichiers d'un mix ou d'une playlist supprimés, et l'image
remplacée d'un mix, d'une playlist ou d'un profil. Les versions réduites d'une image MUST partir avec
elle. L'effacement MUST suivre l'enregistrement en base.

#### Scenario: Photo remplacée

- **WHEN** `nelly` change sa photo de profil
- **THEN** l'ancienne photo et ses versions réduites quittent le stockage

#### Scenario: Stockage en panne

- **WHEN** `nelly` supprime un mix et que le stockage ne répond pas
- **THEN** le mix est supprimé, et l'échec va au journal du serveur

### Requirement: Effacer les fichiers d'un compte supprimé

La suppression d'un compte MUST effacer du stockage l'audio et les pochettes de ses mix, les pochettes
de ses playlists, sa photo et sa bannière. Elle MUST NOT toucher aux fichiers des autres comptes.

#### Scenario: Compte avec des mix

- **WHEN** `pierrot` supprime son compte, avec trois mix déposés et une photo
- **THEN** les trois fichiers audio, leurs pochettes et la photo quittent le stockage

### Requirement: Effacer les fichiers d'une demande refusée

Toute demande qui échoue MUST effacer les fichiers qu'elle a envoyés, sauf ceux que la base désigne.
Si la base ne peut pas le dire, les fichiers MUST rester.

#### Scenario: Formulaire invalide

- **WHEN** `nelly` dépose un audio avec un titre trop long
- **THEN** la demande est refusée, et l'audio quitte le stockage

#### Scenario: Échec après l'enregistrement

- **WHEN** le mix est enregistré, puis la réponse échoue
- **THEN** son audio reste

### Requirement: Nettoyer les fichiers que rien ne désigne

Une commande du serveur MUST lister les fichiers que la base ne désigne pas, et ne les effacer que si
on le demande. Elle MUST garder ceux de moins de 24 heures. Elle MUST refuser d'effacer hors de la
production, ou devant une base qui ne désigne aucun fichier.

#### Scenario: À blanc

- **WHEN** la commande est lancée sans option
- **THEN** elle affiche chaque fichier, son poids et sa date, et n'efface rien

#### Scenario: Copie locale

- **WHEN** l'effacement est demandé depuis un site local
- **THEN** la commande refuse
