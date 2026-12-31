---
summary: >-
  Un compte peut réunir les épisodes d'une émission dans une chaîne, qui se suit seule.
  Elle a sa page et son flux RSS, et peut se remplir depuis une source reliée.
---

Issue served: none

## Why

Un compte qui publie plusieurs émissions les mélange toutes au même endroit : on ne
peut suivre que le compte entier, et une playlist n'y remédie pas (pas d'abonnement, pas
de pochette propre, et un flux qui s'arrête aux 50 premiers mix dans l'ordre d'ajout).
Une « chaîne » donne à une émission sa page, ses abonnés et son flux, et peut se remplir
toute seule depuis l'endroit où l'émission paraît déjà.

## Décidé et supposé

**Décidé par Tristan le 31 décembre 2026 :**

- une chaîne est une émission suivie, à l'intérieur d'un compte ;
- les épisodes y arrivent à la main et automatiquement, les deux dès le départ ;
- tout le monde peut relier une source, sans prouver qu'elle est à lui, en la citant.

**Supposé, à trancher à la relecture.** Rien ci-dessous n'a été validé :

| # | Supposition | Si c'est non |
|---|---|---|
| S1 | Un mix appartient à une chaîne au plus, et garde son adresse | Il faut une table de liaison, et choisir quelle chaîne la page du mix affiche |
| S2 | À la liaison, seuls les épisodes à venir s'importent ; les anciens se choisissent un par un dans le formulaire existant | Un import de l'historique est à concevoir (volume, étalement, accueil inondé) |
| S3 | L'audio importé automatiquement reste chez la source | Copier sur R2 a un coût de stockage, et pose la question des droits |
| S4 | Un mix arrivé automatiquement n'empêche jamais un autre compte de publier le même épisode | Le premier à relier une émission la bloque pour son auteur |
| S5 | Un mix importé automatiquement paraît sur l'accueil et dans le flux du site comme les autres | Il faut l'exclure de ces listes, ou l'y signaler |
| S6 | Une chaîne a une seule source ; un compte relie dix sources au plus | Les plafonds se changent, plusieurs sources par chaîne demandent une contrainte de moins |
| S7 | Suivre une chaîne ne fait pas suivre le compte ; suivre le compte apporte déjà tout | La règle de « Chez tes abonnements » est à revoir |
| S8 | Aucune procédure de retrait dans l'outil : un auteur qui refuse d'être relayé écrit à l'équipe | Il faut un refus par source, donc un rôle d'administration, qui n'existe pas |

## What Changes

- Un compte crée des chaînes : titre, description, pochette, adresse `/chaines/<compte>/<chaîne>`.
- Un mix se range dans une chaîne au dépôt ou à l'édition, et sa page y renvoie.
- Un mix gagne une date de parution. Une chaîne se trie sur elle, pas sur la date de dépôt.
- On suit une chaîne sans suivre le compte ; ses nouveautés arrivent dans « Chez tes abonnements ».
- Chaque chaîne a son flux RSS, son aperçu de partage et son entrée au plan de site.
- Une chaîne peut être reliée à une source : compte Mixcloud, émission LYL Radio, flux de
  podcast, ou toute adresse que les importeurs savent lister. Ses nouveaux épisodes s'importent seuls.
- Une chaîne reliée affiche qu'elle relaie une source, avec son nom et son lien.
- Le contrôle de doublon ne bloque plus un compte à cause d'un mix importé automatiquement par un autre.

## Prérequis

Le contrôle de doublon compare l'adresse de la page source. Pour un podcast, l'import y met
l'adresse du **flux** : à la lecture du code, dès qu'un épisode est en ligne, le formulaire
refuse tous les autres du même flux. Un item Archive.org à plusieurs fichiers est dans le même
cas. Ce défaut existe sans les chaînes, n'a pas été reproduit, et devrait avoir sa propre PR avant celle-ci.

## Capabilities

### New Capabilities

- `chaines`: créer une chaîne, y ranger des mix, la consulter, la suivre et s'y abonner en RSS.
- `sources-de-chaine`: relier une chaîne à une source, en importer les nouveaux épisodes et citer cette source.

### Modified Capabilities

<!-- Aucune : ni le dépôt ni l'abonnement à un compte n'ont de spec sous openspec/specs/. -->

## Impact

- **Base** : quatre tables, trois colonnes sur `mixes`, une migration additive qui reprend la
  date de dépôt comme date de parution.
- **Backend** : un module `channels` ; `mixes`, `imports`, `feeds`, `seo` et `users` touchés.
- **Frontend** : page de chaîne, création et édition, choix de la chaîne au dépôt et à
  l'édition, profil, accueil, `.htaccess`, page « À propos ».
- **Aucune dépendance npm nouvelle, aucun planificateur.**
- **Changements voisins** : `add-flux-syndication` est encore ouvert, et le flux de chaîne est
  un cinquième périmètre de son constructeur. L'importeur de la PR 12 (Radio Approximative)
  rendrait `radiopulsar` reliable sans travail supplémentaire ici.
