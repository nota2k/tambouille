# Spec Delta

## Purpose

Montre aux administrateurs la taille de Tambouille et son évolution.

## ADDED Requirements

### Requirement: Vue d'ensemble

L'accueil du backoffice MUST montrer le nombre de comptes, de mix, de playlists, de commentaires et de favoris, avec les
ajouts des 30 derniers jours, ainsi que le total des écoutes et le nombre de mix sans pochette. Il MUST dire que les écoutes ignorent les mix lus depuis une
autre plateforme.

#### Scenario: Mix lu depuis Mixcloud
- **WHEN** un visiteur écoute un mix hébergé par Mixcloud
- **THEN** le total des écoutes ne change pas

#### Scenario: Compte ordinaire
- **WHEN** un compte sans le droit demande les statistiques
- **THEN** l'API répond 403

#### Scenario: Compléter les pochettes
- **WHEN** un administrateur choisit « Mixs sans pochette »
- **THEN** la liste des mix s'ouvre, réduite à ceux-là

### Requirement: Évolution

L'accueil MUST montrer les mix et les comptes ajoutés par mois sur douze mois, mois en cours compris, à l'heure de Paris.

#### Scenario: Mois sans ajout
- **WHEN** aucun mix n'a été ajouté en août
- **THEN** août paraît, avec zéro

#### Scenario: Fin de mois
- **WHEN** un mix est ajouté le 31 janvier à 23 h 30 UTC
- **THEN** il compte en février

### Requirement: Classements

L'accueil MUST montrer au plus dix mix, les plus écoutés, et au plus dix comptes, ceux qui ont le plus de mix. Un mix sans
écoute MUST NOT y paraître.

#### Scenario: Ouvrir un mix
- **WHEN** un administrateur choisit un mix du classement
- **THEN** sa fiche s'ouvre dans le backoffice
