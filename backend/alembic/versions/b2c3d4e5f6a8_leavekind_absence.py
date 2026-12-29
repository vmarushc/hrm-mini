"""add 'absence' to leavekind enum

Revision ID: b2c3d4e5f6a8
Revises: a1b2c3d4e5f7
Create Date: 2026-12-28 23:40:00.000000
"""
from typing import Sequence, Union

from alembic import op


revision: str = 'b2c3d4e5f6a8'
down_revision: Union[str, None] = 'a1b2c3d4e5f7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    # Новое значение native-enum добавляется только на postgres; на sqlite enum = varchar.
    if bind.dialect.name == "postgresql":
        op.execute("ALTER TYPE leavekind ADD VALUE IF NOT EXISTS 'absence'")


def downgrade() -> None:
    # Значения из native-enum postgres удалять нельзя безопасно — оставляем как есть.
    pass
