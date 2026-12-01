# DEV-A1 à A8

- Rubrique : prises-pipeline-dev
- Rang : 10
- Date : 2026-11-11
- Décision : Huit arbitrages d'architecture du pipeline : isolation DEV par surcharge Compose, rollback conditionné aux révisions Alembic réelles et aux données, manifestes immuables et pointeur conditionnel dans GCS, rétention Artifact Registry en simulation, fenêtre sans écriture pour sauvegarde et migration, contrôle de version par `docker inspect`, comptes WIF séparés par workflow, réutilisation CI seulement sur le SHA exact
- Conséquence : Structure des PR 1 à 4 du ticket
- Source : #65, « Arbitrage après revue du 11/11 »
