---
summary: >-
  Un membre du forum se suit par les sujets qu'il ouvre avec de la musique. La veille lit aussi
  les flux Atom, comme ceux de YouTube.
---

## Why

Le flux d'un membre du forum est refusé dans « Sorties suivies ». La veille ne lit que le RSS, et
seulement les entrées qui portent un fichier audio. Les flux YouTube, en Atom, sont refusés pour la
même raison.

## What Changes

- L'adresse d'un membre du forum, page ou flux, suit les sujets qu'il ouvre avec un lecteur
  Mixcloud, SoundCloud ou Bandcamp. Ses réponses ne comptent pas.
- Un flux Atom se suit, même sans fichier audio.

## Capabilities

### New Capabilities
- `sources-suivies`: les adresses du forum et les flux Atom que la veille sait suivre.

### Modified Capabilities

_Aucune._

## Impact

- **Backend** : le module `veille`, et un tri facultatif dans le client du forum.
- **Dépendances et base** : aucun changement.
