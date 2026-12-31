---
summary: >-
  Une playlist peut se remplir seule avec les mix qu'un membre du forum annonce dans ses
  nouveaux sujets.
---

## Why

« Remplir automatiquement » refuse l'adresse d'un membre du forum. « Sorties suivies » l'accepte
pourtant. Le forum est justement l'endroit où des membres annoncent leurs mix.

## What Changes

- Une playlist se relie à la page ou au flux d'un membre du forum.
- Ses nouveaux sujets avec un lecteur Mixcloud ou SoundCloud deviennent des mix. Bandcamp ne compte
  pas : Tambouille ne sait pas l'écouter.
- La même adresse, donnée au dépôt d'un mix, liste les sujets du membre à importer un par un.

## Capabilities

### New Capabilities

_Aucune._

### Modified Capabilities
- `sources-de-playlist`: un membre du forum devient une source.

## Impact

- **Backend** : l'importeur du forum.
- **Frontend** : le libellé du champ d'adresse.
- **Dépendances et base** : aucun changement.
