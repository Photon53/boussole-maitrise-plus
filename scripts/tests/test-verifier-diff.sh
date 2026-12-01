#!/usr/bin/env bash
# Issue #297 — Banc de scripts/verifier-diff.sh, dépôts Git temporaires (Claude)
# Usage : bash scripts/tests/test-verifier-diff.sh
set -Euo pipefail
ICI="$(cd "$(dirname "$0")" && pwd)"
SCRIPT="$ICI/../verifier-diff.sh"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
reussis=0; echecs=0
export GIT_AUTHOR_NAME=banc GIT_AUTHOR_EMAIL=banc@exemple.invalid GIT_COMMITTER_NAME=banc GIT_COMMITTER_EMAIL=banc@exemple.invalid
TRACE=$'\n\nAgent: Banc\nRefs: #1'

# Dépôt minimal avec origin/develop, puis une branche « travail ». Le script est copié dans scripts/.
nouveau_depot() {
  D="$T/$1"; mkdir -p "$D/scripts" "$D/api/migrations/versions" "$D/engine" "$D/contenu/2nde"; cd "$D"
  git init -q -b develop
  cp "$SCRIPT" scripts/
  printf "revision: str = '0001'\ndown_revision: str | None = None\n" > api/migrations/versions/0001_a.py
  printf -- "- id: q1\n- id: q2\n" > contenu/2nde/a.yaml
  git add -A && git commit -qm "initial (#1)$TRACE"
  git update-ref refs/remotes/origin/develop HEAD
  git checkout -q -b travail
}
commit() { git add -A && git commit -qm "$1"; }
lancer() { sortie="$(bash scripts/verifier-diff.sh 2>&1)"; code=$?; }
attendu() {   # attendu <libellé> <code attendu> [motif attendu dans la sortie]
  if [ "$code" -eq "$2" ] && { [ -z "${3:-}" ] || grep -qF -- "$3" <<<"$sortie"; }; then
    reussis=$((reussis + 1))
  else
    echecs=$((echecs + 1)); printf 'ÉCHEC : %s (code %s)\n%s\n' "$1" "$code" "$sortie" >&2
  fi
}

nouveau_depot vide;        lancer; attendu "branche sans changement" 0 "Aucun changement"

nouveau_depot propre
printf '# Issue #2 — Outil (Banc)\nx = 1\n' > engine/outil.py
commit "feat(moteur): outil (#2)$TRACE"; lancer; attendu "diff conforme" 0 "0 échec"

nouveau_depot secret;      echo X=1 > .env;               commit "chore: env (#2)$TRACE"; lancer; attendu ".env refusé" 1 "fichier d'environnement"
nouveau_depot exemple;     echo X= > .env.example;        commit "chore: env (#2)$TRACE"; lancer; attendu ".env.example accepté" 0
nouveau_depot sources;     mkdir sources; echo x > sources/p.jpg; commit "chore: s (#2)$TRACE"; lancer; attendu "sources/ refusé" 1 "droit d'auteur"
nouveau_depot referentiel; mkdir -p referentiels/sources; echo x > referentiels/sources/bo.txt; commit "chore: s (#2)$TRACE"; lancer; attendu "referentiels/sources accepté" 0
nouveau_depot tfstate;     echo '{}' > terraform.tfstate; commit "chore: t (#2)$TRACE"; lancer; attendu "tfstate refusé" 1 "Terraform"

nouveau_depot eval
printf '# Issue #2 — X (Banc)\nr = eval("1+1")\n' > engine/x.py; commit "feat: x (#2)$TRACE"; lancer; attendu "eval refusé" 1 "appel interdit"
nouveau_depot subprocess
mkdir -p api/app; printf '# Issue #2 — X (Banc)\nimport subprocess\n' > api/app/x.py; commit "feat: x (#2)$TRACE"; lancer; attendu "subprocess refusé" 1 "appel interdit"
nouveau_depot methode
printf '# Issue #2 — X (Banc)\nmotif.exec(texte)  # méthode, pas la fonction\n' > engine/x.py; commit "feat: x (#2)$TRACE"; lancer; attendu "méthode .exec acceptée" 0
nouveau_depot impur
printf '# Issue #2 — X (Banc)\nfrom sqlalchemy import select\n' > engine/x.py; commit "feat: x (#2)$TRACE"; lancer; attendu "moteur impur refusé" 1 "ARCH-1"

nouveau_depot booleen
printf '"""Migration (#2)."""\nrevision: str = '"'0002'"'\ndown_revision: str | None = '"'0001'"'\ndefault = sa.text('"'0'"')\n' > api/migrations/versions/0002_b.py
commit "feat: m (#2)$TRACE"; lancer; attendu "sa.text('0') refusé" 1 "sa.false()"
nouveau_depot tetes
printf '"""Migration (#2)."""\nrevision: str = '"'0002'"'\ndown_revision: str | None = None\n' > api/migrations/versions/0002_b.py
commit "feat: m (#2)$TRACE"; lancer; attendu "deux têtes Alembic refusées" 1 "une seule tête"
nouveau_depot tete
printf '"""Migration (#2)."""\nrevision: str = '"'0002'"'\ndown_revision: str | None = '"'0001'"'\n' > api/migrations/versions/0002_b.py
commit "feat: m (#2)$TRACE"; lancer; attendu "une tête acceptée" 0

nouveau_depot suppression; git rm -q contenu/2nde/a.yaml; commit "chore: c (#2)$TRACE"; lancer; attendu "contenu supprimé refusé" 1 "s'archive"
nouveau_depot deplacement; git mv contenu/2nde/a.yaml contenu/2nde/b.yaml; commit "chore: c (#2)$TRACE"; lancer; attendu "contenu déplacé accepté" 0
nouveau_depot question;    printf -- "- id: q1\n" > contenu/2nde/a.yaml; commit "chore: c (#2)$TRACE"; lancer; attendu "question retirée signalée" 0 "AVERTISSEMENT"

nouveau_depot trace;  echo x > notes.txt; commit "docs: notes (#2)"; lancer; attendu "commit sans Agent: refusé" 1 "Agent:"
nouveau_depot sujet;  echo x > notes.txt; commit "notes$TRACE"; lancer; attendu "sujet hors format signalé" 0 "hors format"
nouveau_depot entete; printf 'x = 1\n' > engine/y.py; commit "feat: y (#2)$TRACE"; lancer; attendu "fichier créé sans en-tête refusé" 1 "en-tête"
nouveau_depot css;    mkdir -p web; printf 'a { color: #333; }\n' > web/x.css; commit "feat: y (#2)$TRACE"; lancer; attendu "couleur CSS n'est pas un en-tête" 1 "en-tête"

# Registre des décisions (#297) : fichier ajouté sans régénérer le registre → échec ; régénéré → accepté.
registre() {
  mkdir -p docs/decisions; cp "$ICI/../decisions.py" scripts/
  printf '# Registre\n\n<!-- decisions prises : Id | Date | Décision -->\n<!-- /decisions -->\n' > docs/DECISIONS.md
}
nouveau_depot decision-perimee; registre
printf '# ARCH-1\n\n- Rubrique : prises\n- Date : 2026-01-01\n- Décision : d\n' > docs/decisions/arch-1.md
commit "docs: d (#2)$TRACE"; lancer; attendu "registre périmé refusé" 1 "registre des décisions"
nouveau_depot decision-ok; registre
printf '# ARCH-1\n\n- Rubrique : prises\n- Date : 2026-01-01\n- Décision : d\n' > docs/decisions/arch-1.md
python3 scripts/decisions.py index >/dev/null; commit "docs: d (#2)$TRACE"; lancer; attendu "registre régénéré accepté" 0 "0 échec"
nouveau_depot decision-inconnue; registre
printf '# ARCH-1\n\n- Rubrique : inexistante\n' > docs/decisions/arch-1.md
commit "docs: d (#2)$TRACE"; lancer; attendu "rubrique inconnue refusée" 1 "rubrique absente"

nouveau_depot base; echo x > notes.txt; commit "docs: n (#2)$TRACE"
sortie="$(bash scripts/verifier-diff.sh --base inexistante 2>&1)"; code=$?; attendu "base inconnue" 2 "introuvable"

echo "test-verifier-diff : $reussis réussi(s), $echecs échec(s)."
((echecs == 0))
