# ARCH-11

- Rubrique : prises-architecture
- Date : 2026-12-07
- Décision : Code commercial de Boussole Soutien Scolaire dans ce dépôt (emplacement confirmé par le propriétaire le 07/12/2026), isolé dans les chemins de `api/app/soutien/PERIMETRE.md` ; le tronc commun ne l'importe jamais et le branche par configuration (`PKP_EXTENSIONS`, `app/extensions.py`) ; fermé par défaut (`BOUSSOLE_SOUTIEN_ACTIF`) ; tables futures dans une branche Alembic séparée (arbitrage d'agent, révisable, #338)
- Conséquence : Ces chemins sont exclus de tout transfert vers PKP Éducation (#229) ; `api/tests/soutien/test_soutien_isolation.py` échoue si un fichier commun importe ou nomme le module commercial
- Source : #338
