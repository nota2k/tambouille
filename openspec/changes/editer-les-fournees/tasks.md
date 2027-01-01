# Tasks

Le détail de chaque tâche est dans `docs/superpowers/plans/2027-01-01-editer-les-fournees.md`.

## 1. API

- [x] 1.1 Créer les tables et reprendre les fournées 18, 19 et 20 ; vérifier sur une vraie base
- [x] 1.2 Réserver `/api/admin/*` aux administrateurs, et ajouter le script `set-admin` ; vérifier les 401, les 403 et le retrait immédiat
- [x] 1.3 Composer, publier, mettre en veille et supprimer par l'API ; vérifier chaque scénario de `fournees`
- [x] 1.4 Servir le flux RSS depuis la base ; vérifier l'ordre et l'adresse

## 2. Site

- [x] 2.1 Demander la fournée du jour à l'API, sans faire sauter l'accueil ; vérifier la réponse lente et la panne
- [x] 2.2 Ajouter la section « Fournées » aux réglages des administrateurs ; vérifier la liste, et son absence pour les autres
- [x] 2.3 Ajouter l'éditeur et son aperçu ; vérifier par test et au navigateur, sur ordinateur et téléphone

## 3. Livraison et documentation

- [x] 3.1 Retirer le déploiement à part des fournées ; vérifier le retour vers une ancienne version
- [x] 3.2 Proposer l'ADR-0003 (livraison par version seule) et mettre la documentation à jour

## 4. Contrôle d'ensemble

- [x] 4.1 Tests, builds, prettier, eslint et e2e verts, avec 90 % de lignes testées au moins
- [x] 4.2 Mesurer l'accueil avant et après : décalage sous 0,1, retard de 200 ms au plus

## 5. Mise en ligne

- [ ] 5.1 **[avant le déploiement]** Confirmer qu'une sauvegarde de la base existe
- [ ] 5.2 **[demande un déploiement]** Donner le droit d'administrer, puis vérifier les flux 18, 19 et 20
- [ ] 5.3 **[demande un déploiement]** Publier une fournée depuis un téléphone
