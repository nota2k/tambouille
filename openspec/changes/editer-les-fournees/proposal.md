---
summary: >-
  Les fournées passent en base. Une section des réglages, réservée aux administrateurs, permet de les composer, de les voir
  avant publication et de les publier sans déploiement.
---

Issue served: none

## Why

Une fournée est un fichier markdown. La composer demande de recopier des adresses de mix, et la publier
demande un commit puis un déploiement. Une erreur de saisie a déjà coûté un commit de correction.

Cet écran est aussi la première pierre d'un backoffice. La gestion des comptes et celle des mix
suivront, chacune dans son propre changement.

## Décidé et proposé

Décidé dans la conversation du 1er janvier 2027 :

- les fournées passent en base, plutôt que d'être écrites dans le dépôt par l'éditeur ;
- l'éditeur de fournées vient avant les comptes et les mix ;
- une seule personne s'en sert au départ.

Les points suivants ont été proposés, puis validés le même jour avec la maquette de l'éditeur :

| # | Proposition |
|---|---|
| P1 | Trois états : brouillon, publiée, en veille |
| P2 | Le numéro est proposé, modifiable, puis figé à la première publication |
| P3 | Les fournées 18 et 19, absentes du site aujourd'hui, reviennent en veille. La 20 est reprise comme publiée |
| P4 | Deux fournées aux dates communes : l'écran avertit, sans interdire |
| P5 | L'accueil attend la réponse sur la fournée, une seconde et demie au plus |

## What Changes

- Un compte peut être administrateur. Ce droit se donne par une commande sur le serveur.
- Une section « Fournées » des réglages, réservée aux administrateurs, les liste et ouvre un éditeur avec aperçu du vrai bandeau.
- L'accueil et le flux RSS d'une fournée lisent la base. L'adresse du flux de la 20 ne change pas.
- Les fichiers de fournée, leurs deux analyseurs et leur déploiement à part disparaissent.

## Capabilities

### New Capabilities

- `administration`: réserver des écrans et des routes aux comptes administrateurs.
- `fournees`: composer, publier et afficher une fournée.

### Modified Capabilities

<!-- Aucune. -->

## Impact

- **Base** : deux tables, et une colonne sur `users`.
- **Backend** : un module `fournees` et une garde d'administration.
- **Frontend** : deux écrans, le bandeau de l'accueil et le menu du compte.
- **Livraison** : `ci.yml`, `deploy/`, la configuration de release-please et une décision : l'ADR-0003 (livraison par version seule) est proposée pour remplacer l'ADR-0002 (livraison par version).
- **Documentation** : README, glossaire, README du backend et pages d'architecture.
