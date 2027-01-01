#!/usr/bin/env bash
# Test hors ligne de deploy/plesk-deploy.sh et deploy/plesk-entry.sh.
#
# Rien ne touche le serveur : chaque cas fabrique un faux TAMBOUILLE_HOME et
# une fausse source dans un répertoire temporaire, et remplace `npx` et `npm`
# par des doublures qui notent leurs arguments dans un journal. C'est ce
# journal qui prouve l'ORDRE — migrations avant tout le reste — et ce qui n'a
# PAS été lancé.
#
# Lancer depuis la racine du dépôt : bash deploy/plesk-deploy.test.sh
set -euo pipefail

RACINE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SCRIPT="$RACINE/deploy/plesk-deploy.sh"
ENTREE="$RACINE/deploy/plesk-entry.sh"
VERSION="$RACINE/deploy/version.sh"
API_NOM=api.tambouille.pantagruweb.club
ADMIN_NOM=admin-tambouille.pantagruweb.club
echecs=0

echouer() { echo "  ÉCHEC : $*"; echecs=$((echecs + 1)); }
verifier() { if eval "$1"; then :; else echouer "$2"; fi; }

# Prépare $T (racine du cas) : $T/home, $T/source, $T/bin, $T/journal.
preparer() {
  T=$(mktemp -d)
  local api="$T/home/$API_NOM"
  mkdir -p "$api/uploads" "$api/dist" "$api/tmp" "$api/public" "$api/prisma" \
    "$T/home/httpdocs/assets" "$T/bin"
  echo 'DATABASE_URL="postgresql://u:p@localhost/x?schema=public"' > "$api/.env"
  echo garde > "$api/uploads/garde.txt"
  echo ancien > "$api/dist/ancien.txt"
  echo ancien > "$api/package-lock.json.deployed"
  mkdir -p "$api/node_modules" && echo ancien > "$api/node_modules/marqueur"
  echo ancien > "$T/home/httpdocs/assets/ancien.js"
  mkdir -p "$T/home/$ADMIN_NOM/assets"
  echo ancien > "$T/home/$ADMIN_NOM/assets/ancien.js"
  echo ancien > "$T/home/$ADMIN_NOM/index.html"
  echo garde > "$T/home/$ADMIN_NOM/garde.txt"
  # Laissées par une version d'avant les fournées en base.
  mkdir -p "$api/fournees" && echo '# n1' > "$api/fournees/1.md"

  local s="$T/source"
  mkdir -p "$s/backend/dist" "$s/backend/generated" "$s/backend/prisma/migrations" \
    "$s/frontend/dist/assets" "$s/frontend/dist/fonts" "$s/deploy"
  echo nouveau > "$s/backend/dist/nouveau.txt"
  mkdir -p "$s/backend/dist/src/scripts"
  # Doublure du contrôle : le vrai est testé avec le backend.
  cat > "$s/backend/dist/src/scripts/check-env.js" <<EOF
require('fs').appendFileSync('$T/journal', 'check-env dans ' + process.cwd() + ' avec ' + process.env.NODE_PATH + '\\n');
process.exit(Number(process.env.FAUX_ENV_REFUSE || 0));
EOF
  echo client > "$s/backend/generated/client.js"
  echo schema > "$s/backend/prisma/schema.prisma"
  echo '{"devDependencies":{"prisma":"^7.9.1"}}' > "$s/backend/package.json"
  echo nouveau > "$s/backend/package-lock.json"
  echo nouveau > "$s/frontend/dist/assets/nouveau.js"
  echo police > "$s/frontend/dist/fonts/police.woff2"
  echo '<html>' > "$s/frontend/dist/index.html"
  echo 'RewriteEngine On' > "$s/frontend/dist/.htaccess"
  mkdir -p "$s/frontend/dist-admin/assets" "$s/frontend/dist-admin/fonts"
  echo nouveau > "$s/frontend/dist-admin/assets/nouveau.js"
  echo police > "$s/frontend/dist-admin/fonts/police.woff2"
  echo '<html>' > "$s/frontend/dist-admin/index.html"
  echo 'RewriteEngine On' > "$s/frontend/dist-admin/.htaccess"
  cp "$SCRIPT" "$s/deploy/plesk-deploy.sh"
  cp "$RACINE/deploy/prisma.deploy.config.mjs" "$s/deploy/"

  : > "$T/journal"
  cat > "$T/bin/npx" <<EOF
#!/usr/bin/env bash
echo "npx \$*" >> "$T/journal"
# Le script lance npm 12 par npx : \$3 est la sous-commande npm.
if [ "\$3" = ci ]; then
  [ "\${FAUX_NPM_ECHOUE:-0}" = 1 ] && exit 1
  echo "installation dans \$PWD" >> "$T/journal"
  mkdir -p node_modules && echo nouveau > node_modules/marqueur
  exit 0
fi
[ "\${FAUX_NPX_ECHOUE:-0}" = 1 ] && exit 1
exit 0
EOF
  cat > "$T/bin/npm" <<EOF
#!/usr/bin/env bash
# Le npm du serveur exécute les scripts d'installation : il ne doit pas servir.
echo "npm du serveur \$*" >> "$T/journal"
exit 1
EOF
  # `node` réel est nécessaire pour lire package.json : on garde le PATH.
  chmod +x "$T/bin/npx" "$T/bin/npm"
}

lancer() {
  TAMBOUILLE_HOME="$T/home" NODE_BIN="$T/bin" bash "$SCRIPT" "$T/source" > "$T/sortie" 2>&1
}

NPM_VERSION=$(sed -n 's/^NPM_VERSION=//p' "$SCRIPT")

API() { echo "$T/home/$API_NOM"; }
ADMIN() { echo "$T/home/$ADMIN_NOM"; }

# Le backoffice n'est pas passé : on est averti, et tout le reste est en ligne.
verifier_sans_backoffice() {
  verifier 'grep -q "^AVERTISSEMENT" "$T/sortie"' "aucun avertissement"
  verifier '! grep -q "backoffice en ligne" "$T/sortie"' "backoffice annoncé en ligne malgré l'échec"
  verifier '[ -f "$T/home/httpdocs/assets/nouveau.js" ]' "site public non mis à jour"
  verifier '[ "$(cat "$T/home/httpdocs/index.html")" = "<html>" ]' "index.html du site non mis à jour"
  verifier '[ -f "$(API)/dist/nouveau.txt" ]' "API non mise à jour"
  verifier '[ -f "$(API)/tmp/restart.txt" ]' "redémarrage non demandé"
}

echo "cas : même npm dans la CI et sur le serveur"
verifier '[ -n "$NPM_VERSION" ] && grep -qxF "  NPM_VERSION: $NPM_VERSION" "$RACINE/.github/workflows/ci.yml"' \
  "NPM_VERSION diffère entre ci.yml et plesk-deploy.sh"

echo "cas : nominal"
preparer
if lancer; then
  verifier '[ -f "$(API)/dist/nouveau.txt" ]' "dist/nouveau.txt absent"
  verifier '[ ! -e "$(API)/dist/ancien.txt" ]' "dist/ancien.txt toujours là"
  verifier '[ "$(cat "$(API)/uploads/garde.txt")" = garde ]' "uploads modifié"
  verifier 'grep -q "^DATABASE_URL=" "$(API)/.env"' ".env modifié"
  verifier '[ -f "$(API)/generated/client.js" ]' "generated non remplacé"
  verifier '[ -f "$(API)/fournees/1.md" ]' "les fournées du serveur ont été touchées"
  verifier '[ -f "$T/home/httpdocs/assets/nouveau.js" ]' "assets/nouveau.js absent"
  verifier '[ ! -e "$T/home/httpdocs/assets/ancien.js" ]' "assets/ancien.js toujours là"
  verifier '[ -f "$T/home/httpdocs/.htaccess" ]' ".htaccess non copié"
  verifier '[ -f "$T/home/httpdocs/fonts/police.woff2" ]' "fonts non copiées"
  verifier '[ -f "$(API)/tmp/restart.txt" ]' "restart.txt absent"
  verifier 'grep -qxF "npx --yes npm@$NPM_VERSION exec --yes --min-release-age=3 -- prisma@^7.9.1 migrate deploy --config $T/source/deploy/prisma.deploy.config.mjs" "$T/journal"' \
    "migration absente ou sans la config livrée : $(cat "$T/journal")"
  verifier 'grep -qxF "installation dans $T/source/backend" "$T/journal"' \
    "npm ci n'a pas tourné dans l'archive : $(cat "$T/journal")"
  verifier 'grep -qxF "check-env dans $(API) avec $(API)/node_modules" "$T/journal"' \
    ".env non contrôlé depuis le répertoire de l'API : $(cat "$T/journal")"
  verifier '! grep -q "^npm du serveur" "$T/journal"' "le npm du serveur a été utilisé"
  verifier '[ "$(cat "$(API)/node_modules/marqueur")" = nouveau ]' "node_modules non échangé"
  verifier '[ ! -e "$(API)/node_modules.ancien" ]' "node_modules.ancien laissé en place"
  verifier '[ "$(cat "$(ADMIN)/index.html")" = "<html>" ]' "index.html du backoffice non copié"
  verifier '[ -f "$(ADMIN)/.htaccess" ]' ".htaccess du backoffice non copié"
  verifier '[ -f "$(ADMIN)/assets/nouveau.js" ]' "assets du backoffice absents"
  verifier '[ -f "$(ADMIN)/fonts/police.woff2" ]' "fonts du backoffice absentes"
  verifier '[ ! -e "$(ADMIN)/assets/ancien.js" ]' "anciens assets du backoffice toujours là"
  verifier '[ "$(cat "$(ADMIN)/garde.txt")" = garde ]' "fichier étranger au backoffice touché"
  verifier '! grep -q AVERTISSEMENT "$T/sortie"' "avertissement sans raison"
else
  echouer "sortie non nulle : $(tail -3 "$T/sortie")"
fi

echo "cas : dossier du backoffice absent"
preparer
rm -rf "$(ADMIN)"
lancer || echouer "sortie non nulle : $(tail -3 "$T/sortie")"
verifier_sans_backoffice
verifier '[ ! -e "$(ADMIN)" ]' "dossier du backoffice créé"

echo "cas : dossier du backoffice en lecture seule"
# `root` écrit partout : le cas n'aurait pas lieu.
if [ "$(id -u)" = 0 ]; then
  echo "  sauté : lancé en root"
else
  preparer
  chmod 555 "$(ADMIN)"
  lancer || echouer "sortie non nulle : $(tail -3 "$T/sortie")"
  verifier_sans_backoffice
  # `assets/` reste accessible en écriture : rien ne doit y être effacé pour autant.
  verifier '[ -f "$(ADMIN)/assets/ancien.js" ]' "l'ancien backoffice a été entamé"
  chmod 755 "$(ADMIN)"
fi

echo "cas : backoffice lisible par le serveur web"
# Le dossier du sous-domaine donne des fichiers illisibles aux autres comptes, que
# `umask 077` imite ici. La page posée par Plesk appartient à un autre compte : elle
# doit être remplacée, pas réécrite, ce qu'un second lien sur elle révèle.
preparer
chmod 770 "$(ADMIN)/index.html"
ln "$(ADMIN)/index.html" "$T/page-plesk"
(umask 077; lancer) || echouer "sortie non nulle : $(tail -3 "$T/sortie")"
for element in index.html .htaccess assets/nouveau.js fonts/police.woff2; do
  verifier '[ -n "$(find "$(ADMIN)/$element" -perm -o=r)" ]' "$element illisible"
done
for dossier in assets fonts; do
  verifier '[ -n "$(find "$(ADMIN)/$dossier" -maxdepth 0 -perm -o=rx)" ]' "$dossier/ fermé"
done
verifier '[ "$(cat "$T/page-plesk")" = ancien ]' "page de Plesk réécrite au lieu d'être remplacée"
verifier '! grep -q AVERTISSEMENT "$T/sortie"' "avertissement sans raison"

echo "cas : copie du backoffice en échec"
# Chaque commande échoue à son tour. Des deux fichiers de premier niveau, un au
# moins n'est pas le dernier copié : son échec ne doit pas se perdre en route.
for panne in "rm assets" "cp assets" "cp fonts" "cp index.html" "cp .htaccess" "find dist-admin" \
  "rm index.html" "chmod assets" "chmod index.html"; do
  preparer
  commande=${panne% *}
  cat > "$T/bin/$commande" <<EOF
#!/usr/bin/env bash
case "\$*" in
  *dist-admin/${panne#* }* | *"$ADMIN_NOM/${panne#* }" | *"/dist-admin -maxdepth"*)
    echo "$commande : panne simulée" >&2
    exit 1 ;;
esac
exec "$(command -v "$commande")" "\$@"
EOF
  chmod +x "$T/bin/$commande"
  lancer || echouer "$panne : sortie non nulle : $(tail -3 "$T/sortie")"
  verifier 'grep -q "panne simulée" "$T/sortie"' "$panne : la panne n'a pas eu lieu"
  verifier_sans_backoffice
  verifier '[ "$(cat "$(ADMIN)/garde.txt")" = garde ]' "$panne : fichier étranger au backoffice touché"
done

echo "cas : copie du site public en échec"
preparer
cat > "$T/bin/cp" <<EOF
#!/usr/bin/env bash
case "\$*" in *frontend/dist/index.html*) exit 1 ;; esac
exec "$(command -v cp)" "\$@"
EOF
chmod +x "$T/bin/cp"
if lancer; then echouer "sortie 0 malgré un site public incomplet"; fi
verifier '[ ! -e "$(API)/tmp/restart.txt" ]' "redémarrage demandé malgré un site public incomplet"

echo "cas : version sans backoffice"
preparer
rm -rf "$T/source/frontend/dist-admin"
lancer || echouer "sortie non nulle : $(tail -3 "$T/sortie")"
verifier '! grep -q AVERTISSEMENT "$T/sortie"' "avertissement pour une version sans backoffice"
verifier '[ -f "$(ADMIN)/assets/ancien.js" ] && [ "$(cat "$(ADMIN)/index.html")" = ancien ]' \
  "dossier du backoffice touché par une version qui n'en a pas"
verifier '[ -f "$(API)/tmp/restart.txt" ]' "redémarrage non demandé"

echo "cas : migration en échec"
preparer
if FAUX_NPX_ECHOUE=1 lancer; then
  echouer "sortie 0 malgré l'échec de la migration"
fi
verifier '[ -f "$(API)/dist/ancien.txt" ]' "le code a été remplacé malgré l'échec"
verifier '[ ! -e "$(API)/tmp/restart.txt" ]' "redémarrage demandé malgré l'échec"
verifier '[ "$(cat "$(API)/node_modules/marqueur")" = ancien ]' "node_modules échangé malgré l'échec"

echo "cas : .env refusé"
preparer
if FAUX_ENV_REFUSE=1 lancer; then
  echouer "sortie 0 malgré un .env refusé"
fi
verifier '! grep -q "migrate deploy" "$T/journal"' "migrations lancées malgré un .env refusé"
verifier '[ -f "$(API)/dist/ancien.txt" ]' "le code a été remplacé malgré un .env refusé"
verifier '[ "$(cat "$(API)/node_modules/marqueur")" = ancien ]' "node_modules échangé malgré un .env refusé"
verifier '[ ! -e "$(API)/tmp/restart.txt" ]' "redémarrage demandé malgré un .env refusé"

echo "cas : npm ci en échec"
preparer
if FAUX_NPM_ECHOUE=1 lancer; then
  echouer "sortie 0 malgré l'échec de npm ci"
fi
verifier '[ -f "$(API)/dist/ancien.txt" ]' "le code a été remplacé malgré l'échec de npm ci"
verifier '[ "$(cat "$(API)/node_modules/marqueur")" = ancien ]' "node_modules touché malgré l'échec"
verifier '! grep -q "migrate deploy" "$T/journal"' "migrations lancées malgré l'échec de npm ci"
verifier '[ ! -e "$(API)/tmp/restart.txt" ]' "redémarrage demandé malgré l'échec de npm ci"

echo "cas : verrou inchangé"
preparer
echo nouveau > "$(API)/package-lock.json.deployed"
lancer || echouer "sortie non nulle : $(tail -3 "$T/sortie")"
verifier '! grep -q " ci " "$T/journal"' "npm ci lancé alors que le verrou n'a pas changé"
verifier '[ "$(cat "$(API)/node_modules/marqueur")" = ancien ]' "node_modules remplacé sans raison"

echo "cas : verrou modifié"
preparer
lancer || echouer "sortie non nulle : $(tail -3 "$T/sortie")"
verifier 'grep -qxF "npx --yes npm@$NPM_VERSION ci --omit=dev" "$T/journal"' "npm ci --omit=dev non lancé"
verifier 'cmp -s "$(API)/package-lock.json" "$(API)/package-lock.json.deployed"' ".deployed non mis à jour"

echo "cas : archive incomplète"
preparer
rm -rf "$T/source/backend/generated"
if lancer; then echouer "sortie 0 sur une archive incomplète"; fi
verifier '[ -f "$(API)/dist/ancien.txt" ]' "dist modifié sur une archive incomplète"
verifier '[ ! -s "$T/journal" ]' "des commandes ont tourné : $(cat "$T/journal")"
verifier '[ ! -e "$(API)/prisma/schema.prisma" ]' "prisma remplacé sur une archive incomplète"

echo "cas : transit déjà présent"
preparer
mkdir -p "$T/travail/transit"
echo vieux > "$T/travail/transit/vieux.txt"
# L'archive est faite comme dans la CI : ce que `contenu` liste doit suffire.
bash "$VERSION" contenu "$T/source" > "$T/contenu" || echouer "contenu de l'archive illisible"
if tar czf - -C "$T/source" -T "$T/contenu" |
  DEPLOY_WORK="$T/travail" TAMBOUILLE_HOME="$T/home" NODE_BIN="$T/bin" \
    bash "$ENTREE" > "$T/sortie" 2>&1; then
  verifier '[ ! -e "$T/travail/transit/vieux.txt" ]' "le transit précédent n'a pas été vidé"
  verifier '[ -f "$(API)/dist/nouveau.txt" ]' "le déploiement par le point d'entrée n'a rien posé"
  verifier '[ -f "$(ADMIN)/assets/nouveau.js" ]' "l'archive n'a pas emporté le backoffice"
else
  echouer "sortie non nulle : $(tail -3 "$T/sortie")"
fi

if [ "$echecs" -gt 0 ]; then
  echo "$echecs échec(s)"
  exit 1
fi
echo "tous les cas passent"
