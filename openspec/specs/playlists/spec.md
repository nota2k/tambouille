# playlists Specification

## Purpose

Permet à un compte de réunir des mix, les siens ou ceux des autres, sous une adresse à
partager, et au public de suivre cette sélection sans suivre tout le compte.

## Requirements

### Requirement: Créer une playlist

Un compte connecté MUST pouvoir créer une playlist avec un titre, et facultativement une
description et une pochette. Son adresse MUST être unique au sein du compte et MUST rester
la même quand le titre change.

#### Scenario: Création
- **WHEN** `pierrot` crée la playlist « Nuits blanches »
- **THEN** elle est consultable sans compte à `/playlists/pierrot/nuits-blanches`

#### Scenario: Même titre dans le même compte
- **WHEN** `pierrot` crée une seconde playlist « Nuits blanches »
- **THEN** elle reçoit une adresse différente et la première est inchangée

#### Scenario: Titre corrigé
- **WHEN** `pierrot` renomme sa playlist
- **THEN** l'ancienne adresse mène toujours à elle, sous son nouveau titre

### Requirement: Seul le titulaire modifie une playlist

Le système MUST refuser à tout autre compte que le titulaire de modifier une playlist, son
contenu, son ordre ou sa source, et de la supprimer.

#### Scenario: Autre compte
- **WHEN** `nelly` tente de modifier, réordonner ou supprimer une playlist de `pierrot`
- **THEN** le système refuse et la playlist est inchangée

### Requirement: Composer une playlist

Le titulaire MUST pouvoir ajouter à sa playlist tout mix du site, quel qu'en soit l'auteur, et
l'en retirer. Un mix MUST pouvoir être dans plusieurs playlists, et une fois au plus dans chacune.
L'adresse du mix MUST NOT en dépendre. La page de la playlist MUST lui proposer d'y ajouter un mix du
site, trouvé par une recherche, ou d'en déposer un nouveau, cette playlist déjà choisie.

#### Scenario: Mix d'un autre compte
- **WHEN** `nelly` ajoute à sa playlist un mix de `pierrot`
- **THEN** il y paraît, crédité à `pierrot`

#### Scenario: Au dépôt
- **WHEN** un compte dépose un mix en choisissant une de ses playlists
- **THEN** le mix paraît dans cette playlist

#### Scenario: Ajout répété
- **WHEN** le titulaire ajoute un mix qui y est déjà
- **THEN** la playlist est inchangée et aucune erreur n'est rendue

#### Scenario: Depuis la page de la playlist
- **WHEN** le titulaire cherche un mix sur la page de sa playlist et l'ajoute
- **THEN** il y paraît sans que le titulaire ait quitté la page

#### Scenario: Dépôt depuis la playlist
- **WHEN** le titulaire choisit de déposer un nouveau mix depuis la page de sa playlist
- **THEN** le formulaire de dépôt s'ouvre avec cette playlist déjà choisie

### Requirement: Ordre d'une playlist

Le titulaire MUST pouvoir choisir entre l'ordre manuel et l'ordre par date de parution, du plus
récent au plus ancien. Une playlist créée sans autre choix MUST être en ordre manuel, où un ajout
se place à la fin. En ordre manuel, le titulaire MUST pouvoir déplacer un mix, au clavier comme à la souris.

#### Scenario: Déplacer un mix
- **WHEN** le titulaire place le cinquième mix avant le premier
- **THEN** tout visiteur le voit en tête, et l'ordre relatif des autres est inchangé

#### Scenario: Ordre par date
- **WHEN** un épisode paru en 2015 est ajouté après un épisode paru en 2026, dans une playlist par date
- **THEN** l'épisode de 2026 reste au-dessus

#### Scenario: Passage à l'ordre manuel
- **WHEN** le titulaire passe une playlist par date à l'ordre manuel
- **THEN** l'ordre affiché ne change pas, et il peut alors déplacer un mix

### Requirement: Date de parution

Chaque mix MUST porter une date de parution. Elle MUST valoir la date donnée par la source
quand l'import la rapporte, et la date de dépôt sinon. Une date future MUST être ramenée à la
date de dépôt.

#### Scenario: Épisode ancien importé
- **WHEN** un compte importe aujourd'hui un épisode que sa source date de 2015
- **THEN** sa date de parution est celle de 2015

### Requirement: Page d'une playlist

La page d'une playlist MUST être publique et présenter son titre, sa description, sa pochette,
son compte et ses mix paginés, dans son ordre. Sans pochette propre, elle MUST en composer une
avec celles de ses premiers mix. Le profil d'un compte MUST lister ses playlists.

#### Scenario: Sans pochette propre
- **WHEN** une playlist sans pochette contient des mix qui en ont
- **THEN** sa page montre les pochettes de ses premiers mix

#### Scenario: Playlist inconnue
- **WHEN** on demande une playlist qui n'existe pas
- **THEN** le système répond 404

### Requirement: Playlist nommée sur la page d'un mix

La page d'un mix MUST nommer la playlist par date de son propre auteur qui le contient, s'il y en
a une. Elle MUST NOT nommer celles d'autres comptes, ni celles en ordre manuel. Si plusieurs
conviennent, le système MUST nommer celle où le mix est depuis le plus longtemps.

#### Scenario: Épisode d'une émission
- **WHEN** un mix de `pierrot` est dans sa playlist par date « Nuits blanches »
- **THEN** la page du mix renvoie vers « Nuits blanches »

#### Scenario: Repris par d'autres
- **WHEN** `nelly` ajoute ce mix à une de ses playlists
- **THEN** la page du mix est inchangée

### Requirement: Suivre une playlist

Un compte connecté MUST pouvoir suivre la playlist d'un autre compte et cesser de la suivre, sans
effet sur l'abonnement au compte. Un mix ajouté à une playlist suivie MUST paraître dans « Chez tes
abonnements » à la date de son ajout, avec le nom de la playlist qui l'amène.

#### Scenario: Suivre la playlist seule
- **WHEN** `nelly` suit une playlist de `pierrot` sans suivre `pierrot`
- **THEN** « Chez tes abonnements » lui montre les mix de cette playlist, et aucun autre de `pierrot`

#### Scenario: Ajout d'un mix ancien
- **WHEN** `pierrot` ajoute à une playlist suivie un mix déposé il y a deux ans
- **THEN** ce mix remonte en tête chez ses abonnés, avec le nom de la playlist

#### Scenario: Suivre la playlist et le compte
- **WHEN** `nelly` suit `pierrot` et une playlist qui contient ses mix
- **THEN** chaque mix lui est montré une seule fois

#### Scenario: Sa propre playlist
- **WHEN** un compte tente de suivre sa propre playlist
- **THEN** le système refuse

### Requirement: Flux d'une playlist

Le système MUST exposer sans authentification un flux par playlist, de 50 mix au plus, dans l'ordre
de la playlist. Une playlist par date MUST y présenter ses 50 mix les plus récemment parus, datés de
leur parution. Une playlist manuelle MUST y présenter ses 50 mix les plus récemment ajoutés.

#### Scenario: Cinquante et unième ajout en ordre manuel
- **WHEN** un mix est ajouté à une playlist manuelle qui en compte déjà 50
- **THEN** il est dans le flux, et le plus anciennement ajouté en sort

#### Scenario: Cinquante et unième épisode par date
- **WHEN** un épisode paraît dans une playlist par date qui en compte déjà 50
- **THEN** il est en tête du flux et le plus ancien en sort

#### Scenario: Playlist inconnue
- **WHEN** un client demande le flux d'une playlist qui n'existe pas
- **THEN** le système répond 404 et ne produit pas de flux vide

### Requirement: Référencement et partage

Une playlist MUST figurer au plan de site dès qu'elle contient un mix. Son lien partagé MUST
produire un aperçu portant son titre, sa description et sa pochette. Toute playlist MUST pouvoir
être intégrée à un autre site par un lecteur.

#### Scenario: Lien collé dans une conversation
- **WHEN** un robot d'aperçu demande l'adresse d'une playlist
- **THEN** il reçoit un document décrivant cette playlist et non le site en général

### Requirement: Supprimer une playlist

La suppression d'une playlist MUST conserver les mix, à la même adresse, et MUST mettre fin à ses
abonnements, à son flux et à sa liaison à une source.

#### Scenario: Suppression
- **WHEN** `pierrot` supprime une playlist de 12 mix
- **THEN** les 12 mix restent en ligne et l'adresse de la playlist répond 404

### Requirement: Reprise des chaînes et des anciennes adresses

Chaque chaîne existante MUST devenir une playlist par date du même compte, avec son titre, sa
description, sa pochette, ses mix, ses abonnés et sa source. Chaque playlist existante MUST garder son
contenu et son ordre. Les adresses déjà partagées de l'une et de l'autre MUST continuer de fonctionner.

#### Scenario: Lien vers une chaîne
- **WHEN** on ouvre `/chaines/pierrot/nuits-blanches`, partagé avant la fusion
- **THEN** on arrive sur `/playlists/pierrot/nuits-blanches`, avec les mêmes mix

#### Scenario: Flux d'une chaîne
- **WHEN** un client abonné au flux d'une chaîne le relit après la fusion
- **THEN** il reçoit les mêmes épisodes, sous les mêmes identifiants, sans nouvel abonnement

#### Scenario: Lien vers une ancienne playlist
- **WHEN** on ouvre l'adresse par identifiant d'une playlist, ou un lecteur intégré ailleurs
- **THEN** la playlist s'affiche, dans le même ordre qu'avant

#### Scenario: Chaîne et playlist de même titre
- **WHEN** un compte avait une chaîne et une playlist du même titre
- **THEN** l'adresse de la chaîne mène à l'ancienne chaîne, et la playlist en reçoit une autre
