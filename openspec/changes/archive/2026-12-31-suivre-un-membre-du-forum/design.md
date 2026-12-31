## Context

Le profil ne montre qu'une sortie par source, la plus récente. Suivre tous les messages d'un membre
y afficherait souvent une simple réponse.

## Goals / Non-Goals

**Goals:**

- Montrer le dernier sujet musical d'un membre du forum.

**Non-Goals:**

- Suivre un flux sans fichier audio, RSS ou Atom, y compris celui d'une chaîne YouTube.
- Importer ces sorties comme des mix.

## Decisions

- **Lire l'API du forum plutôt que son flux.** Le flux mêle sujets et réponses. L'API donne les
  sujets d'un auteur avec leur premier message.
- **Relire le premier sujet par son identifiant.** Le forum a déjà attribué à un membre les sujets
  d'un autre dans une liste filtrée. La synchronisation des comptes prend la même précaution.
- **Laisser YouTube hors des lecteurs reconnus sur le forum.** Une vidéo y illustre souvent un
  message sans annoncer de sortie.

## Risks / Trade-offs

- Seuls les 50 sujets les plus récents du membre sont lus → un membre sans musique récente est refusé,
  et le message en donne la raison.
