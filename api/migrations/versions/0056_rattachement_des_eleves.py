"""rattachement de chaque élève à une structure

Issue #288 — Décision RGPD-5 bis (Claude) : chaque élève appartient à une structure (association, établissement,
professeur indépendant, ou « online » sans professeur). `structure.type`, structure unique « online »,
`enfant.structure_code` (structure de sa dernière classe ou de son dernier groupe, sinon « online ») et
`archive_inscription.structure_code` (vide pour les archives existantes : origine inconnue, jamais supprimées par la
purge d'une association).

Revision ID: 0056
Revises: 0055
Create Date: 2026-12-13 03:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = '0056'
down_revision: str | None = '0055'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

ONLINE = 'online'
INDEX_IDENTIFIANT = 'uq_enfant_identifiant_minuscules'

# Structure de la dernière inscription (classe de maths ou groupe d'anglais) de chaque enfant.
_DERNIERE = (
    "SELECT x.code FROM ("
    " SELECT c.structure_code AS code, e.cree_le AS le FROM eleve e JOIN classe c ON c.id = e.classe_id"
    " WHERE e.enfant_id = enfant.id"
    " UNION ALL"
    " SELECT g.structure_code AS code, a.cree_le AS le FROM eleve_anglais a JOIN groupe_anglais g ON g.id = a.groupe_id"
    " WHERE a.enfant_id = enfant.id"
    ") x ORDER BY x.le DESC LIMIT 1"
)


def upgrade() -> None:
    connexion = op.get_bind()
    if connexion.exec_driver_sql(f"SELECT COUNT(*) FROM structure WHERE code = '{ONLINE}'").scalar():
        raise RuntimeError(f"Une structure a déjà le code « {ONLINE} » : renommez son code avant cette migration.")
    with op.batch_alter_table('structure', schema=None) as batch_op:
        batch_op.add_column(sa.Column('type', sa.String(length=20), server_default='association', nullable=False))
    structure = sa.table('structure', sa.column('code', sa.String), sa.column('nom', sa.String),
                         sa.column('active', sa.Boolean), sa.column('type', sa.String))
    op.bulk_insert(structure, [{'code': ONLINE, 'nom': 'Boussole en ligne', 'active': True, 'type': ONLINE}])

    with op.batch_alter_table('enfant', schema=None) as batch_op:
        batch_op.add_column(sa.Column('structure_code', sa.String(length=30), server_default=ONLINE, nullable=False))
        batch_op.create_index(batch_op.f('ix_enfant_structure_code'), ['structure_code'], unique=False)
        batch_op.create_foreign_key(batch_op.f('fk_enfant_structure_code_structure'), 'structure', ['structure_code'], ['code'], ondelete='RESTRICT')
    _retablir_index_identifiant()
    op.execute(f"UPDATE enfant SET structure_code = COALESCE(({_DERNIERE}), '{ONLINE}')")

    with op.batch_alter_table('archive_inscription', schema=None) as batch_op:
        batch_op.add_column(sa.Column('structure_code', sa.String(length=30), nullable=True))
        batch_op.create_index(batch_op.f('ix_archive_inscription_structure_code'), ['structure_code'], unique=False)


def downgrade() -> None:
    with op.batch_alter_table('archive_inscription', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_archive_inscription_structure_code'))
        batch_op.drop_column('structure_code')
    with op.batch_alter_table('enfant', schema=None) as batch_op:
        batch_op.drop_constraint(batch_op.f('fk_enfant_structure_code_structure'), type_='foreignkey')
        batch_op.drop_index(batch_op.f('ix_enfant_structure_code'))
        batch_op.drop_column('structure_code')
    _retablir_index_identifiant()
    op.execute(f"DELETE FROM structure WHERE code = '{ONLINE}'")
    with op.batch_alter_table('structure', schema=None) as batch_op:
        batch_op.drop_column('type')


def _retablir_index_identifiant() -> None:
    """SQLite : le mode « batch » recrée la table sans l'index d'expression de RGPD-1 (migration 0039), qu'il ne
    sait pas relire ; on le rétablit (comme 0045). PostgreSQL modifie la table en place et le conserve."""
    connexion = op.get_bind()
    if connexion.dialect.name != 'sqlite':
        return
    existe = connexion.execute(
        sa.text("SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = :n"), {'n': INDEX_IDENTIFIANT}
    ).first()
    if existe is None:
        op.create_index(INDEX_IDENTIFIANT, 'enfant', [sa.text('lower(identifiant)')], unique=True)
