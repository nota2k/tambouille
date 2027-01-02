# Design

## Context

Motivation et suppositions : voir `proposal.md`. Ce que le code impose :

- **Un lancement n'est pas une écoute.** `play_history` date le lancement, sans durée.
- **Trois moteurs jouent le son.** Tous donnent leur position au magasin du lecteur.
- **Le tirage donne la même chance à chaque contributeur**, quel que soit son nombre de mix.

### Si une supposition est refusée

| # | Ce qui change |
|---|---|
| S1 | Le temps joué repart de zéro à chaque lancement |
| S2 | Seul le calcul du seuil change |
| S3 | Le lecteur demande un tirage sans préférence |
| S4 | Les mix du compte sont écartés du tirage, ou tenus pour écoutés |
| S5 | L'accueil s'ouvre sur une liste filtrée, et non sur le menu du jour |
| S6 | Le lecteur intégré transmet aussi son temps, si le navigateur y garde la connexion |
| S7 | La date reste celle de la première écoute |

## Goals / Non-Goals

**Goals :**

- Tomber plus souvent sur un mix inconnu.
- Ne jamais perdre un inconnu à cause d'un essai de quelques secondes.

**Non-Goals :**

- Reprendre un mix là où on l'a quitté.
- Compter les épisodes écoutés d'une émission.
- Retenir les écoutes d'un visiteur sans compte.
- Revoir le nombre d'écoutes public, qui compte toujours les lancements.

## Decisions

### 1. Une table à part

`mix_listens` retient, par compte et par mix, le temps joué et la date de la dernière écoute. Cette
date est vide avant le premier seuil. La table s'efface avec le compte ou le mix.

Ajouter ces colonnes à `play_history` éviterait une table. Mais marquer à la main un mix jamais lancé
y créerait un faux lancement, visible sur l'accueil et dans les suggestions.

### 2. Le lecteur mesure, le serveur décide

Entre deux positions reçues, le lecteur retient le plus petit de deux écarts : celui des positions et
celui de l'horloge. Un saut en avant ne compte donc pas, ni un retour en arrière.

Il transmet le temps joué chaque minute, à la pause et au changement de mix. Le serveur refuse plus de
deux minutes par envoi, additionne, et pose la date au seuil.
Le temps repart alors de zéro : réécouter dix minutes renouvelle la date. Fermer l'onglet perd une minute au plus.

### 3. La correction à la main

Marquer un mix pose la date. Retirer la marque vide la date et remet le temps à zéro. Dix nouvelles
minutes reposent donc la marque.

### 4. Le tirage

Le serveur forme deux groupes à chaque tirage, les inconnus et les récents. Un mix écouté rejoint les
inconnus avec une chance égale à son ancienneté, rapportée à trente jours. Elle est nulle au départ, d'une
sur deux après quinze jours, et certaine au bout d'un mois. Sinon, il reste parmi les récents.

Une fois sur dix, le serveur tire parmi les récents, sinon parmi les inconnus. Si le groupe choisi est vide,
il prend l'autre. L'égalité entre contributeurs vaut dans chaque groupe. Sans compte, tout le catalogue forme un seul groupe.

### 5. Le filtre agit en base

`GET /mixes` accepte un paramètre de plus, appliqué avant la pagination. Le total et les pages restent
justes. Le filtre ouvre la liste, comme un tri, et se retient dans l'adresse. Sans compte, il n'est pas montré.

### 6. À l'écran

La carte affiche « Écouté » en petit, avec la durée. Pas de pochette grisée : un mix connu reste bon à
réécouter. Une marque gagnée pendant la lecture paraît au prochain chargement de la liste.

## Risks / Trade-offs

- [Un lecteur oublié marque des mix que personne n'a entendus] → accepté par Tristan. Le bouton corrige.
- [Un onglet en arrière-plan reçoit moins de positions] → l'écart retenu couvre tout l'intervalle. Essai réel prévu.
- [La connexion expire pendant l'écoute] → les envois échouent sans bruit, et le mix n'est pas marqué.

## Migration Plan

La migration ajoute une table vide. L'ancien code l'ignore. Pour revenir en arrière, il suffit de
remettre l'ancienne version, et la table peut rester.

## Open Questions

- S1 à S7 conviennent-elles à Tristan ?
- Une marque sans limite convient-elle à Nelly ?
