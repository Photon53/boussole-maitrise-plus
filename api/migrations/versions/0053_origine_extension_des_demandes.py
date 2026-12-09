"""origine extension des demandes

Issue #340 — Origine « extension » d'une demande d'« Accueil et demandes » (Claude). Une demande peut être déposée
par un module facultatif branché par `PKP_EXTENSIONS` (ARCH-11) ; le module est nommé dans `details["module"]`.
Seule la contrainte de la colonne `demande_accueil.origine` change ; aucune donnée existante n'est transformée.
Retour en 0052 refusé tant que des demandes portent cette origine : elles se traitent ou s'effacent d'abord.

Revision ID: 0053
Revises: 0052
Create Date: 2026-12-07 22:00:00.000000
"""

from collections.abc import Sequence

from alembic import op


revision: str = '0053'
down_revision: str | None = '0052'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _origines(valeurs: tuple[str, ...]) -> None:
    liste = ", ".join(f"'{v}'" for v in valeurs)
    with op.batch_alter_table('demande_accueil', schema=None) as batch_op:
        batch_op.drop_constraint(op.f('ck_demande_accueil_origine'), type_='check')
        batch_op.create_check_constraint(op.f('ck_demande_accueil_origine'), f"origine IN ({liste})")


def upgrade() -> None:
    _origines(('formulaire-collaboration', 'saisie-admin', 'extension'))


def downgrade() -> None:
    connexion = op.get_bind()
    if connexion.exec_driver_sql("SELECT COUNT(*) FROM demande_accueil WHERE origine = 'extension'").scalar():
        raise RuntimeError("Des demandes d'origine « extension » existent : les traiter ou les effacer avant de revenir en 0052.")
    _origines(('formulaire-collaboration', 'saisie-admin'))
