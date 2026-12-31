#!/usr/bin/env bash
# La règle réellement en place sur `main` exige-t-elle les contrôles de main.json ?
#
# `ontrack-engineering-check ADR-0011` lit l'ADR d'origine, qui dit encore `informative`. Il ne
# voit donc pas la règle (docs/adr/local, ADR-0003).
set -euo pipefail

if [ "${GITHUB_ACTIONS:-}" != true ]; then
  echo "règle de main : lue seulement dans GitHub Actions"
  exit 0
fi

controles='.[] | select(.type == "required_status_checks") | .parameters.required_status_checks[].context'
en_place="$(gh api "repos/$GITHUB_REPOSITORY/rules/branches/main" --jq "$controles")"
manquants="$(jq -r ".rules | $controles" "$(dirname "$0")/main.json" | grep -vxF -e "$en_place" || true)"

if [ -n "$manquants" ]; then
  echo "règle de main : contrôles non exigés :" $manquants >&2
  echo "Importer .github/rulesets/main.json dans Settings, Rules, Rulesets." >&2
  exit 1
fi
echo "règle de main : contrôles exigés en place"
