---
summary: >-
  Deux administrateurs peuvent supprimer un contenu ou un compte depuis les pages du site, et voir
  toutes les sources en panne.
---

## Why

L'inscription est ouverte, mais seul son titulaire peut supprimer un mix ou une playlist. Un
commentaire ne part que par son auteur ou par le titulaire du mix. Face à un spam, il ne reste que la
base de données. Aucun cas n'est connu à ce jour : il s'agit de s'y préparer.

Une source en panne n'est signalée qu'au compte qui l'utilise. Quand un importeur casse pour tout le
monde, personne ne le voit.

## What Changes

- Un rôle « administrateur », donné et retiré par une commande sur le serveur. Il est prévu pour
  Tristan et Nelly.
- Un administrateur supprime pour de bon un mix, une playlist, un commentaire ou un compte avec tout
  son contenu, depuis les pages existantes.
- Il ne modifie jamais le contenu d'un autre compte, et ne peut rien contre un autre administrateur.
- Le journal du serveur garde une trace de chaque suppression. La personne n'est pas prévenue.
- Une page en lecture seule liste les sources en panne de tout le site.
- Supprimer un compte efface aussi du stockage l'audio et les images qu'il avait déposés. Aujourd'hui,
  seules les pochettes de ses playlists le sont.
- Les liens de contact mènent à `contact@tambouille.pantagruweb.club`, au lieu de `noreply@`.

## Capabilities

### New Capabilities

- `administration`: le rôle, les suppressions, leur trace, la page des pannes et l'adresse de contact.

### Modified Capabilities

- `playlists`: un administrateur peut supprimer la playlist d'un autre compte.
- `sources-de-playlist`: les administrateurs voient aussi la dernière erreur d'une source.

## Impact

- **Base** : une colonne sur les comptes, ajoutée avec une valeur par défaut. L'ancien code l'ignore.
- **Backend** : suppressions des mix, playlists, commentaires et comptes, lecture des pannes, et une
  commande serveur.
- **Frontend** : pages d'un mix, d'une playlist et d'un profil, commentaires, menu, et une page neuve.
- **Hors du dépôt** : créer l'adresse de contact avant la mise en ligne, puis nommer les deux
  administrateurs après.
