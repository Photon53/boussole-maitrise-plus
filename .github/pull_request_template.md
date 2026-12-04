<!-- Modèle de pull request — voir AGENTS.md § 4. Base : develop, jamais main.
     Agents : `bash scripts/controles-pr.sh` puis `bash scripts/preparer-pr.sh <issue> --objet "…"` remplissent ce modèle
     (skill integration-git) ; ne cocher à la main que ce qu'aucun script ne prouve (RGPD, migration relue). -->

## Issue liée

<!-- `Refs #N` par défaut. `Closes #N` ne ferme rien à la fusion dans `develop` : une personne ferme l'issue. -->

Refs #

## Objet

<!-- Ce que fait la PR, et ce qu'elle ne fait pas. Une PR = une issue, petite et relisible. -->

## Tests lancés

<!-- Bilan de `bash scripts/controles-pr.sh` (commandes des jobs CI concernés, résultats), ou commandes de la skill
     `controles-ci` avec leur résultat. Jamais coché sans résultat : sinon « non exécuté », raison, job CI, PR en brouillon. -->

## Contrôles automatiques

<!-- `bash scripts/verifier-diff.sh`, rejoué par le job CI « Invariants du diff » : aucun fichier de `sources/` ni secret,
     aucun `eval`/`exec`/`subprocess` dans `api/` ou `engine/`, moteur pur, `sa.false()` et tête Alembic unique, aucun
     contenu supprimé, commits avec `Agent:` et `Refs:`, en-tête des fichiers créés. Contenu : `python -m app.contenu verifier`. -->

- [ ] `verifier-diff.sh` sans échec

## Migration de base de données

- [ ] Aucune migration
- [ ] Migration fournie et relue à la main — nom : `…`

## Données personnelles (RGPD)

<!-- Jugé à la lecture du diff : aucun script ne le prouve. -->

- [ ] Aucune donnée personnelle nouvelle ; aucun nom de famille ni e-mail d'enfant ou d'élève (RGPD-1, AGENTS.md § 3)
- [ ] Sinon : données décrites dans `docs/RGPD.md` et décision tracée dans `docs/DECISIONS.md`

## Agent IA

- [ ] PR produite ou assistée par un agent — nom réel de l'agent (jamais celui d'un autre) :
- [ ] Commentaire de traitement posté sur l'issue (modèle : skill `integration-git`)

## Relecture

- [ ] Base `develop` (jamais `main`)
- [ ] CI verte
- [ ] Une personne relit et fusionne — l'agent ne fusionne jamais
