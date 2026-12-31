---
summary: >-
  Un seul workflow teste, crée la version et déploie. La production est toujours une version, plus
  les fournées de `main`.
---

## Context

`ci.yml` déploie chaque poussée sur `main`. Nelly y pousse ses fournées en direct, et ces fichiers
sont embarqués à la construction du site.

## Goals / Non-Goals

**Goals:** nommer ce qui tourne en production, fusionner sans déployer, garder la fournée immédiate.

**Non-Goals:** essayer en vrai avant tout le monde. Sans second site, le premier essai réel reste la
production. Un travail long garde donc besoin d'un flag.

## Decisions

### La production est une version, plus les fournées de `main`

Chaque déploiement récupère l'étiquette, puis y pose le dossier des fournées de `main`. La même règle
sert à la version, à la fournée et au retour arrière, qui ne perd donc aucune fournée.

Les tests du frontend relisent l'ensemble avant l'envoi. Une fournée qui demande du code pas encore
publié échoue, et la production ne bouge pas.

### La version et le déploiement vivent dans le même workflow

Une étiquette créée avec le jeton de GitHub Actions ne déclenche aucun autre workflow. Le job
`release` passe donc après les trois vérifications, et `deploy` lit son résultat.

Si l'étiquette ne désigne pas le commit testé, `deploy` s'arrête. On le relance à la main sur
l'étiquette, que les vérifications testent alors.

### Une fournée ne crée pas de version

Le dossier des fournées est exclu du calcul (`exclude-paths`), quel que soit le message du commit.

### Les dépendances livrées comptent comme des correctifs

release-please ne propose rien pour un `chore`. Dependabot écrit donc `fix` pour une dépendance de
l'application, et garde `chore` pour un outil de développement.

## Risks / Trade-offs

- **`main` prend de l'avance en silence.** La production a déjà servi neuf jours de code périmé. →
  La proposition de version reste ouverte et liste ce qui attend.
- **Une version regroupe plusieurs migrations.** → Une reprise de données entre deux migrations
  demande deux versions, au lieu de deux fusions.
- **La CI peut ne pas tourner seule sur la proposition de version**, ouverte par un robot. → Le
  code est testé sur `main` avant, puis de nouveau avant l'étiquette.

## Migration Plan

1. Nelly autorise GitHub Actions à créer des propositions de fusion.
2. Fusionner ce changement, qui ne déploie déjà plus.
3. Fusionner la version 0.1.0, puis publier une fournée.

## Open Questions

- **Nelly est-elle d'accord ?** Son geste quotidien change.
- **Qui fusionne la version ?** Proposé : l'un ou l'autre, sans attendre.
- **Faut-il un mot aux lecteurs à chaque version (`highlights`) ?** Proposé : non,
  bien que le catalogue le recommande, car personne n'installe Tambouille.
