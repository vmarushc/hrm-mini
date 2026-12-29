"""vacancy project + nullable department

Revision ID: c3d4e5f6a7b9
Revises: b2c3d4e5f6a8
Create Date: 2026-12-28 23:55:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel


revision: str = 'c3d4e5f6a7b9'
down_revision: Union[str, None] = 'b2c3d4e5f6a8'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    op.add_column('vacancy', sa.Column('project', sqlmodel.sql.sqltypes.AutoString(), nullable=True))
    # Отдел становится необязательным — у проектных вакансий его нет.
    if bind.dialect.name == "postgresql":
        op.alter_column('vacancy', 'department',
                        existing_type=sa.VARCHAR(), nullable=True)


def downgrade() -> None:
    op.drop_column('vacancy', 'project')
