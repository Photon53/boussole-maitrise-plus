#!/usr/bin/env bash
# Issue #297 — Banc de scripts/preparer-pr.sh, dépôts Git temporaires (Claude)
# Usage : bash scripts/tests/test-preparer-pr.sh
set -Euo pipefail
ICI="$(cd "$(dirname "$0")" && pwd)"
RACINE="$ICI/../.."
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
reussis=0; echecs=0
export GIT_AUTHOR_NAME=banc GIT_AUTHOR_EMAIL=banc@exemple.invalid GIT_COMMITTER_NAME=banc GIT_COMMITTER_EMAIL=banc@exemple.invalid
TRACE=$'\n\nAgent: Banc\nRefs: #7'

verif() { if eval "$2"; then reussis=$((reussis + 1)); else echecs=$((echecs + 1)); echo "ÉCHEC : $1" >&2; fi; }

nouveau_depot() {   # dépôt avec le vrai modèle de PR et les vrais scripts, une branche « travail » d'un commit
  D="$T/$1"; mkdir -p "$D/scripts" "$D/.github" "$D/api/migrations/versions" "$D/engine"; cd "$D"
  git init -q -b develop
  cp "$RACINE/scripts/verifier-diff.sh" "$RACINE/scripts/preparer-pr.sh" scripts/
  cp "$RACINE/.github/pull_request_template.md" .github/
  printf "revision: str = '0001'\ndown_revision: str | None = None\n" > api/migrations/versions/0001_a.py
  git add -A && git commit -qm "initial (#7)$TRACE"
  git update-ref refs/remotes/origin/develop HEAD
  git checkout -q -b travail
  printf '# Issue #7 — Outil (Banc)\nx = 1\n' > engine/outil.py
  git add -A && git commit -qm "feat(moteur): outil (#7)$TRACE"
  export JOURNAUX="$D/journaux"; mkdir -p "$JOURNAUX"
}
bilan() {   # bilan <ligne de contrôle> : bilan de controles-pr.sh au SHA courant
  printf 'Contrôles lancés par `bash scripts/controles-pr.sh` sur `%s` (base `origin/develop`) :\n\n%s\n' \
    "$(git rev-parse --short HEAD)" "$1" > "$JOURNAUX/controles-pr.md"
}
lancer() { sortie="$(bash scripts/preparer-pr.sh "$@" 2>&1)"; code=$?; corps="$(cat "$JOURNAUX/pr-corps.md" 2>/dev/null)"; com="$(cat "$JOURNAUX/issue-commentaire.md" 2>/dev/null)"; }

# 1. Sans bilan : textes produits, alerte, code 1.
nouveau_depot sans-bilan; lancer 7
verif "sans bilan : code 1" '[ "$code" -eq 1 ]'
verif "sans bilan : alerte" 'grep -q "ALERTE : bilan absent" <<<"$sortie"'
verif "sans bilan : non exécuté" 'grep -q "^Non exécuté : aucun bilan" <<<"$corps"'
verif "Refs de l'issue" 'grep -qx "Refs #7" <<<"$corps"'
verif "rubriques du modèle de PR toutes présentes" \
  '! grep -E "^## " .github/pull_request_template.md | while read -r t; do grep -qxF "$t" <<<"$corps" || echo "$t"; done | grep -q .'

# 2. Bilan au SHA courant, objet et choix fournis : code 0, bilan repris dans la PR et dans l'issue.
nouveau_depot avec-bilan; bilan '- [x] `(cd engine && pytest -q)` → 3 passed (1 s)'
lancer 7 --objet "Ajoute l'outil." --choix "aucun" --pr 12
verif "avec bilan : code 0" '[ "$code" -eq 0 ]'
verif "bilan repris dans la PR" 'grep -qF "3 passed (1 s)" <<<"$corps"'
verif "objet repris" 'grep -qx "Ajoute l'"'"'outil." <<<"$corps"'
verif "commentaire : numéro de PR" 'grep -qx "## Traitement — PR #12" <<<"$com"'
verif "commentaire : tests sans durée" 'grep -qF "**Tests** : \`(cd engine && pytest -q)\` → 3 passed" <<<"$com" && ! grep -qF "(1 s)" <<<"$com"'
verif "commentaire : fait = objet" 'grep -qF "**Fait** : Ajoute l" <<<"$com"'
verif "invariants cochés sur preuve" 'grep -qF -- "- [x] \`verifier-diff.sh\` sans échec" <<<"$corps"'
verif "RGPD jamais cochée" 'grep -qF -- "- [ ] Aucune donnée personnelle nouvelle" <<<"$corps"'
verif "CI jamais cochée" 'grep -qF -- "- [ ] CI verte" <<<"$corps"'

# 2 bis. Résumé court pour l'issue, signature de l'outil (option, puis variable d'environnement).
nouveau_depot signature; bilan '- [x] ok'
lancer 7 --objet "Objet long de la PR." --resume "Résumé court." --signature $'🤖 Signé\n\nhttps://exemple.invalid/session'
verif "résumé dans l'issue" 'grep -qxF "**Fait** : Résumé court." <<<"$com"'
verif "objet long gardé dans la PR" 'grep -qxF "Objet long de la PR." <<<"$corps" && ! grep -qF "Résumé court." <<<"$corps"'
verif "signature en fin de PR, sur plusieurs lignes" '[ "$(tail -n 1 <<<"$corps")" = "https://exemple.invalid/session" ] && grep -qxF "🤖 Signé" <<<"$corps"'
verif "signature absente de l'issue" '! grep -qF "Signé" <<<"$com"'
PREPARER_PR_SIGNATURE="Signature par variable" lancer 7
verif "signature par variable d'environnement" '[ "$(tail -n 1 <<<"$corps")" = "Signature par variable" ]'
lancer 7
verif "sans signature : fin sur la rubrique Relecture" 'grep -qF "fusionne jamais" <<<"$(tail -n 1 <<<"$corps")"'

# 3. Bilan périmé (autre SHA) : refusé.
nouveau_depot perime; bilan '- [x] ok'; echo y > engine/y.py; printf '# Issue #7 — Y (Banc)\n' > engine/y.py
git add -A && git commit -qm "feat: y (#7)$TRACE"; lancer 7
verif "bilan d'un autre commit refusé" '[ "$code" -eq 1 ] && grep -q "autre commit" <<<"$sortie"'

# 4. Bilan avec ÉCHEC : brouillon demandé.
nouveau_depot echec; bilan '- [ ] `npm test` → **ÉCHEC** (code 1, journal `x.log`)'; lancer 7
verif "échec du bilan signalé" '[ "$code" -eq 1 ] && grep -q "brouillon" <<<"$sortie"'

# 5. Migration ajoutée : case non cochée, nom donné, alerte.
nouveau_depot migration; bilan '- [x] ok'
printf '"""Migration (#7)."""\nrevision: str = '"'0002'"'\ndown_revision: str | None = '"'0001'"'\n' > api/migrations/versions/0002_b.py
git add -A && git commit -qm "feat: m (#7)$TRACE"; bilan '- [x] ok'; lancer 7
verif "migration : case à relire non cochée" 'grep -qF -- "- [ ] Migration fournie et relue à la main — nom : \`0002_b.py\`" <<<"$corps"'
verif "migration : alerte" 'grep -q "relire à la main" <<<"$sortie"'

# 6. Commit sans traçabilité : cases non cochées, code 1.
nouveau_depot trace; echo z > notes.txt; git add -A && git commit -qm "docs: notes (#7)"; bilan '- [x] ok'; lancer 7
verif "invariants en échec : case non cochée" '[ "$code" -eq 1 ] && grep -qF -- "- [ ] \`verifier-diff.sh\` sans échec" <<<"$corps"'

# 7. Appel invalide.
nouveau_depot invalide; lancer; verif "issue absente : code 2" '[ "$code" -eq 2 ]'

echo "test-preparer-pr : $reussis réussi(s), $echecs échec(s)."
((echecs == 0))
