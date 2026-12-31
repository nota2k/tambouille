## Context

L'adoption a été simulée le 2026-12-31 dans une copie jetable, avec ontrack 0.13.0 et
ontrack-engineering 0.15.0. Un essai antérieur existe sur le fork `trivoallan/tambouille`
(novembre 2026, 21 ADR statuées). Il montre deux écueils : la cible de couverture y vaut 90 %
alors que le backend est à 77 % des lignes, et le suivi du travail y pointe vers les issues du fork.

Contraintes du dépôt :

- toute fusion sur `main` déploie en production ;
- nota2k publie des fournées par commit direct sur `main`, souvent depuis l'interface de GitHub ;
- Tristan n'a pas les droits d'administration, donc aucun réglage GitHub ne peut être présumé.

## Goals / Non-Goals

**Goals:**
- Écrire les conventions déjà suivies à un seul endroit, lisible par les agents.
- Refuser un secret avant qu'il ne parte, et recevoir les mises à jour de dépendances.
- Pouvoir tout retirer par une seule révocation de commit.

**Non-Goals:**
- Changer la façon dont nota2k travaille.
- Rendre une convention bloquante sur GitHub.
- Statuer sur les 31 ADR.

## Decisions

**N'accepter que ce qui est vrai ou prêt.** Une ADR « proposed » ne bloque rien :
`ontrack plan` et `ontrack check` passent. Accepter une règle non tenue (couverture à 90 %,
branches préfixées) produirait un rouge permanent, que `continuous-integration` interdit déjà.

**Un workflow séparé, sur `pull_request` seulement.** Dans `ci.yml`, le contrôle s'exécuterait
aussi sur `main`, et un écart de convention pourrait retenir la publication d'une fournée.
Séparé, il informe sans toucher au déploiement.

**`commits.tool: none`.** commitlint sert surtout quand les versions sont calculées depuis les
messages, ce qui n'est pas le cas ici. Il refuserait aussi des messages courants depuis
l'interface de GitHub (« Nouvelle fournée »).

**`dependencies.automerge: none`.** Le catalogue recommande de fusionner seuls les correctifs,
mais il l'interdit tant qu'aucun ruleset n'impose les vérifications. Et une fusion déploie.

**`tools.manager: mise`.** Deux outils hors npm sont retenus, gitleaks et zizmor. Un script les
fixait d'abord ; Tristan a préféré `mise`, que le catalogue recommande dès qu'il y en a plusieurs.
Chacun doit donc installer mise.

**L'alias npm est `ontrack-engineering`**, celui que la track déclare, et non `trivoallan` comme
sur le fork : les ADR n'ont pas à porter le nom d'une personne.

## Risks / Trade-offs

- **[Le catalogue évolue vite : 15 versions en quatre semaines après la 0.6.0]** → le fichier de
  verrouillage fige la version. Le catalogue est exclu de Dependabot et mis à jour à la main,
  quand quelqu'un a le temps de statuer.
- **[Le catalogue dépend d'une seule personne]** → les ADR importées sont des fichiers du dépôt :
  elles restent lisibles si l'outil disparaît.
- **[Les ADR sont en anglais, le dépôt en français]** → les raisons propres à Tambouille sont
  écrites en français dans chaque ADR. Le texte importé reste tel quel.
- **[gitleaks signale 19 faux positifs dans l'historique]** → ce sont des jetons factices de tests,
  une page capturée comme fixture et un exemple d'un ancien README. `.gitleaks.toml` les excepte par chemin et par forme, sans
  exclure de dossier entier. Le contrôle ne lit que les commits de la proposition.
- **[Le hook local s'active à la main, et un commit fait sur github.com l'ignore]** → le workflow
  relit les commits de chaque proposition. Un commit direct sur `main` depuis GitHub n'est couvert
  par aucun des deux.
- **[Dependabot peut submerger]** → une passe par semaine, mises à jour groupées, trois jours de
  délai après publication.

## Migration Plan

Une seule proposition de fusion, sans migration de base. Pour revenir en arrière, révoquer ce
commit : ni le code ni la CI existante n'en dépendent.

## Open Questions

Aucune. Le 2026-12-31, Tristan a transmis l'accord de nota2k. `secrets.storage` vaut `env-file` :
le README place les variables de développement dans `backend/.env`, ignoré par git.
