"""quarantaine des associations

Issue #288 — Purge d'une association en deux temps, décision RGPD-5 (Claude) : export, quarantaine de 30 jours
(données inaccessibles mais restaurables), puis suppression définitive validée par un super administrateur.
Quatre colonnes facultatives sur `structure` ; aucune donnée existante n'est transformée.

Revision ID: 0055
Revises: 0054
Create Date: 2026-12-12 22:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = '0055'
down_revision: str | None = '0054'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table('structure', schema=None) as batch_op:
        batch_op.add_column(sa.Column('quarantaine_le', sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column('quarantaine_par_id', sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column('quarantaine_etat', sa.JSON(), nullable=True))
        batch_op.add_column(sa.Column('purgee_le', sa.DateTime(timezone=True), nullable=True))
        batch_op.create_foreign_key(
            batch_op.f('fk_structure_quarantaine_par_id_enseignant'), 'enseignant', ['quarantaine_par_id'], ['id'],
            ondelete='SET NULL',
        )


def downgrade() -> None:
    connexion = op.get_bind()
    if connexion.exec_driver_sql(
        "SELECT COUNT(*) FROM structure WHERE quarantaine_le IS NOT NULL OR purgee_le IS NOT NULL"
    ).scalar():
        raise RuntimeError("Une association est en quarantaine ou purgée : lever la quarantaine avant de revenir en 0054.")
    with op.batch_alter_table('structure', schema=None) as batch_op:
        batch_op.drop_constraint(batch_op.f('fk_structure_quarantaine_par_id_enseignant'), type_='foreignkey')
        batch_op.drop_column('purgee_le')
        batch_op.drop_column('quarantaine_etat')
        batch_op.drop_column('quarantaine_par_id')
        batch_op.drop_column('quarantaine_le')
