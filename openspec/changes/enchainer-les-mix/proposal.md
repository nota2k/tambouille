---
summary: >-
  À la fin d'un mix, le lecteur lance le suivant du menu, de la playlist ou de la fournée d'où il
  vient. Un bouton « Suivant » s'ajoute à la barre.
---

Issue served: none

## Why

Le son s'arrête à la fin de chaque mix. Il faut revenir sur l'onglet, choisir et relancer. Le
1er janvier 2027, Tristan a décrit son habitude : « en général il y en a un autre qui s'enchaîne derrière ».

Le menu du jour et les playlists sont déjà des suites ordonnées. Le lecteur ignore cet ordre.

## Décidé et supposé

Tristan a choisi l'enchaînement le 1er janvier 2027, pour le menu et les playlists. Le reste est
supposé, à confirmer avec Nelly. `design.md` dit ce qu'un refus changerait.

| # | Supposition |
|---|---|
| S1 | La fournée s'enchaîne aussi, dans l'ordre de ses mix |
| S2 | Après le dernier mix de la suite, le son s'arrête |
| S3 | Un mix lancé hors d'une suite s'arrête à sa fin, « Au hasard » compris |
| S4 | Un mix illisible est passé, et la suite continue |
| S5 | L'enchaînement est toujours actif, sans réglage. Une pause suffit à l'arrêter |
| S6 | Une playlist intégrée sur un autre site s'enchaîne aussi, une fois lancée par un clic |
| S7 | Un mix enchaîné compte comme une écoute |

## What Changes

- Lancer un mix depuis le menu, une playlist ou une fournée retient la suite de la liste.
- À la fin du mix, le suivant démarre, quel que soit le site qui héberge l'audio.
- La barre du lecteur annonce le mix suivant et gagne un bouton « Suivant ».

Ce qui ne change pas : la recherche, les profils, « Récents », les commentaires et les tracklists.

## Capabilities

### New Capabilities

- `lecteur`: enchaîner les mix d'une même suite, et passer au suivant.

### Modified Capabilities

<!-- Aucune. -->

## Impact

- **Frontend** : le magasin du lecteur, `PlayerBar.vue`, et les listes qui lancent un mix.
- **Backend et base** : rien.
- **Mesure du menu** : le bilan prévu le 1er février comparera des écoutes en partie enchaînées.
- **Documentation** : README et glossaire.
