## Context

Trois chemins créent un mix : le formulaire, l'import d'une source et le script d'archives. L'import
transformait ses tags et ses morceaux en texte, pour imiter le formulaire, puis les relisait.

## Goals / Non-Goals

**Goals:** une définition des bornes, et aucun chemin qui les contourne.

**Non-Goals:** changer les bornes, ou la façon dont un mix se modifie.

## Decisions

- **Deux portes, une écriture.** `fromForm` et `fromImport` rendent la même forme, et `add` est la
  seule méthode qui crée un mix. Elle vérifie la source à chaque fois.
- **zod reste le contrôle des requêtes HTTP** (ADR locale 0001). Le schéma et l'import lisent les
  mêmes bornes.
- **Hors bornes, l'import perd le détail et garde le mix.** Un texte est coupé, une durée absurde ou
  une page illisible disparaît. Seule l'adresse audio fait refuser le mix.
- **Le passage en https se fait à la lecture du flux.** Le repère d'un épisode garde l'adresse
  d'origine, sans quoi chaque épisode passerait pour nouveau.

## Risks / Trade-offs

- Un serveur sans https ne sera pas lu, y compris par les clients de podcast → accepté par Tristan.
- La migration ne garde pas l'ancienne adresse → avant la mise en ligne, compter les mix touchés.
