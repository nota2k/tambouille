# Tasks

## 1. Avant de commencer

- [x] 1.1 Archiver `ajouter-les-chaines` sans publier ses specs, et reprendre ici ses vérifications en production (section 8)
- [x] 1.2 Retirer « Flux d'une playlist » du changement `add-flux-syndication`, repris dans `playlists` ; vérifier que `openspec validate --all` passe

## 2. Schéma, première version

- [x] 2.1 Ajouter `slug`, `coverUrl` et `order` à `Playlist`, `byOwner` à `PlaylistItem`, et les tables d'abonnement et de source ; vérifier que `prisma migrate diff` ne signale aucune dérive
- [x] 2.2 Copier les chaînes dans la migration, identifiants compris ; vérifier sur une base peuplée que mix, abonnés, sources et registres sont en nombre égal
- [x] 2.3 Écrire le remplissage des slugs et la commande de comparaison ; vérifier qu'une chaîne et une playlist de même titre reçoivent deux adresses
- [x] 2.4 Vérifier que le code de `main` lit et écrit sur le schéma migré, comme pendant un déploiement

## 3. API

- [x] 3.1 Étendre `playlists` : création avec pochette, lecture par adresse, mix paginés, suppression ; vérifier par un test par scénario des exigences concernées
- [x] 3.2 Ajouter le tri et le déplacement ; vérifier par les scénarios de « Ordre d'une playlist », et par deux déplacements simultanés
- [x] 3.3 Remplacer `channelId` par `playlistId` au dépôt, et `channel` par la playlist nommée dans la réponse d'un mix ; vérifier par les scénarios de « Playlist nommée »
- [x] 3.4 Ajouter l'abonnement et réécrire « Chez tes abonnements » ; vérifier par ses scénarios, plus la pagination sur 60 mix
- [x] 3.5 Porter la source et sa relecture sur les playlists ; vérifier que les tests existants passent, noms mis à part
- [x] 3.6 Retirer le module `channels`, sauf le flux et l'aperçu ; vérifier qu'aucune autre route ne répond

## 4. Flux et partage

- [x] 4.1 Réunir les deux flux, et servir l'ancienne adresse ; vérifier que le document d'une chaîne copiée ne diffère que par ses liens
- [x] 4.2 Mettre à jour plan de site, aperçus et `frontend/public/.htaccess` ; vérifier les redirections avec un navigateur et avec un robot d'aperçu

## 5. Interface

- [x] 5.1 Une page de playlist : pochette ou mosaïque, bouton Suivre, flux, partage, mention de la source ; vérifier au navigateur, sur ordinateur et téléphone
- [x] 5.2 Un formulaire : titre, description, pochette, ordre, source ; vérifier l'avertissement au passage à l'ordre par date
- [x] 5.3 Déplacer un mix à la souris et au clavier ; vérifier sur une playlist de plus de 20 mix
- [x] 5.4 Une seule liste sur le profil et dans la collection, et le choix de playlist au dépôt ; vérifier au navigateur
- [x] 5.5 Montrer dans « Chez tes abonnements » la playlist qui amène un mix ; vérifier au navigateur
- [x] 5.6 Adapter le lecteur intégré aux playlists de plus de 50 mix ; vérifier qu'il charge la suite

## 6. Script et documentation

- [x] 6.1 Adapter `import-archives` aux playlists ; vérifier qu'une reprise après un premier passage ne crée aucun doublon
- [x] 6.2 Réécrire « À propos », les README, le glossaire et le modèle LikeC4 ; vérifier que `npm run conventions` et `npm run lint:docs` passent

## 7. Contrôle d'ensemble

- [x] 7.1 Sur une copie peuplée d'avant la fusion, vérifier que chaque ancienne adresse mène au bon contenu
- [x] 7.2 Tests, builds, prettier et e2e verts, avec 90 % de lignes testées au moins sur chaque paquet

## 8. Après déploiement de la première version

- [x] 8.1 **[demande un déploiement]** Remplir les slugs, puis lancer la comparaison et constater qu'elle ne signale aucun écart
- [x] 8.2 **[demande un déploiement]** Relire dans un client de podcast le flux d'une ancienne chaîne, sans nouvel abonnement
- [x] 8.3 **[demande un déploiement]** Relier une vraie source et constater l'arrivée de son prochain épisode
- [x] 8.4 **[demande un déploiement]** Coller un ancien lien `/chaines/` dans une messagerie et constater son aperçu

## 9. Version suivante

- [x] 9.1 **[demande la section 8]** Rendre `slug` obligatoire, supprimer `Mix.channelId` et les tables des chaînes ; vérifier que `prisma migrate diff` ne signale aucune dérive
