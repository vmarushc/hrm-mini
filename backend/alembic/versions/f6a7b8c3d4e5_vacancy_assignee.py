"""vacancy assignee (HR responsible)

Revision ID: f6a7b8c3d4e5
Revises: e5f6a7b8c2d3
Create Date: 2026-12-29 00:55:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'f6a7b8c3d4e5'
down_revision: Union[str, None] = 'e5f6a7b8c2d3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('vacancy', sa.Column('assignee_id', sa.Integer(), nullable=True))


def downgrade() -> None:
    op.drop_column('vacancy', 'assignee_id')
