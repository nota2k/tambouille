---
summary: >-
  Un membre du forum se suit par les sujets qu'il ouvre avec de la musique, pas par ses
  réponses.
---

## Why

Le flux d'un membre du forum est refusé dans « Sorties suivies ». La veille ne lit que le RSS, et
seulement les entrées qui portent un fichier audio. Le flux du forum est en Atom, et ne
contient que des messages.

## What Changes

- L'adresse d'un membre du forum, page ou flux, suit les sujets qu'il ouvre avec un lecteur
  Mixcloud, SoundCloud ou Bandcamp. Ses réponses ne comptent pas.

## Capabilities

### New Capabilities
- `sources-suivies`: les adresses du forum que la veille sait suivre.

### Modified Capabilities

_Aucune._

## Impact

- **Backend** : le module `veille`, et un tri facultatif dans le client du forum.
- **Dépendances et base** : aucun changement.
