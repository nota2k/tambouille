## MODIFIED Requirements

### Requirement: Source en panne

L'échec d'une source ou d'un épisode MUST NOT empêcher l'import des autres. Le titulaire et les
administrateurs, et eux seuls, MUST voir la dernière erreur de sa source. Un épisode en échec MUST être
retenté, cinq fois au plus.

#### Scenario: Source injoignable
- **WHEN** une source répond une erreur
- **THEN** la playlist et ses mix restent en ligne, et le titulaire voit que la dernière relecture a échoué

#### Scenario: Un épisode défectueux
- **WHEN** un épisode sur trois ne peut pas être importé
- **THEN** les deux autres paraissent et celui-là est retenté au passage suivant

#### Scenario: Autre compte
- **WHEN** un compte ordinaire ouvre la playlist d'un autre, dont la source est en panne
- **THEN** rien ne lui montre l'erreur
