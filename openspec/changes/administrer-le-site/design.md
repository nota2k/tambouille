## Context

Le site n'a aucun rôle. Chaque service compare le titulaire au compte connecté, et le jeton de session
ne porte que l'identifiant du compte. Les choix ci-dessous viennent d'une séance de questions avec
Tristan, le 1er janvier 2027.

## Goals / Non-Goals

**Goals:**

- Supprimer un spam en quelques clics, sans toucher à la base.
- Voir qu'un importeur casse chez plusieurs comptes.

**Non-Goals:**

- Un back-office : deux administrateurs ne justifient pas un second site à entretenir.
- Un second rôle « modérateur », ou un écran pour donner le rôle.
- Masquer un contenu ou suspendre un compte.
- Un bouton « Signaler », ou une alerte par courriel.
- Composer les fournées depuis le site : elles restent des fichiers.
- Tenir une playlist à plusieurs : c'est un autre sujet.

## Decisions

- **Le rôle est une colonne `isAdmin`, lue en base à chaque geste.** Écrit dans le jeton, il
  survivrait à son retrait jusqu'à l'expiration de la session. Un réglage dans `.env` demanderait un
  redémarrage. Un rôle Keycloak obligerait à se connecter avec la carte de membre.
- **Le rôle se donne par un script du serveur.** Sans route pour le donner, un compte volé ne peut pas
  nommer un complice.
- **La suppression est définitive.** Masquer demanderait à chaque liste, flux et recherche d'ignorer
  les contenus masqués. Un oubli les remettrait en ligne.
- **Une seule règle partagée répond à « ce compte peut-il supprimer ceci ? ».** Elle accepte le
  titulaire, ou un administrateur si le titulaire ne l'est pas. Les routes de suppression existantes
  l'appellent. Les routes de modification gardent leur contrôle actuel.
- **Un administrateur reçoit avec sa session la liste des administrateurs.** L'interface sait ainsi
  cacher le bouton chez l'autre. Aucune réponse publique ne dit qui administre.
- **La trace d'un mix supprimé appartient à son titulaire.** Le code l'enregistre aujourd'hui au nom
  du compte qui supprime. Sans correction, la synchronisation du forum recréerait le mix.
- **Supprimer un compte suit un seul chemin.** Le titulaire et l'administrateur passent par la même
  méthode. Elle relève les fichiers du compte avant de supprimer la ligne, puis les efface du stockage.
- **La page des pannes lit les erreurs déjà enregistrées.** Elle ne relance aucune lecture, et donne
  la date de la dernière. Les pannes y sont groupées par site.

## Risks / Trade-offs

- Une erreur de clic ne se rattrape pas → chaque suppression demande confirmation, et celle d'un
  compte demande de retaper son nom.
- Un spammeur peut se réinscrire → accepté ; une nouvelle adresse contournerait aussi une suspension.
- Supprimer un commentaire ou un mix emporte les réponses ou commentaires des autres, y compris ceux
  d'un administrateur → c'est déjà le cas quand le titulaire le fait.
- La veille ne relit une source que lorsqu'on visite le profil → une panne peut y être ancienne, d'où
  la date affichée.
- Le journal du serveur est purgé un jour → accepté pour deux administrateurs.
- Un fichier peut rester dans le stockage si son effacement échoue → la suppression réussit quand même,
  comme aujourd'hui pour un mix.

## Migration Plan

1. Créer l'adresse de contact et vérifier qu'elle arrive chez les deux administrateurs.
2. Publier la version. La migration ajoute une colonne, sans effet sur l'ancien code.
3. Donner le rôle à `tristan` et au compte de Nelly avec la commande.

Retour arrière : republier la version précédente. La colonne peut rester.

## Open Questions

_Aucune._
