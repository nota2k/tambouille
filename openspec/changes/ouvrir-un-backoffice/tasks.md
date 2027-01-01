# Tasks

## 0. Avant de commencer

- [x] 0.1 Accorder ce changement avec nota2k/tambouille#120

## 1. API

- [x] 1.1 Accepter l'origine `ADMIN_URL`, sans toucher à `FRONTEND_URL` ; vérifier avec et sans la variable
- [x] 1.2 Séparer le contrôle du titulaire de l'action dans les services des mix ; vérifier que les tests actuels passent inchangés
- [x] 1.3 Ajouter les routes des mix ; vérifier la trace au nom du titulaire et les fichiers effacés
- [x] 1.4 Ajouter les routes des comptes ; vérifier les refus, les champs interdits et l'absence de secret
- [x] 1.5 Ajouter les statistiques ; vérifier les mois vides et l'heure de Paris
- [x] 1.6 Écrire la ligne de journal de chaque suppression
- [x] 1.7 Répondre 401 à la session d'un compte supprimé ; vérifier que le site la ferme

## 2. Backoffice

- [x] 2.1 Construire `frontend/dist-admin`, sans outil de mesure, et contrôler que le site public n'en contient ni code ni style
- [x] 2.2 Ajouter la connexion et le refus d'un compte ordinaire
- [x] 2.3 Ajouter l'accueil et ses statistiques
- [x] 2.4 Ajouter la liste et la fiche des comptes
- [x] 2.5 Partager le formulaire de mix, puis ajouter la liste et la fiche des mix
- [x] 2.6 Vérifier chaque écran au navigateur, sur ordinateur et téléphone, et au clavier — Chromium seulement ; Safari, Firefox et vrai téléphone non essayés

## 3. Livraison et documentation

- [x] 3.1 Emporter et déployer `dist-admin` ; vérifier qu'un dossier absent ou non modifiable avertit sans bloquer, et le retour à une ancienne version
- [x] 3.2 Mettre à jour le README, celui du backend, `.env.example`, le glossaire et les pages d'architecture

## 4. Avant la fusion

- [x] 4.1 Tests, builds, prettier, eslint et e2e verts, avec 90 % de lignes testées au moins

## 5. Mise en ligne

- [ ] 5.0 Archiver `editer-les-fournees` avant ce changement
- [ ] 5.1 **[avant le déploiement]** Créer l'entrée DNS et le certificat
- [ ] 5.2 **[avant le déploiement]** Ouvrir le dossier en écriture et ajouter `ADMIN_URL`
- [ ] 5.3 **[avant le déploiement]** Mettre en place une sauvegarde régulière de la base
- [ ] 5.4 **[demande un déploiement]** Se connecter, puis modifier et supprimer un mix et un compte d'essai
