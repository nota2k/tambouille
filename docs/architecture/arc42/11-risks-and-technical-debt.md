# 11. Risques et dette technique

Relevé du 31 décembre 2026. Le travail à faire se suit dans les
[issues](https://github.com/nota2k/tambouille/issues).

| Risque ou dette | Conséquence |
| --- | --- |
| `uploads/` n'existe que sur le serveur | Ces fichiers sont perdus si le disque l'est |
| Les réponses des sources n'ont pas de schéma | Un changement chez une source se découvre à l'usage |
| `mixes` s'importe en boucle avec `incongrues` et `playlists` | L'un ne se comprend ni ne se teste sans l'autre |
| Les tables des anciennes chaînes restent en base | Elles ne servent qu'au retour arrière, jusqu'à la version qui suit la fusion |
| Les verrous de la synchronisation du forum sont en mémoire | Ils ne protègent qu'un seul processus d'API |
| `main` n'est pas protégée | Une proposition en échec peut être fusionnée |
