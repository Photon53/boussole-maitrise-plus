# DEV-D2

- Rubrique : prises-pipeline-dev
- Rang : 30
- Date : 2026-11-12
- Décision : Retirer les liaisons IAM historiques du bucket via Terraform, en PR séparée (3a), **option A** : conserver uniquement `projectOwner` → `legacyBucketOwner`
- Conséquence : Fait : #71 appliquée, politique vérifiée, PLAN `No changes`
- Source : #65, #71
