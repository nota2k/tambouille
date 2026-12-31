# Tasks

Ne rien commencer avant que les suppositions S1 à S8 de `proposal.md` soient tranchées.

## 1. Prérequis

- [ ] 1.1 Vérifier que la correction du contrôle de doublon des podcasts est sur `main` (PR distincte) : un test y importe deux épisodes d'un même flux et le second est accepté

## 2. Schéma

- [ ] 2.1 Ajouter `Channel`, `ChannelFollow`, `ChannelSource`, `ChannelSourceItem`, et `channelId`, `publishedAt`, `importedAutomatically` sur `Mix` ; vérifier que `prisma migrate diff` ne signale aucune dérive
- [ ] 2.2 Remplir `publishedAt` depuis `createdAt` dans la migration ; vérifier sur une base peuplée qu'aucune ligne ne diffère
- [ ] 2.3 Vérifier que le code de `main` dépose et liste des mix sur le schéma migré, comme pendant un déploiement

## 3. Date de parution

- [ ] 3.1 Porter `publishedAt` dans `MixImport` et le remplir dans chaque importeur dont la source la donne ; vérifier par un test par importeur concerné, sur ses fixtures
- [ ] 3.2 L'enregistrer au dépôt manuel comme par `createFromImport`, une date absente, illisible ou future valant la date de dépôt ; vérifier par des tests sur les quatre cas

## 4. API des chaînes

- [ ] 4.1 Créer le module `channels` avec ses DTO `zodDto` : création, lecture, liste par compte, modification, suppression, slug figé ; vérifier par un test par scénario de « Créer », « Seul le titulaire » et « Supprimer »
- [ ] 4.2 Gérer la pochette : envoi, remplacement, effacement de R2, repli sur le dernier mix ; vérifier par des tests, y compris à la suppression du compte
- [ ] 4.3 Accepter `channelId` au dépôt et à l'édition d'un mix, en refusant la chaîne d'autrui ; vérifier par les scénarios de « Ranger un mix »
- [ ] 4.4 Rendre la chaîne dans la réponse d'un mix et paginer les mix d'une chaîne par `publishedAt` ; vérifier par un test d'ordre 2015 / 2026
- [ ] 4.5 Suivre et ne plus suivre, lister les chaînes suivies, et étendre `listFollowingFeed` ; vérifier par les scénarios de « Suivre une chaîne » et le cas d'un compte qui ne suit que des chaînes

- [ ] 4.6 Ajouter `channels` au modèle LikeC4 et au README, et le terme « chaîne » au glossaire ; vérifier que `npm run conventions` et `npm run lint:docs` passent

## 5. Flux et partage

- [ ] 5.1 Ajouter le résolveur de flux et sa route, daté sur `publishedAt` ; vérifier que le 51e épisode est en tête et que les tests des quatre flux existants passent sans modification
- [ ] 5.2 Ajouter la chaîne au plan de site, aux aperçus et à `frontend/public/.htaccess` ; vérifier par des tests sur les deux constructeurs
- [ ] 5.3 Documenter le flux et l'aperçu dans les tableaux du README ; vérifier que chaque URL citée répond en local

## 6. Sources reliées

- [ ] 6.1 Relier et délier une source, avec le plafond et le remplissage du registre ; vérifier par les scénarios de « Relier », « Plafond » et « Délier », et qu'aucun mix n'est créé à la liaison
- [ ] 6.2 Importer les nouveaux épisodes avec réservation, reprise des lignes abandonnées et rattachement d'un mix existant ; vérifier par les scénarios de « Importer » et « Un épisode ne s'importe qu'une fois »
- [ ] 6.3 Borner la relecture et la déclencher depuis `GET /mixes`, la page et le flux d'une chaîne ; vérifier que deux appels simultanés ne lisent la source qu'une fois et que la réponse n'attend pas
- [ ] 6.4 Isoler les échecs par source et par épisode, et ne rendre `lastError` qu'au titulaire ; vérifier par les scénarios de « Source en panne »
- [ ] 6.5 Passer le compte appelant à `findBySource` et ignorer les imports automatiques des autres ; vérifier par les scénarios de « Ne pas bloquer l'auteur », depuis le formulaire et depuis la synchronisation du forum
- [ ] 6.6 Décrire le mécanisme et ses bornes dans `backend/README.md` ; vérifier que les valeurs citées sont celles des constantes

## 7. Interface

- [ ] 7.1 Page de chaîne : épisodes paginés, bouton Suivre, lien du flux, mention « Relaie … », `useSeo` ; vérifier au navigateur avec et sans pochette, avec et sans source
- [ ] 7.2 Création, édition et suppression, avec la liaison d'une source et sa dernière erreur ; vérifier au navigateur qu'un autre compte n'y accède pas
- [ ] 7.3 Choix de la chaîne dans les formulaires de dépôt et d'édition ; vérifier qu'il est absent pour un compte sans chaîne
- [ ] 7.4 Chaînes sur le profil, chaîne sur la page d'un mix, chaînes suivies dans les abonnements ; vérifier au navigateur
- [ ] 7.5 Décrire les chaînes et le relais dans la page « À propos » et le README ; vérifier que le texte dit à qui écrire pour ne plus être relayé

## 8. Contrôle d'ensemble

- [ ] 8.1 Parcours complet en local : relier un flux servi localement, y ajouter un épisode, constater son arrivée dans la chaîne, dans « Chez tes abonnements » d'un second compte et dans le flux RSS
- [ ] 8.2 Tests, builds, prettier et e2e verts sur les deux paquets, avec 90 % de lignes testées au moins sur chacun

## 9. Après déploiement

- [ ] 9.1 **[demande un déploiement]** Relier une vraie source et constater l'arrivée de son prochain épisode
- [ ] 9.2 **[demande un déploiement]** S'abonner au flux d'une chaîne dans un client de podcast et y lire un épisode
- [ ] 9.3 **[demande un déploiement]** Coller le lien d'une chaîne dans une messagerie et constater son aperçu
