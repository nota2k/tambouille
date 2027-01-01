---
summary: >-
  Le nom d'un compte s'écrit avec ou sans majuscules sur toutes les pages. Un mix n'a plus qu'une
  adresse dans les flux, les aperçus et le plan du site.
---

## Why

L'adresse d'un mix ignore la casse du nom de compte, celle d'un profil ou de son flux non :
`/users/NELLY` répond 404. Le nom est aussi comparé avec un joker, et `jean_b` peut désigner `jeanXb`.

Les flux et le plan du site donnent `/mixes/<id>`, alors que la page du mix déclare une autre adresse
officielle. Un moteur de recherche voit donc deux adresses pour un même mix.

## What Changes

- Toute route et toute liste qui reçoit un nom de compte ignore la casse.
- Le nom exact passe d'abord, et le caractère `_` ne vaut plus n'importe quelle lettre.
- Les flux et le plan du site donnent `/mixes/<compte>/<slug>`.

## Capabilities

### New Capabilities
- `adresses-publiques`: comment un nom désigne un compte, et l'adresse publique de chaque page.

### Modified Capabilities

_Aucune._

## Impact

- Backend : `account-by-name.ts`, `public-address.ts`, et les services qui écrivaient leur propre
  version.
- Site : le profil reconnaît son titulaire, même quand l'adresse change la casse.
- Aucune migration. Les anciennes adresses `/mixes/<id>` répondent toujours.
- L'identifiant d'un épisode dans les flux ne change pas.
