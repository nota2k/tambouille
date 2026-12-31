## 1. Accord

- [ ] 1.1 Obtenir l'accord de Nelly sur cette proposition _(préalable à tout le reste)_
- [ ] 1.2 Trancher les questions ouvertes : qui fusionne la version, et `changelog` ou `highlights`
- [ ] 1.3 Autoriser GitHub Actions à créer des propositions de fusion _(demande les droits de Nelly)_

## 2. Décision

- [x] 2.1 Écrire l'ADR locale qui remplace l'ADR 0012 (livraison), avec ses six clés
- [x] 2.2 Lancer `ontrack apply`, puis vérifier que `ontrack plan` rend `0`

## 3. Versions

- [x] 3.1 Configurer release-please : type `simple`, première version 0.1.0, changement cassant en version mineure avant la 1.0.0, historique antérieur exclu, dossier des fournées exclu
- [x] 3.2 Ajouter le job `release` après les trois vérifications, action fixée par SHA, droits d'écriture limités à ce job
- [x] 3.3 Donner le préfixe `fix` aux dépendances livrées dans `dependabot.yml`

## 4. Déploiement

- [x] 4.1 Écrire le script qui assemble une version et les fournées de `main`, et son test hors ligne
- [x] 4.2 Déployer quand une version est créée, et refuser une étiquette qui n'est pas le commit testé
- [x] 4.3 Déployer quand une poussée touche le dossier des fournées, après les tests du frontend sur l'ensemble
- [x] 4.4 Déclenchement manuel : dernière version par défaut, fournées de `main` posées dessus

## 5. Documentation

- [x] 5.1 Corriger ce qui dit « chaque fusion déploie » : les deux README, l'arc42, `openspec/config.yaml` et les commentaires de `dependabot.yml`
- [x] 5.2 Écrire dans `backend/README.md` les trois gestes : publier une version, corriger en urgence, revenir en arrière

## 6. Après la fusion

- [ ] 6.1 Fusionner la version 0.1.0 et vérifier son déploiement _(demande un déploiement)_
- [ ] 6.2 Fusionner un changement ordinaire et vérifier que la production ne bouge pas _(demande la fusion)_
- [ ] 6.3 Pousser une fournée alors que du code attend, et vérifier qu'elle seule paraît _(demande un déploiement)_
- [ ] 6.4 Redéployer l'étiquette précédente, une fois la deuxième version sortie _(demande un déploiement)_
