"""associations des professeurs et des eleves

Issue #288 — Plusieurs associations sur une même plateforme (Claude). Tables `structure` (association) et
`membre_structure` (un membre de l'équipe dans une association, avec son rôle : professeur, admin ou gestionnaire) ;
colonne `structure_code` sur les classes et les groupes d'anglais. L'existant est rangé dans l'association de
départ `principale` : toutes les classes, tous les groupes, et chaque professeur comme membre « professeur ».
Aucun comportement ne change : le filtrage par association vient dans les PR suivantes.

Revision ID: 0050
Revises: 0049
Create Date: 2026-11-29 00:38:00.052566
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = '0050'
down_revision: str | None = '0049'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

STRUCTURE = 'principale'


def upgrade() -> None:
    structure = op.create_table('structure',
    sa.Column('code', sa.String(length=30), nullable=False),
    sa.Column('nom', sa.String(length=120), nullable=False),
    sa.Column('active', sa.Boolean(), server_default=sa.true(), nullable=False),
    sa.Column('cree_le', sa.DateTime(timezone=True), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.PrimaryKeyConstraint('code', name=op.f('pk_structure'))
    )
    # Association de départ ; le super administrateur la renommera depuis l'administration.
    op.bulk_insert(structure, [{'code': STRUCTURE, 'nom': 'Association principale', 'active': True}])
    op.create_table('membre_structure',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('enseignant_id', sa.Integer(), nullable=False),
    sa.Column('structure_code', sa.String(length=30), nullable=False),
    sa.Column('role', sa.String(length=12), nullable=False),
    sa.Column('accorde_par_id', sa.Integer(), nullable=True),
    sa.Column('accorde_le', sa.DateTime(timezone=True), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.CheckConstraint("role IN ('professeur', 'admin', 'gestionnaire')", name=op.f('ck_membre_structure_role')),
    sa.ForeignKeyConstraint(['accorde_par_id'], ['enseignant.id'], name=op.f('fk_membre_structure_accorde_par_id_enseignant'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['enseignant_id'], ['enseignant.id'], name=op.f('fk_membre_structure_enseignant_id_enseignant'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['structure_code'], ['structure.code'], name=op.f('fk_membre_structure_structure_code_structure'), ondelete='RESTRICT'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_membre_structure')),
    sa.UniqueConstraint('enseignant_id', 'structure_code', 'role', name='uq_membre_structure')
    )
    with op.batch_alter_table('membre_structure', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_membre_structure_enseignant_id'), ['enseignant_id'], unique=False)
        batch_op.create_index(batch_op.f('ix_membre_structure_structure_code'), ['structure_code'], unique=False)

    # Chaque membre actuel de l'équipe, administrateurs compris, devient professeur de l'association de départ.
    op.execute(
        "INSERT INTO membre_structure (enseignant_id, structure_code, role) "
        f"SELECT id, '{STRUCTURE}', 'professeur' FROM enseignant"
    )

    with op.batch_alter_table('classe', schema=None) as batch_op:
        batch_op.add_column(sa.Column('structure_code', sa.String(length=30), server_default=STRUCTURE, nullable=False))
        batch_op.create_index(batch_op.f('ix_classe_structure_code'), ['structure_code'], unique=False)
        batch_op.create_foreign_key(batch_op.f('fk_classe_structure_code_structure'), 'structure', ['structure_code'], ['code'], ondelete='RESTRICT')

    with op.batch_alter_table('groupe_anglais', schema=None) as batch_op:
        batch_op.add_column(sa.Column('structure_code', sa.String(length=30), server_default=STRUCTURE, nullable=False))
        batch_op.create_index(batch_op.f('ix_groupe_anglais_structure_code'), ['structure_code'], unique=False)
        batch_op.create_foreign_key(batch_op.f('fk_groupe_anglais_structure_code_structure'), 'structure', ['structure_code'], ['code'], ondelete='RESTRICT')


def downgrade() -> None:
    with op.batch_alter_table('groupe_anglais', schema=None) as batch_op:
        batch_op.drop_constraint(batch_op.f('fk_groupe_anglais_structure_code_structure'), type_='foreignkey')
        batch_op.drop_index(batch_op.f('ix_groupe_anglais_structure_code'))
        batch_op.drop_column('structure_code')

    with op.batch_alter_table('classe', schema=None) as batch_op:
        batch_op.drop_constraint(batch_op.f('fk_classe_structure_code_structure'), type_='foreignkey')
        batch_op.drop_index(batch_op.f('ix_classe_structure_code'))
        batch_op.drop_column('structure_code')

    with op.batch_alter_table('membre_structure', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_membre_structure_structure_code'))
        batch_op.drop_index(batch_op.f('ix_membre_structure_enseignant_id'))

    op.drop_table('membre_structure')
    op.drop_table('structure')
