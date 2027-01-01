# Spec Delta

## Purpose

Laisse écouter une suite de mix sans revenir au site entre deux.

## ADDED Requirements

### Requirement: Suite retenue

Lancer un mix depuis le menu du jour, une playlist ou une fournée MUST retenir les mix qui le suivent,
dans l'ordre affiché. Changer de page MUST NOT perdre cette suite. Lancer un autre mix MUST la remplacer.

#### Scenario: Troisième mix du menu
- **WHEN** un visiteur lance le troisième des six mix du menu
- **THEN** la suite contient les trois derniers, dans l'ordre du menu

#### Scenario: Changement de page
- **WHEN** il ouvre ensuite un profil pendant la lecture
- **THEN** la suite est inchangée

#### Scenario: Passage d'un mix en cours
- **WHEN** il saute à un morceau du mix en cours
- **THEN** la suite est inchangée

#### Scenario: Mix hors d'une suite
- **WHEN** il lance un mix depuis un profil, la recherche ou « Au hasard »
- **THEN** la suite est vide

### Requirement: Enchaînement

À la fin d'un mix, le lecteur MUST lancer le suivant de la suite sans intervention, quel que soit le site
qui héberge l'un ou l'autre. Sans suivant, il MUST s'arrêter.

#### Scenario: Deux sites différents
- **WHEN** un mix de Mixcloud se termine et que le suivant est hébergé par Tambouille
- **THEN** le second démarre

#### Scenario: Dernier mix
- **WHEN** le dernier mix du menu se termine
- **THEN** le son s'arrête

#### Scenario: Playlist de plusieurs pages
- **WHEN** le dernier mix de la première page d'une playlist se termine
- **THEN** le premier de la page suivante démarre

#### Scenario: Pause
- **WHEN** l'auditeur met en pause avant la fin
- **THEN** rien ne s'enchaîne, et la suite reste prête

#### Scenario: Départ refusé par le navigateur
- **WHEN** le navigateur empêche le mix suivant de démarrer
- **THEN** le lecteur se montre en pause, et un clic lance ce mix

### Requirement: Mix illisible

Dans un enchaînement, un mix illisible MUST être passé, et le lecteur MUST dire lequel. Un mix illisible
lancé par un clic MUST garder son message d'erreur.

#### Scenario: Mix retiré de sa source
- **WHEN** le mix suivant n'existe plus chez SoundCloud
- **THEN** le lecteur passe à celui d'après et nomme le mix sauté

#### Scenario: Suite entièrement illisible
- **WHEN** aucun des mix restants ne peut être lu
- **THEN** le lecteur s'arrête après le dernier

### Requirement: Mix suivant annoncé

Quand la suite n'est pas vide, le lecteur MUST offrir un bouton « Suivant ». Sur grand écran, il MUST
aussi annoncer le titre du mix suivant.

#### Scenario: Passer au suivant
- **WHEN** l'auditeur choisit « Suivant » au milieu d'un mix
- **THEN** le mix suivant démarre aussitôt

#### Scenario: Sans suite
- **WHEN** la suite est vide
- **THEN** ni le bouton ni l'annonce n'apparaissent

### Requirement: Playlist intégrée

Une playlist intégrée sur un autre site MUST s'enchaîner de la même façon. Elle MUST NOT démarrer avant
un clic de l'auditeur.

#### Scenario: Ouverture de la page hôte
- **WHEN** un visiteur ouvre une page qui intègre une playlist
- **THEN** aucun son ne part

#### Scenario: Après un premier clic
- **WHEN** il lance un mix et le laisse se terminer
- **THEN** le mix suivant de la playlist démarre
