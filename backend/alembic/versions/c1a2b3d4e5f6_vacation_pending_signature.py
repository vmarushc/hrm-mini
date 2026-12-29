"""add pending_signature to vacationstatus

Revision ID: c1a2b3d4e5f6
Revises: 9f62ea35dce8
Create Date: 2026-12-28
"""
from typing import Sequence, Union

from alembic import op

revision: str = 'c1a2b3d4e5f6'
down_revision: Union[str, None] = '9f62ea35dce8'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Нативный enum только в Postgres; на SQLite ограничения нет.
    if op.get_bind().dialect.name == 'postgresql':
        op.execute("ALTER TYPE vacationstatus ADD VALUE IF NOT EXISTS 'pending_signature'")


def downgrade() -> None:
    # Удаление значения enum в Postgres не поддерживается — оставляем как есть.
    pass
