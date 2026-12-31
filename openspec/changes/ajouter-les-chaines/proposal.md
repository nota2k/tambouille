---
summary: >-
  Un compte peut réunir les épisodes d'une émission dans une chaîne, qui se suit seule.
  Elle a sa page et son flux RSS, et peut se remplir depuis une source reliée.
---

Issue served: none

## Why

Un compte qui publie plusieurs émissions les mélange toutes. On ne peut suivre que le compte
entier. Une playlist n'y remédie pas : pas d'abonnement, pas de pochette propre, et un flux arrêté
aux 50 premiers mix.

## Décidé et supposé

Tristan a décidé trois points le 31 décembre 2026 :

- une chaîne est une émission suivie, à l'intérieur d'un compte ;
- ses épisodes arrivent à la main et automatiquement, dès le départ ;
- tout le monde peut relier une source en la citant, sans prouver qu'elle est à lui.

Le reste était supposé. Tristan a demandé l'application le même jour, avec l'accord de nota2k, sans
reprendre ces points un par un. `design.md` dit ce que revenir sur chacun changerait.

| # | Supposition |
|---|---|
| S1 | Un mix appartient à une chaîne au plus, et garde son adresse |
| S2 | Une liaison n'importe que les épisodes à venir, pas l'historique |
| S3 | L'audio importé automatiquement reste chez la source |
| S4 | Un mix arrivé automatiquement n'empêche aucun autre compte de publier le même épisode |
| S5 | Il paraît sur l'accueil et dans le flux du site comme les autres |
| S6 | Une chaîne a une seule source, un compte en relie dix au plus |
| S7 | Suivre une chaîne ne fait pas suivre le compte |
| S8 | Un auteur qui refuse d'être relayé écrit à l'équipe, l'outil ne prévoit rien |

## What Changes

- Des chaînes avec titre, description, pochette, page, flux RSS et aperçu de partage.
- Un choix de chaîne au dépôt et à l'édition d'un mix.
- Une date de parution sur chaque mix, qui ordonne les chaînes.
- Un abonnement par chaîne, dont les nouveautés arrivent dans « Chez tes abonnements ».
- Une liaison facultative à une source, citée sur la chaîne et relue toutes les heures.
- Un contrôle de doublon qui ne bloque plus l'auteur d'un épisode relayé.

Un défaut du contrôle de doublon est corrigé en premier, dans un commit à part : voir `design.md`, Context.

## Capabilities

### New Capabilities

- `chaines`: créer une chaîne, y ranger des mix, la consulter, la suivre et s'y abonner en RSS.
- `sources-de-chaine`: relier une chaîne à une source, importer ses nouveaux épisodes et la citer.

### Modified Capabilities

<!-- Aucune : ni le dépôt ni l'abonnement à un compte n'ont de spec sous openspec/specs/. -->

## Impact

- **Base** : quatre tables et trois colonnes sur `mixes`, par une migration additive.
- **Backend** : un module `channels` ; `mixes`, `imports`, `feeds`, `seo` et `users` touchés.
- **Frontend** : page de chaîne, formulaires, profil, accueil, `.htaccess`.
- **Voisins** : `add-flux-syndication`, et l'importeur Radio Approximative (PR 12), qui rendrait `radiopulsar` reliable.

Aucune dépendance ni planificateur nouveaux.
