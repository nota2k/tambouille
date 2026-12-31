## 1. Accord

- [x] 1.1 Faire relire cette proposition par nota2k et obtenir son accord sur les neuf décisions _(préalable à tout le reste)_
- [x] 1.2 Confirmer où vivent les secrets de développement (`secrets.storage`)

## 2. Import

- [x] 2.1 Créer le `package.json` racine (`private: true`, sans `workspaces`) avec `@trivoallan/ontrack`, l'alias `ontrack-engineering` et `@fission-ai/openspec` ; ajouter `node_modules/` au `.gitignore` racine
- [x] 2.2 Vérifier la provenance avec `npm audit signatures`, puis lancer `ontrack apply`
- [x] 2.3 Vérifier que `npm ci`, les tests et les builds du backend et du frontend passent à l'identique avec ce `package.json` au-dessus d'eux

## 3. Décisions

- [x] 3.1 Statuer sur les constats 0004, 0006, 0012, 0013 et 0016, avec leur preuve ; tirer `commits.scopes` de l'historique
- [x] 3.2 Statuer sur 0015 (`gitleaks`), 0018 (`dependabot`, `automerge: none`) et 0025 (`mise`), en écrivant dans 0025 qui met à jour la version de gitleaks
- [x] 3.3 Relancer `ontrack apply` et vérifier que `ontrack plan` rend `0`

## 4. Secrets

- [x] 4.1 Écrire `mise.toml` et `mise.lock` : version et sommes de contrôle fixées pour macOS et Linux, échec si la somme diffère
- [x] 4.2 Écrire `.gitleaks.toml` : excepter les jetons factices `tambouille-<hex>` des fichiers `*.spec.ts` et des plans, et la fixture `brain-episode.html` et l'exemple d'un ancien README
- [x] 4.3 Écrire `.githooks/pre-commit`, qui lance le gitleaks de mise et masque les valeurs
- [x] 4.4 Vérifier qu'un faux secret est refusé, et que l'historique complet ne signale plus rien

## 5. Dépendances

- [x] 5.1 Écrire `.github/dependabot.yml` : npm (`/`, `/backend`, `/frontend`) et `github-actions`, hebdomadaire, groupé, délai de trois jours, `ontrack-engineering` exclu

## 6. Contrôle

- [x] 6.1 Écrire `.github/workflows/conventions.yml` : `pull_request` vers `main`, `contents: read`, historique complet, `npm ci`, gitleaks par mise, `ontrack plan`, `ontrack check`
- [x] 6.2 Constater un vert sur la proposition, puis un rouge sur une rupture volontaire
- [x] 6.3 Documenter dans le README : où sont les décisions, et la commande d'activation du hook

## 7. Revue des ADR en attente

- [x] 7.1 Statuer avec Tristan sur 20 des 22 ADR en attente
- [x] 7.2 Fixer les actions par SHA, et ajouter zizmor, CodeQL et une durée maximale par job
- [x] 7.3 Écrire l'architecture en arc42, le glossaire et les règles Vale

## 8. Après la fusion

- [ ] 8.1 Régler la fusion en squash et la suppression des branches sur GitHub _(demande les droits de nota2k)_
- [ ] 8.2 Vérifier que le déploiement déclenché par la fusion réussit _(demande un déploiement)_
- [ ] 8.3 Vérifier que Dependabot ouvre ses premières propositions _(demande la fusion)_
- [ ] 8.4 Vérifier qu'une fournée poussée directement sur `main` est déployée comme avant _(demande un déploiement)_
