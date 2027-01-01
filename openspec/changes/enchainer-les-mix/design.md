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
| S2 | Une autre source prend le relais : le début de la liste, ou les suggestions |
| S3 | Un mix isolé s'arrête à sa fin |
| S4 | La suite s'arrête sur l'erreur, affichée comme aujourd'hui |
| S5 | Un réglage s'ajoute à la barre, et se retient dans le navigateur |
| S6 | Le hasard joue aussi chez l'hôte, qui n'a pourtant choisi qu'un mix ou une playlist |
| S7 | L'appel qui compte l'écoute doit distinguer un départ enchaîné |

## Goals / Non-Goals

**Goals :**

- Ne jamais laisser le silence s'installer sans que l'auditeur l'ait demandé.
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
dernier mix connu commence. Un échec de cette lecture vaut une fin de liste. Charger toute la playlist dès
le départ coûterait huit requêtes pour « Le Secret », 191 mix, à 25 par page.

### 3. Le hasard prend le relais

Quand le dernier mix de la liste commence, le lecteur demande un mix au hasard. Il l'a donc d'avance, et
peut l'annoncer. Un mix déjà joué depuis le dernier lancement est retiré au sort, trois fois au plus. Si le
serveur ne répond pas, le lecteur redemande à la fin du mix, puis se met en pause après 15 secondes.

Les suggestions d'un mix seraient plus proches de lui. Mais elles excluent ce que l'auditeur connecté a
déjà entendu, et finiraient par se vider.

### 4. Un départ enchaîné n'a pas besoin d'un clic

Le magasin marque le départ comme enchaîné. Le lecteur l'accepte alors sans clic récent, pour Mixcloud
et SoundCloud. Le garde-fou reste pour tous les autres cas. Les navigateurs acceptent souvent ce départ,
parce que l'auditeur a déjà cliqué sur la page. Ce n'est pas garanti, surtout dans Safari. Si le son ne
part pas en 30 secondes, la barre repasse en pause, et un clic relance.

### 5. Un mix illisible est passé

Une erreur de lecture passe au suivant, même si l'auditeur vient de choisir ce mix. La barre nomme le mix
sauté pendant dix secondes. Après cinq échecs de suite, le lecteur s'arrête et montre l'erreur : c'est
alors sans doute le réseau qui manque.

### 6. À l'écran

« À suivre » et le titre du mix suivant s'affichent sous le titre en cours. Le bouton « Suivant » est à droite de
« Lecture ». Les deux disparaissent quand rien ne suit. Sur téléphone, seul le bouton reste.

## Risks / Trade-offs

- [Un navigateur refuse le départ sans clic] → la barre le montre. Essai réel prévu sur Safari, Firefox et Chrome.
- [Un onglet en arrière-plan ralentit le chargement] → le mix suivant peut tarder quelques secondes.
- [Personne n'écoute, et le lecteur compte des écoutes sans fin] → accepté. Si « Plus écoutés » en souffre, ne plus compter les départs enchaînés.
- [Le bilan du menu, le 1er février] → noter la date de mise en ligne, et ne comparer que de part et d'autre.

## Migration Plan

Aucune donnée ne change. Pour revenir en arrière, il suffit de remettre l'ancienne version.

## Open Questions

- S1 à S7 conviennent-elles à Tristan et à Nelly ?
