---
summary: >-
  Chaînes et playlists deviennent un seul objet, la playlist. Elle accepte les mix de tous,
  se suit, a sa pochette, se trie par date ou à la main, et peut se remplir depuis une source.
---

Issue served: none

## Why

Nelly trouve la différence entre une chaîne et une playlist trop mince. Un visiteur ne la verra pas
mieux. Chacune a pourtant ce qui manque à l'autre. Une chaîne se suit et a une pochette, mais refuse
les mix des autres comptes. Une playlist les accepte, mais ne se suit pas. Le site lui promet aussi
« l'ordre que tu veux », alors que rien ne permet de la réordonner.

## Décidé et supposé

Tristan a décidé deux points le 31 décembre 2026 : les deux objets fusionnent, et le nom gardé est
« playlist ». Le reste est supposé, à confirmer à la relecture. `design.md` dit ce qu'un refus changerait.

| # | Supposition |
|---|---|
| S1 | Une playlist se trie à la main ou par date de parution, au choix de son titulaire |
| S2 | Un mix peut être dans plusieurs playlists, y compris celles d'autres comptes |
| S3 | La page d'un mix ne nomme que la playlist par date de son propre auteur |
| S4 | Toute playlist se suit, et reste publique comme aujourd'hui |
| S5 | Un mix ajouté à une playlist suivie remonte chez les abonnés, même s'il est ancien |
| S6 | Relier une source fait passer la playlist au tri par date |
| S7 | Les adresses en `/chaines/` redirigent vers `/playlists/` |

## What Changes

- La playlist gagne une pochette, une adresse lisible, un abonnement, un tri et une source.
- Son titulaire peut enfin en changer l'ordre.
- Les chaînes existantes deviennent des playlists, avec leurs mix, abonnés, source et flux.
- **BREAKING** : les routes `/api/channels` disparaissent, sauf le flux RSS et l'aperçu.
- Le mot « chaîne » quitte le site, le glossaire et la documentation.

Ce qui ne change pas : l'adresse des mix, celle des flux RSS et des lecteurs intégrés, et les anciens
liens vers une playlist.

## Capabilities

### New Capabilities

- `playlists`: composer une playlist, l'ordonner, la suivre, la partager et s'y abonner en RSS.
- `sources-de-playlist`: remplir une playlist depuis une source, en la citant.

### Modified Capabilities

<!-- Aucune : `ajouter-les-chaines` n'est pas archivé, ses specs ne sont donc pas publiées. -->

## Impact

- **Base** : `playlists` absorbe `channels`, en deux versions successives.
- **Backend** : le module `channels` rejoint `playlists` ; `mixes`, `feeds`, `seo`, `users` et l'import d'archives suivent.
- **Frontend** : une page et un formulaire au lieu de deux, une liste sur le profil et dans la collection.
- **Changement `ajouter-les-chaines`** : archivé sans publier ses specs, remplacées par celles-ci.
