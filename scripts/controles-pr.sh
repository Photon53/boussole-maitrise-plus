#!/usr/bin/env bash
# Issue #297 — Contrôles d'avant PR choisis selon les fichiers modifiés, bilan Markdown (Claude)
#
# Lance, depuis la racine, les commandes des jobs CI concernés par les changements de la branche (commits
# depuis la base, modifications non commitées et fichiers non suivis), comme la skill `controles-ci`, chacune
# par scripts/resume-commande.sh (journal complet gardé, sortie courte). Écrit un bilan prêt à coller dans
# la section « Tests lancés » du modèle de PR. Lecture seule sur le dépôt ; aucun identifiant cloud.
#
#   bash scripts/controles-pr.sh                    # jobs concernés, base origin/develop
#   bash scripts/controles-pr.sh --tout             # tous les jobs, quels que soient les fichiers
#   bash scripts/controles-pr.sh --recette          # ajoute la recette Français dans Chromium si concernée
#   bash scripts/controles-pr.sh --base <réf>       # autre base
#
# Bilan : ${JOURNAUX:-${TMPDIR:-/tmp}/journaux}/controles-pr.md. Code de retour : 0 si tout passe, 1 sinon.
# shellcheck disable=SC2016  # commandes passées telles quelles à bash -c, développées plus tard
set -uo pipefail
cd "$(dirname "$0")/.." || exit 2
RACINE="$PWD"

BASE=origin/develop; TOUT=0; RECETTE=0
while (($#)); do
  case "$1" in
    --base) BASE="${2:?--base attend une référence}"; shift 2 ;;
    --tout) TOUT=1; shift ;;
    --recette) RECETTE=1; shift ;;
    -h|--help) sed -n '4,15p' "$0"; exit 0 ;;
    *) echo "Option inconnue : $1" >&2; exit 2 ;;
  esac
done
git rev-parse --verify -q "$BASE^{commit}" >/dev/null || { echo "Base introuvable : $BASE (git fetch origin develop ?)" >&2; exit 2; }

PY="$RACINE/.venv/bin/python"
[ -x "$PY" ] || { echo "Environnement absent : bash scripts/preparer-environnement.sh" >&2; exit 2; }
export PATH="$RACINE/.venv/bin:$PATH"
JOURNAUX="${JOURNAUX:-${TMPDIR:-/tmp}/journaux}"; export JOURNAUX
mkdir -p "$JOURNAUX"
BILAN="$JOURNAUX/controles-pr.md"

# Fichiers modifiés : commits depuis la base, arbre de travail, fichiers non suivis.
mapfile -t FICHIERS < <({ git diff --name-only "$(git merge-base "$BASE" HEAD)"; git ls-files --others --exclude-standard; } | sort -u)
touche() { ((TOUT)) && return 0; printf '%s\n' "${FICHIERS[@]}" | grep -qE "$1"; }

lignes=(); non_executes=(); echecs=0
etape() {   # etape <nom> <dossier> <commande…>
  local nom="$1" dossier="$2"; shift 2
  local sortie code=0 debut=$SECONDS affiche="${AFFICHE:-$*}"
  [ "$dossier" = . ] || affiche="(cd $dossier && $affiche)"
  sortie="$(bash "$RACINE/scripts/resume-commande.sh" "$nom" env -C "$RACINE/$dossier" "$@")" || code=$?
  local duree="$((SECONDS - debut)) s"
  sortie="$(sed -E 's/\x1b\[[0-9;]*m//g; s/: +/: /' <<<"$sortie")"   # sans couleurs ANSI ni espaces superflus
  if ((code == 0)); then
    echo "$(echo "$sortie" | head -n 1) ($duree)"
    lignes+=("- [x] \`$affiche\` → ${sortie#✔ "$nom" : } ($duree)")
  else
    echo "$sortie"
    echecs=$((echecs + 1))
    lignes+=("- [ ] \`$affiche\` → **ÉCHEC** (code $code, journal \`$JOURNAUX/$nom.log\`)")
  fi
}
non_execute() { non_executes+=("- \`$1\` : $2"); }

echo "Fichiers modifiés par rapport à $BASE : ${#FICHIERS[@]}"

# --- Invariants du diff (job « Invariants du diff ») : toujours ----------------------------------------
etape invariants-diff . bash scripts/verifier-diff.sh --base "$BASE"
touche '^scripts/(verifier-diff\.sh|tests/test-verifier-diff\.sh)$' \
  && etape banc-verifier-diff . bash scripts/tests/test-verifier-diff.sh
touche '^(scripts/(preparer-pr|verifier-diff)\.sh|scripts/tests/test-preparer-pr\.sh|\.github/pull_request_template\.md)$' \
  && etape banc-preparer-pr . bash scripts/tests/test-preparer-pr.sh

# --- Moteur, API et contenu --------------------------------------------------------------------------
if touche '^(api|engine|contenu|referentiels)/'; then
  etape contenu-verifier api "$PY" -m app.contenu verifier
  etape tests-moteur engine "$PY" -m pytest -q
  etape tests-api api "$PY" -m pytest -q -n auto -W ignore::DeprecationWarning
fi

# --- Front ---------------------------------------------------------------------------------------------
if touche '^web/'; then
  if touche '^web/package(-lock)?\.json$'; then
    etape npm-audit web npm audit --omit=dev --audit-level=high
  else
    non_execute "(cd web && npm audit --omit=dev --audit-level=high)" "dépendances inchangées ; vérifié par la CI (job « Front »)"
  fi
  etape tests-front web npm test
  etape build-front web npm run build
fi

# --- Terraform DEV et bancs simulés ---------------------------------------------------------------------
if touche '^infrastructure/'; then
  if command -v terraform >/dev/null; then
    etape terraform-fmt infrastructure/terraform/dev terraform fmt -check -recursive
    etape terraform-init infrastructure/terraform/dev terraform init -input=false -backend=false
    etape terraform-validate infrastructure/terraform/dev terraform validate
  else
    non_execute "terraform fmt|init -backend=false|validate" "Terraform absent (bash scripts/preparer-environnement.sh) ; vérifié par la CI (job « Terraform DEV »)"
  fi
fi
if touche '^(infrastructure|scripts|deploy)/'; then
  AFFICHE='bash -n scripts/*.sh deploy/*.sh infrastructure/terraform/dev/*.sh' \
    etape syntaxe-shell . bash -c 'n=0; for f in scripts/*.sh deploy/*.sh infrastructure/terraform/dev/*.sh; do bash -n "$f" || exit 1; n=$((n + 1)); done; echo "$n script(s) sans erreur de syntaxe"'
  if command -v shellcheck >/dev/null; then
    mapfile -t SH < <(printf '%s\n' "${FICHIERS[@]}" | grep -E '\.sh$' | while read -r f; do [ -f "$f" ] && echo "$f"; done)
    ((${#SH[@]})) && etape shellcheck . shellcheck "${SH[@]}"
  else
    non_execute "shellcheck" "absent (bash scripts/preparer-environnement.sh)"
  fi
  etape banc-publication-dev . bash scripts/test-dev-publier-version.sh
  etape banc-vm-dev-sync . bash deploy/vm/tests/test-boussole-dev-sync.sh
  etape banc-refus-deploiement . bash deploy/vm/tests/test-refus-deploiement-manuel.sh
  etape banc-acces-sauvegardes . bash scripts/tests/test-controle-acces-sauvegardes.sh
  etape banc-exploitation . bash deploy/exploitation/tests/test-exploitation.sh
  if command -v age >/dev/null; then
    etape banc-sauvegardes . env EXIGER_AGE=1 bash deploy/sauvegarde/tests/test-sauvegarde-prod.sh
  else
    non_execute "EXIGER_AGE=1 bash deploy/sauvegarde/tests/test-sauvegarde-prod.sh" "age absent ; vérifié par la CI (job « Terraform DEV »)"
  fi
fi
touche '^scripts/(synchroniser-branche|resume-commande)\.sh$|^scripts/tests/test-synchroniser-branche\.sh$' \
  && etape banc-synchroniser-branche . bash scripts/tests/test-synchroniser-branche.sh

# --- Recette Français (workflow recette-francais.yml) ---------------------------------------------------
if touche '^(api|engine|web/src|contenu/francais|scripts/recette)/|^web/package(-lock)?\.json$'; then
  if ((RECETTE)); then
    etape recette-francais . env ACCESSIBILITE=1 bash scripts/recette/pile-locale.sh "$JOURNAUX/recette-francais"
  else
    non_execute "ACCESSIBILITE=1 bash scripts/recette/pile-locale.sh" "non demandée (option --recette) ; vérifiée par la CI (workflow « Recette automatique Français »)"
  fi
fi

# --- Bilan ----------------------------------------------------------------------------------------------
{
  echo "Contrôles lancés par \`bash scripts/controles-pr.sh\` sur \`$(git rev-parse --short HEAD)\` (base \`$BASE\`) :"
  echo
  printf '%s\n' "${lignes[@]}"
  if ((${#non_executes[@]})); then
    echo; echo "Non exécuté :"; echo
    printf '%s\n' "${non_executes[@]}"
  fi
} > "$BILAN"
echo
echo "Bilan Markdown : $BILAN — $((${#lignes[@]} - echecs)) réussi(s), $echecs échec(s), ${#non_executes[@]} non exécuté(s)."
((echecs == 0))
