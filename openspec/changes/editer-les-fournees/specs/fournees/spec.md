# Spec Delta

## Purpose

Compose une sélection éditoriale de mix, et la met en avant sur l'accueil à des dates choisies.

## ADDED Requirements

### Requirement: Composer une fournée

Un administrateur MUST pouvoir enregistrer un brouillon incomplet, et le voir dans le vrai bandeau avant
de le publier. Un brouillon MUST NOT être visible du public.

#### Scenario: Brouillon incomplet
- **WHEN** un administrateur enregistre un brouillon de deux mix, sans dates
- **THEN** il le retrouve tel quel, et ni l'accueil ni le flux RSS ne le montrent

#### Scenario: Aperçu
- **WHEN** il change la couleur ou l'ordre des mix
- **THEN** l'aperçu change sans enregistrement

### Requirement: Publier une fournée

La publication MUST refuser une fournée incomplète, en nommant les champs en cause. Une fournée publiée
MUST être visible sur l'accueil pendant ses dates, sans déploiement, aux jours de Paris, le dernier compris.
Si plusieurs couvrent le même jour, une seule MUST être affichée.

#### Scenario: Mauvais nombre de mix
- **WHEN** un administrateur publie une fournée `large` de trois mix
- **THEN** la publication est refusée, et l'écran dit qu'il en faut quatre

#### Scenario: Programmation
- **WHEN** une fournée publiée commence le lendemain
- **THEN** elle apparaît à minuit, heure de Paris

#### Scenario: Dates communes
- **WHEN** deux fournées publiées couvrent le même jour
- **THEN** l'accueil montre celle qui a commencé le plus récemment, et l'éditeur a averti

### Requirement: Retirer une fournée

Un administrateur MUST pouvoir mettre en veille une fournée publiée. Seul un brouillon MUST pouvoir être
supprimé.

#### Scenario: Mise en veille
- **WHEN** la fournée affichée est mise en veille
- **THEN** la visite suivante de l'accueil ne la montre plus, et son flux RSS répond toujours

### Requirement: Flux durable

L'adresse du flux d'une fournée MUST rester la même après sa première publication.

#### Scenario: Changement de numéro
- **WHEN** un administrateur change le numéro d'une fournée déjà publiée
- **THEN** l'enregistrement est refusé

#### Scenario: Fournée reprise
- **WHEN** un abonné relit le flux de la fournée 20 après la mise en ligne
- **THEN** il reçoit les mêmes mix, dans le même ordre, à la même adresse

### Requirement: Mix supprimé

Une fournée en ligne MUST rester affichée quand un de ses mix est supprimé, tant qu'il lui en reste trois.

#### Scenario: Moins de trois mix
- **WHEN** il ne reste que deux mix à la fournée du jour
- **THEN** l'accueil s'affiche sans bandeau

### Requirement: Accueil stable

L'arrivée du bandeau MUST NOT déplacer un contenu déjà affiché. Une panne de la fournée MUST NOT empêcher
l'accueil de s'afficher.

#### Scenario: Réponse lente
- **WHEN** la fournée ne répond pas en une seconde et demie
- **THEN** l'accueil s'affiche sans bandeau, et celui-ci n'apparaît pas ensuite
