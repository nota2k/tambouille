---
summary: >-
  La page d'une playlist propose à son titulaire d'y ajouter un mix : un mix du site, trouvé par une
  recherche, ou un nouveau, à déposer.
---

Issue served: none

## Why

Remplir une playlist demandait d'aller sur chaque mix, ou de la choisir au dépôt. Sa propre page ne
proposait rien : Tristan y a cherché un bouton « Ajouter un mix » le 31 décembre 2026.

## Supposé

Un mix peut être déjà sur le site ou rester à déposer. La demande ne le dit pas : le bouton mène aux deux.

## What Changes

- Un bouton « Ajouter un mix » sur la page d'une playlist, pour son titulaire seulement.
- Une recherche parmi les mix du site, avec un ajout en un clic.
- Un lien vers le dépôt d'un nouveau mix, la playlist déjà choisie.

## Capabilities

### New Capabilities

Aucune.

### Modified Capabilities

- `playlists` : une playlist se compose aussi depuis sa page.

## Impact

Interface seulement. L'API sert déjà la recherche et l'ajout, et la base ne change pas.
