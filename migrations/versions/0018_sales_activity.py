"""sales activity index, follow-up and deal fields

Revision ID: 0018_sales_activity
Revises: 0017_merge_heads
Create Date: 2026-12-18

Extends the existing journey_events table into the single sales-activity index
and adds follow-up/deal lifecycle columns to marketing_companies. No new
activity or contact tables are created.
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0018_sales_activity"
down_revision: Union[str, None] = "0017_merge_heads"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _has_table(name: str) -> bool:
    return name in sa.inspect(op.get_bind()).get_table_names()


def _has_column(table: str, column: str) -> bool:
    return column in {item["name"] for item in sa.inspect(op.get_bind()).get_columns(table)}


def _has_index(table: str, index: str) -> bool:
    return index in {item["name"] for item in sa.inspect(op.get_bind()).get_indexes(table)}


def _add(table: str, column: str, type_: sa.types.TypeEngine, **kwargs) -> None:
    if _has_table(table) and not _has_column(table, column):
        op.add_column(table, sa.Column(column, type_, **kwargs))


def upgrade() -> None:
    for column, type_, kwargs in (
        ("activity_type", sa.String(32), {"server_default": "", "nullable": False}),
        ("outcome", sa.String(64), {"server_default": "", "nullable": False}),
        ("executive", sa.String(128), {"server_default": "", "nullable": False}),
        ("value_inr", sa.Float(), {"server_default": "0", "nullable": False}),
        ("occurred_at", sa.DateTime(), {"nullable": True}),
        ("source_ref", sa.String(128), {"server_default": "", "nullable": False}),
        ("company_key", sa.String(255), {"server_default": "", "nullable": False}),
    ):
        _add("journey_events", column, type_, **kwargs)

    for column, type_, kwargs in (
        ("phone_key", sa.String(32), {"server_default": "", "nullable": False}),
        ("follow_up_completed_at", sa.String(10), {"server_default": "", "nullable": False}),
        ("deal_status", sa.String(16), {"server_default": "", "nullable": False}),
        ("deal_value", sa.Float(), {"server_default": "0", "nullable": False}),
        ("closing_date", sa.String(10), {"server_default": "", "nullable": False}),
        ("deal_remarks", sa.Text(), {"server_default": "", "nullable": False}),
        ("last_activity_at", sa.DateTime(), {"nullable": True}),
        ("last_channel", sa.String(32), {"server_default": "", "nullable": False}),
        ("last_status", sa.String(32), {"server_default": "", "nullable": False}),
    ):
        _add("marketing_companies", column, type_, **kwargs)

    indexes = (
        ("ix_journey_events_activity_type", "journey_events", "activity_type"),
        ("ix_journey_events_outcome", "journey_events", "outcome"),
        ("ix_journey_events_executive", "journey_events", "executive"),
        ("ix_journey_events_occurred_at", "journey_events", "occurred_at"),
        ("ix_journey_events_source_ref", "journey_events", "source_ref"),
        ("ix_journey_events_company_key", "journey_events", "company_key"),
        ("ix_marketing_companies_phone_key", "marketing_companies", "phone_key"),
        ("ix_marketing_companies_deal_status", "marketing_companies", "deal_status"),
    )
    for name, table, column in indexes:
        if _has_table(table) and _has_column(table, column) and not _has_index(table, name):
            op.create_index(name, table, [column])


def downgrade() -> None:
    # Additive, backward-compatible columns: keep them on downgrade so existing
    # activity history is never destroyed.
    pass
