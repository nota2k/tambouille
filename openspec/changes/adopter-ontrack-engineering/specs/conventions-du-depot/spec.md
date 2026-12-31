## ADDED Requirements

### Requirement: Les conventions vivent dans le dépôt

Chaque convention adoptée MUST être consignée dans un ADR sous `docs/adr/`, avec son statut et
sa raison. `AGENTS.md` MUST reprendre les conventions acceptées et MUST rester synchronisé avec
les ADR. Une convention en attente MUST NOT imposer quoi que ce soit.

#### Scenario: Conventions et résumé synchronisés

- **WHEN** `ontrack plan` s'exécute sur un dépôt à jour
- **THEN** il se termine avec le code `0`

#### Scenario: Décision modifiée sans mettre à jour le résumé

- **WHEN** un ADR accepté change et que `AGENTS.md` ne suit pas
- **THEN** `ontrack plan` se termine avec le code `2`

#### Scenario: Convention en attente

- **WHEN** un ADR est « proposed » et que le dépôt ne le suit pas
- **THEN** `ontrack check` ne le signale pas comme un échec

### Requirement: Le contrôle des conventions n'entrave pas la publication

Le contrôle des conventions MUST s'exécuter sur chaque proposition de fusion visant `main`. Il
MUST NOT conditionner le déploiement, et MUST NOT s'exécuter sur un commit poussé sur `main`.

#### Scenario: Proposition qui s'écarte d'une convention

- **WHEN** une proposition de fusion contredit une convention acceptée
- **THEN** le contrôle `conventions` échoue et nomme l'ADR concerné

#### Scenario: Fournée publiée par commit direct

- **WHEN** une fournée est poussée directement sur `main`
- **THEN** elle est déployée sans que le contrôle des conventions intervienne

### Requirement: Un secret est refusé avant la fusion

Le dépôt MUST fournir un hook qui refuse un commit contenant un secret. Le contrôle des
conventions MUST relire les commits de chaque proposition de fusion. Le hook et le contrôle MUST
utiliser la même version de l'outil, vérifiée par sa somme de contrôle. Ils MUST NOT
afficher la valeur du secret trouvé.

#### Scenario: Secret dans un commit local

- **WHEN** le hook est activé et qu'un commit contient un secret
- **THEN** le commit est refusé, et la valeur est masquée dans le message

#### Scenario: Hook contourné

- **WHEN** une proposition de fusion contient un commit porteur d'un secret
- **THEN** le contrôle `conventions` échoue

#### Scenario: Jeton factice d'un test

- **WHEN** un fichier de test contient un jeton factice de la forme exceptée
- **THEN** le contrôle passe

### Requirement: Les dépendances sont proposées à la mise à jour

Le dépôt MUST recevoir chaque semaine des propositions de mise à jour pour les paquets npm du
backend, du frontend et de la racine, ainsi que pour les actions GitHub. Une version MUST avoir
au moins trois jours avant d'être proposée. Une mise à jour MUST NOT être fusionnée sans une
personne, puisqu'une fusion déploie.

#### Scenario: Correctif disponible

- **WHEN** un correctif d'une dépendance a plus de trois jours
- **THEN** une proposition de fusion est ouverte, et elle attend une personne

#### Scenario: Nouvelle version du catalogue de conventions

- **WHEN** ontrack-engineering publie une version
- **THEN** aucune proposition automatique n'est ouverte, car elle demande de statuer
