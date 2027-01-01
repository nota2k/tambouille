---
adr: ADR-0003
slug: livraison-par-version-seule
title: Livraison par version seule
summary: >-
  La production sert une version étiquetée, préparée par release-please, et rien ne s'y ajoute.
  Une fournée se publie en base, sans déploiement.
status: proposed
revision: 1
date:
authors: []
supersedes: [local/ADR-0002]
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

# Livraison par version seule

## Status

Proposed

## Context

L'[ADR-0002 (livraison par version)](ADR-0002-livraison-par-version.md) ajoutait à chaque version
les fournées de `main`. C'étaient des fichiers, et une fournée devait paraître sans attendre la
version suivante.

Les fournées vivent maintenant en base. Un administrateur les publie depuis ses réglages. Leur
déploiement à part n'a plus d'objet.

## Decision

**La production est une version, et rien d'autre ne s'y ajoute.**

- **Une version** : release-please tient une proposition de fusion qui liste ce qui attend. La
  fusionner crée l'étiquette et déploie.
- **Une fournée** : elle se publie en base, sans commit ni déploiement.
- **Un correctif urgent** : la version suivante, ou une branche tirée de la version en ligne et
  déployée à la main.

Le site publie `version.txt`, qui nomme le commit en ligne.

L'[ADR-0001 (validation avec zod)](ADR-0001-validation-zod.md) dit que `vitest` relit chaque fichier
de fournée. Cette relecture disparaît avec les fichiers. Une fournée entre maintenant par l'API, où
zod la valide. Le reste de l'ADR-0001 tient.

**Ce qui ne change pas :**

- `feat`, `fix`, `perf`, `revert` et tout changement cassant font une version ;
- Dependabot écrit `fix` pour une dépendance livrée ;
- avant la 1.0.0, un changement cassant donne une version mineure ;
- passer à la 1.0.0 demande un commit dont le pied porte `Release-As: 1.0.0` ;
- les notes restent un `changelog`, car personne n'installe Tambouille.

## Consequences

### Positive

- Une fournée se publie et se corrige aussitôt, même depuis un téléphone.
- Une poussée sur `main` ne déploie que si elle crée une version.
- Le déploiement perd son cas particulier.

### Negative

- La base est la seule copie des fournées : sans sauvegarde, elles se perdent avec elle.
- L'historique git des fournées s'arrête.
- Revenir à la v0.6.0 ou avant remet les fournées en fichiers : celles créées depuis ne s'affichent
  plus.

### Neutral

- Le premier essai réel d'une version reste la production.
- L'archive joint encore les fichiers de fournée d'une ancienne version, qui les exige.

## Alternatives Considered

### Garder les fournées en fichiers

Leur historique reste dans git. Mais chaque correction demande un commit et un déploiement.

### Écrire les fichiers depuis un éditeur

L'accueil et les flux ne changent pas. Mais le serveur devrait garder un jeton d'écriture sur le
dépôt.

## References

- [ADR-0002 (livraison par version)](ADR-0002-livraison-par-version.md) : la décision à remplacer.
- [Conception du changement](../../../openspec/changes/editer-les-fournees/design.md).
