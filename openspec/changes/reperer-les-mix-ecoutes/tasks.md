# Tasks

## 1. Serveur

- [ ] 1.1 Ajouter la table `mix_listens` et sa migration ; vérifier que supprimer un compte ou un mix efface ses lignes
- [ ] 1.2 Recevoir le temps joué et poser la date au seuil ; vérifier les trois seuils, un envoi trop grand et deux envois simultanés
- [ ] 1.3 Poser et retirer la marque à la main ; vérifier que le temps repart de zéro
- [ ] 1.4 Faire expirer la marque au bout de 24 heures ; vérifier juste avant et juste après l'échéance, la réécoute, la marque posée à la main et le temps qui repart de zéro
- [ ] 1.5 Dire dans la réponse si le mix est écouté ; vérifier qu'un autre compte et un visiteur ne l'apprennent pas
- [ ] 1.6 Préférer les mix non écoutés dans le tirage ; vérifier la proportion, les deux groupes vides et l'égalité entre contributeurs
- [ ] 1.7 Filtrer la liste des mix ; vérifier le total, les pages et le mélange avec un tag

## 2. Lecteur

- [ ] 2.1 Mesurer le temps joué ; vérifier la pause, le saut en avant, le retour et un intervalle long, pour chacun des trois moteurs
- [ ] 2.2 Transmettre ce temps ; vérifier qu'un visiteur et un lecteur intégré n'envoient rien

## 3. Écrans

- [ ] 3.1 Afficher la marque sur les cartes ; vérifier sur ordinateur et téléphone, et avec un lecteur d'écran
- [ ] 3.2 Ajouter le bouton à la page d'un mix ; vérifier les deux sens, au clavier
- [ ] 3.3 Ajouter le filtre à l'accueil ; vérifier l'adresse, la recherche, la liste vide et l'absence du filtre sans compte

## 4. Documentation

- [ ] 4.1 Décrire la marque et le filtre dans le README, et ajouter « écouté » et « lancé » au glossaire ; vérifier que `npm run conventions` et `npm run lint:docs` passent

## 5. Contrôle d'ensemble

- [ ] 5.1 Tests, builds, prettier et e2e verts, avec 90 % de lignes testées au moins

## 6. Après déploiement

- [ ] 6.1 **[demande un déploiement]** Écouter dix minutes par moteur, onglet en arrière-plan, et vérifier la marque
- [ ] 6.2 **[demande un déploiement]** Faire dix tirages « Au hasard » et compter les mix non écoutés
- [ ] 6.3 **[demande un déploiement]** Revenir le lendemain, et vérifier que la marque a disparu
