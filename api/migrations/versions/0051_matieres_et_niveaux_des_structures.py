"""matieres et niveaux des structures

Issue #296 — Matières et niveaux proposés par chaque structure (Claude). Table `structure_offre` : une ligne par
structure × domaine pédagogique × niveau. Chaque structure existante (dont l'association de départ `principale`)
reçoit tous les domaines et tous leurs niveaux : aucun comportement ne change pour l'existant. Une classe ou un
groupe d'anglais ne se créera ensuite que dans un domaine et un niveau proposés par sa structure.

Revision ID: 0051
Revises: 0050
Create Date: 2026-11-30 21:00:00.000000
"""

import json
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = '0051'
down_revision: str | None = '0050'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    offre = op.create_table('structure_offre',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('structure_code', sa.String(length=30), nullable=False),
    sa.Column('domaine_code', sa.String(length=30), nullable=False),
    sa.Column('niveau', sa.String(length=4), nullable=False),
    sa.ForeignKeyConstraint(['domaine_code'], ['domaine_pedagogique.code'], name=op.f('fk_structure_offre_domaine_code_domaine_pedagogique'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['structure_code'], ['structure.code'], name=op.f('fk_structure_offre_structure_code_structure'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_structure_offre')),
    sa.UniqueConstraint('structure_code', 'domaine_code', 'niveau', name='uq_structure_offre')
    )
    with op.batch_alter_table('structure_offre', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_structure_offre_structure_code'), ['structure_code'], unique=False)

    # L'existant garde tout : chaque structure propose chaque niveau de chaque domaine.
    connexion = op.get_bind()
    structures = connexion.execute(sa.text("SELECT code FROM structure")).scalars().all()
    domaines = connexion.execute(sa.text("SELECT code, niveaux FROM domaine_pedagogique")).all()
    lignes = [
        {'structure_code': s, 'domaine_code': code, 'niveau': niveau}
        for s in structures
        for code, niveaux in domaines
        for niveau in (json.loads(niveaux) if isinstance(niveaux, str) else niveaux)
    ]
    if lignes:
        op.bulk_insert(offre, lignes)


def downgrade() -> None:
    with op.batch_alter_table('structure_offre', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_structure_offre_structure_code'))

    op.drop_table('structure_offre')
