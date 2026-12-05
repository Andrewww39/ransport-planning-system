from sqlalchemy import Float, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class SystemSettings(Base):
    __tablename__ = "system_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    fuel_price_per_liter: Mapped[float] = mapped_column(Float, nullable=False)
    driver_hourly_rate: Mapped[float] = mapped_column(Float, nullable=False)
    min_profit_margin_pct: Mapped[float] = mapped_column(Float, nullable=False)
    depot_address: Mapped[str] = mapped_column(String(500), nullable=False)
    depot_lat: Mapped[float] = mapped_column(Float, nullable=False)
    depot_lon: Mapped[float] = mapped_column(Float, nullable=False)
