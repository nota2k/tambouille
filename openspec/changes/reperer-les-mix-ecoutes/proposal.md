---
summary: >-
  L'historique retient les mix écoutés à plus de la moitié. Pendant 24 heures, leur carte porte
  un élément graphique et l'aléatoire ne les ressort pas.
---

Issue served: none

## Why

Rien ne montre quels mix on vient d'écouter. Pendant une longue écoute sans interruption, l'aléatoire peut
donc resservir un mix déjà entendu.

Tambouille garde bien la date du dernier lancement de chaque mix. Mais un mix coupé après dix secondes y
figure comme un mix entendu en entier.

## Décidé et supposé

Décidé le 2 janvier 2027, relecture comprise :

- le statut « écouté » vaut pour un mix, pas pour une émission ;
- il demande un compte connecté, et nul autre ne le voit ;
- un mix est écouté quand plus de la moitié de sa durée a été jouée ;
- le statut se pose seul, sans aucun marquage à la main ;
- il s'efface 24 heures plus tard ;
- un élément graphique distingue les mix écoutés ;
- l'aléatoire ne tire pas de mix écouté ;
- un mix enchaîné compte comme les autres ;
- un filtre « non écoutés » existe dès le début ;
- les lancements passés ne comptent pas.

Cette règle remplace celle que Tristan avait fixée le même jour : une marque sans limite, et des chances au
tirage qui remontent en un mois.

Nelly et Tristan l'ont validée. Le reste est supposé : `design.md` dit ce qu'un refus changerait.

| # | Supposition |
|---|---|
| S1 | Le temps joué se cumule sur plusieurs séances |
| S2 | Un mix de durée inconnue est écouté après dix minutes |
| S3 | L'aléatoire couvre le bouton « Au hasard » et l'enchaînement |
| S4 | Un mix que l'on a déposé soi-même est traité comme les autres |
| S5 | Le filtre est éteint par défaut |
| S6 | Une écoute sur un autre site, dans un lecteur intégré, ne compte pas |
| S7 | Les 24 heures partent du moment où le mix devient écouté, et une réécoute ne les prolonge pas |
| S8 | Si tout le catalogue est écouté, l'aléatoire tire dans tout le catalogue |

## What Changes

- Le lecteur mesure le temps joué, et le transmet pour un compte connecté.
- L'historique d'un compte retient quels mix sont écoutés, et depuis quand.
- Les cartes des mix écoutés portent un élément graphique.
- « Au hasard » et l'enchaînement écartent les mix écoutés.
- L'accueil gagne un filtre « non écoutés », qui se combine avec la recherche, les tags et le tri.

Ce qui ne change pas : le menu du jour, le même pour tous, le nombre d'écoutes public, les mix lancés
récemment et les suggestions.

## Capabilities

### New Capabilities

- `mix-ecoutes`: savoir quels mix un compte a écoutés depuis 24 heures, les montrer et les écarter de l'aléatoire.

### Modified Capabilities

<!-- Aucune. -->

## Impact

- **Base** : deux colonnes de plus dans l'historique. Aucune donnée existante ne change.
- **Backend** : le tirage au hasard, la liste des mix et une nouvelle route.
- **Frontend** : le lecteur, la carte d'un mix et l'accueil.
- **Vie privée** : une donnée de plus par compte, effacée avec lui.
- **Documentation** : README et glossaire.
