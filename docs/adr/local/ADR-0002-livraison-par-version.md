---
adr: ADR-0002
slug: livraison-par-version
title: Livraison par version
summary: >-
  La production sert une version étiquetée, préparée par release-please, et les fournées de
  `main`. Fusionner un changement ne le met plus en ligne.
status: accepted
revision: 1
date: 2026-12-31
authors: [Tristan Rivoallan]
supersedes: [ontrack-engineering/ADR-0012]
check: npx --no-install ontrack-engineering-check ADR-0012
traits:
  delivery:
    target: platform
    environments: [{ name: production, trigger: tag }]
    release_tool: release-please
    release_notes: changelog
    registry: none
  deployment:
    manifests: deploy/
---

# Livraison par version

## Status

Accepted

## Context

L'[ADR-0012 (livraison)](../ontrack-engineering/ADR-0012-delivery.md) mettait en production chaque
fusion sur `main`. Deux gênes en découlaient :

- on ne pouvait pas fusionner un changement sans le montrer ;
- un retour arrière désignait un commit que personne ne retient.

Un second site de préproduction a été écarté, car trop lourd à entretenir.

## Decision

**La production est une version, plus les fournées de `main`.**

- **Une version** : release-please tient une proposition de fusion qui liste ce qui attend. La
  fusionner crée l'étiquette et déploie.
- **Une fournée** : poussée sur `main`, elle est posée sur la version en ligne et part aussitôt.
- **Un correctif urgent** : la version suivante, ou une branche tirée de la version en ligne et
  déployée à la main.

Le site publie `version.txt`, qui nomme le commit en ligne. Le déploiement d'une fournée le relit.

**Ce qui fait une version** : `feat`, `fix`, `perf`, `revert` et tout changement cassant.
Dependabot écrit `fix` pour une dépendance livrée. La première version est 0.1.0.

**Avant la 1.0.0, un changement cassant donne une version mineure** (`bump-minor-pre-major`).
Passer à la 1.0.0 reste un geste voulu : un commit dont le pied porte `Release-As: 1.0.0`.

Écart à la recommandation : `changelog` et non `highlights`, car personne n'installe Tambouille.

## Consequences

### Positive

- Une fusion se teste sans se montrer.
- Un retour arrière désigne une version, et garde les fournées du jour.
- On sait depuis le site quel commit y tourne.

### Negative

- Le premier essai réel d'une version reste la production.
- `main` prend de l'avance tant que personne ne fusionne la proposition de version.
- Une reprise de données entre deux migrations demande deux versions.

### Neutral

- L'ADR-0021 (provenance) reste rejetée : aucun paquet ni image ne sort du dépôt.

## Alternatives Considered

### Garder le déploiement à chaque fusion

Rien à apprendre, mais les deux gênes restent.

### Des versions sans changer le déploiement

Un changelog de plus, qui ne dirait pas ce qui tourne en production.

### Faire attendre les fournées

Plus simple à construire. Écarté : une fournée a une date, et se publie en un geste.

## References

- [ADR-0012 (livraison)](../ontrack-engineering/ADR-0012-delivery.md) : la décision remplacée.
- [release-please](https://github.com/googleapis/release-please).
