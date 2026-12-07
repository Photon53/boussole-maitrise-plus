<!-- Issue #338 — Périmètre du code commercial de Boussole Soutien Scolaire (Claude) -->
# Périmètre commercial : chemins exclus de PKP Éducation

Boussole Soutien Scolaire est l'activité commerciale de Boussole Maîtrise+ (décision ARCH-11). Son code vit dans ce
dépôt mais **ne doit jamais être transféré vers PKP Éducation** (invariant « PKP Éducation », `AGENTS.md` § 3).

## Chemins exclus de tout transfert vers PKP Éducation

Un chemin par ligne entre les marqueurs ; le test `api/tests/soutien/test_soutien_isolation.py` lit cette liste.

<!-- chemins-commerciaux:debut -->
api/app/soutien/
api/tests/soutien/
api/migrations/soutien/
web/src/soutien/
<!-- chemins-commerciaux:fin -->

## Règles

- Le tronc commun n'importe jamais ces chemins et ne nomme pas le module : il le branche par configuration
  (`PKP_EXTENSIONS=["app.soutien"]`, `app/extensions.py`). Le test d'isolation échoue sinon.
- Tables commerciales : branche Alembic séparée `api/migrations/soutien/` (étiquette `soutien`), créée avec la
  première table ; la chaîne de migrations commune reste transférable sans elle.
- Ouverture : `BOUSSOLE_SOUTIEN_ACTIF`, faux par défaut. En production, la variable et `PKP_EXTENSIONS` ne sont
  transmises par `deploy/docker-compose.yml` qu'après décision du propriétaire.
- Aucun prix, formule, durée ni identifiant de paiement codé en dur ; aucune activation de paiement réel sans
  autorisation explicite du propriétaire.
- Un fichier commun qui doit évoluer pour ce module (origine d'une demande, champ de profil) reste générique : il
  ne contient rien de commercial.
