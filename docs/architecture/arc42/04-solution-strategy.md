# 4. Stratégie de solution

| Choix | Raison |
| --- | --- |
| Deux parties : un site Vue 3 et une API NestJS | Le site reste un paquet de fichiers statiques, simple à héberger |
| Une seule API, découpée en modules par fonctionnalité | Une seule chose à déployer pour deux personnes |
| Une base PostgreSQL, lue par Prisma | Le schéma et ses migrations sont versionnés avec le code |
| Les fichiers sur Cloudflare R2 | R2 gère les requêtes `Range`, donc l'avance rapide marche sans code à nous |
| Un importeur par source, derrière la même interface | Ajouter une source ne touche pas aux autres |
| Les fournées en base, composées dans les réglages des administrateurs | Elles se publient et se corrigent sans commit ni déploiement |
| Aucune file d'attente ni tâche planifiée dans l'API | Une visite ou un appel de n8n déclenche les relectures |
| La production sert une version étiquetée, et rien ne s'y ajoute | On fusionne sans montrer, et un retour arrière a un nom |
