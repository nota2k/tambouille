## MODIFIED Requirements

### Requirement: Composer une playlist

Le titulaire MUST pouvoir ajouter à sa playlist tout mix du site, quel qu'en soit l'auteur, et
l'en retirer. Un mix MUST pouvoir être dans plusieurs playlists, et une fois au plus dans chacune.
L'adresse du mix MUST NOT en dépendre. La page de la playlist MUST lui proposer d'y ajouter un mix du
site, trouvé par une recherche, ou d'en déposer un nouveau, cette playlist déjà choisie.

#### Scenario: Mix d'un autre compte
- **WHEN** `nelly` ajoute à sa playlist un mix de `pierrot`
- **THEN** il y paraît, crédité à `pierrot`

#### Scenario: Au dépôt
- **WHEN** un compte dépose un mix en choisissant une de ses playlists
- **THEN** le mix paraît dans cette playlist

#### Scenario: Ajout répété
- **WHEN** le titulaire ajoute un mix qui y est déjà
- **THEN** la playlist est inchangée et aucune erreur n'est rendue

#### Scenario: Depuis la page de la playlist
- **WHEN** le titulaire cherche un mix sur la page de sa playlist et l'ajoute
- **THEN** il y paraît sans que le titulaire ait quitté la page

#### Scenario: Dépôt depuis la playlist
- **WHEN** le titulaire choisit de déposer un nouveau mix depuis la page de sa playlist
- **THEN** le formulaire de dépôt s'ouvre avec cette playlist déjà choisie
