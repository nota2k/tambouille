---
summary: >-
  Un compte supprimé, une photo remplacée ou un envoi refusé ne laissent plus de fichier sur le
  stockage. Un script efface ceux d'avant.
---

## Why

Supprimer un compte efface ses mix de la base, mais leur audio reste en ligne. Une photo de profil
remplacée et un envoi refusé laissent aussi leur fichier, jusqu'à 250 Mo pour un audio. Chaque
service devait penser à effacer, et plusieurs l'oubliaient.

## What Changes

- Supprimer un compte efface l'audio et les images qu'il avait déposés.
- Remplacer une photo de profil ou une bannière efface l'ancienne.
- Une demande refusée efface les fichiers qu'elle venait d'envoyer, sur toute route de dépôt.
- Un script liste les anciens fichiers que rien ne désigne, et les efface sur demande.

## Capabilities

### New Capabilities
- `fichiers-deposes`: quand un fichier déposé quitte le stockage, et quand il doit y rester.

### Modified Capabilities

_Aucune._

## Impact

- **Backend** : un module `stored-files`, appelé par les mix, les playlists et les comptes.
- **Base et dépendances** : aucun changement.
- **Administration** (PR 120, proposition en relecture) : sa tâche 2.3, effacer les fichiers d'un
  compte supprimé, est faite ici.
