#!/usr/bin/env bash
# Issue #297 — Corps de PR et commentaire de traitement générés depuis la branche (Claude)
#
# Prépare, sans rien publier, les deux textes qu'un agent rédigeait à la main à chaque PR :
#   - le corps de PR, aux rubriques de .github/pull_request_template.md, cases cochées seulement sur preuve
#     (bilan de scripts/controles-pr.sh au SHA courant, résultat de scripts/verifier-diff.sh, diff réel) ;
#   - le commentaire de traitement de l'issue (modèle de la skill integration-git).
# L'agent n'écrit que l'objet, ses choix et le reste à faire ; il relit, puis publie lui-même (gh api).
#
#   bash scripts/preparer-pr.sh <issue> [--objet <texte>] [--resume <texte>] [--choix <texte>] [--reste <texte>]
#        [--pr <numéro>] [--agent <nom>] [--outil <outil>] [--signature <texte>] [--base <réf>]
#
# --resume : « Fait » du commentaire d'issue, en une phrase (par défaut : l'objet, sinon les sujets des commits).
# --signature : lignes ajoutées à la fin du corps de PR, telles quelles (attribution imposée par l'outil) ;
#   par défaut, la variable PREPARER_PR_SIGNATURE si elle est définie.
#
# Sorties : ${JOURNAUX:-${TMPDIR:-/tmp}/journaux}/pr-corps.md et issue-commentaire.md.
# Code de retour : 0 ; 1 si un contrôle a échoué ou si le bilan manque (textes produits quand même) ; 2 si appel invalide.
set -uo pipefail
cd "$(dirname "$0")/.."

ISSUE=""; OBJET=""; RESUME=""; SIGNATURE="${PREPARER_PR_SIGNATURE:-}"; CHOIX=""; RESTE=""; PR=""; AGENT="Claude"; OUTIL="Claude Code"; BASE=origin/develop
while (($#)); do
  case "$1" in
    --objet) OBJET="${2?}"; shift 2 ;;
    --choix) CHOIX="${2?}"; shift 2 ;;
    --reste) RESTE="${2?}"; shift 2 ;;
    --pr)    PR="${2?}"; shift 2 ;;
    --resume) RESUME="${2?}"; shift 2 ;;
    --signature) SIGNATURE="${2?}"; shift 2 ;;
    --agent) AGENT="${2?}"; shift 2 ;;
    --outil) OUTIL="${2?}"; shift 2 ;;
    --base)  BASE="${2?}"; shift 2 ;;
    -h|--help) sed -n '4,20p' "$0"; exit 0 ;;
    -*) echo "Option inconnue : $1" >&2; exit 2 ;;
    *) ISSUE="${1#\#}"; shift ;;
  esac
done
[[ "$ISSUE" =~ ^[0-9]+$ ]] || { echo "usage : $0 <numéro d'issue> [options] (--help)" >&2; exit 2; }
git rev-parse --verify -q "$BASE^{commit}" >/dev/null || { echo "Base introuvable : $BASE" >&2; exit 2; }

JOURNAUX="${JOURNAUX:-${TMPDIR:-/tmp}/journaux}"; mkdir -p "$JOURNAUX"
BILAN="$JOURNAUX/controles-pr.md"
CORPS="$JOURNAUX/pr-corps.md"; COMMENTAIRE="$JOURNAUX/issue-commentaire.md"
SHA="$(git rev-parse --short HEAD)"
alertes=()

case_si() { if [ "$1" = 1 ]; then echo "- [x] $2"; else echo "- [ ] $2"; fi; }
mapfile -t FICHIERS < <(git diff --name-only -M "$BASE...HEAD")
mapfile -t SUJETS   < <(git log --no-merges --reverse --format=%s "$BASE..HEAD")
mapfile -t MIGRATIONS < <(git diff --name-only --diff-filter=A "$BASE...HEAD" -- 'api/migrations/versions/*.py')
((${#SUJETS[@]})) || { echo "Aucun commit par rapport à $BASE." >&2; exit 2; }
[ -n "$(git status --porcelain --untracked-files=no)" ] && alertes+=("modifications non commitées : elles ne sont ni dans la PR ni dans ce texte")

# --- Preuves : bilan des contrôles au SHA courant, invariants du diff -----------------------------------
bilan_ok=0; bilan_echec=0
if [ -f "$BILAN" ] && head -n 1 "$BILAN" | grep -qF "\`$SHA\`"; then
  bilan_ok=1
  grep -q '\*\*ÉCHEC\*\*' "$BILAN" && { bilan_echec=1; alertes+=("le bilan contient un ÉCHEC : PR en brouillon (AGENTS.md § 4)"); }
else
  alertes+=("bilan absent ou d'un autre commit que $SHA : lancer bash scripts/controles-pr.sh")
fi
invariants_ok=0
if sortie_inv="$(bash scripts/verifier-diff.sh --base "$BASE" 2>&1)"; then invariants_ok=1
else alertes+=("verifier-diff.sh en échec : $(grep -c '^ÉCHEC' <<<"$sortie_inv") problème(s)"); fi
bilan_inv="$(tail -n 1 <<<"$sortie_inv")"

# Contrôle précis ou non : un motif du diff, une ligne réussie du bilan.
dans_diff() { printf '%s\n' "${FICHIERS[@]}" | grep -qE "$1"; }
reussi()    { ((bilan_ok)) && grep -qE "^- \[x\] .*$1" "$BILAN"; }

objet="$OBJET"
[ -n "$objet" ] || objet="À rédiger : ce que fait la PR, et ce qu’elle ne fait pas."
commits_md="$(printf -- '- %s\n' "${SUJETS[@]}")"

# --- Corps de PR (rubriques de .github/pull_request_template.md) ----------------------------------------
{
  echo "## Issue liée"; echo; echo "Refs #$ISSUE"; echo
  echo "## Objet"; echo; echo "$objet"; echo; echo "Commits :"; echo; echo "$commits_md"; echo
  echo "## Tests lancés"; echo
  if ((bilan_ok)); then sed '1,2d' "$BILAN"; else echo "Non exécuté : aucun bilan de \`bash scripts/controles-pr.sh\` au commit \`$SHA\`."; fi
  echo; echo "Invariants du diff : $bilan_inv"; echo
  echo "## Migration de base de données"; echo
  if ((${#MIGRATIONS[@]} == 0)); then
    case_si 1 "Aucune migration"
  else
    case_si 0 "Migration fournie et relue à la main — nom : $(printf '`%s` ' "${MIGRATIONS[@]##*/}")"
    case_si "$invariants_ok" "\`sa.false()\` utilisé pour un booléen (\`verifier-diff.sh\` : aucun \`sa.text('0')\`, une seule tête Alembic)"
    alertes+=("migration présente : la relire à la main avant de cocher la case")
  fi
  echo; echo "## Données personnelles (RGPD)"; echo
  echo "<!-- À cocher par l'agent après lecture du diff : aucun script ne juge une donnée personnelle. -->"
  case_si 0 "Aucune donnée personnelle nouvelle"
  case_si 0 "Aucun nom de famille ni e-mail d'enfant ou d'élève introduit (décision RGPD-1, AGENTS.md § 3)"
  if dans_diff '^docs/RGPD\.md$'; then case_si 1 "Données nouvelles décrites et justifiées dans \`docs/RGPD.md\` (modifié)"; fi
  echo; echo "## Droits d'auteur"; echo
  case_si "$invariants_ok" "Aucun fichier issu de \`sources/\` dans le diff (\`verifier-diff.sh\`)"
  if dans_diff '^contenu/'; then
    case_si "$(reussi 'app.contenu verifier' && echo 1 || echo 0)" "Chaque contenu ajouté renseigne son registre (\`python -m app.contenu verifier\`)"
  fi
  echo; echo "## Sécurité"; echo
  case_si "$invariants_ok" "Aucun secret dans le diff (\`verifier-diff.sh\`)"
  case_si "$invariants_ok" "Aucun \`eval\` / \`exec\` / \`subprocess\` ajouté dans \`api/\` ou \`engine/\` (\`verifier-diff.sh\`)"
  echo; echo "## Agent IA"; echo
  case_si 1 "PR produite ou assistée par un agent — nom réel de l'agent : $AGENT ($OUTIL)"
  case_si "$invariants_ok" "Commits avec \`Agent: <nom>\` et \`Refs: #N\` (\`verifier-diff.sh\`)"
  case_si 0 "Commentaire de suivi posté sur l'issue"
  [ -n "$CHOIX" ] && { echo; echo "Choix d'agent : $CHOIX"; }
  echo; echo "## Relecture"; echo
  case_si "$([ "${BASE##*/}" = develop ] && echo 1 || echo 0)" "Base \`develop\` (jamais \`main\`)"
  case_si 0 "CI verte"
  case_si 0 "Une personne relit et fusionne — l'agent ne fusionne jamais"
  [ -n "$SIGNATURE" ] && { echo; printf '%s\n' "$SIGNATURE"; }
} > "$CORPS"

# --- Commentaire de traitement de l'issue (skill integration-git) ---------------------------------------
{
  echo "## Traitement — PR #${PR:-<n>}"
  fait="$RESUME"
  [ -n "$fait" ] || fait="$OBJET"
  [ -n "$fait" ] || fait="$(printf '%s ; ' "${SUJETS[@]}" | sed 's/ ; $//')"
  echo "**Fait** : $fait"
  liste="$(printf '`%s`, ' "${FICHIERS[@]:0:15}" | sed 's/, $//')"
  ((${#FICHIERS[@]} > 15)) && liste+=" et $((${#FICHIERS[@]} - 15)) autre(s)"
  echo "**Fichiers** : $liste"
  if ((bilan_ok)); then
    tests="$(grep -E '^- \[[ x]\] ' "$BILAN" | sed -E 's/^- \[x\] //; s/^- \[ \] //; s/ \([0-9]+ s\)$//' | paste -sd ';' | sed 's/;/ ; /g')"
    non="$(sed -n '/^Non exécuté/,$p' "$BILAN" | grep -E '^- ' | sed 's/^- //' | paste -sd ';' | sed 's/;/ ; /g')"
    echo "**Tests** : $tests${non:+ ; non exécuté : $non}"
  else
    echo "**Tests** : non exécuté : aucun bilan au commit \`$SHA\` ; vérifié par la CI"
  fi
  echo "**Choix d'agent** : ${CHOIX:-aucun choix structurant}"
  echo "**Reste à faire / limites** : ${RESTE:-néant}"
  echo "<sub>🤖 Produit par **$AGENT** ($OUTIL), $(date +%d/%m/%Y).</sub>"
} > "$COMMENTAIRE"

echo "Corps de PR : $CORPS"
echo "Commentaire d'issue : $COMMENTAIRE"
[ -z "$OBJET" ] && echo "À compléter : rubrique « Objet » (option --objet)."
echo "À cocher après lecture du diff : rubrique « Données personnelles (RGPD) »."
for a in "${alertes[@]}"; do echo "ALERTE : $a"; done
echo "Publication (après relecture) :"
echo "  gh api repos/<propriétaire>/<dépôt>/pulls -f title='…' -f head=\"\$(git branch --show-current)\" -f base=develop -F body=@$CORPS"
echo "  gh api repos/<propriétaire>/<dépôt>/issues/$ISSUE/comments -F body=@$COMMENTAIRE"
((bilan_ok && invariants_ok && !bilan_echec))
