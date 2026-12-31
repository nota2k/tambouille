# Tasks

## 1. Schéma

- [ ] 1.1 Ajouter `MenuItem` et sa migration ; vérifier que `prisma migrate diff` ne signale aucune dérive

## 2. API

- [ ] 2.1 Écrire le tirage comme une fonction pure, qui reçoit le hasard en paramètre ; vérifier par un test par scénario des deux exigences d'égalité et de la rotation
- [ ] 2.2 Ajouter `GET /mixes/menu`, tirage et enregistrement compris ; vérifier par les scénarios de « Menu du jour », dont deux premières visites simultanées et le passage de minuit à Paris
- [ ] 2.3 Ajouter `GET /mixes/random` ; vérifier qu'aucune ligne n'est écrite
- [ ] 2.4 Ajouter `GET /mixes/arrivals` ; vérifier par ses scénarios, plus un dépôt à cheval sur minuit

## 3. Accueil

- [ ] 3.1 Remplacer la une et « Derniers mix » par le menu du jour ; vérifier au navigateur, sur ordinateur et téléphone, avec et sans pochette
- [ ] 3.2 Ajouter « Nouveautés » en haut de la colonne de droite, et après le menu sur téléphone ; vérifier les deux écrans et les trois destinations d'une ligne
- [ ] 3.3 Brancher « Au hasard » sur sa route, et la colonne sur le menu ; vérifier par test
- [ ] 3.4 Ajouter l'onglet « Au menu » et paginer « Récents » ; vérifier au clavier et au navigateur
- [ ] 3.5 Faire disparaître seule une section en échec ; vérifier par un test par route
- [ ] 3.6 Adapter le squelette de chargement ; vérifier que la page ne saute pas à l'arrivée des mix

## 4. Documentation

- [ ] 4.1 Décrire le menu dans le README, « À propos » et le glossaire ; vérifier que `npm run conventions` et `npm run lint:docs` passent

## 5. Contrôle d'ensemble

- [ ] 5.1 Simuler 60 jours de menus sur un catalogue de la taille de l'actuel ; vérifier les parts de chacun et l'absence de retour prématuré
- [ ] 5.2 Tests, builds, prettier et e2e verts, avec 90 % de lignes testées au moins sur chaque paquet

## 6. Après déploiement

- [ ] 6.1 **[demande un déploiement]** Constater le même menu depuis deux appareils, puis son renouvellement le lendemain
- [ ] 6.2 **[demande un déploiement et un mois de menus]** Comparer les écoutes par jour avant et après le passage au menu, et décider s'il faut une accroche

## 7. Version suivante

- [ ] 7.1 **[demande la section 6]** Retirer `sinceDays` de `GET /mixes` ; vérifier que plus rien ne l'emploie
