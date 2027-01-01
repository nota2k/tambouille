#!/usr/bin/env bash
# Met en ligne une version construite de Tambouille sur le serveur Plesk.
#
#   bash plesk-deploy.sh <source>
#
# <source> est l'archive envoyée par la CI, déjà déballée par plesk-entry.sh.
# Ce script est lancé DEPUIS cette archive : c'est toujours la dernière version
# publiée qui s'exécute, sans recopie à la main sur le serveur.
#
# ─────────────────────────────────────────────────────────────────────────────
# CE QU'IL NE TOUCHE JAMAIS
# ─────────────────────────────────────────────────────────────────────────────
#
# Dans le répertoire de l'API vivent `.env` (les secrets, qui ne passent jamais
# par le dépôt), `uploads/` (222 Mo, sauvegardés nulle part ailleurs),
# `public/` et `tmp/`. Les répertoires remplacés sont donc NOMMÉS un par un,
# jamais désignés par un joker, et jamais le répertoire de l'API lui-même :
# c'est la seule opération irréversible du déploiement.
#
# ─────────────────────────────────────────────────────────────────────────────
# L'ORDRE
# ─────────────────────────────────────────────────────────────────────────────
#
# 1. Tout ce qui est attendu dans l'archive est vérifié avant de rien toucher.
# 2. Si le verrou a changé, les dépendances s'installent DANS L'ARCHIVE, pas
#    sous l'appli en marche : un `npm ci` en place viderait `node_modules`
#    pendant des minutes, et un échec le laisserait à moitié vide — Passenger
#    ne redémarrerait plus au premier processus relancé.
# 3. Le `.env` du serveur passe le contrôle que la nouvelle version fera au
#    démarrage. Refusé, il l'empêcherait de démarrer : on s'arrête avant.
# 4. Les migrations, avec la configuration et le schéma de l'archive. Si elles
#    échouent, on s'arrête : rien n'a encore été touché sur le serveur, l'ancien
#    code continue de tourner sur un schéma qu'il connaît.
# 5. Le code, puis l'échange de `node_modules` (un `mv`, quasi instantané),
#    puis le site public, puis le backoffice, puis le redémarrage. Le backoffice
#    est le seul dont l'échec n'arrête rien : il donne un avertissement.
#
# Sur o2switch, Prisma 7 ne tenait pas dans la limite mémoire des processus
# cPanel et les migrations se lançaient à la main. Sur ce serveur, elles
# tournent : vérifié avec `prisma migrate status` le 14 novembre 2026.
set -euo pipefail

SOURCE="${1:?usage : plesk-deploy.sh <source>}"
SOURCE="$(cd "$SOURCE" && pwd)"
HOME_TAMBOUILLE="${TAMBOUILLE_HOME:-/var/www/vhosts/tambouille.pantagruweb.club}"
API="$HOME_TAMBOUILLE/api.tambouille.pantagruweb.club"
WEB="$HOME_TAMBOUILLE/httpdocs"
ADMIN="$HOME_TAMBOUILLE/admin-tambouille.pantagruweb.club"
# Le Node que Passenger exécute, pas celui du PATH par défaut.
export PATH="${NODE_BIN:-/opt/plesk/node/22/bin}:$PATH"

# npm 12 bloque les scripts d'installation des paquets ; le Node 22 de Plesk
# livre npm 10, qui les exécute. On lance donc npm 12 par `npx`, sans rien
# installer sur le serveur. Même version que dans .github/workflows/ci.yml.
NPM_VERSION=12.2.3
npm12() { npx --yes "npm@$NPM_VERSION" "$@"; }

echo "source      : $SOURCE"
echo "destination : $HOME_TAMBOUILLE"

# ── 1. L'archive est-elle complète ? ──────────────────────────────────────────
for attendu in backend/dist backend/generated backend/prisma \
  backend/package.json backend/package-lock.json \
  frontend/dist \
  deploy/prisma.deploy.config.mjs; do
  [ -e "$SOURCE/$attendu" ] || {
    echo "ERREUR : $attendu absent de l'archive — rien n'a été modifié" >&2
    exit 1
  }
done
for cible in "$API" "$API/.env" "$WEB"; do
  [ -e "$cible" ] || { echo "ERREUR : $cible introuvable sur le serveur" >&2; exit 1; }
done

remplacer() {
  local src=$1 dst=$2
  # Enchaîné par `&&` : voir poser_site, où `set -e` peut ne pas jouer.
  rm -rf "${dst:?}" &&
    cp -R "$src" "$dst" &&
    echo "  remplacé : $dst"
}

# ── 2. Les dépendances, dans l'archive ────────────────────────────────────────
# `npm ci` est permis ici : `node_modules` est un vrai répertoire, pas le lien
# symbolique que CloudLinux imposait chez o2switch. Il ne tourne que si le
# verrou a changé : sinon le `node_modules` en place convient déjà.
NOUVEAUX_MODULES=0
if ! cmp -s "$SOURCE/backend/package-lock.json" "$API/package-lock.json.deployed"; then
  echo "  verrou modifié — installation dans l'archive"
  (cd "$SOURCE/backend" && npm12 ci --omit=dev) || {
    echo "ERREUR : npm ci a échoué — rien n'a été modifié" >&2
    exit 1
  }
  NOUVEAUX_MODULES=1
else
  echo "  verrou inchangé — installation sautée"
fi

# ── 3. Le .env du serveur ─────────────────────────────────────────────────────
# Lancé depuis le répertoire de l'API, dont il lit le `.env` comme le fera l'API.
# Verrou inchangé, l'archive n'a pas de `node_modules` : NODE_PATH désigne alors
# ceux du serveur. Le message nomme les variables, jamais leur valeur.
(cd "$API" && NODE_PATH="$API/node_modules" \
  node "$SOURCE/backend/dist/src/scripts/check-env.js") || {
  echo "ERREUR : le .env du serveur serait refusé — l'ancien code reste en ligne" >&2
  exit 1
}

# ── 4. Les migrations ─────────────────────────────────────────────────────────
# Avec deploy/prisma.deploy.config.mjs, livré dans l'archive : la configuration
# du dépôt importe `prisma/config` et `dotenv`, des dépendances de
# développement qu'un `npm ci --omit=dev` retire.
#
# Le script d'installation de `@prisma/engines` est bloqué : Prisma télécharge
# son moteur de migration ici, au premier lancement. `--min-release-age` répète
# backend/.npmrc, que l'archive ne contient pas.
PRISMA_VERSION=$(node -p "require('$SOURCE/backend/package.json').devDependencies.prisma")
DATABASE_URL=$(grep -E '^DATABASE_URL=' "$API/.env" | head -1 | cut -d= -f2- | tr -d "\"'")
[ -n "$DATABASE_URL" ] || { echo "ERREUR : DATABASE_URL introuvable dans .env" >&2; exit 1; }
export DATABASE_URL

echo "migrations (prisma@$PRISMA_VERSION)"
(cd "$SOURCE/backend" &&
  npm12 exec --yes --min-release-age=3 -- "prisma@$PRISMA_VERSION" migrate deploy \
    --config "$SOURCE/deploy/prisma.deploy.config.mjs") || {
  echo "ERREUR : les migrations ont échoué — l'ancien code reste en ligne" >&2
  exit 1
}

# ── 5. Le code et les dépendances ─────────────────────────────────────────────
remplacer "$SOURCE/backend/prisma" "$API/prisma"
remplacer "$SOURCE/backend/dist" "$API/dist"
remplacer "$SOURCE/backend/generated" "$API/generated"
cp -f "$SOURCE/backend/package.json" "$SOURCE/backend/package-lock.json" "$API/"
echo "  copiés   : package.json, package-lock.json"

if [ "$NOUVEAUX_MODULES" = 1 ]; then
  rm -rf "${API:?}/node_modules.ancien"
  [ -e "$API/node_modules" ] && mv "$API/node_modules" "$API/node_modules.ancien"
  mv "$SOURCE/backend/node_modules" "$API/node_modules"
  rm -rf "${API:?}/node_modules.ancien"
  cp "$API/package-lock.json" "$API/package-lock.json.deployed"
  echo "  échangé  : node_modules"
fi

# ── Les sites ─────────────────────────────────────────────────────────────────
# Pose un site construit dans sa racine web. Les dossiers sont nommés un par un,
# puis viennent les fichiers de premier niveau — `.htaccess` compris, qui porte
# le repli de l'application monopage. La racine elle-même n'est jamais supprimée,
# et ce que la version n'apporte pas y reste.
#
# `set -e` ne joue pas dans une fonction appelée avec `||` ou `if`, ce que fait le
# backoffice : chaque échec est donc rendu explicitement.
#
# Avec `ouvert`, ce qui est posé devient lisible de tous. Le dossier du
# sous-domaine, créé par Plesk, cache sinon les nouveaux fichiers au serveur web
# (ACL par défaut `other::---`). Un fichier est alors retiré avant d'être copié :
# réécrit, il garderait les droits et le propriétaire de l'ancien.
poser_site() {
  local src=$1 racine=$2 ouvert=${3:-} dossier
  for dossier in assets fonts; do
    if [ -d "$src/$dossier" ]; then
      remplacer "$src/$dossier" "$racine/$dossier" || return 1
      if [ -n "$ouvert" ]; then
        chmod -R o+rX "$racine/$dossier" || return 1
      fi
    fi
  done
  find "$src" -maxdepth 1 -type f -print0 |
    while IFS= read -r -d '' fichier; do
      # `exit` quitte la boucle, qui tourne dans son propre processus.
      cible="$racine/$(basename "$fichier")"
      if [ -n "$ouvert" ]; then
        rm -f "$cible" || exit 1
      fi
      cp -f "$fichier" "$racine/" || exit 1
      if [ -n "$ouvert" ]; then
        chmod o+r "$cible" || exit 1
      fi
      echo "  copié    : $cible"
    done
}

poser_site "$SOURCE/frontend/dist" "$WEB"

# Le backoffice ne doit jamais bloquer un correctif du site : tout échec donne un
# avertissement, et le déploiement continue. Le droit d'écriture se vérifie avant,
# pour ne pas vider `assets/` dans un dossier où rien ne pourrait être reposé.
# Une version sans backoffice laisse le dossier tel quel.
if [ -d "$SOURCE/frontend/dist-admin" ]; then
  if [ ! -d "$ADMIN" ] || [ ! -w "$ADMIN" ]; then
    echo "AVERTISSEMENT : $ADMIN absent ou en lecture seule — backoffice non livré" >&2
  elif poser_site "$SOURCE/frontend/dist-admin" "$ADMIN" ouvert; then
    echo "  backoffice en ligne"
  else
    echo "AVERTISSEMENT : copie du backoffice interrompue — il peut être incomplet" >&2
  fi
fi

# ── 6. Le redémarrage ─────────────────────────────────────────────────────────
mkdir -p "$API/tmp"
touch "$API/tmp/restart.txt"
echo "  redémarrage demandé"
echo "déploiement terminé"
