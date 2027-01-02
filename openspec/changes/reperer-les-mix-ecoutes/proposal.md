---
summary: >-
  Un mix écouté dix minutes porte une marque, visible de son seul auditeur. « Au hasard » le
  ressort rarement, et un filtre ne montre que les mix jamais écoutés.
---

Issue served: none

## Why

Rien ne dit si l'on connaît déjà un mix. « Au hasard » ressort donc un mix connu comme un inconnu. Or
Tristan cherche d'abord ce qu'il ne connaît pas.

Tambouille garde bien la date du dernier lancement de chaque mix. Mais un mix coupé après dix secondes y
figure comme un mix entendu en entier.

## Décidé et supposé

Tristan a décidé ces points le 2 janvier 2027 :

- la marque vaut pour un mix, pas pour une émission ;
- elle demande un compte connecté, et nul autre ne la voit ;
- un mix est écouté après dix minutes, ou à la moitié s'il est court ;
- un mix enchaîné compte comme les autres ;
- « Au hasard » ressort un mix écouté récemment une fois sur dix ;
- la marque se corrige à la main, dans les deux sens ;
- un filtre « jamais écoutés » existe dès le début ;
- les lancements passés ne comptent pas.

Nelly a demandé le même jour que les chances d'un mix écouté remontent avec le temps. Tristan a fixé la
durée à un mois, et garde la marque sans limite. Ce choix remplace la marque effacée après 24 heures.

Le reste est supposé, à confirmer. `design.md` dit ce qu'un refus changerait.

| # | Supposition |
|---|---|
| S1 | Les dix minutes se cumulent sur plusieurs séances |
| S2 | Un mix est court en dessous de vingt minutes |
| S3 | Le hasard de l'enchaînement suit la même règle que « Au hasard » |
| S4 | Un mix que l'on a déposé soi-même est traité comme les autres |
| S5 | Le filtre est éteint par défaut |
| S6 | Une écoute sur un autre site, dans un lecteur intégré, ne marque rien |
| S7 | Réécouter dix minutes d'un mix le rend rare de nouveau, pour un mois |

## What Changes

- Le lecteur mesure le temps joué, et le transmet pour un compte connecté.
- Les cartes des mix écoutés portent une marque discrète.
- La page d'un mix gagne un bouton pour poser ou retirer la marque.
- « Au hasard » et l'enchaînement préfèrent les mix jamais écoutés, puis ceux écoutés il y a longtemps.
- L'accueil gagne un filtre « jamais écoutés », qui se combine avec la recherche, les tags et le tri.

Ce qui ne change pas : le menu du jour, le même pour tous, le nombre d'écoutes public, les mix lancés
récemment et les suggestions.

## Capabilities

### New Capabilities

- `mix-ecoutes`: savoir quels mix un compte a écoutés, et s'en servir pour trouver les autres.

### Modified Capabilities

<!-- Aucune. -->

## Impact

- **Base** : une table de plus, vide au départ. Aucune donnée existante ne change.
- **Backend** : le tirage au hasard, la liste des mix et trois nouvelles routes.
- **Frontend** : le lecteur, la carte d'un mix, sa page et l'accueil.
- **Vie privée** : une donnée de plus par compte, effacée avec lui.
- **Documentation** : README et glossaire.
