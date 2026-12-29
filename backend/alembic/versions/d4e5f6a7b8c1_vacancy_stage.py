"""vacancy stage (recruitment pipeline)

Revision ID: d4e5f6a7b8c1
Revises: c3d4e5f6a7b9
Create Date: 2026-12-29 00:10:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'd4e5f6a7b8c1'
down_revision: Union[str, None] = 'c3d4e5f6a7b9'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

STAGES = ('request', 'ceo_approved', 'sourcing', 'interviewing', 'offer', 'onboarding')


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("DO $$ BEGIN "
                   "IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname='vacancystage') THEN "
                   f"CREATE TYPE vacancystage AS ENUM {STAGES}; END IF; END $$;")
        stage_type = sa.Enum(*STAGES, name='vacancystage', create_type=False)
    else:
        stage_type = sa.Enum(*STAGES, name='vacancystage')

    op.add_column('vacancy', sa.Column('stage', stage_type, nullable=False, server_default='request'))
    op.alter_column('vacancy', 'stage', server_default=None)


def downgrade() -> None:
    op.drop_column('vacancy', 'stage')
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("DROP TYPE IF EXISTS vacancystage")
