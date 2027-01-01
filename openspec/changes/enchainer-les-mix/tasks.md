# Tasks

## 1. Magasin du lecteur

- [ ] 1.1 Retenir la suite au lancement d'un mix, et passer au suivant ; vérifier par un test par scénario de « Suite retenue »
- [ ] 1.2 Charger la page suivante d'une playlist au début du dernier mix connu ; vérifier la fin de liste et l'échec de la lecture

## 2. Lecture

- [ ] 2.1 Lancer le suivant à la fin d'un mix ; vérifier les neuf passages possibles entre les trois moteurs
- [ ] 2.2 Accepter un départ enchaîné sans clic récent ; vérifier qu'un départ ordinaire garde son garde-fou
- [ ] 2.3 Repasser en pause si le son ne part pas ; vérifier qu'un clic relance
- [ ] 2.4 Passer un mix illisible et le dire ; vérifier une série d'échecs jusqu'à la fin de la suite

## 3. Écrans

- [ ] 3.1 Donner leur suite au menu, aux playlists et aux fournées ; vérifier que la recherche et les profils n'en donnent pas
- [ ] 3.2 Enchaîner dans la playlist intégrée ; vérifier que rien ne démarre avant le premier clic
- [ ] 3.3 Ajouter « À suivre » et « Suivant » à la barre ; vérifier au clavier, sur ordinateur et téléphone

## 4. Documentation

- [ ] 4.1 Décrire l'enchaînement dans le README, et ajouter « suite » au glossaire ; vérifier que `npm run conventions` et `npm run lint:docs` passent

## 5. Contrôle d'ensemble

- [ ] 5.1 Tests, builds, prettier et e2e verts, avec 90 % de lignes testées au moins sur le frontend

## 6. Après déploiement

- [ ] 6.1 **[demande un déploiement]** Écouter deux mix de suite par moteur, onglet en arrière-plan, dans Safari, Firefox et Chrome
- [ ] 6.2 **[demande un déploiement]** Noter la date de mise en ligne pour le bilan du menu du jour
