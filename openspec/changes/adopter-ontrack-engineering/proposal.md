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
- **24 ADR acceptées, 5 rejetées, 2 en attente.** Neuf l'étaient au départ, avec l'accord de
  nota2k. Tristan a statué sur les autres le 2026-12-31. `AGENTS.md` résume les règles en vigueur.

  | Sort | ADR |
  | --- | --- |
  | Acceptées au départ | 0001, 0004, 0006, 0012, 0013, 0015, 0016, 0018, 0025 |
  | Acceptées à la revue | 0002, 0003, 0005, 0007, 0009, 0010, 0011, 0014, 0017, 0020, 0024, 0026, 0028, 0029, 0030 |
  | Rejetées | 0008, 0019, 0021, 0027, 0031 |
  | En attente, à voir avec nota2k | 0022 (relecture), 0023 (licence) |

- **Ce qui change au quotidien** : les branches portent un préfixe, les fusions se font en squash, et
  mise fournit les outils du hook.
- Les actions GitHub sont fixées par SHA et zizmor relit les workflows (ADR-0011).
- Un `package.json` à la racine, pour les seuls outils `ontrack`, `ontrack-engineering` et
  `openspec`. Il n'entre pas dans l'archive de déploiement.
- Un workflow `conventions`, sur les propositions de fusion seulement. Il informe et ne
  conditionne pas le déploiement.

- CodeQL analyse le code, et Vale relit les textes. L'architecture est décrite en arc42.

**Ce qui ne change pas** : le code applicatif, et la publication d'une fournée par commit direct sur
`main`.

Hors périmètre, à décider avec nota2k : la protection de `main`, la relecture et la licence.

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
