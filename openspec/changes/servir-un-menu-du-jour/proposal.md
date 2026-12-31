---
summary: >-
  L'accueil sert chaque jour six mix tirés au sort dans tout le catalogue, à parts égales entre
  contributeurs. Les nouveautés passent à côté, une ligne par dépôt groupé.
---

Issue served: none

## Why

« Derniers mix » montre les dix derniers dépôts. Celui qui dépose en nombre occupe donc tout l'accueil,
et les autres disparaissent. Le 31 décembre 2026, 225 mix importés par Tristan ont repoussé au 227e rang
celui que Nelly avait déposé le même jour. Avant cet import, huit des dix derniers mix venaient d'une seule
journée de dépôts de Nelly.

Cette liste doit donner envie d'écouter. La date de dépôt n'y aide pas, et laisse dormir les mix anciens.

## Décidé et supposé

Tristan a décidé cinq points le 31 décembre 2026 :

- la liste principale donne envie, au lieu de raconter l'activité ;
- elle vient d'un tirage au sort ;
- « À la une » est aussi un mix tiré au sort chaque jour, et non plus le plus écouté du mois ;
- l'absence de pochette ne change rien ;
- les nouveautés passent en haut de la colonne de droite.

Le reste est supposé, à confirmer avec Nelly. `design.md` dit ce qu'un refus changerait.

| # | Supposition |
|---|---|
| S1 | Six mix par jour, dont celui à la une, les mêmes pour tout le monde, renouvelés à minuit, heure de Paris |
| S2 | L'égalité se fait entre contributeurs, quel que soit leur nombre de mix |
| S3 | Chez un contributeur, chaque émission compte autant que l'ensemble de ses mix isolés |
| S4 | Un mix ne revient qu'une fois servis tous les autres de la même émission, ou tous les autres mix isolés |
| S5 | Les nouveautés tiennent en cinq lignes au plus |
| S6 | L'onglet « Récents » ouvre la liste complète, du plus récent au plus ancien |

## What Changes

- « À la une » montre le premier mix du tirage du jour. Le plus écouté du mois n'est plus mis en avant.
- « Au menu aujourd'hui » montre les cinq suivants, à la place de « Derniers mix ».
- « Nouveautés » ouvre la colonne de droite : les mix d'un même dépôt groupé y tiennent sur une ligne.
- « Au hasard » pioche dans tout le catalogue, et non plus parmi les mix déjà chargés.
- Les tags et les contributeurs de la colonne viennent du menu, et non plus des derniers dépôts.
- « Récents » devient une vraie liste paginée. Aujourd'hui, cet onglet ne montre que dix mix.

Ce qui ne change pas : l'onglet « Plus écoutés », les fournées, « Chez tes abonnements », la recherche et les flux RSS.

## Capabilities

### New Capabilities

- `accueil`: choisir les mix que l'accueil propose, et y annoncer les nouveautés.

### Modified Capabilities

<!-- Aucune. -->

## Impact

- **Base** : une table de plus, `menu_items`. Aucune donnée existante n'est touchée.
- **Backend** : trois routes publiques dans `mixes`.
- **Frontend** : `DiscoverView.vue`.
- **Documentation** : README, « À propos » et glossaire.
