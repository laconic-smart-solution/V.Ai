"""Keep what each payment is worth in USD, so credit in any currency can be compared with usage."""

import sqlalchemy as sa
from alembic import op

revision = "d5a91c7e4f20"
down_revision = "b3f60a2d91c8"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("billing_payments", sa.Column("amount_usd", sa.Numeric(14, 4), nullable=True))


def downgrade() -> None:
    op.drop_column("billing_payments", "amount_usd")
