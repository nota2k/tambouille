## Purpose

Décrit comment un nom lu dans une adresse désigne un compte, et l'adresse que le site donne à chaque
page. Une page n'a qu'une adresse, et une adresse recopiée à la main mène au bon endroit.

## ADDED Requirements

### Requirement: Trouver un compte par son nom

Toute route qui reçoit un nom de compte MUST ignorer la casse. Quand deux comptes ne diffèrent que
par la casse, le nom exact MUST l'emporter. Aucun caractère du nom ne MUST servir de joker.

#### Scenario: Casse différente

- **WHEN** un visiteur ouvre `/users/NELLY` et que le compte s'appelle `nelly`
- **THEN** il voit le profil de `nelly`

#### Scenario: Nom avec un tiret bas

- **WHEN** un visiteur cherche `jean_b` et que seul `jeanXb` existe
- **THEN** la réponse est 404

#### Scenario: Liste d'un compte inconnu

- **WHEN** un client demande les mix d'un nom qui ne désigne personne
- **THEN** la liste est vide

### Requirement: Donner une seule adresse par mix

Les flux, les aperçus et le plan du site MUST donner `/mixes/<compte>/<slug>`. Ils MUST donner
`/mixes/<id>` quand le compte n'a pas encore de nom. L'identifiant d'un épisode dans un flux MUST NOT
changer avec son adresse.

#### Scenario: Même adresse partout

- **WHEN** un robot lit le plan du site, puis l'aperçu d'un mix de `nelly`
- **THEN** les deux donnent la même adresse

#### Scenario: Ancienne adresse

- **WHEN** un visiteur ouvre un lien `/mixes/<id>` déjà partagé
- **THEN** il voit la page du mix
