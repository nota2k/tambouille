# Design

## Context

Motivation et suppositions : voir `proposal.md`. Ce que le code impose :

- **Le lecteur ne connaît qu'un mix.** Le magasin retient le mix courant, pas la liste d'où il vient.
- **Trois moteurs jouent le son** : l'élément audio du navigateur, le lecteur de Mixcloud et celui de SoundCloud.
- **Mixcloud et SoundCloud ne démarrent qu'après un clic récent.** Ce garde-fou bloquerait un départ enchaîné.
- **Une playlist est paginée.** La page ne connaît pas toujours la suite.
- **Une écoute compte dès que le mix entre dans le lecteur.**

### Si une supposition est refusée

| # | Ce qui change |
|---|---|
| S1 | La fournée lance ses mix sans suite |
| S2 | Il faut choisir quoi jouer après : un mix au hasard, ou retour au début |
| S3 | Un mix isolé demande une source de suite, comme les suggestions |
| S4 | La suite s'arrête sur l'erreur, affichée comme aujourd'hui |
| S5 | Un réglage s'ajoute à la barre, et se retient dans le navigateur |
| S6 | La playlist intégrée garde son comportement actuel |
| S7 | L'appel qui compte l'écoute doit distinguer un départ enchaîné |

## Goals / Non-Goals

**Goals :**

- Écouter une suite entière sans revenir sur l'onglet.
- Changer de page sans perdre la suite.

**Non-Goals :**

- Une file que l'auditeur compose ou réordonne. Une playlist joue déjà ce rôle.
- Un fondu entre deux mix.
- Retrouver la suite après un rechargement de la page.
- Corriger le comptage des écoutes, qui compte déjà un lecteur intégré ouvert sans lecture.

## Decisions

### 1. La suite vit dans le magasin du lecteur

Lancer un mix donne aussi la liste d'où il vient. Le magasin la copie : le menu de minuit ou un tri ne
changent pas une écoute en cours. Lancer un autre mix remplace la suite. Relancer le mix courant, ou
sauter à un de ses passages, la garde.

Chercher la suite dans la page affichée serait plus court, mais changer de page la perdrait.

### 2. Une playlist charge sa suite quand elle en a besoin

La suite d'une playlist retient aussi sa page et un moyen de lire la suivante. Elle la demande quand le
dernier mix connu commence. Un échec de cette lecture vaut une fin de suite. Charger toute la playlist dès
le départ coûterait huit requêtes pour « Le Secret », 191 mix, à 25 par page.

### 3. Un départ enchaîné n'a pas besoin d'un clic

Le magasin marque le départ comme enchaîné. Le lecteur l'accepte alors sans clic récent, pour Mixcloud
et SoundCloud. Le garde-fou reste pour tous les autres cas. Les navigateurs acceptent souvent ce départ,
parce que l'auditeur a déjà cliqué sur la page. Ce n'est pas garanti, surtout dans Safari. Si le son ne
part pas en 15 secondes, la barre repasse en pause, et un clic relance.

### 4. Un mix illisible est passé

Une erreur de lecture passe au suivant. La barre dit quel mix a été sauté. Un mix illisible lancé par un clic
garde son erreur à l'écran : l'auditeur l'a choisi. La suite ne boucle jamais, donc une série d'échecs
s'arrête à son dernier mix.

### 5. À l'écran

« À suivre » et le titre du mix suivant s'affichent sous le titre en cours. Le bouton « Suivant » est à droite de
« Lecture ». Les deux disparaissent sans suite. Sur téléphone, seul le bouton reste.

## Risks / Trade-offs

- [Un navigateur refuse le départ sans clic] → la barre le montre. Essai réel prévu sur Safari, Firefox et Chrome.
- [Un onglet en arrière-plan ralentit le chargement] → le mix suivant peut tarder quelques secondes.
- [Personne n'écoute, et la suite compte des écoutes] → le menu s'arrête à six mix. Une longue playlist peut en compter beaucoup plus.
- [Le bilan du menu, le 1er février] → noter la date de mise en ligne, et ne comparer que de part et d'autre.

## Migration Plan

Aucune donnée ne change. Pour revenir en arrière, il suffit de remettre l'ancienne version.

## Open Questions

- S1 à S7 conviennent-elles à Tristan et à Nelly ?
