"""Функції за мотивами патентів: метадані фото, пушистість і жирність

Revision ID: 0004
Revises: 0003
"""
import sqlalchemy as sa
from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def _cols(table: str) -> set[str]:
    return {c["name"] for c in sa.inspect(op.get_bind()).get_columns(table)}


def upgrade() -> None:
    if "meta" not in _cols("check_in_photos"):
        op.add_column("check_in_photos", sa.Column("meta", sa.JSON(), nullable=True))
    m = _cols("measurements")
    for name in ("frizz_score", "oiliness_score"):
        if name not in m:
            op.add_column("measurements", sa.Column(name, sa.SmallInteger(), nullable=True))


def downgrade() -> None:
    op.drop_column("measurements", "oiliness_score")
    op.drop_column("measurements", "frizz_score")
    op.drop_column("check_in_photos", "meta")
