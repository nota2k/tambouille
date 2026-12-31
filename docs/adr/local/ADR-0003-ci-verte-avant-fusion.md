---
adr: ADR-0003
slug: ci-verte-avant-fusion
title: CI verte avant fusion
summary: >-
  Une proposition de fusion en échec ne peut plus entrer dans `main`. Nelly, administratrice,
  garde le droit d'y pousser directement, pour ses fournées.
status: accepted
revision: 1
date: 2026-12-31
authors: [Tristan Rivoallan]
supersedes: [ontrack-engineering/ADR-0011]
check: npx --no-install ontrack-engineering-check ADR-0011 && bash .github/rulesets/check.sh
instructions:
  - "Pin an action to the commit its tag points to, read from the action's repository (`git ls-remote https://github.com/<owner>/<repo> refs/tags/<tag>`, the `^{}` line for an annotated tag), never from memory; when you cannot read it, write no SHA and say which pins are missing."
  - "Before renaming or removing a CI job, read `.github/rulesets/main.json`: a required check that no job reports blocks every merge."
traits:
  forge:
    vendor: github
    gate: blocking
    audit: zizmor
    integration: none
---

# CI verte avant fusion

## Status

Accepted

## Context

L'[ADR-0011 (forge et CI)](../ontrack-engineering/ADR-0011-forge-and-ci.md) laissait la CI
informative, faute de règle GitHub sur `main`. Une proposition en échec pouvait donc être fusionnée.
Elle n'était pas déployée, mais elle bloquait aussi le déploiement de tout ce qui suivait.

Nelly publie ses fournées, et souvent son code, en poussant directement sur `main`. Une règle sans
dérogation refuserait ces poussées.

## Decision

**Une règle GitHub sur `main` exige trois contrôles verts : `backend`, `frontend` et `e2e`.**

- **Dérogation** : le rôle d'administration contourne la règle, y compris en poussant directement.
  Seule Nelly l'a.
- **Pas de mise à jour exigée** : une proposition verte se fusionne même si `main` a avancé.
- **`conventions` n'est pas exigé** : il reste rouge tant que les réglages de fusion de
  l'[issue 67](https://github.com/nota2k/tambouille/issues/67) ne sont pas faits.

La règle s'importe depuis `.github/rulesets/main.json`. GitHub ne relit pas ce fichier ensuite : une
modification se reporte à la main. Le contrôle `conventions` compare les noms exigés à ceux du
fichier.

Le reste de l'ADR-0011 est repris tel quel : ses cinq règles, l'audit des workflows et l'écart sur
le retour arrière.

## Consequences

### Positive

- Une proposition en échec n'entre plus dans `main` par mégarde.
- Une fournée se publie toujours en un geste.

### Negative

- Une poussée directe n'est testée qu'une fois dans `main`.
- Renommer une tâche exigée bloque toutes les fusions, jusqu'à la correction de la règle.
- Une proposition ouverte par GitHub Actions attend qu'une personne autorise sa CI.

### Neutral

- Deux propositions vertes peuvent encore casser `main` une fois réunies. La CI de `main` le voit.

## Alternatives Considered

### Passer les fournées par une proposition de fusion

Tout serait testé avant d'entrer. Écarté : une fournée a une date, et se publie en un geste.

### Rester informatif

Rien à régler, mais une proposition rouge peut toujours être fusionnée.

## References

- [ADR-0011 (forge et CI)](../ontrack-engineering/ADR-0011-forge-and-ci.md) : la décision remplacée.
- [Issue 74](https://github.com/nota2k/tambouille/issues/74) : exiger une CI verte.
- [Règles GitHub](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/managing-rulesets-for-a-repository).
