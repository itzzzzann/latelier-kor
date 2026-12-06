"""Анкета SUS, підписки Web Push, прив’язка Telegram

Revision ID: 0003
Revises: 0002
"""
import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    insp = sa.inspect(op.get_bind())
    tables = set(insp.get_table_names())
    ucols = {c["name"] for c in insp.get_columns("users")}
    if "telegram_chat_id" not in ucols:
        op.add_column("users", sa.Column("telegram_chat_id", sa.String(32), nullable=True))
    if "telegram_link_code" not in ucols:
        op.add_column("users", sa.Column("telegram_link_code", sa.String(32), nullable=True))
        op.create_index("ix_users_telegram_link_code", "users", ["telegram_link_code"])
    if "sus_responses" not in tables:
        op.create_table(
            "sus_responses",
            sa.Column("id", sa.Uuid(), primary_key=True),
            sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("answers", sa.JSON(), nullable=False),
            sa.Column("score", sa.Numeric(5, 1), nullable=False),
            sa.Column("comment", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
    if "push_subscriptions" not in tables:
        op.create_table(
            "push_subscriptions",
            sa.Column("id", sa.Uuid(), primary_key=True),
            sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("endpoint", sa.Text(), nullable=False, unique=True),
            sa.Column("p256dh", sa.String(200), nullable=False),
            sa.Column("auth", sa.String(100), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )


def downgrade() -> None:
    op.drop_table("push_subscriptions")
    op.drop_table("sus_responses")
    op.drop_index("ix_users_telegram_link_code", "users")
    op.drop_column("users", "telegram_link_code")
    op.drop_column("users", "telegram_chat_id")
