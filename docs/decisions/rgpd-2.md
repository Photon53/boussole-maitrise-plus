# RGPD-2

- Rubrique : prises-securite-rgpd
- Rang : 30
- Date : 2026-11-19
- Décision : **Rédactions des élèves** (cadre du propriétaire pour le pilote) : usage limité à la correction et au suivi ; accès de l'élève et du professeur de sa classe (versions remises), aucun autre ; parents : bilan pédagogique, pas les textes ; conservation jusqu'au 31 août de l'année scolaire, 30 jours après le départ ; export et effacement sur demande (réponse sous un mois) ; sauvegardes : rotation de 30 jours si possible ; sujets fictifs recommandés. **Restent ouverts** : responsable de traitement, base légale, information des élèves et des parents (#183), vérification effective des protections
- Conséquence : `models.Redaction` (migration `0044`), `app/routes/redactions.py`, purge et export ; fermé tant que `PKP_REDACTION_ACTIVE` est faux ; détail dans `docs/RGPD.md` § 8
- Source : #179 (décision du propriétaire), #183
