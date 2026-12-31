#!/usr/bin/env bash
# gitleaks à version fixe, vérifié par sa somme de contrôle (docs/adr, ADR-0025).
# Seul endroit qui nomme la version : le hook et la CI passent par ici.
#
#   scripts/gitleaks.sh <arguments de gitleaks>
#   scripts/gitleaks.sh --dir      affiche le dossier du binaire, pour le PATH
#
# Monter de version : changer VERSION et les quatre sommes, publiées dans
# gitleaks_<version>_checksums.txt sur la page de la version.
set -euo pipefail

VERSION=8.30.1

case "$(uname -s)-$(uname -m)" in
  Darwin-arm64)  plateforme=darwin_arm64 somme=b40ab0ae55c505963e365f271a8d3846efbc170aa17f2607f13df610a9aeb6a5 ;;
  Darwin-x86_64) plateforme=darwin_x64   somme=dfe101a4db2255fc85120ac7f3d25e4342c3c20cf749f2c20a18081af1952709 ;;
  Linux-aarch64) plateforme=linux_arm64  somme=e4a487ee7ccd7d3a7f7ec08657610aa3606637dab924210b3aee62570fb4b080 ;;
  Linux-x86_64)  plateforme=linux_x64    somme=551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb ;;
  *) echo "gitleaks : plateforme non prévue ($(uname -sm))" >&2; exit 1 ;;
esac

dossier="${XDG_CACHE_HOME:-$HOME/.cache}/tambouille/gitleaks-$VERSION"

if [ ! -x "$dossier/gitleaks" ]; then
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT
  curl -fsSL --retry 3 -o "$tmp/gitleaks.tar.gz" \
    "https://github.com/gitleaks/gitleaks/releases/download/v$VERSION/gitleaks_${VERSION}_$plateforme.tar.gz"
  if command -v sha256sum >/dev/null; then
    obtenue="$(sha256sum "$tmp/gitleaks.tar.gz")"
  else
    obtenue="$(shasum -a 256 "$tmp/gitleaks.tar.gz")"
  fi
  if [ "${obtenue%% *}" != "$somme" ]; then
    echo "gitleaks : somme de contrôle inattendue, binaire refusé" >&2
    exit 1
  fi
  tar xzf "$tmp/gitleaks.tar.gz" -C "$tmp" gitleaks
  mkdir -p "$dossier"
  mv "$tmp/gitleaks" "$dossier/gitleaks"
fi

if [ "${1:-}" = "--dir" ]; then
  echo "$dossier"
else
  "$dossier/gitleaks" "$@"
fi
