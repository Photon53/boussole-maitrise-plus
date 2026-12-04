# SEC-D4

- Rubrique : prises-securite-rgpd
- Rang : 60
- Date : 2026-11-15
- Décision : **Sauvegardes de production** (GCP et Oracle) : une archive par nuit et avant chaque déploiement, chiffrée avec `age` pour des **clés publiques** (clé principale + clé de secours, privées hors VM), copiée dans un **bucket GCS dédié** par un compte de service qui ne peut que créer des objets ; **rétention 60 jours** ; restauration de contrôle isolée chaque trimestre
- Conséquence : `deploy/sauvegarde-prod.sh`, timer systemd, `docs/exploitation/technique.md` T-04/T-05 ; durée de 60 jours à confirmer avec le DPO (`docs/RGPD.md`)
- Source : #8 (décision du propriétaire)
