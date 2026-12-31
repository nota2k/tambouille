---
summary: >-
  Tambouille importe le catalogue de conventions ontrack-engineering et statue sur chacune.
  Un agent ou un contributeur n'a plus à les deviner.
---

Issue served: none

## Why

Les conventions de Tambouille existent, mais dispersées : le README, `openspec/config.yaml`,
les commentaires de `ci.yml`, l'historique git. Un agent ou un contributeur qui arrive les
devine. Deux protections manquent aussi : rien ne refuse un commit qui contient un secret, et
rien ne propose les mises à jour de dépendances.

[ontrack-engineering](https://github.com/trivoallan/ontrack-engineering) est un catalogue de
conventions maintenu par Tristan (`trivoallan`). Un dépôt l'importe sous forme d'ADR (une
décision par fichier) et statue sur chacune : acceptée, rejetée, ou laissée en attente. Les
décisions prises sont recopiées dans `AGENTS.md`, que lisent les agents.

## What Changes

- Import du catalogue (version 0.15.0, 31 ADR) dans `docs/adr/ontrack-engineering/`.
- **Neuf ADR acceptées, les 22 autres restent « proposed »**, donc sans effet :

  | ADR | Décision | Nature |
  | --- | --- | --- |
  | 0001 | tenir un registre des décisions | nouveau |
  | 0004 | TypeScript | constat |
  | 0006 | Conventional Commits, sans outil qui les impose | constat |
  | 0012 | une fusion sur `main` déploie, sans numéro de version | constat |
  | 0013 | Vue | constat |
  | 0015 | gitleaks refuse un commit qui contient un secret | nouveau |
  | 0016 | OpenSpec, schéma `spec-driven` | constat |
  | 0018 | Dependabot propose les mises à jour, une personne les fusionne | nouveau |
  | 0025 | les outils hors npm sont épinglés par mise | nouveau |

- **Revue du 2026-12-31** : Tristan statue ensuite sur les ADR en attente, une à une. Le tableau
  ci-dessus donne le point de départ, et `AGENTS.md` l'état à jour.
- Les actions GitHub sont fixées par SHA et zizmor relit les workflows (ADR-0011).
- Un `package.json` à la racine, pour les seuls outils `ontrack`, `ontrack-engineering` et
  `openspec`. Il n'entre pas dans l'archive de déploiement.
- Un workflow `conventions`, sur les propositions de fusion seulement. Il informe et ne
  conditionne pas le déploiement.

**Ce qui ne change pas** : publier une fournée par commit direct sur `main`, fusionner comme
aujourd'hui, nommer ses branches librement.

Hors périmètre, à décider avec nota2k : le ruleset sur `main`, la licence, les préfixes de
branche, CodeQL, une cible de couverture, la documentation arc42.

## Capabilities

### New Capabilities
- `conventions-du-depot`: où vivent les conventions, comment elles sont vérifiées, et les
  protections contre les secrets commités et les dépendances périmées.

### Modified Capabilities

_Aucune : dans `ci.yml`, seules les références des actions changent, et le jeton GitHub n'y est plus
gardé après la récupération du code. La spec `continuous-integration` ne change pas._

## Impact

- **Fichiers ajoutés** : `package.json`, `package-lock.json`, `AGENTS.md`,
  `docs/adr/ontrack-engineering/`, `.gitleaks.toml`, `.githooks/pre-commit`,
  `mise.toml`, `mise.lock`, `.github/dependabot.yml`, `.github/workflows/conventions.yml`.
- **Code applicatif, base de données, production** : aucun changement de code. Mais fusionner
  une mise à jour Dependabot déploie, comme toute fusion sur `main`.
- **Pour nota2k** : des propositions Dependabot à trier chaque semaine, et une commande à
  lancer une fois par clone pour activer le contrôle des secrets.
