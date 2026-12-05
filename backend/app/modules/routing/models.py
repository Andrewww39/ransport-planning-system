from datetime import date, datetime, time
from enum import Enum

from sqlalchemy import Date, DateTime, Float, ForeignKey, Integer, Time, func
from sqlalchemy.dialects.postgresql import ENUM as PgEnum
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class RouteStatus(str, Enum):
    DRAFT = "draft"
    APPROVED = "approved"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    CANCELLED = "cancelled"
    ARCHIVED = "archived"


class StopStatus(str, Enum):
    PENDING = "pending"
    DELIVERED = "delivered"
    FAILED = "failed"


route_status_enum = PgEnum(
    RouteStatus,
    name="route_status",
    values_callable=lambda e: [m.value for m in e],
)

stop_status_enum = PgEnum(
    StopStatus,
    name="stop_status",
    values_callable=lambda e: [m.value for m in e],
)


class Route(Base):
    __tablename__ = "routes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("vehicles.id"), nullable=False)
    driver_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    status: Mapped[RouteStatus] = mapped_column(
        route_status_enum,
        default=RouteStatus.DRAFT,
        server_default="draft",
        nullable=False,
    )
    total_distance_km: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    estimated_duration_min: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    estimated_cost: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    estimated_revenue: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    profit_margin_pct: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    planned_date: Mapped[date] = mapped_column(Date, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    stops = relationship("RouteStop", back_populates="route", cascade="all, delete-orphan")
    vehicle = relationship("Vehicle")
    driver = relationship("User")


class RouteStop(Base):
    __tablename__ = "route_stops"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    route_id: Mapped[int] = mapped_column(
        ForeignKey("routes.id", ondelete="CASCADE"), nullable=False
    )
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"), nullable=False)
    sequence_number: Mapped[int] = mapped_column(Integer, nullable=False)
    estimated_arrival: Mapped[time | None] = mapped_column(Time, nullable=True)
    status: Mapped[StopStatus] = mapped_column(
        stop_status_enum,
        default=StopStatus.PENDING,
        server_default="pending",
        nullable=False,
    )
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    route = relationship("Route", back_populates="stops")
    order = relationship("Order")
