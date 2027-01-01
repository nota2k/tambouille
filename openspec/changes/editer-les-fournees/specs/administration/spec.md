# Spec Delta

## Purpose

Réserve les écrans et les routes d'administration aux comptes qui en ont le droit.

## ADDED Requirements

### Requirement: Accès réservé

Toute route d'administration MUST refuser un appel sans session, ou venant d'un compte sans le droit
d'administrer. Ce droit MUST être vérifié à chaque appel.

#### Scenario: Visiteur sans session
- **WHEN** un visiteur appelle une route d'administration sans session
- **THEN** l'API répond 401

#### Scenario: Compte ordinaire
- **WHEN** un compte sans le droit appelle une route d'administration
- **THEN** l'API répond 403, et le site lui montre la page introuvable

#### Scenario: Droit retiré
- **WHEN** le droit d'un compte est retiré pendant sa session
- **THEN** son appel suivant est refusé

### Requirement: Gestion dans l'espace personnel

La gestion des fournées MUST se trouver dans les réglages du compte, et MUST NOT y apparaître pour un
compte sans le droit d'administrer.

#### Scenario: Réglages d'un administrateur
- **WHEN** un administrateur ouvre ses réglages
- **THEN** il y trouve ses fournées, et peut ouvrir l'éditeur

#### Scenario: Réglages d'un compte ordinaire
- **WHEN** un compte sans le droit ouvre ses réglages
- **THEN** aucune section ni requête ne concerne les fournées

### Requirement: Attribution du droit

Le droit d'administrer MUST se donner et se retirer par une commande sur le serveur. Les routes
MUST NOT permettre de le modifier.

#### Scenario: Modification de son propre profil
- **WHEN** un compte envoie `isAdmin` en modifiant son profil
- **THEN** son droit est inchangé
