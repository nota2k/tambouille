---
summary: >-
  Un mix écouté dix minutes porte une marque pendant 24 heures, visible de son seul auditeur.
  « Au hasard » le ressort alors rarement, et un filtre ne montre que les mix non écoutés.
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
- « Au hasard » ressort un mix écouté une fois sur dix ;
- la marque se corrige à la main, dans les deux sens ;
- un filtre « non écoutés » existe dès le début ;
- les lancements passés ne comptent pas.

Ajout en relecture, le même jour : la marque s'efface au bout de 24 heures. Le mix redevient alors
non écouté. Le filtre parle donc de mix « non écoutés », et plus « jamais écoutés ».

Le reste est supposé, à confirmer. `design.md` dit ce qu'un refus changerait.

| # | Supposition |
|---|---|
| S1 | Les dix minutes se cumulent sur plusieurs séances |
| S2 | Un mix est court en dessous de vingt minutes |
| S3 | Le hasard de l'enchaînement suit la même règle que « Au hasard » |
| S4 | Un mix que l'on a déposé soi-même est traité comme les autres |
| S5 | Le filtre est éteint par défaut |
| S6 | Une écoute sur un autre site, dans un lecteur intégré, ne marque rien |
| S7 | Les 24 heures partent de la pose de la marque, et une réécoute entre-temps ne les prolonge pas |
| S8 | Une marque posée à la main s'efface aussi au bout de 24 heures |

## What Changes

- Le lecteur mesure le temps joué, et le transmet pour un compte connecté.
- Les cartes des mix écoutés portent une marque discrète.
- La marque s'efface seule au bout de 24 heures.
- La page d'un mix gagne un bouton pour poser ou retirer la marque.
- « Au hasard » et l'enchaînement préfèrent les mix non écoutés.
- L'accueil gagne un filtre « non écoutés », qui se combine avec la recherche, les tags et le tri.

Ce qui ne change pas : le menu du jour, le même pour tous, le nombre d'écoutes public, les mix lancés
récemment et les suggestions.

## Capabilities

### New Capabilities

- `mix-ecoutes`: savoir quels mix un compte a écoutés depuis 24 heures, et s'en servir pour trouver les autres.

### Modified Capabilities

<!-- Aucune. -->

## Impact

- **Base** : une table de plus, vide au départ. Aucune donnée existante ne change.
- **Backend** : le tirage au hasard, la liste des mix et trois nouvelles routes.
- **Frontend** : le lecteur, la carte d'un mix, sa page et l'accueil.
- **Vie privée** : une donnée de plus par compte, effacée avec lui.
- **Documentation** : README et glossaire.
