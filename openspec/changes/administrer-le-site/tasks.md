## 1. Rôle

- [ ] 1.1 Ajouter la colonne `isAdmin` et sa migration
- [ ] 1.2 Écrire la commande qui donne et retire le rôle, avec les tests et le mode d'emploi du README
- [ ] 1.3 Écrire la règle partagée de suppression, avec les tests : titulaire, administrateur, autre administrateur
- [ ] 1.4 Joindre à la session d'un administrateur son rôle et la liste des administrateurs, sans rien changer aux réponses publiques

## 2. Suppressions

- [ ] 2.1 Appliquer la règle aux mix, et enregistrer la source supprimée au nom du titulaire
- [ ] 2.2 Appliquer la règle aux playlists et aux commentaires
- [ ] 2.3 Effacer du stockage tous les fichiers d'un compte supprimé, y compris par son titulaire
- [ ] 2.4 Ajouter la suppression du compte d'un autre
- [ ] 2.5 Écrire la ligne de journal de chaque suppression
- [ ] 2.6 Vérifier en e2e les refus : compte ordinaire, autre administrateur, modification

## 3. Écrans

- [ ] 3.1 Montrer « Supprimer » sur un mix, une playlist et un commentaire
- [ ] 3.2 Ajouter la suppression d'un compte sur son profil, avec le nom à retaper

## 4. Pannes

- [ ] 4.1 Servir les sources en panne aux seuls administrateurs, groupées par site
- [ ] 4.2 Ajouter la page et son lien dans le menu des administrateurs

## 5. Contact

- [ ] 5.1 Remplacer `noreply@` par l'adresse de contact dans le pied de page, la page À propos et l'encart des radios

## 6. Hors du dépôt, avant la mise en ligne

- [ ] 6.1 Créer `contact@tambouille.pantagruweb.club`, redirigée vers Tristan et Nelly, et vérifier la réception

## 7. Après déploiement

- [ ] 7.1 Donner le rôle aux comptes de Tristan et de Nelly
- [ ] 7.2 Supprimer en vrai un mix, un commentaire, une playlist puis un compte d'essai
- [ ] 7.3 Ouvrir la page des pannes et comparer avec une source connue pour échouer
