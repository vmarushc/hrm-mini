"""vacancy headcount + opened_by

Revision ID: a1b2c3d4e5f7
Revises: f3a4b5c6d7e8
Create Date: 2026-12-28 23:10:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'a1b2c3d4e5f7'
down_revision: Union[str, None] = 'f3a4b5c6d7e8'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('vacancy', sa.Column('headcount', sa.Integer(), nullable=False, server_default='1'))
    op.add_column('vacancy', sa.Column('opened_by', sa.Integer(), nullable=True))
    op.alter_column('vacancy', 'headcount', server_default=None)


def downgrade() -> None:
    op.drop_column('vacancy', 'opened_by')
    op.drop_column('vacancy', 'headcount')
