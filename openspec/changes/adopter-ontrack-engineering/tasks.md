## 1. Accord

- [ ] 1.1 Faire relire cette proposition par nota2k et obtenir son accord sur les neuf décisions _(préalable à tout le reste)_
- [ ] 1.2 Confirmer où vivent les secrets de développement (`secrets.storage`)

## 2. Import

- [ ] 2.1 Créer le `package.json` racine (`private: true`, sans `workspaces`) avec `@trivoallan/ontrack`, l'alias `ontrack-engineering` et `@fission-ai/openspec` ; ajouter `node_modules/` au `.gitignore` racine
- [ ] 2.2 Vérifier la provenance avec `npm audit signatures`, puis lancer `ontrack apply`
- [ ] 2.3 Vérifier que `npm ci`, les tests et les builds du backend et du frontend passent à l'identique avec ce `package.json` au-dessus d'eux

## 3. Décisions

- [ ] 3.1 Statuer sur les constats 0004, 0006, 0012, 0013 et 0016, avec leur preuve ; tirer `commits.scopes` de l'historique
- [ ] 3.2 Statuer sur 0015 (`gitleaks`), 0018 (`dependabot`, `automerge: none`) et 0025 (`script`), en écrivant dans 0025 qui met à jour la version de gitleaks
- [ ] 3.3 Relancer `ontrack apply` et vérifier que `ontrack plan` rend `0`

## 4. Secrets

- [ ] 4.1 Écrire `scripts/gitleaks.sh` : version et sommes de contrôle fixées pour macOS et Linux, échec si la somme diffère
- [ ] 4.2 Écrire `.gitleaks.toml` : excepter les jetons factices `tambouille-<hex>` des fichiers `*.spec.ts` et des plans, et la fixture `brain-episode.html`
- [ ] 4.3 Écrire `.githooks/pre-commit`, qui appelle ce script et masque les valeurs
- [ ] 4.4 Vérifier qu'un faux secret est refusé, et que l'historique complet ne signale plus rien

## 5. Dépendances

- [ ] 5.1 Écrire `.github/dependabot.yml` : npm (`/`, `/backend`, `/frontend`) et `github-actions`, hebdomadaire, groupé, délai de trois jours, `ontrack-engineering` exclu

## 6. Contrôle

- [ ] 6.1 Écrire `.github/workflows/conventions.yml` : `pull_request` vers `main`, `contents: read`, historique complet, `npm ci`, gitleaks par le script, `ontrack plan`, `ontrack check`
- [ ] 6.2 Constater un vert sur la proposition, puis un rouge sur une rupture volontaire
- [ ] 6.3 Documenter dans le README : où sont les décisions, et la commande d'activation du hook

## 7. Après la fusion

- [ ] 7.1 Vérifier que le déploiement déclenché par la fusion réussit _(demande un déploiement)_
- [ ] 7.2 Vérifier que Dependabot ouvre ses premières propositions _(demande la fusion)_
- [ ] 7.3 Vérifier qu'une fournée poussée directement sur `main` est déployée comme avant _(demande un déploiement)_
