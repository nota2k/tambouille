# Design

## Context

Motivation et suppositions : voir `proposal.md`. Ce que le code impose :

- **Un lancement n'est pas une écoute.** `play_history` garde une ligne par compte et par mix, avec la date du dernier lancement.
- **Trois moteurs jouent le son.** Tous donnent leur position au magasin du lecteur.
- **Le tirage donne la même chance à chaque contributeur**, quel que soit son nombre de mix.
- **L'enchaînement suit d'abord la liste en cours**, puis demande un mix au hasard.

### Si une supposition est refusée

| # | Ce qui change |
|---|---|
| S1 | Le temps joué repart de zéro à chaque lancement |
| S2 | Un mix de durée inconnue n'est jamais écouté, ou suit la durée lue par le lecteur |
| S3 | L'enchaînement seul demande un tirage qui écarte les mix écoutés |
| S4 | Les mix du compte sont écartés du tirage |
| S5 | L'accueil s'ouvre sur une liste filtrée, et non sur le menu du jour |
| S6 | Le lecteur intégré transmet aussi son temps, si le navigateur y garde la connexion |
| S7 | Chaque envoi de temps joué sur un mix écouté repousse l'échéance |
| S8 | La lecture s'arrête, ou reprend par le mix écouté il y a le plus longtemps |

## Goals / Non-Goals

**Goals :**

- Écouter longtemps sans interruption, et sans retomber sur un mix déjà entendu.
- Voir d'un coup d'œil ce que l'on a écouté depuis 24 heures.

**Non-Goals :**

- Marquer un mix à la main, ou retirer son statut.
- Ajouter une page d'historique.
- Reprendre un mix là où on l'a quitté.
- Compter les épisodes écoutés d'une émission.
- Retenir les écoutes d'un visiteur sans compte.
- Revoir le nombre d'écoutes public, qui compte toujours les lancements.

## Decisions

### 1. L'historique existant porte le statut

`play_history` gagne deux colonnes : le temps joué, et la date où le mix est devenu écouté. Cette date est
vide avant le seuil. Les lignes s'effacent déjà avec le compte ou le mix.

Une table à part servirait à marquer un mix jamais lancé. Sans marquage à la main, ce cas n'existe pas.

### 2. Le lecteur mesure, le serveur décide

Entre deux positions reçues, le lecteur retient le plus petit de deux écarts : celui des positions et
celui de l'horloge. Un saut en avant ne compte donc pas, ni un retour en arrière.

Il transmet le temps joué chaque minute, à la pause et au changement de mix. Le serveur refuse plus de
deux minutes par envoi, et additionne. Il pose la date quand le total dépasse la moitié de la durée.
Fermer l'onglet perd une minute au plus.

### 3. Le statut expire à la lecture

Un mix est écouté si sa date a moins de 24 heures. La carte, le tirage et le filtre appliquent cette même
règle, écrite une seule fois côté serveur. Aucune tâche planifiée ne tourne.

Au premier envoi après l'échéance, le serveur vide la date et repart de zéro avant d'additionner. Sans
cela, l'ancien temps reposerait le statut aussitôt. Un temps resté sous le seuil n'expire pas.

### 4. Le tirage

Le serveur retire les mix écoutés avant de tirer. S'il ne reste rien, il tire dans tout le catalogue.
L'égalité entre contributeurs vaut parmi les mix restants. Sans compte, rien ne change.

Seul l'aléatoire écarte ces mix. Une liste ou une playlist lancée exprès se joue en entier.

### 5. Le filtre agit en base

`GET /mixes` accepte un paramètre de plus, appliqué avant la pagination. Le total et les pages restent
justes. Le filtre ouvre la liste, comme un tri, et se retient dans l'adresse. Sans compte, il n'est pas montré.

### 6. À l'écran

La carte d'un mix écouté porte une coche et le mot « Écouté », près de la durée. La couleur seule ne
suffirait pas à tous. Le statut paraît, ou disparaît, au prochain chargement de la liste.

## Risks / Trade-offs

- [Un lecteur oublié rend écoutés des mix que personne n'a entendus] → accepté. Le statut s'efface en 24 heures.
- [Un onglet en arrière-plan reçoit moins de positions] → l'écart retenu couvre tout l'intervalle. Essai réel prévu.
- [Un mix quitté avant la moitié peut ressortir] → le lecteur écarte déjà ce qui a joué depuis le dernier lancement.
- [La connexion expire pendant l'écoute] → les envois échouent sans bruit, et le mix reste non écouté.

## Migration Plan

La migration ajoute deux colonnes : un temps à zéro et une date vide. L'ancien code les ignore. Pour revenir
en arrière, il suffit de remettre l'ancienne version, et les colonnes peuvent rester.

## Open Questions

Aucune. Nelly et Tristan ont validé les 24 heures le 2 janvier 2027. Le code suit les suppositions S1 à S8.
L'élément graphique est une coche suivie du mot « Écouté ».
