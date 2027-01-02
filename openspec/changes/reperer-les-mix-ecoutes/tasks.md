# Tasks

## 1. Serveur

- [ ] 1.1 Ajouter les deux colonnes à `play_history` et leur migration ; vérifier que les lignes existantes restent non écoutées
- [ ] 1.2 Recevoir le temps joué et poser la date au seuil ; vérifier la moitié, la durée inconnue, un envoi trop grand et deux envois simultanés
- [ ] 1.3 Faire expirer le statut au bout de 24 heures ; vérifier l'avant, l'après, la réécoute et le temps remis à zéro
- [ ] 1.4 Dire dans la réponse si le mix est écouté ; vérifier qu'un autre compte et un visiteur ne l'apprennent pas
- [ ] 1.5 Écarter les mix écoutés du tirage ; vérifier le catalogue tout écouté, le visiteur et l'égalité entre contributeurs
- [ ] 1.6 Filtrer la liste des mix ; vérifier le total, les pages et le mélange avec un tag

## 2. Lecteur

- [ ] 2.1 Mesurer le temps joué ; vérifier la pause, le saut en avant, le retour et un intervalle long, pour chacun des trois moteurs
- [ ] 2.2 Transmettre ce temps ; vérifier qu'un visiteur et un lecteur intégré n'envoient rien

## 3. Écrans

- [ ] 3.1 Afficher l'élément graphique sur les cartes ; vérifier sur ordinateur et téléphone, et avec un lecteur d'écran
- [ ] 3.2 Ajouter le filtre à l'accueil ; vérifier l'adresse, la recherche, la liste vide et l'absence du filtre sans compte

## 4. Documentation

- [ ] 4.1 Décrire le statut « écouté » et le filtre dans le README, et ajouter « écouté » et « lancé » au glossaire ; vérifier que `npm run conventions` et `npm run lint:docs` passent

## 5. Contrôle d'ensemble

- [ ] 5.1 Tests, builds, prettier et e2e verts, avec 90 % de lignes testées au moins

## 6. Après déploiement

- [ ] 6.1 **[demande un déploiement]** Écouter plus de la moitié d'un mix par moteur, onglet en arrière-plan, et vérifier la carte
- [ ] 6.2 **[demande un déploiement]** Laisser l'aléatoire enchaîner, et vérifier qu'aucun mix écouté ne revient
- [ ] 6.3 **[demande un déploiement]** Revenir le lendemain, et vérifier que le statut a disparu
