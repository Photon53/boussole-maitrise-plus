#!/usr/bin/env bash
# Issue #297 — Environnement de session à jour (Claude)
#
# Hook SessionStart des sessions cloud Claude Code. Un conteneur réutilisé garde le .venv et le
# node_modules de sa création : ils ne suivent plus les manifestes (#297). Ce hook réinstalle les
# dépendances Python ou npm **seulement** si un fichier qui décide de l'installation a changé depuis
# la dernière installation réussie (empreintes SHA-256 rangées dans le dossier installé, donc ignorées
# par Git). Sur un poste local, il ne fait rien : scripts/preparer-environnement.sh reste la référence.
# Mêmes commandes que .github/workflows/ci.yml. Aucune base, aucun identifiant cloud, aucun secret.
set -euo pipefail

[ "${CLAUDE_CODE_REMOTE:-}" = "true" ] || exit 0
cd "${CLAUDE_PROJECT_DIR:-$(dirname "$0")/../..}"

# --- Python : moteur et API, installés en mode éditable dans .venv -------------------------------
empreintes_py=.venv/.session-start.sha256
if ! sha256sum --check --status "$empreintes_py" 2>/dev/null; then
  rm -f "$empreintes_py"
  echo "session-start : installation des dépendances Python (.venv)…" >&2
  [ -x .venv/bin/python ] || python3 -m venv .venv
  .venv/bin/python -m pip install --quiet --upgrade pip
  .venv/bin/python -m pip install --quiet -e "./engine[dev]" -e "./api[dev]"
  sha256sum .claude/hooks/session-start.sh engine/pyproject.toml api/pyproject.toml > "$empreintes_py"
fi

# --- Front : web/node_modules -------------------------------------------------------------------
empreintes_web=web/node_modules/.session-start.sha256
if ! sha256sum --check --status "$empreintes_web" 2>/dev/null; then
  rm -f "$empreintes_web"
  echo "session-start : installation des dépendances npm (web)…" >&2
  (cd web && npm ci --no-audit --no-fund --loglevel=error)  # ci : ne réécrit jamais package-lock.json
  sha256sum .claude/hooks/session-start.sh web/package.json web/package-lock.json > "$empreintes_web"
fi
