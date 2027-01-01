## MODIFIED Requirements

### Requirement: Seul le titulaire modifie une playlist

Le système MUST refuser à tout autre compte que le titulaire de modifier une playlist, son
contenu, son ordre ou sa source. Il MUST aussi refuser à tout autre compte de la supprimer, sauf à un
administrateur quand le titulaire n'en est pas un.

#### Scenario: Autre compte
- **WHEN** `nelly` tente de modifier, réordonner ou supprimer une playlist de `pierrot`
- **THEN** le système refuse et la playlist est inchangée

#### Scenario: Administrateur
- **WHEN** un administrateur supprime une playlist de `pierrot`
- **THEN** la playlist disparaît, et ses mix restent en ligne
