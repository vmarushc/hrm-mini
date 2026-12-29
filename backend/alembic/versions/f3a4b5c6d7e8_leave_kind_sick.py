"""leave kind (vacation/sick) + sick number

Revision ID: f3a4b5c6d7e8
Revises: e9289ed05b05
Create Date: 2026-12-28 22:10:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel


revision: str = 'f3a4b5c6d7e8'
down_revision: Union[str, None] = 'e9289ed05b05'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    # На postgres тип создаётся вручную (чтобы переиспользовать при add_column).
    if bind.dialect.name == "postgresql":
        op.execute("DO $$ BEGIN "
                   "IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname='leavekind') THEN "
                   "CREATE TYPE leavekind AS ENUM ('vacation', 'sick'); END IF; END $$;")
        kind_type = sa.Enum('vacation', 'sick', name='leavekind', create_type=False)
    else:
        kind_type = sa.Enum('vacation', 'sick', name='leavekind')

    op.add_column('vacationrequest',
                  sa.Column('kind', kind_type, nullable=False, server_default='vacation'))
    op.add_column('vacationrequest',
                  sa.Column('sick_number', sqlmodel.sql.sqltypes.AutoString(), nullable=True))
    # server_default нужен лишь для заполнения существующих строк — дальше ставит приложение.
    op.alter_column('vacationrequest', 'kind', server_default=None)


def downgrade() -> None:
    op.drop_column('vacationrequest', 'sick_number')
    op.drop_column('vacationrequest', 'kind')
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("DROP TYPE IF EXISTS leavekind")
