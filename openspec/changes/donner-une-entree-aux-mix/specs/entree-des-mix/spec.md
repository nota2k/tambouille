## Purpose

Décrit ce qu'est un mix acceptable, et ce que devient un mix hors bornes selon son chemin d'entrée.

## ADDED Requirements

### Requirement: Tenir les mêmes bornes partout

Tout mix créé MUST tenir dans les mêmes bornes, d'où qu'il vienne. Le formulaire MUST refuser ce qui
dépasse. Un import MUST raccourcir les textes, et MUST laisser vide une durée ou une page inacceptable.

#### Scenario: Titre trop long au formulaire

- **WHEN** `nelly` envoie un titre de 200 caractères
- **THEN** la demande est refusée

#### Scenario: Titre trop long dans un flux

- **WHEN** une source publie un épisode au titre de 200 caractères
- **THEN** le mix est créé avec les 120 premiers

### Requirement: Refuser un audio illisible

Un mix dont l'adresse audio n'est pas lisible par le site MUST être refusé sur tous les chemins. Un
import refusé MUST NOT laisser de pochette sur le stockage.

#### Scenario: Adresse IP dans un flux

- **WHEN** une source donne un audio hébergé sur une adresse IP nue
- **THEN** l'épisode n'est pas créé, et la page de la playlist en donne la raison à son titulaire

### Requirement: Passer en https l'audio des flux

L'import d'un flux MUST enregistrer en `https` un audio publié en `http`. Un épisode déjà lu MUST NOT
passer pour nouveau.

#### Scenario: Flux ancien

- **WHEN** un flux donne `http://radio.test/a.mp3`
- **THEN** le mix est créé avec `https://radio.test/a.mp3`
