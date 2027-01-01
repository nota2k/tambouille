---
summary: >-
  Le son ne s'arrête plus : à la fin d'un mix, le lecteur lance le suivant de sa liste, puis des
  mix au hasard. Un bouton « Suivant » s'ajoute à la barre.
---

Issue served: none

## Why

Le son s'arrête à la fin de chaque mix. Il faut revenir sur l'onglet, choisir et relancer. Le
1er janvier 2027, Tristan a décrit son habitude : « en général il y en a un autre qui s'enchaîne derrière ».

Le menu du jour et les playlists sont déjà des suites ordonnées. Le lecteur ignore cet ordre.

## Décidé et supposé

Tristan a décidé deux points le 1er janvier 2027 :

- les mix du menu et des playlists s'enchaînent ;
- « il faudrait que le son ne s'arrête jamais ».

Le reste est supposé, à confirmer avec Nelly. `design.md` dit ce qu'un refus changerait.

| # | Supposition |
|---|---|
| S1 | La fournée s'enchaîne aussi, dans l'ordre de ses mix |
| S2 | Après le dernier mix de la liste, des mix tirés au hasard prennent le relais, sans fin |
| S3 | Un mix lancé hors d'une liste est aussi suivi de mix au hasard |
| S4 | Un mix illisible est passé, et la suite continue |
| S5 | L'enchaînement est toujours actif, sans réglage. Une pause suffit à l'arrêter |
| S6 | Sur un autre site, une playlist intégrée s'enchaîne puis s'arrête à sa fin, et un mix intégré reste seul |
| S7 | Un mix enchaîné compte comme une écoute |

## What Changes

- Lancer un mix depuis le menu, une playlist ou une fournée retient la suite de la liste.
- À la fin du mix, le suivant démarre, quel que soit le site qui héberge l'audio.
- Sans suivant, le lecteur tire un mix avec les règles de « Au hasard ».
- La barre du lecteur annonce le mix suivant et gagne un bouton « Suivant ».

Ce qui ne change pas : l'ordre des listes, les commentaires et les tracklists.

## Capabilities

### New Capabilities

- `lecteur`: enchaîner les mix d'une même suite, et passer au suivant.

### Modified Capabilities

<!-- Aucune. -->

## Impact

- **Frontend** : le magasin du lecteur, `PlayerBar.vue`, et les listes qui lancent un mix.
- **Backend et base** : rien. Le hasard passe par `GET /mixes/random`, qui existe déjà.
- **Mesure du menu** : le bilan prévu le 1er février comparera des écoutes en partie enchaînées.
- **« Plus écoutés »** : un lecteur laissé seul compte des écoutes toute la nuit.
- **Documentation** : README et glossaire.
