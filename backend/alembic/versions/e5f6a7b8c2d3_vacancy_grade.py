"""vacancy grade

Revision ID: e5f6a7b8c2d3
Revises: d4e5f6a7b8c1
Create Date: 2026-12-29 00:20:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel


revision: str = 'e5f6a7b8c2d3'
down_revision: Union[str, None] = 'd4e5f6a7b8c1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('vacancy', sa.Column('grade', sqlmodel.sql.sqltypes.AutoString(), nullable=True))


def downgrade() -> None:
    op.drop_column('vacancy', 'grade')
