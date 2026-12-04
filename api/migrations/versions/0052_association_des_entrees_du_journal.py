"""association des entrees du journal

Issue #288 — Journal par association (Claude). Colonne `journal_admin.structure_code` (sans clé étrangère : le
journal se conserve quoi qu'il arrive à l'association), remplie à chaque action par `journal.noter`. Les entrées
existantes sont rattachées d'après leur objet quand il existe encore (classe, élève, groupe ou élève d'anglais) ;
les autres restent sans association et ne sont lues que par le super administrateur.

Revision ID: 0052
Revises: 0051
Create Date: 2026-12-03 21:04:59.857641
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = '0052'
down_revision: str | None = '0051'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table('journal_admin', schema=None) as batch_op:
        batch_op.add_column(sa.Column('structure_code', sa.String(length=30), nullable=True))
        batch_op.create_index(batch_op.f('ix_journal_admin_structure_code'), ['structure_code'], unique=False)

    for objet, source in (
        ("classe", "SELECT c.structure_code FROM classe c WHERE c.id = journal_admin.objet_id"),
        ("eleve", "SELECT c.structure_code FROM eleve e JOIN classe c ON c.id = e.classe_id WHERE e.id = journal_admin.objet_id"),
        ("groupe_anglais", "SELECT g.structure_code FROM groupe_anglais g WHERE g.id = journal_admin.objet_id"),
        ("eleve_anglais",
         "SELECT g.structure_code FROM eleve_anglais e JOIN groupe_anglais g ON g.id = e.groupe_id WHERE e.id = journal_admin.objet_id"),
    ):
        op.execute(f"UPDATE journal_admin SET structure_code = ({source}) WHERE objet = '{objet}' AND objet_id IS NOT NULL")


def downgrade() -> None:
    with op.batch_alter_table('journal_admin', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_journal_admin_structure_code'))
        batch_op.drop_column('structure_code')

