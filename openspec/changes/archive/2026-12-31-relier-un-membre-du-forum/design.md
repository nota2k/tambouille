## Context

Une playlist importe ce que `ImportsService` sait lister. L'importeur du forum ne lisait qu'un sujet
à la fois.

## Goals / Non-Goals

**Goals:**

- Faire arriver les nouveaux mix annoncés par un membre du forum.

**Non-Goals:**

- Importer d'un coup ses anciens sujets à la liaison : la règle commune des sources s'applique.
- Importer un album Bandcamp ou une vidéo.

## Decisions

- **Étendre l'importeur du forum.** La relecture horaire, le registre et les reprises des playlists
  marchent alors sans changement.
- **Garder le pseudo dans la référence d'un épisode.** Le forum a déjà rangé dans la liste d'un
  membre les sujets d'un autre. L'import relit chaque sujet, et refuse celui d'un autre auteur.

## Risks / Trade-offs

- Un sujet mal attribué est retenté cinq fois, puis abandonné → le titulaire voit l'erreur entre-temps.
- Un mix Mixcloud garde sa date de parution chez Mixcloud → un ancien mix annoncé aujourd'hui se range
  à sa date d'origine.
