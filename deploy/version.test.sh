#!/usr/bin/env bash
# Test hors ligne de deploy/version.sh : un dépôt jetable et un faux `curl`.
#
# Lancer depuis la racine du dépôt : bash deploy/version.test.sh
set -euo pipefail

SCRIPT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/version.sh"
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
echecs=0

# Le test ne doit rien hériter de l'exécution qui le lance, ni du git de l'hôte.
unset AVANT REF ETIQUETTE ETIQUETTE_SHA CHOIX_SHA CHOIX_NOM VERIFIE
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t

# attendre <cas> <ligne attendue | ERREUR> : relit la sortie de la commande lancée par `lancer`.
attendre() {
  if [ "$2" = ERREUR ]; then
    [ "$statut" -ne 0 ] || { echo "  ÉCHEC : $1 : aurait dû échouer"; echecs=$((echecs + 1)); }
  elif [ "$statut" -ne 0 ] || ! grep -qxF -- "$2" "$T/sortie"; then
    echo "  ÉCHEC : $1 : « $2 » attendu, reçu : $(cat "$T/sortie" "$T/erreur")"
    echecs=$((echecs + 1))
  fi
}
lancer() { statut=0; env "$@" > "$T/sortie" 2> "$T/erreur" || statut=$?; }
ecrire() { mkdir -p "$(dirname "$1")"; echo "$2" > "$1"; }
valider() { git add -A; git commit -qm "$1"; git update-ref refs/remotes/origin/main HEAD; git rev-parse HEAD; }

mkdir -p "$T/bin" "$T/depot"
cat > "$T/bin/curl" <<'EOF'
#!/usr/bin/env bash
[ "${FAUX_CODE:-200}" = panne ] && exit 7
printf '%s\n%s' "${FAUX_SITE:-}" "${FAUX_CODE:-200}"
EOF
chmod +x "$T/bin/curl"
export PATH="$T/bin:$PATH"

cd "$T/depot"
git init -q -b main
F=frontend/src/content/fournees
ecrire code.txt un; ecrire $F/a.md a; ecrire $F/vieille.md v; ecrire .release-please-manifest.json '{}'
V1=$(valider "code un")

POUSSEE=(GITHUB_EVENT_NAME=push)
MANUEL=(GITHUB_EVENT_NAME=workflow_dispatch)
PAGE='<!doctype html>'

echo "cas : avant la première version"
lancer "${MANUEL[@]}" bash "$SCRIPT" cible
attendre "redéployer sans version" ERREUR
lancer "${POUSSEE[@]}" GITHUB_SHA="$V1" VERIFIE=true FAUX_SITE="$PAGE" bash "$SCRIPT" a-deployer
attendre "première fournée" "sha=$V1"
lancer "${POUSSEE[@]}" GITHUB_SHA="$V1" VERIFIE=false FAUX_SITE="$PAGE" bash "$SCRIPT" a-deployer
attendre "première fournée, main rouge" ERREUR

git tag v1.0.0
ecrire code.txt deux
V2=$(valider "code deux")
git tag v1.9.0
ecrire code.txt dix
V10=$(valider "code dix")
git tag v1.10.0
ecrire code.txt attente
ATTENTE=$(valider "code en attente")

echo "cas : ce que touche une poussée"
lancer "${POUSSEE[@]}" AVANT="$V10" bash "$SCRIPT" cible
attendre "code seul" fournees=false
attendre "code seul" version=false
rm $F/vieille.md; ecrire $F/b.md b
FOURNEE=$(valider "Nouvelle fournée")
lancer "${POUSSEE[@]}" AVANT="$ATTENTE" bash "$SCRIPT" cible
attendre "fournée" fournees=true
attendre "fournée" version=false
ecrire code.txt encore
valider "code après" > /dev/null
lancer "${POUSSEE[@]}" AVANT="$ATTENTE" bash "$SCRIPT" cible
attendre "fournée suivie de code, même poussée" fournees=true
ecrire .release-please-manifest.json '{".":"1.11.0"}'
valider "version" > /dev/null
lancer "${POUSSEE[@]}" AVANT=0000000000000000000000000000000000000000 bash "$SCRIPT" cible
attendre "proposition de version" version=true
attendre "proposition de version" fournees=false

echo "cas : déclenchement manuel"
lancer "${MANUEL[@]}" bash "$SCRIPT" cible
attendre "dernière version, 1.10 après 1.9" "sha=$V10"
attendre "dernière version" nom=v1.10.0
lancer "${MANUEL[@]}" REF=v1.0.0 bash "$SCRIPT" cible
attendre "retour arrière" "sha=$V1"
git update-ref refs/remotes/origin/fix/urgent "$V2"
lancer "${MANUEL[@]}" REF=fix/urgent bash "$SCRIPT" cible
attendre "branche" "sha=$V2"
attendre "branche" nom=fix/urgent
lancer "${MANUEL[@]}" REF="$V2" bash "$SCRIPT" cible
attendre "commit" "sha=$V2"
lancer "${MANUEL[@]}" REF=--inconnue bash "$SCRIPT" cible
attendre "référence inconnue" ERREUR

echo "cas : version créée"
lancer "${POUSSEE[@]}" GITHUB_SHA="$V10" ETIQUETTE=v1.10.0 ETIQUETTE_SHA="$V10" bash "$SCRIPT" a-deployer
attendre "version testée" "sha=$V10"
lancer "${POUSSEE[@]}" GITHUB_SHA="$ATTENTE" ETIQUETTE=v1.10.0 ETIQUETTE_SHA="$V10" bash "$SCRIPT" a-deployer
attendre "étiquette d'un autre commit" ERREUR

echo "cas : fournée"
lancer "${POUSSEE[@]}" GITHUB_SHA="$FOURNEE" FAUX_SITE="$V1 v1.0.0" bash "$SCRIPT" a-deployer
attendre "après un retour arrière, la version en ligne" "sha=$V1"
lancer "${POUSSEE[@]}" GITHUB_SHA="$FOURNEE" VERIFIE=true FAUX_SITE="$PAGE" bash "$SCRIPT" a-deployer
attendre "version en ligne inconnue" ERREUR
lancer "${POUSSEE[@]}" GITHUB_SHA="$FOURNEE" FAUX_CODE=503 bash "$SCRIPT" a-deployer
attendre "site en erreur" ERREUR
lancer "${POUSSEE[@]}" GITHUB_SHA="$FOURNEE" FAUX_CODE=panne bash "$SCRIPT" a-deployer
attendre "site injoignable" ERREUR
lancer "${POUSSEE[@]}" GITHUB_SHA="$FOURNEE" FAUX_SITE="${V1//[0-9]/0} v1.0.0" bash "$SCRIPT" a-deployer
attendre "commit absent du dépôt" ERREUR

echo "cas : assemblage"
bash "$SCRIPT" assembler "$V1" "$T/version" > /dev/null 2>&1
obtenu="$(cat "$T/version/code.txt") $(ls "$T/version/$F" | tr '\n' ' ')"
[ "$obtenu" = "un a.md b.md " ] || { echo "  ÉCHEC : assemblage : « $obtenu »"; echecs=$((echecs + 1)); }

if [ "$echecs" -gt 0 ]; then
  echo "$echecs échec(s)"
  exit 1
fi
echo "tous les cas passent"
