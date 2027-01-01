---
summary: >-
  Un mix suit les mêmes règles, qu'il vienne du formulaire, d'une source suivie ou d'un script. Un
  import ne peut plus enregistrer un audio que le formulaire refuse.
---

## Why

Les règles d'un mix valide vivent dans le formulaire. Les imports en recopient une partie : ils
coupent les textes, mais enregistrent l'adresse audio et la durée sans les regarder. Un flux peut
donc faire entrer un audio en `http`, que le formulaire refuse. Le script d'archives ne coupe rien.

## What Changes

- Un seul module dit ce qu'est un mix acceptable. Le formulaire refuse ce qui dépasse, l'import le
  raccourcit.
- Un import dont l'adresse audio est illisible est refusé, avec une raison affichable.
- L'audio d'un flux en `http` passe en `https`. Les mix déjà enregistrés suivent, par une migration.

## Capabilities

### New Capabilities
- `entree-des-mix`: les bornes d'un mix, et ce que fait chaque chemin d'entrée hors de ces bornes.

### Modified Capabilities

_Aucune._

## Impact

- Backend : `mix-entry.ts` et `mix-limits.ts`, le formulaire, les synchronisations, le script
  d'archives et l'import de flux.
- Une migration de données, sur les mix distants en `http`.
- Aucun changement sur le site.
