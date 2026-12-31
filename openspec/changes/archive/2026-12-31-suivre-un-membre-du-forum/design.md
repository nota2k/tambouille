## Context

Le profil ne montre qu'une sortie par source, la plus récente. Suivre tous les messages d'un membre
y afficherait souvent une simple réponse.

## Goals / Non-Goals

**Goals:**

- Montrer le dernier sujet musical d'un membre du forum.
- Lire les flux Atom.

**Non-Goals:**

- Suivre les flux RSS sans fichier audio.
- Importer ces sorties comme des mix.

## Decisions

- **Lire l'API du forum plutôt que son flux.** Le flux mêle sujets et réponses. L'API donne les
  sujets d'un auteur avec leur premier message.
- **Relire le premier sujet par son identifiant.** Le forum a déjà attribué à un membre les sujets
  d'un autre dans une liste filtrée. La synchronisation des comptes prend la même précaution.
- **Laisser YouTube hors des lecteurs reconnus sur le forum.** Une vidéo y illustre souvent un
  message sans annoncer de sortie.
- **Lire l'Atom dans la veille, pas dans l'importeur de podcasts.** Celui-ci cherche un fichier audio
  à importer. La veille n'affiche qu'un lien.

## Risks / Trade-offs

- Une page qui déclare un flux Atom devient suivable, même sans musique → c'est le membre qui choisit
  l'adresse, et il peut la retirer.
