"""merge the two 0015 heads into a single migration line

Revision ID: 0017_merge_heads
Revises: 0016_ops_mail_and_marketing_alignment, 0015_sales_ops_incoming_mails
Create Date: 2026-12-18
"""

from typing import Sequence, Union

revision: str = "0017_merge_heads"
down_revision: Union[str, Sequence[str], None] = (
    "0016_ops_mail_and_marketing_alignment",
    "0015_sales_ops_incoming_mails",
)
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Pure merge revision: both branches already create their own tables/columns
    # idempotently, so there is nothing to apply here.
    pass


def downgrade() -> None:
    # Downgrading a merge revision is intentionally a no-op; use the individual
    # branch revisions if a rollback is ever required.
    pass
