# Glossaire

Les mots du projet, et ceux à éviter en français. Vale refuse une forme de la colonne `avoid french`
([ADR-0028, écriture](adr/ontrack-engineering/ADR-0028-writing.md)). Après une modification, à la
racine :

```bash
npx --no-install ontrack-engineering-glossary docs/glossary.md
```

| english | french | avoid french | definition |
| --- | --- | --- | --- |
| account | compte | | une personne inscrite sur Tambouille, avec son profil |
| administrator | administrateur | | un compte qui a le droit de gérer les fournées, les comptes et les mix |
| contributor | contributeur | | un compte qui a publié au moins un mix |
| owner | titulaire | | le compte à qui appartient un mix ou une playlist |
| member | membre | | une personne du forum ou du club, jamais un compte Tambouille |
| administrator | administrateur | | un compte qui peut supprimer les contenus et les comptes des autres, jamais les modifier |
| mix | mix | | un enregistrement audio publié par un compte, avec sa page |
| source | source | | l'adresse précise où paraissent des mix : une page, un compte ou un flux |
| site | site | | le service qui héberge des sources, comme Mixcloud ou LYL Radio |
| importer | importeur | | le code qui lit les sources d'un même site ou format |
| playlist | playlist | | des mix réunis par un compte, avec leur page, leur flux et leurs abonnés |
| daily menu | menu du jour | | les six mix que l'accueil tire au sort chaque jour |
| started | lancé | | un mix dont la lecture a commencé, même quelques secondes |
| listened | écouté | | un mix joué à plus de la moitié par un compte, depuis moins de 24 heures |
| queue | à suivre | | les mix que le lecteur jouera après celui en cours |
| batch | fournée | | une sélection éditoriale numérotée, à dates choisies |
| watch | veille | | les sources qu'un compte suit, et leur dernière sortie |
| outage | panne | | l'état d'une source dont la dernière lecture a échoué, en tout ou pour un épisode |
| show | émission | | une série qui paraît chez une source, jamais un seul numéro |
| release | sortie | | ce qui paraît chez une source, album compris |
| episode | épisode | | une sortie d'une émission |
| new arrival | nouveauté | | un mix qui vient d'arriver sur Tambouille, quelle que soit sa date de parution |
| follow | suivre | | garder un compte, une playlist ou une source à l'œil depuis Tambouille |
| follower | abonné | | un compte qui suit un autre compte ou une playlist |
| subscribe | s'abonner | | ajouter un flux RSS à une application de podcast, sans compte |
| stored file | fichier déposé | | l'audio ou l'image que Tambouille garde pour un compte, et doit effacer avec lui |
| tracklist | tracklist | | la liste minutée des morceaux d'un mix |
| member card | carte de membre | | le compte Keycloak du club, qui permet de se connecter |
| doorbell | sonnette | | l'appel de n8n qui annonce un nouveau message sur le forum |
| pull request | proposition de fusion | requête de fusion, requêtes de fusion, demande de fusion, demandes de fusion | un changement soumis à la relecture avant d'entrer dans `main` |
| commit | commit | | un changement enregistré dans l'historique |
| fork | fork | bifurcation, bifurcations | la copie d'un dépôt sous un autre compte |
| webhook | webhook | crochet Web, crochets Web | un appel HTTP qui prévient d'un événement |
| address an issue | résoudre un problème | adresser un problème | |
| make sense | avoir du sens | faire du sens | |
| put the emphasis on | mettre l'accent sur | mettre l'emphase sur, mettre l’emphase sur | |
| focus on | se concentrer sur | mettre le focus sur | |
| assume that | présumer que | assumer que | |
| capitalize on | tirer parti de | capitaliser sur | |
| be in charge of | être chargé de | être en charge de, est en charge de, sont en charge de | |
| update | mettre à jour | mettre à date, mis à date | |
| to date | jusqu'à présent | jusqu'à date, jusqu’à date | |
| align with | aligner sur | aligner avec, aligné avec | |
| legacy code | code hérité | code legacy | |
