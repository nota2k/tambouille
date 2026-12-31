#!/usr/bin/env bash
# Outils hors npm, à version fixe et vérifiés par somme de contrôle (docs/adr, ADR-0025).
# Seul endroit qui nomme leurs versions : le hook et la CI passent par ici.
#
#   scripts/outil.sh gitleaks|zizmor <arguments de l'outil>
#   scripts/outil.sh --dirs      affiche les dossiers des binaires, pour le PATH
#
# Monter de version : changer VERSION et les quatre sommes, dans la même proposition.
set -euo pipefail

plateforme="$(uname -s)-$(uname -m)"

# Remplit `version`, `url` et `somme` pour l'outil demandé.
decrire() {
  local cible
  case "$1" in
    gitleaks)
      version=8.30.1
      case "$plateforme" in
        Darwin-arm64)  cible=darwin_arm64 somme=b40ab0ae55c505963e365f271a8d3846efbc170aa17f2607f13df610a9aeb6a5 ;;
        Darwin-x86_64) cible=darwin_x64   somme=dfe101a4db2255fc85120ac7f3d25e4342c3c20cf749f2c20a18081af1952709 ;;
        Linux-aarch64) cible=linux_arm64  somme=e4a487ee7ccd7d3a7f7ec08657610aa3606637dab924210b3aee62570fb4b080 ;;
        Linux-x86_64)  cible=linux_x64    somme=551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb ;;
        *) refuser ;;
      esac
      url="https://github.com/gitleaks/gitleaks/releases/download/v$version/gitleaks_${version}_$cible.tar.gz"
      ;;
    zizmor)
      version=1.32.0
      case "$plateforme" in
        Darwin-arm64)  cible=aarch64-apple-darwin      somme=6efed18c4539a663fd3c851a2be9533fd8456c4e646d9416206da059154a0d3c ;;
        Darwin-x86_64) cible=x86_64-apple-darwin       somme=6983143c719ada6845a69cc4dd2bacc215f971662fecd8bbd2678388e5ce5969 ;;
        Linux-aarch64) cible=aarch64-unknown-linux-gnu somme=cb152b207f815116d7fa1c1ee4614f61578803351395052908095e79adfd9fd0 ;;
        Linux-x86_64)  cible=x86_64-unknown-linux-gnu  somme=bb110cc765eca9cd7efb2e284a956be5974c60027b0970f16397d86208a9957b ;;
        *) refuser ;;
      esac
      url="https://github.com/zizmorcore/zizmor/releases/download/v$version/zizmor-$cible.tar.gz"
      ;;
    *) echo "outil inconnu : $1 (gitleaks ou zizmor)" >&2; exit 1 ;;
  esac
}

refuser() {
  echo "plateforme non prévue : $plateforme" >&2
  exit 1
}

# Installe l'outil s'il manque, et place son dossier dans `dossier`.
installer() {
  decrire "$1"
  dossier="${XDG_CACHE_HOME:-$HOME/.cache}/tambouille/$1-$version"
  [ -x "$dossier/$1" ] && return

  local obtenue
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT
  curl -fsSL --retry 3 -o "$tmp/archive.tar.gz" "$url"
  if command -v sha256sum >/dev/null; then
    obtenue="$(sha256sum "$tmp/archive.tar.gz")"
  else
    obtenue="$(shasum -a 256 "$tmp/archive.tar.gz")"
  fi
  if [ "${obtenue%% *}" != "$somme" ]; then
    echo "$1 : somme de contrôle inattendue, binaire refusé" >&2
    exit 1
  fi
  tar xzf "$tmp/archive.tar.gz" -C "$tmp" "$1"
  mkdir -p "$dossier"
  mv "$tmp/$1" "$dossier/$1"
  rm -rf "$tmp"
}

if [ "${1:-}" = "--dirs" ]; then
  installer gitleaks
  dossiers="$dossier"
  installer zizmor
  echo "$dossiers:$dossier"
else
  outil="${1:?usage : scripts/outil.sh gitleaks|zizmor <arguments>}"
  shift
  installer "$outil"
  "$dossier/$outil" "$@"
fi
