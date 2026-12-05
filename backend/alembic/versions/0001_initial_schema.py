"""Initial schema

Revision ID: 0001_initial
Revises:
Create Date: 2026-12-05
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0001_initial"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

user_role = postgresql.ENUM("admin", "dispatcher", "driver", name="user_role", create_type=False)
vehicle_status = postgresql.ENUM(
    "available", "in_transit", "maintenance", name="vehicle_status", create_type=False
)
order_status = postgresql.ENUM(
    "new",
    "assigned",
    "unallocated",
    "waiting_pool",
    "in_transit",
    "delivered",
    "archived",
    name="order_status",
    create_type=False,
)
route_status = postgresql.ENUM(
    "draft",
    "approved",
    "in_progress",
    "completed",
    "cancelled",
    "archived",
    name="route_status",
    create_type=False,
)
stop_status = postgresql.ENUM(
    "pending", "delivered", "failed", name="stop_status", create_type=False
)


def upgrade() -> None:
    bind = op.get_bind()
    user_role.create(bind, checkfirst=True)
    vehicle_status.create(bind, checkfirst=True)
    order_status.create(bind, checkfirst=True)
    route_status.create(bind, checkfirst=True)
    stop_status.create(bind, checkfirst=True)

    op.create_table(
        "users",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("full_name", sa.String(length=255), nullable=False),
        sa.Column("phone", sa.String(length=32), nullable=True),
        sa.Column("role", user_role, nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_users_email", "users", ["email"], unique=True)

    op.create_table(
        "registration_keys",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("key_code", sa.String(length=64), nullable=False),
        sa.Column("target_role", user_role, nullable=False),
        sa.Column("is_used", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_by", sa.Integer(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_registration_keys_key_code", "registration_keys", ["key_code"], unique=True)

    op.create_table(
        "vehicles",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("plate_number", sa.String(length=32), nullable=False),
        sa.Column("model_name", sa.String(length=120), nullable=False),
        sa.Column("max_weight_kg", sa.Float(), nullable=False),
        sa.Column("max_volume_m3", sa.Float(), nullable=False),
        sa.Column("fuel_consumption_l_100km", sa.Float(), nullable=False),
        sa.Column("cost_per_km", sa.Float(), nullable=False),
        sa.Column("status", vehicle_status, server_default="available", nullable=False),
        sa.Column("is_external", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("driver_id", sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(["driver_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_vehicles_plate_number", "vehicles", ["plate_number"], unique=True)

    op.create_table(
        "cargo_compatibility",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("category_a", sa.String(length=100), nullable=False),
        sa.Column("category_b", sa.String(length=100), nullable=False),
        sa.Column("is_compatible", sa.Boolean(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("category_a", "category_b", name="uq_cargo_pair"),
    )

    op.create_table(
        "orders",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("external_id", sa.String(length=64), nullable=True),
        sa.Column("customer_name", sa.String(length=255), nullable=False),
        sa.Column("address", sa.String(length=500), nullable=False),
        sa.Column("latitude", sa.Float(), nullable=True),
        sa.Column("longitude", sa.Float(), nullable=True),
        sa.Column("weight_kg", sa.Float(), nullable=False),
        sa.Column("volume_m3", sa.Float(), nullable=False),
        sa.Column("cargo_category", sa.String(length=100), nullable=False),
        sa.Column("time_window_start", sa.Time(), nullable=False),
        sa.Column("time_window_end", sa.Time(), nullable=False),
        sa.Column("revenue", sa.Float(), nullable=False),
        sa.Column("status", order_status, server_default="new", nullable=False),
        sa.Column("priority", sa.Integer(), server_default="1", nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_orders_external_id", "orders", ["external_id"], unique=False)

    op.create_table(
        "routes",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("vehicle_id", sa.Integer(), nullable=False),
        sa.Column("driver_id", sa.Integer(), nullable=True),
        sa.Column("status", route_status, server_default="draft", nullable=False),
        sa.Column("total_distance_km", sa.Float(), nullable=False),
        sa.Column("estimated_duration_min", sa.Integer(), nullable=False),
        sa.Column("estimated_cost", sa.Float(), nullable=False),
        sa.Column("estimated_revenue", sa.Float(), nullable=False),
        sa.Column("profit_margin_pct", sa.Float(), nullable=False),
        sa.Column("planned_date", sa.Date(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["driver_id"], ["users.id"]),
        sa.ForeignKeyConstraint(["vehicle_id"], ["vehicles.id"]),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_table(
        "route_stops",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("route_id", sa.Integer(), nullable=False),
        sa.Column("order_id", sa.Integer(), nullable=False),
        sa.Column("sequence_number", sa.Integer(), nullable=False),
        sa.Column("estimated_arrival", sa.Time(), nullable=True),
        sa.Column("status", stop_status, server_default="pending", nullable=False),
        sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["order_id"], ["orders.id"]),
        sa.ForeignKeyConstraint(["route_id"], ["routes.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_table(
        "system_settings",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("fuel_price_per_liter", sa.Float(), nullable=False),
        sa.Column("driver_hourly_rate", sa.Float(), nullable=False),
        sa.Column("min_profit_margin_pct", sa.Float(), nullable=False),
        sa.Column("depot_address", sa.String(length=500), nullable=False),
        sa.Column("depot_lat", sa.Float(), nullable=False),
        sa.Column("depot_lon", sa.Float(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )


def downgrade() -> None:
    op.drop_table("system_settings")
    op.drop_table("route_stops")
    op.drop_table("routes")
    op.drop_index("ix_orders_external_id", table_name="orders")
    op.drop_table("orders")
    op.drop_table("cargo_compatibility")
    op.drop_index("ix_vehicles_plate_number", table_name="vehicles")
    op.drop_table("vehicles")
    op.drop_index("ix_registration_keys_key_code", table_name="registration_keys")
    op.drop_table("registration_keys")
    op.drop_index("ix_users_email", table_name="users")
    op.drop_table("users")

    bind = op.get_bind()
    stop_status.drop(bind, checkfirst=True)
    route_status.drop(bind, checkfirst=True)
    order_status.drop(bind, checkfirst=True)
    vehicle_status.drop(bind, checkfirst=True)
    user_role.drop(bind, checkfirst=True)
