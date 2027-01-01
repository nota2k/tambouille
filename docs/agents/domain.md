# Vocabulaire et décisions

Ce que les skills lisent avant d'explorer le code. Le dépôt n'a qu'un contexte.

| Ce que cherche un skill | Où c'est ici |
| --- | --- |
| `GLOSSARY.md` (ou l'ancien `CONTEXT.md`) | `docs/glossary.md` |
| décisions propres au projet | `docs/adr/local/` |
| conventions reprises du catalogue | `docs/adr/ontrack-engineering/`, résumées dans `AGENTS.md` |
| architecture | `docs/architecture/` |
| comportement attendu | `openspec/specs/` |

Lire les ADR qui touchent la zone de travail. Ne créer ni `CONTEXT.md` ni `GLOSSARY.md` à la racine.

## Le glossaire

Employer ses termes dans un titre d'issue, une proposition, un nom de test. Éviter les formes de la
colonne `avoid french`.

Un terme manque : proposer une ligne dans `docs/glossary.md`, au format du tableau, puis lancer la
commande donnée en tête de ce fichier. C'est ce que fait `/domain-modeling` ici.

## Les ADR

- Une ADR acceptée est figée. On la remplace, on ne la réécrit pas.
- Pour en écrire une, lancer `npx -p @trivoallan/ontrack ontrack decide` et suivre ce qu'il affiche,
  au lieu du format proposé par un skill.
- Une proposition contredit une ADR : le dire, avec le numéro, le sujet et la raison de la rouvrir.
