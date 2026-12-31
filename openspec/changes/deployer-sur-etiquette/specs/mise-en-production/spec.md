## ADDED Requirements

### Requirement: La production sert une version nommée

La production MUST servir le code d'une version étiquetée. Une fusion sur `main` MUST NOT déployer
de code tant qu'elle n'appartient pas à une version. Seul un correctif urgent, déployé à la main,
MAY faire exception.

#### Scenario: Fusion ordinaire

- **WHEN** une proposition de fusion ordinaire est fusionnée sur `main`
- **THEN** les vérifications s'exécutent
- **AND** la production ne change pas

#### Scenario: Fusion de la proposition de version

- **WHEN** la proposition de version est fusionnée et que les vérifications passent
- **THEN** l'étiquette est créée et cette version est déployée

#### Scenario: Vérification en échec

- **WHEN** une vérification échoue après la fusion de la proposition de version
- **THEN** aucune étiquette n'est créée et la production ne change pas

#### Scenario: Étiquette différente du commit testé

- **WHEN** l'étiquette créée ne désigne pas le commit que l'exécution a testé
- **THEN** le déploiement s'arrête en erreur sans toucher au serveur

### Requirement: Ce qui attend est visible

Dès qu'un changement visible attend sur `main`, le dépôt MUST tenir ouverte une proposition de
version. Elle MUST donner le numéro à venir et la liste des changements.

#### Scenario: Première fonctionnalité depuis la dernière version

- **WHEN** un commit `feat` arrive sur `main`
- **THEN** une proposition de version est ouverte ou mise à jour, et le cite

#### Scenario: Mise à jour d'une dépendance de l'application

- **WHEN** une mise à jour Dependabot d'une dépendance livrée est fusionnée
- **THEN** la proposition de version la cite

### Requirement: Une fournée paraît sans attendre une version

Une modification du dossier des fournées poussée sur `main` MUST être déployée aussitôt, sur le code
de la version en production. Elle MUST NOT embarquer un autre changement de `main`, et MUST NOT
créer de version.

#### Scenario: Fournée poussée alors que du code attend

- **WHEN** une fournée est poussée sur `main` et que du code non publié s'y trouve
- **THEN** la fournée paraît en production
- **AND** le code non publié n'y paraît pas

#### Scenario: Fournée incompatible avec la version en production

- **WHEN** une fournée est refusée par les tests de la version en production
- **THEN** rien n'est déployé, et l'échec nomme le fichier

### Requirement: Le retour arrière désigne une version

Un déclenchement manuel MUST permettre de déployer une étiquette, une branche ou un commit. Sans
référence, il MUST redéployer la dernière version. Les fournées de `main` MUST y être posées.

#### Scenario: Retour à la version précédente

- **WHEN** quelqu'un redéploie l'étiquette précédente
- **THEN** la production sert le code de cette version, avec les fournées actuelles

#### Scenario: Correctif urgent alors que `main` n'est pas prête

- **WHEN** quelqu'un déploie une branche tirée de la version en production
- **THEN** seul ce correctif s'ajoute à ce qui était en ligne
