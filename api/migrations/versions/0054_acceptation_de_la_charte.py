"""acceptation de la charte

Issue #183 — Charte d'utilisation : version acceptée et date, par professeur ou administrateur et par parent (Claude).
Décision RGPD-6 bis : seules la dernière version acceptée et sa date sont conservées, avec le compte (supprimées avec
lui). Deux colonnes facultatives par table ; aucune donnée existante n'est transformée.

Revision ID: 0054
Revises: 0053
Create Date: 2026-12-12 21:30:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = '0054'
down_revision: str | None = '0053'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TABLES = ('enseignant', 'parent')


def upgrade() -> None:
    for table in TABLES:
        with op.batch_alter_table(table, schema=None) as batch_op:
            batch_op.add_column(sa.Column('charte_version', sa.String(length=40), nullable=True))
            batch_op.add_column(sa.Column('charte_acceptee_le', sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    for table in TABLES:
        with op.batch_alter_table(table, schema=None) as batch_op:
            batch_op.drop_column('charte_acceptee_le')
            batch_op.drop_column('charte_version')
