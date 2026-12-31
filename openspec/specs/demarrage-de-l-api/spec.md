# demarrage-de-l-api Specification

## Purpose

Décrit les défauts de configuration qui empêchent l'API de démarrer, et ceux qui ne le doivent
pas. Un secret public ou une base absente se dit tout de suite. Un service secondaire mal réglé ne
coupe pas le site.

## Requirements

### Requirement: Refus de démarrer sur une configuration dangereuse

L'API MUST refuser de démarrer quand `DATABASE_URL` ou `JWT_SECRET` est absente ou vide, quand
`JWT_SECRET` garde la valeur de `backend/.env.example`, ou quand `PORT` est donnée sans être un
port valide. L'erreur MUST nommer chaque variable fautive et MUST NOT citer sa valeur.

#### Scenario: Secret d'exemple

- **WHEN** l'API démarre avec le `JWT_SECRET` de `backend/.env.example`
- **THEN** elle s'arrête avant d'écouter, et l'erreur nomme `JWT_SECRET`

#### Scenario: Plusieurs défauts

- **WHEN** `DATABASE_URL` manque et `PORT` vaut `abc`
- **THEN** une seule erreur nomme les deux variables

### Requirement: Démarrage malgré un service secondaire mal réglé

L'absence ou l'erreur d'une variable SMTP, Keycloak ou de `R2_PUBLIC_URL` MUST NOT empêcher l'API
de démarrer.

#### Scenario: SMTP absent

- **WHEN** aucune variable SMTP n'est donnée
- **THEN** l'API démarre

### Requirement: Contrôle avant le remplacement de la version en ligne

Le déploiement MUST soumettre le `.env` du serveur au contrôle de la version qui arrive, avant les
migrations et avant de remplacer quoi que ce soit.

#### Scenario: Configuration refusée

- **WHEN** le contrôle refuse le `.env` du serveur
- **THEN** le déploiement échoue, aucune migration n'est lancée et l'ancienne version reste en ligne
