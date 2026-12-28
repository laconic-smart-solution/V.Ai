"""Show the new product name, ctu, in the saved pricing page text."""

from alembic import op

from app.billing.pricing import rename_brand

revision = "b3f60a2d91c8"
down_revision = "e91b7d30c5fa"
branch_labels = None
depends_on = None


def upgrade() -> None:
    rename_brand(op.get_bind())


def downgrade() -> None:
    # Text an admin saved after the rename cannot be told apart, so it is left as it is.
    pass
