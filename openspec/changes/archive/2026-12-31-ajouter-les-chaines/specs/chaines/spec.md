# Spec Delta

## Purpose

Permet à un compte de réunir les épisodes d'une même émission sous une adresse,
et au public de suivre cette émission sans suivre tout le compte.

## ADDED Requirements

### Requirement: Créer une chaîne

Un compte connecté MUST pouvoir créer une chaîne avec un titre, et facultativement une
description et une pochette. L'adresse de la chaîne MUST être unique au sein du compte et
MUST rester la même quand le titre change.

#### Scenario: Création
- **WHEN** `pierrot` crée la chaîne « Nuits blanches »
- **THEN** elle est consultable sans compte à `/chaines/pierrot/nuits-blanches`

#### Scenario: Même titre dans un autre compte
- **WHEN** `nelly` crée aussi une chaîne « Nuits blanches »
- **THEN** elle est consultable à `/chaines/nelly/nuits-blanches` et celle de `pierrot` est inchangée

#### Scenario: Titre corrigé
- **WHEN** `pierrot` renomme sa chaîne
- **THEN** l'ancienne adresse mène toujours à la chaîne, sous son nouveau titre

### Requirement: Seul le titulaire modifie une chaîne

Le système MUST refuser la modification et la suppression d'une chaîne à tout autre compte que le sien.

#### Scenario: Autre compte
- **WHEN** `nelly` tente de modifier ou supprimer une chaîne de `pierrot`
- **THEN** le système refuse et la chaîne est inchangée

### Requirement: Ranger un mix dans une chaîne

Le titulaire d'un mix MUST pouvoir le ranger dans une de ses propres chaînes, l'en changer
ou l'en sortir. Un mix MUST appartenir à une chaîne au plus. L'adresse du mix MUST NOT en dépendre.

#### Scenario: Au dépôt
- **WHEN** un compte dépose un mix en choisissant une de ses chaînes
- **THEN** le mix paraît dans la chaîne et sa page renvoie vers elle

#### Scenario: Changement de chaîne
- **WHEN** un mix de la chaîne A est rangé dans la chaîne B
- **THEN** il ne paraît plus dans A, il paraît dans B, et son adresse est inchangée

#### Scenario: Chaîne d'un autre compte
- **WHEN** un compte tente de ranger un mix dans la chaîne d'un autre
- **THEN** le système refuse et le mix est inchangé

### Requirement: Date de parution

Chaque mix MUST porter une date de parution. Elle MUST valoir la date donnée par la source
quand l'import la rapporte, et la date de dépôt sinon. Une date future MUST être ramenée à la date de dépôt.

#### Scenario: Épisode ancien importé
- **WHEN** un compte importe aujourd'hui un épisode que sa source date de 2015
- **THEN** sa date de parution est celle de 2015

#### Scenario: Mix antérieur à cette fonctionnalité
- **WHEN** on consulte un mix déposé avant l'arrivée des chaînes
- **THEN** sa date de parution est sa date de dépôt

### Requirement: Page d'une chaîne

La page d'une chaîne MUST être publique et présenter son titre, sa description, sa pochette,
son compte et ses mix paginés, du plus récemment paru au plus ancien. Le profil d'un compte
MUST lister ses chaînes.

#### Scenario: Ordre des épisodes
- **WHEN** un épisode de 2015 est ajouté après un épisode de 2026
- **THEN** l'épisode de 2026 reste au-dessus

#### Scenario: Sans pochette propre
- **WHEN** une chaîne sans pochette contient des mix qui en ont
- **THEN** elle affiche celle de son mix le plus récemment paru

#### Scenario: Chaîne inconnue
- **WHEN** on demande une chaîne qui n'existe pas
- **THEN** le système répond 404

### Requirement: Suivre une chaîne

Un compte connecté MUST pouvoir suivre la chaîne d'un autre compte et cesser de la suivre,
sans effet sur l'abonnement au compte lui-même.

#### Scenario: Suivre la chaîne seule
- **WHEN** `nelly` suit une chaîne de `pierrot` sans suivre `pierrot`
- **THEN** « Chez tes abonnements » lui montre les mix de cette chaîne, et aucun autre de `pierrot`

#### Scenario: Suivre la chaîne et le compte
- **WHEN** `nelly` suit `pierrot` et une de ses chaînes
- **THEN** chaque mix de la chaîne lui est montré une seule fois

#### Scenario: Sa propre chaîne
- **WHEN** un compte tente de suivre sa propre chaîne
- **THEN** le système refuse

### Requirement: Flux RSS d'une chaîne

Le système MUST exposer sans authentification un flux par chaîne, contenant au plus ses
50 mix les plus récemment parus, du plus récent au plus ancien. Le flux MUST porter le
titre, la description et la pochette de la chaîne, et dater chaque item de sa parution.

#### Scenario: Cinquante et unième épisode
- **WHEN** un épisode paraît dans une chaîne qui en compte déjà 50
- **THEN** il est en tête du flux et le plus ancien en sort

#### Scenario: Chaîne inconnue
- **WHEN** un client demande le flux d'une chaîne qui n'existe pas
- **THEN** le système répond 404 et ne produit pas de flux vide

### Requirement: Référencement et partage

Une chaîne MUST figurer au plan de site dès qu'elle contient un mix, et son lien partagé MUST
produire un aperçu portant son titre, sa description et sa pochette.

#### Scenario: Lien collé dans une conversation
- **WHEN** un robot d'aperçu demande l'adresse d'une chaîne
- **THEN** il reçoit un document décrivant cette chaîne et non le site en général

### Requirement: Supprimer une chaîne

La suppression d'une chaîne MUST conserver ses mix, à la même adresse et hors de toute
chaîne, et MUST mettre fin à ses abonnements, à son flux et à sa liaison à une source.

#### Scenario: Suppression
- **WHEN** `pierrot` supprime une chaîne de 12 mix
- **THEN** les 12 mix restent en ligne sur son profil et l'adresse de la chaîne répond 404
