#!/usr/bin/env bash
# Choisit et assemble ce qui part en production (docs/adr/local, ADR-0002).
#
# La production est toujours UNE VERSION, PLUS LES FOURNÉES DE `main`. Lancé par
# .github/workflows/ci.yml, dans un clone complet :
#
#   version.sh cible                      ce que l'exécution teste
#   version.sh a-deployer                 ce que la tâche `deploy` envoie
#   version.sh assembler <sha> <dossier>  cette version, avec les fournées de main
#
# Les deux premières écrivent des lignes `clé=valeur` pour $GITHUB_OUTPUT.
# Test hors ligne : deploy/version.test.sh.
set -euo pipefail

FOURNEES=frontend/src/content/fournees
MANIFESTE=.release-please-manifest.json
SITE="${SITE:-https://tambouille.pantagruweb.club}"

erreur() { echo "ERREUR : $*" >&2; exit 1; }
commit() { git rev-parse --verify --quiet --end-of-options "$1^{commit}"; }
derniere_version() { git tag --list 'v[0-9]*' --sort=-v:refname | head -n 1; }
sortie() { printf 'sha=%s\nnom=%s\n' "$1" "$2"; }

cible() {
  # Une poussée : on teste le commit poussé, et on regarde ce qu'il touche.
  if [ "${GITHUB_EVENT_NAME:?}" = push ]; then
    local avant
    # `before` vaut des zéros sur une branche neuve.
    avant=$(commit "${AVANT:-}") || avant=$(commit "HEAD^") || erreur "aucun commit précédent"
    touche() { git diff --quiet "$avant" HEAD -- "$1" && echo false || echo true; }
    echo "fournees=$(touche "$FOURNEES")"
    echo "version=$(touche "$MANIFESTE")"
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

  if [ -n "${ETIQUETTE:-}" ]; then
    [ "${ETIQUETTE_SHA:-}" = "${GITHUB_SHA:?}" ] || erreur \
      "$ETIQUETTE désigne ${ETIQUETTE_SHA:-rien}, pas le commit testé ($GITHUB_SHA). La déployer par Run workflow, qui la testera"
    sortie "$ETIQUETTE_SHA" "$ETIQUETTE"
    return
  fi

  # Une fournée : le code ne change pas. On lit sur le site ce qui y tourne,
  # et non la dernière étiquette : après un retour arrière, elles diffèrent.
  local reponse code ligne
  reponse=$(curl -sS --max-time 30 -w '\n%{http_code}' "$SITE/version.txt?${GITHUB_SHA:?}") ||
    erreur "$SITE ne répond pas : impossible de savoir quelle version est en ligne"
  code=${reponse##*$'\n'}
  ligne=${reponse%%$'\n'*}
  case "$code" in 200 | 404) ;; *) erreur "$SITE/version.txt répond $code" ;; esac

  # Sans le fichier, le site répond 200 avec sa page d'accueil.
  if [[ "$ligne" =~ ^([0-9a-f]{40})\ ([A-Za-z0-9._/-]+)$ ]]; then
    local sha=${BASH_REMATCH[1]} nom=${BASH_REMATCH[2]}
    commit "$sha" > /dev/null || erreur "le commit en ligne ($sha) n'est plus dans le dépôt"
    sortie "$sha" "$nom"
  elif [ -n "$(derniere_version)" ]; then
    erreur "le site ne dit pas quelle version il sert : redéployer d'abord une version par Run workflow"
  elif [ "${VERIFIE:-}" = true ]; then
    # Avant la toute première version, `main` part entière, comme autrefois.
    sortie "$GITHUB_SHA" main
  else
    erreur "aucune version n'existe encore, et main n'a pas passé les vérifications"
  fi
}

assembler() {
  local sha=${1:?sha} dossier=${2:?dossier}
  git worktree add --detach "$dossier" "$sha"
  # Retire aussi les fournées que `main` n'a plus.
  git -C "$dossier" restore --source=origin/main --staged --worktree -- "$FOURNEES"
}

case "${1:-}" in
  cible) cible ;;
  a-deployer) a_deployer ;;
  assembler) shift; assembler "$@" ;;
  *) erreur "usage : version.sh cible | a-deployer | assembler <sha> <dossier>" ;;
esac
