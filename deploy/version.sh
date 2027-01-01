#!/usr/bin/env bash
# Choisit et assemble ce qui part en production (docs/adr/local, ADR-0002 et 0003).
#
# La production est UNE VERSION, et rien ne s'y ajoute. Seul un déclenchement
# manuel peut y mettre une autre référence, branche ou commit.
#
# Lancé par .github/workflows/ci.yml, dans un clone complet. Un retour arrière se
# lance depuis `main`, avec l'ancienne version dans `ref` : c'est alors la copie
# de `main` qui tourne. Lancé depuis une étiquette v0.6.0 ou avant, l'ancien
# script prépare une archive sans fournées, que le serveur refuse.
#
#   version.sh cible                      ce que l'exécution teste
#   version.sh a-deployer                 ce que la tâche `deploy` envoie
#   version.sh assembler <sha> <dossier>  cette référence, dans un dossier à part
#   version.sh contenu <dossier>          ce que l'archive emporte, un chemin par ligne
#
# Les deux premières écrivent des lignes `clé=valeur` pour $GITHUB_OUTPUT.
# Test hors ligne : deploy/version.test.sh.
set -euo pipefail

MANIFESTE=.release-please-manifest.json

erreur() { echo "ERREUR : $*" >&2; exit 1; }
commit() { git rev-parse --verify --quiet --end-of-options "$1^{commit}"; }
derniere_version() { git tag --list 'v[0-9]*' --sort=-v:refname | head -n 1; }
sortie() { printf 'sha=%s\nnom=%s\n' "$1" "$2"; }

cible() {
  # Une poussée : on teste le commit poussé, et on regarde s'il fait une version.
  if [ "${GITHUB_EVENT_NAME:?}" = push ]; then
    local avant
    # `before` vaut des zéros sur une branche neuve.
    avant=$(commit "${AVANT:-}") || avant=$(commit "HEAD^") || erreur "aucun commit précédent"
    git diff --quiet "$avant" HEAD -- "$MANIFESTE" && echo version=false || echo version=true
    return
  fi

  local ref="${REF:-}" sha
  if [ -z "$ref" ]; then
    ref=$(derniere_version)
    [ -n "$ref" ] || erreur "aucune version n'existe encore : indiquer la référence à déployer"
  fi
  # L'étiquette ou le commit d'abord, puis la branche, que le clone ne connaît
  # que sous `origin/`.
  sha=$(commit "refs/tags/$ref") || sha=$(commit "refs/remotes/origin/$ref") ||
    sha=$(commit "$ref") || erreur "référence introuvable : $ref"
  [[ "$ref" =~ ^[A-Za-z0-9._/-]+$ ]] || ref=$sha
  sortie "$sha" "$ref"
}

a_deployer() {
  if [ "${GITHUB_EVENT_NAME:?}" = workflow_dispatch ]; then
    sortie "${CHOIX_SHA:?}" "${CHOIX_NOM:?}"
    return
  fi

  [ -n "${ETIQUETTE:-}" ] || erreur "cette poussée n'a créé aucune version : rien à déployer"
  [ "${ETIQUETTE_SHA:-}" = "${GITHUB_SHA:?}" ] || erreur \
    "$ETIQUETTE désigne ${ETIQUETTE_SHA:-rien}, pas le commit testé ($GITHUB_SHA). La déployer par Run workflow, qui la testera"
  sortie "$ETIQUETTE_SHA" "$ETIQUETTE"
}

assembler() {
  local sha=${1:?sha} dossier=${2:?dossier}
  git worktree add --detach "$dossier" "$sha"
}

contenu() {
  local dossier=${1:?dossier} fournees=frontend/src/content/fournees
  [ -d "$dossier" ] || erreur "dossier introuvable : $dossier"
  printf '%s\n' \
    backend/dist backend/generated backend/prisma \
    backend/package.json backend/package-lock.json \
    frontend/dist \
    deploy/plesk-deploy.sh deploy/prisma.deploy.config.mjs
  # Une version d'avant le backoffice n'en construit pas.
  if [ -d "$dossier/frontend/dist-admin" ]; then echo frontend/dist-admin; fi
  # Retour arrière : avant de vivre en base, les fournées étaient des fichiers, et
  # le plesk-deploy.sh de ces versions refuse une archive qui ne les a pas.
  if [ -d "$dossier/$fournees" ]; then echo "$fournees"; fi
}

case "${1:-}" in
  cible) cible ;;
  a-deployer) a_deployer ;;
  assembler) shift; assembler "$@" ;;
  contenu) shift; contenu "$@" ;;
  *) erreur "usage : version.sh cible | a-deployer | assembler <sha> <dossier> | contenu <dossier>" ;;
esac
