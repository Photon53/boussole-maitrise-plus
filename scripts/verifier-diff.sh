#!/usr/bin/env bash
# Issue #297 — Contrôle automatique du diff d'une branche (Claude)
#
# Vérifie, sur les commits de la branche courante absents de la base (par défaut origin/develop), les
# invariants d'AGENTS.md § 2 à § 4 qu'un agent cochait jusqu'ici à la main dans le modèle de PR.
# Lecture seule : aucune écriture, aucun réseau, aucun identifiant ; sorties courtes, une ligne par problème.
#
#   bash scripts/verifier-diff.sh                  # base origin/develop
#   bash scripts/verifier-diff.sh --base <réf>     # autre base
#
# Code de retour : 0 si aucun ÉCHEC (les AVERTISSEMENTS ne bloquent pas), 1 sinon, 2 si l'appel est invalide.
# Ce script ne remplace pas la relecture : il ne juge ni la pédagogie, ni le RGPD d'un nouveau champ.
set -uo pipefail
cd "$(dirname "$0")/.."

BASE=origin/develop
while (($#)); do
  case "$1" in
    --base) BASE="${2:?--base attend une référence}"; shift 2 ;;
    -h|--help) sed -n '4,11p' "$0"; exit 0 ;;
    *) echo "Option inconnue : $1" >&2; exit 2 ;;
  esac
done
git rev-parse --verify -q "$BASE^{commit}" >/dev/null || { echo "Base introuvable : $BASE (git fetch origin develop ?)" >&2; exit 2; }

PLAGE="$BASE...HEAD"
echecs=0; avertissements=0
echec()         { echo "ÉCHEC : $*"; echecs=$((echecs + 1)); }
avertissement() { echo "AVERTISSEMENT : $*"; avertissements=$((avertissements + 1)); }

# Fichiers du diff, par statut (renommages détectés : un déplacement n'est pas une suppression).
mapfile -t FICHIERS  < <(git diff --name-only --diff-filter=d -M "$PLAGE")
mapfile -t AJOUTES   < <(git diff --name-only --diff-filter=A -M "$PLAGE")
mapfile -t SUPPRIMES < <(git diff --name-only --diff-filter=D -M "$PLAGE")
mapfile -t COMMITS   < <(git rev-list --no-merges "$BASE..HEAD")

if ((${#FICHIERS[@]} + ${#SUPPRIMES[@]} == 0)); then
  echo "Aucun changement par rapport à $BASE."; exit 0
fi

# Lignes ajoutées d'un ensemble de chemins (pathspec Git), sans les en-têtes du diff.
lignes_ajoutees() { git diff -U0 -M "$PLAGE" -- "$@" | grep -E '^\+' | grep -vE '^\+\+\+ ' ; }

# --- 1. Fichiers interdits (AGENTS.md § 2 : secrets, sources/, base locale) -------------------------
for f in "${FICHIERS[@]}"; do
  case "$f" in
    referentiels/sources/*) ;;
    sources/*|*/sources/*) echec "fichier de sources/ (droit d'auteur) : $f" ;;
  esac
  base_f="${f##*/}"
  case "$base_f" in
    .env.example|.env.exemple) ;;
    .env|.env.*)                       echec "fichier d'environnement (secret) : $f" ;;
    *.tfstate|*.tfstate.*|*.tfvars|tfplan|*.tfplan) echec "état ou variables Terraform : $f" ;;
    *.pem|*.key|*.p12|*.pfx|id_rsa*|id_ecdsa*|id_ed25519*) echec "clé ou certificat : $f" ;;
    *credentials*.json|*service-account*.json|application_default_credentials.json) echec "identifiant de compte de service : $f" ;;
    *.db|*.db-journal|*.sql|*.sql.gz|*.dump|*.pgdump|*.backup) echec "base ou sauvegarde de données : $f" ;;
  esac
done

# --- 2. Code interdit dans engine/ et api/ (AGENTS.md § 2, § 3) -------------------------------------
while IFS= read -r l; do
  echec "appel interdit ajouté dans engine/ ou api/ (eval, exec, os.system, subprocess) : ${l:1:120}"
done < <(lignes_ajoutees 'engine/*.py' 'api/*.py' \
          | grep -vE '^\+\s*#' \
          | grep -E '(^|[^A-Za-z0-9_.])(eval|exec)\s*\(|os\.system\s*\(|(^|[^A-Za-z0-9_])subprocess([^A-Za-z0-9_]|$)')

while IFS= read -r l; do
  echec "engine/ doit rester pur (ni FastAPI ni SQLAlchemy, ARCH-1) : ${l:1:120}"
done < <(lignes_ajoutees 'engine/*.py' | grep -E '^\+\s*(from|import)\s+(fastapi|sqlalchemy|starlette|alembic)\b')

# --- 3. Migrations Alembic (ARCH-2) -----------------------------------------------------------------
while IFS= read -r l; do
  echec "migration : sa.text('0') refusé par PostgreSQL, utiliser sa.false() : ${l:1:120}"
done < <(lignes_ajoutees 'api/migrations/*.py' | grep -E "sa\.text\(\s*['\"][01]['\"]\s*\)")

if printf '%s\n' "${FICHIERS[@]}" | grep -qE '^api/migrations/versions/.*\.py$'; then
  tetes="$(python3 -I - <<'PY'
import re
from pathlib import Path
revs, parents = set(), set()
for p in Path("api/migrations/versions").glob("*.py"):
    t = p.read_text(encoding="utf-8")
    r = re.search(r"^revision\s*(?::[^=]*)?=\s*['\"]([^'\"]+)['\"]", t, re.M)
    d = re.search(r"^down_revision\s*(?::[^=]*)?=\s*(.+)$", t, re.M)
    if r:
        revs.add(r.group(1))
    if d:
        parents.update(re.findall(r"['\"]([^'\"]+)['\"]", d.group(1)))
print(" ".join(sorted(revs - parents)))
PY
)"
  [ "$(wc -w <<<"$tetes")" -eq 1 ] || echec "Alembic doit avoir une seule tête, trouvé : ${tetes:-aucune} (renuméroter la migration de la branche, skill integration-git)"
fi
if printf '%s\n' "${FICHIERS[@]}" | grep -qE '^api/app/db/models\.py$' \
   && ! printf '%s\n' "${AJOUTES[@]}" | grep -qE '^api/migrations/versions/'; then
  avertissement "api/app/db/models.py modifié sans nouvelle migration : vérifier qu'aucune colonne ni table ne change (ARCH-2)"
fi

# --- 4. Contenus : une question ne se supprime jamais (ARCH-3) --------------------------------------
for f in "${SUPPRIMES[@]}"; do
  case "$f" in
    contenu/*.yaml) echec "fichier de contenu supprimé : $f (une question s'archive : archivee)" ;;
  esac
done
while IFS= read -r l; do
  avertissement "ligne « id: » retirée d'un contenu, vérifier qu'aucune question n'est supprimée : ${l:1:80}"
done < <(git diff -U0 -M "$PLAGE" -- 'contenu/*.yaml' | grep -E '^-\s*-?\s*id:' | grep -vE '^--- ')

# --- 5. Traçabilité des commits (AGENTS.md § 4) -----------------------------------------------------
for c in "${COMMITS[@]}"; do
  auteur="$(git log -1 --format=%an "$c")"
  [[ "$auteur" == *"[bot]" ]] && continue
  sujet="$(git log -1 --format=%s "$c")"
  corps="$(git log -1 --format=%B "$c")"
  court="${c:0:8} « ${sujet:0:60} »"
  grep -qE '^Agent: *[^ ]' <<<"$corps" || echec "commit sans ligne « Agent: » : $court"
  grep -qE '^Refs: *#[0-9]+' <<<"$corps" || echec "commit sans ligne « Refs: #N » : $court"
  grep -qE '^[a-z]+(\([^)]+\))?!?: .+ \(#[0-9]+\)$' <<<"$sujet" \
    || avertissement "sujet hors format « type(portée): description (#N) » : $court"
done

# --- 6. En-tête des fichiers source créés (AGENTS.md § 4) -------------------------------------------
for f in "${AJOUTES[@]}"; do
  case "$f" in
    contenu/*|*/package-lock.json|docs/CONTENU-INVENTAIRE.md|docs/audit/CORRIGES-INVENTAIRE.md) continue ;;
    *.py|*.sh|*.js|*.jsx|*.mjs|*.ts|*.tsx|*.css|*.tf|*.ps1|*.yml|*.yaml|Dockerfile*) ;;
    *) continue ;;
  esac
  motif='[Ii]ssue #[0-9]+'
  [[ "$f" == api/migrations/versions/* ]] && motif='#[0-9]+'   # migration : référence dans la docstring
  head -n 15 "$f" 2>/dev/null | grep -qE "$motif" \
    || echec "fichier créé sans en-tête « Issue #N — Sujet (<Agent>) » dans ses 15 premières lignes : $f"
done

# --- 7. Rappels sans échec ---------------------------------------------------------------------------
if printf '%s\n' "${FICHIERS[@]}" "${SUPPRIMES[@]}" | grep -q '^\.github/workflows/'; then
  avertissement ".github/workflows/ modifié : une issue dédiée est exigée (AGENTS.md § 2)"
fi
if printf '%s\n' "${FICHIERS[@]}" | grep -qE '^(docs/CONTENU-INVENTAIRE\.md|docs/audit/CORRIGES-INVENTAIRE\.md)$' \
   && ! printf '%s\n' "${FICHIERS[@]}" | grep -q '^contenu/'; then
  avertissement "inventaire modifié sans changement de contenu/ : il est généré, ne pas l'éditer à la main"
fi
if printf '%s\n' "${FICHIERS[@]}" "${SUPPRIMES[@]}" | grep -qE '^(docs/decisions/|docs/DECISIONS\.md$|scripts/decisions\.py$)' \
   && [ -f scripts/decisions.py ]; then
  if ! sortie="$(python3 -I scripts/decisions.py verifier 2>&1)"; then
    echec "registre des décisions (python3 scripts/decisions.py verifier) : $(grep -v '^AVERTISSEMENT' <<<"$sortie" | tail -n 2 | tr '\n' ' ')"
  fi
  while IFS= read -r l; do avertissement "${l#AVERTISSEMENT : }"; done < <(grep '^AVERTISSEMENT' <<<"$sortie")
fi
if printf '%s\n' "${FICHIERS[@]}" | grep -q '^contenu/' && [ -x .venv/bin/python ]; then
  if ! sortie="$(cd api && ../.venv/bin/python -m app.contenu verifier 2>&1)"; then
    echec "contenu invalide (python -m app.contenu verifier) : $(tail -n 3 <<<"$sortie" | tr '\n' ' ')"
  fi
fi

# --- Bilan -------------------------------------------------------------------------------------------
echo "verifier-diff : ${#COMMITS[@]} commit(s), $((${#FICHIERS[@]} + ${#SUPPRIMES[@]})) fichier(s) contre $BASE — $echecs échec(s), $avertissements avertissement(s)."
((echecs == 0))
