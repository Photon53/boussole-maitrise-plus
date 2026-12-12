---
name: controles-ci
description: Commandes exactes de la CI à lancer en local, bancs simulés autorisés, tests ciblés pendant le développement et lecture économe des journaux. À charger avant de lancer des tests ou d'analyser un échec de CI.
---
<!-- Issue #252 — Économie de contexte et intégration (Claude) -->

# Contrôles et CI

`.github/workflows/ci.yml` fait foi ; si cette liste s'en écarte, corriger cette skill dans la même PR.
Toutes les commandes se lancent depuis la racine, dans `.venv` (`bash scripts/preparer-environnement.sh` l'installe).
Versions, comme `ci.yml` : Python **3.12** (`.python-version`) et Node **24.15** ou plus récent en 24.x (`.nvmrc`,
`engines` de `web/package.json`) ; sous Node 20, Vitest et jsdom ne démarrent pas (#224).

## Pendant le développement : ciblé

- Python : `(cd api && pytest -q tests/test_<sujet>.py -x)` ; moteur : `(cd engine && pytest -q -k <motif>)`.
- Front : `(cd web && npx vitest run src/<dossier>/<Composant>.test.jsx)`.
- Pas de suite complète à chaque modification ; pas de relance d'un test inchangé.

## Avant de pousser pour relecture : complet

`bash scripts/controles-pr.sh` lance les commandes du tableau ci-dessous **concernées par les fichiers modifiés** (commits depuis `origin/develop`, arbre de travail, fichiers non suivis), chacune par `resume-commande.sh`, avec sa durée, et écrit dans `${JOURNAUX:-/tmp/journaux}/controles-pr.md` le bilan à coller tel quel dans « Tests lancés » (réussis, échecs avec journal, non exécutés avec raison et job CI). Options : `--tout` (tous les jobs), `--recette` (recette Français dans Chromium), `--base <réf>`. Code 1 au moindre échec. Lancer les commandes à la main seulement pour reproduire un échec.

| Job CI | Commandes |
|---|---|
| Moteur, API et contenu | `(cd api && python -m app.contenu verifier)` · `(cd engine && pytest -q)` · `(cd api && pytest -q -n auto -W ignore::DeprecationWarning)` |
| Invariants du diff (PR vers `develop`) | `bash scripts/tests/test-verifier-diff.sh` · `bash scripts/verifier-diff.sh` |
| Front | `(cd web && npm audit --omit=dev --audit-level=high)` · `(cd web && npm test)` · `(cd web && npm run build)` |
| Terraform DEV et bancs (si `infrastructure/`, `scripts/`, `deploy/` changent) | `(cd infrastructure/terraform/dev && terraform fmt -check -recursive && terraform init -input=false -backend=false && terraform validate)` · `for f in scripts/*.sh deploy/*.sh infrastructure/terraform/dev/*.sh; do bash -n "$f"; done` · `bash scripts/test-dev-publier-version.sh` · `bash deploy/vm/tests/test-boussole-dev-sync.sh` (blocs en parallèle, ≈ 1 min ; `BANC_PARALLELE=1` : séquentiel, ≈ 4 min) · `bash deploy/vm/tests/test-refus-deploiement-manuel.sh` · `bash scripts/tests/test-controle-acces-sauvegardes.sh` · `EXIGER_AGE=1 bash deploy/sauvegarde/tests/test-sauvegarde-prod.sh` (vrai `age` requis) |

Hors CI pour l'instant (l'ajout au workflow demande une issue dédiée, AGENTS.md § 2), mais lancé par `controles-pr.sh` si `deploy/` change : `bash deploy/exploitation/tests/test-exploitation.sh` (banc de `deploy/exploitation.sh`, faux `docker`).
| Recette Français, `recette-francais.yml` (PR touchant `api/`, `engine/`, `web/src/`, `web/package*.json`, `contenu/francais/`, `scripts/recette/`) | job « Contrat » : `(cd api && pytest -q tests/test_francais.py)` (déjà inclus dans la suite API) · job « navigateur » : `ACCESSIBILITE=1 bash scripts/recette/pile-locale.sh rapports/recette-francais` (Chromium, base SQLite jetable ; rapport, captures et audit axe en artefact `recette-francais-navigateur`, 14 jours ; l'audit axe est informatif) |

Invariants du diff (avant toute PR) : `bash scripts/verifier-diff.sh` contrôle, sur `origin/develop...HEAD`, les fichiers interdits (secrets, `sources/`, bases), `eval`/`exec`/`subprocess` et imports FastAPI/SQLAlchemy ajoutés dans `engine/` ou `api/`, `sa.text('0')` et tête Alembic unique, contenu supprimé, lignes `Agent:`/`Refs:` des commits, en-tête des fichiers créés. Code 1 = au moins un ÉCHEC ; les AVERTISSEMENTS sont à lire, pas à masquer. La case « Contrôles automatiques » du modèle de PR se coche sur son résultat, sans relire le diff à la main. Banc : `bash scripts/tests/test-verifier-diff.sh`.

Session cloud : le hook `SessionStart` (`.claude/hooks/session-start.sh`) réinstalle `.venv` et `web/node_modules` si un manifeste a changé ; ne pas réinstaller à la main avant d'avoir constaté un échec (#297).

Hors CI, à lancer si le sujet est touché : `bash scripts/tests/test-synchroniser-branche.sh` (script de synchronisation),
et, si le parcours Français peut changer, `ACCESSIBILITE=1 bash scripts/recette/pile-locale.sh` (même commande que le job « navigateur », skill `recette-accessibilite`).

Inventaires : `test_inventaire_du_depot_a_jour` et `test_inventaire_des_corriges_a_jour` échouent s'ils sont
périmés ; corriger par `(cd api && python -m app.contenu inventaire)` et `(cd api && python -m app.contenu corrections)`.

## Journaux : peu de contexte, aucun échec masqué

`bash scripts/resume-commande.sh <nom> <commande…>` garde le journal complet dans `${TMPDIR:-/tmp}/journaux/<nom>.log`,
n'affiche que la dernière ligne en cas de succès et les lignes d'erreur plus la fin du journal en cas d'échec, et
**renvoie le code de retour de la commande**. Ne jamais tronquer par `| tail` sans conserver le code de retour
(`set -o pipefail` ou ce script). Lire un journal par `grep -n` ciblé, pas en entier, et une seule fois.

Échec en CI : lire d'abord le job en échec seulement (`get_job_logs` avec `failed_only`, peu de lignes de fin),
reproduire en local avec le test ciblé, corriger, puis pousser une seule fois.

## Test impossible en local

Ne jamais le cocher : PR en brouillon, « non exécuté », raison, job CI qui le vérifiera ; relecture demandée
seulement une fois la CI verte.
