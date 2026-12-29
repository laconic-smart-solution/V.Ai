"""Call the ordinary role USER instead of DEVELOPER."""

from alembic import op

from app.database.bootstrap import rename_developer_role

revision = "f7c24b9e6d13"
down_revision = "d5a91c7e4f20"
branch_labels = None
depends_on = None


def upgrade() -> None:
    rename_developer_role(op.get_bind())


def downgrade() -> None:
    op.execute("UPDATE roles SET name = 'DEVELOPER' WHERE name = 'USER'")
