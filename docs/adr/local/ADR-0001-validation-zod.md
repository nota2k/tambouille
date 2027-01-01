---
adr: ADR-0001
slug: validation-zod
title: Validation avec zod
summary: >-
  Le backend valide avec zod tout ce qui entre : les requêtes de l'API et les
  réponses des sites tiers. Une fournée est une requête comme une autre.
status: accepted
revision: 2
date: 2026-12-31
authors: [Tristan Rivoallan]
supersedes: [ontrack-engineering/ADR-0005]
traits:
  validation:
    boundary: zod
    data_files: vitest
---

# Validation avec zod

## Status

Accepted

## Context

L'[ADR-0005](../ontrack-engineering/ADR-0005-validation.md) retenait `class-validator`, déjà en
place pour les requêtes. Elle laissait une question ouverte : les réponses des sites tiers étaient
lues sans schéma.

En leur donnant un schéma `class-validator`, deux défauts sont apparus :

- le type s'écrit à côté des règles, et peut les contredire. Un champ annoncé comme texte pouvait
  valoir `null`, et l'import plantait ;
- `ValidateNested` accepte une liste à la place d'un objet, sauf règle de plus.

## Decision

Le backend valide avec `zod` tout ce qui entre à l'exécution. Le type se déduit du schéma.

- **Une requête de l'API** : une classe tirée d'un schéma par `zodDto`, que `ZodValidationPipe`
  applique. Une requête dont la classe n'a pas de schéma est refusée.
- **Une réponse d'un site tiers** : un schéma placé à côté du code qui la lit, appliqué par
  `validateResponse`.

**Une fournée** n'est plus un fichier relu par `vitest`. Elle arrive par l'API, et zod en valide la
forme. Ce qu'exige sa publication est vérifié ensuite, car un brouillon peut rester incomplet.

`data_files` ne change pas : `vitest` lit encore le fichier de l'encart « Écoutez ailleurs ».

## Consequences

### Positive

- Une seule source pour la règle et pour le type.
- Une réponse tierce qui change de forme est arrêtée, et le journal nomme le champ.
- Un schéma s'exporte en JSON Schema, sans autre outil.

### Negative

- Les classes à décorateurs, forme la plus courante dans la documentation de Nest, ne marchent plus.
- `zodDto` et `ZodValidationPipe` sont à maintenir ici.

### Neutral

- Mixcloud et Bandcamp sont encore lus sans schéma.

## Alternatives Considered

### Garder class-validator partout

Aucune dépendance de plus, mais les deux défauts décrits plus haut restent.

### zod pour les sites tiers seulement

Moins de code à migrer, mais deux outils pour le même travail.

### nestjs-zod

Le même principe dans un paquet. Écarté : ce que le backend en utiliserait tient en deux petits
fichiers.

## References

- [ADR-0005](../ontrack-engineering/ADR-0005-validation.md) : la décision remplacée.
- [ADR-0003 (livraison par version seule)](ADR-0003-livraison-par-version-seule.md) : les fournées
  en base.
- [Issue 70](https://github.com/nota2k/tambouille/issues/70) : valider les réponses des sites tiers.
