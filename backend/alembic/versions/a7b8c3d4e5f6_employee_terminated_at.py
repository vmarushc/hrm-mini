"""employee terminated_at

Revision ID: a7b8c3d4e5f6
Revises: f6a7b8c3d4e5
Create Date: 2026-12-29 02:30:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'a7b8c3d4e5f6'
down_revision: Union[str, None] = 'f6a7b8c3d4e5'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('employee', sa.Column('terminated_at', sa.Date(), nullable=True))


def downgrade() -> None:
    op.drop_column('employee', 'terminated_at')
