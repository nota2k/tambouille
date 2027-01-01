## Context

Les fichiers vivent sur R2, leurs clés dans cinq colonnes de la base. Le fichier est rangé avant que
la route ne valide la demande. La suppression d'un compte passe par la cascade de la base, sans
appeler le code des mix.

## Goals / Non-Goals

**Goals:** une seule règle d'effacement, et un nouveau formulaire qui en hérite sans y penser.

**Non-Goals:** réessayer un effacement raté, ou faire passer l'audio par la mémoire du serveur.

## Decisions

- **Un service injecté possède les fichiers déposés.** Il parle à un stockage qui a deux versions :
  R2, et la mémoire pour les tests. L'architecture reste en couches (ADR-0003, architecture).
- **La base change d'abord, le fichier part ensuite.** Dans l'ordre inverse, une panne laisserait un
  mix en ligne sans son audio.
- **Un intercepteur posé sur toute l'application efface les envois refusés.** Un contrôle dans chaque
  route s'oublie, et ne voit pas un formulaire invalide, refusé avant elle.
- **Il vérifie d'abord que la base ne désigne pas le fichier.** Une demande peut échouer après avoir
  enregistré. Si la base ne répond pas, le fichier reste.
- **Le script n'efface qu'en production.** Une copie locale peut partager le stockage sans avoir la
  base : tous les vrais fichiers y passeraient pour des oublis.

## Risks / Trade-offs

- Une nouvelle colonne de fichier oubliée dans le service ferait effacer ses fichiers par le script →
  une seule méthode énumère ces colonnes, et le script liste avant d'effacer.
- Un essai local sur le stockage de production figure dans la liste → le README le dit.
- Un effacement raté laisse un fichier → il va au journal, et le script le retrouvera.
- Un fichier effacé peut rester un temps dans le cache de Cloudflare et des navigateurs → accepté,
  comme aujourd'hui pour un mix supprimé.
