## Context

Seize endroits cherchaient un compte par son nom : cinq sans la casse, onze avec. Trois endroits
écrivaient l'adresse d'un mix, de deux façons.

## Goals / Non-Goals

**Goals:** une règle pour trouver un compte, une règle pour écrire une adresse.

**Non-Goals:** rendre les noms uniques à la casse près en base, ou changer la connexion.

## Decisions

- **Deux modules de fonctions, sans service injecté.** Ils n'ont ni état ni réglage à remplacer.
- **Le nom exact d'abord, puis la casse ignorée.** La première lecture profite de l'index. Elle
  départage aussi d'anciens comptes que seule la casse distingue.
- **Les jokers sont échappés.** Prisma compare sans casse avec `ILIKE`, où `_` vaut n'importe quelle
  lettre. Un test sur une vraie base le prouve.
- **Le compte d'abord, puis son contenu.** Un mix se lit ensuite par l'index `(userId, slug)`.

## Risks / Trade-offs

- Une page de mix coûte une lecture de plus → deux lectures par index, au lieu d'une sans index sur
  le nom.
- Un nom à la mauvaise casse parcourt la table des comptes → c'était déjà le cas de toute page de mix.
- Un client de podcast voit le lien de ses épisodes changer → leur identifiant reste le même.
