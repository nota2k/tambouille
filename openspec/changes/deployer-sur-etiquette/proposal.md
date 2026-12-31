---
summary: >-
  La production ne suit plus chaque fusion : elle sert une version nommée, préparée par
  release-please. Une fournée poussée sur `main` paraît toujours aussitôt.
---

Issue served: none

## Why

Aujourd'hui, fusionner met en production. On ne peut pas fusionner sans montrer, et un retour
arrière désigne un commit que personne ne retient. Tristan souhaite déployer des versions nommées.
Il a écarté un second site de préproduction, trop lourd.

## What Changes

- **`main` devient la prochaine version.** Une fusion y est testée, sans aller en production.
- **release-please tient une proposition de version**, avec son numéro et son changelog. La
  fusionner crée l'étiquette et déploie.
- **Une fournée part toujours seule.** Poussée sur `main`, elle est posée sur la version en
  production, sans embarquer le code en attente.
- **Un correctif urgent** part avec la version suivante, ou seul depuis une branche tirée de la
  version en production.
- **Une ADR locale remplace l'ADR 0012 (livraison)** :

  | Clé | Aujourd'hui | Proposé |
  | --- | --- | --- |
  | `delivery.target` | `platform` | inchangé |
  | `delivery.environments` | production, `merge` | production, `tag` |
  | `delivery.release_tool` | `none` | `release-please` |
  | `delivery.release_notes` | `none` | `changelog` |
  | `delivery.registry` | `none` | inchangé |
  | `deployment.manifests` | `deploy/` | inchangé |

**Ce qui ne change pas** : le script du serveur, l'ordre des migrations et le rejet de l'ADR 0021
(provenance), car Tambouille ne publie toujours ni paquet ni image.

## Capabilities

### New Capabilities
- `mise-en-production`: ce qui part en production, quand, et comment revenir en arrière.

### Modified Capabilities

_Aucune. `conventions-du-depot` garantit déjà qu'une fournée poussée sur `main` est déployée, et
cela reste vrai._

## Impact

- **CI et outils** : `ci.yml`, `dependabot.yml`, la configuration de release-please et `CHANGELOG.md`.
- **Textes** : une ADR, `AGENTS.md`, les README, l'arc42 et `openspec/config.yaml`.
- **Application et base** : aucun changement.
- **Pour Nelly** : un réglage GitHub à activer, et un geste nouveau. Son code n'est en ligne qu'une
  fois la version fusionnée.
