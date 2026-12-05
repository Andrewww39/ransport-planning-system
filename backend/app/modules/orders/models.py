from datetime import datetime, time
from enum import Enum

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Time,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ENUM as PgEnum
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class VehicleStatus(str, Enum):
    AVAILABLE = "available"
    IN_TRANSIT = "in_transit"
    MAINTENANCE = "maintenance"


class OrderStatus(str, Enum):
    NEW = "new"
    ASSIGNED = "assigned"
    UNALLOCATED = "unallocated"
    WAITING_POOL = "waiting_pool"
    IN_TRANSIT = "in_transit"
    DELIVERED = "delivered"
    ARCHIVED = "archived"


vehicle_status_enum = PgEnum(
    VehicleStatus,
    name="vehicle_status",
    values_callable=lambda e: [m.value for m in e],
)

order_status_enum = PgEnum(
    OrderStatus,
    name="order_status",
    values_callable=lambda e: [m.value for m in e],
)


class Vehicle(Base):
    __tablename__ = "vehicles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    plate_number: Mapped[str] = mapped_column(String(32), unique=True, index=True, nullable=False)
    model_name: Mapped[str] = mapped_column(String(120), nullable=False)
    max_weight_kg: Mapped[float] = mapped_column(Float, nullable=False)
    max_volume_m3: Mapped[float] = mapped_column(Float, nullable=False)
    fuel_consumption_l_100km: Mapped[float] = mapped_column(Float, nullable=False)
    cost_per_km: Mapped[float] = mapped_column(Float, nullable=False)
    status: Mapped[VehicleStatus] = mapped_column(
        vehicle_status_enum,
        default=VehicleStatus.AVAILABLE,
        server_default="available",
        nullable=False,
    )
    is_external: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=text("false"), nullable=False
    )
    driver_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)

    driver = relationship("User", foreign_keys=[driver_id])


class CargoCompatibility(Base):
    __tablename__ = "cargo_compatibility"
    __table_args__ = (UniqueConstraint("category_a", "category_b", name="uq_cargo_pair"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    category_a: Mapped[str] = mapped_column(String(100), nullable=False)
    category_b: Mapped[str] = mapped_column(String(100), nullable=False)
    is_compatible: Mapped[bool] = mapped_column(Boolean, nullable=False)


class Order(Base):
    __tablename__ = "orders"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    external_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    customer_name: Mapped[str] = mapped_column(String(255), nullable=False)
    address: Mapped[str] = mapped_column(String(500), nullable=False)
    latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    longitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    weight_kg: Mapped[float] = mapped_column(Float, nullable=False)
    volume_m3: Mapped[float] = mapped_column(Float, nullable=False)
    cargo_category: Mapped[str] = mapped_column(String(100), nullable=False)
    time_window_start: Mapped[time] = mapped_column(Time, nullable=False)
    time_window_end: Mapped[time] = mapped_column(Time, nullable=False)
    revenue: Mapped[float] = mapped_column(Float, nullable=False)
    status: Mapped[OrderStatus] = mapped_column(
        order_status_enum,
        default=OrderStatus.NEW,
        server_default="new",
        nullable=False,
    )
    priority: Mapped[int] = mapped_column(Integer, default=1, server_default="1", nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
