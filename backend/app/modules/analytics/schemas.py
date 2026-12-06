from datetime import date

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.modules.routing.models import RouteStatus


class SystemSettingsOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    fuel_price_per_liter: float
    driver_hourly_rate: float
    min_profit_margin_pct: float
    depot_address: str
    depot_lat: float
    depot_lon: float


class SystemSettingsUpdate(BaseModel):
    fuel_price_per_liter: float | None = Field(default=None, gt=0)
    driver_hourly_rate: float | None = Field(default=None, ge=0)
    min_profit_margin_pct: float | None = Field(default=None, ge=0, le=100)
    depot_address: str | None = Field(default=None, min_length=1, max_length=500)
    depot_lat: float | None = Field(default=None, ge=-90, le=90)
    depot_lon: float | None = Field(default=None, ge=-180, le=180)

    @field_validator("depot_address")
    @classmethod
    def clean_address(cls, v: str | None) -> str | None:
        if v is None:
            return None
        addr = v.strip()
        if not addr:
            raise ValueError("depot_address cannot be empty")
        return addr


class RouteFinancials(BaseModel):
    fuel_cost: float
    amortization_cost: float
    driver_cost: float
    estimated_cost: float
    estimated_revenue: float
    estimated_profit: float
    profit_margin_pct: float
    is_profitable: bool


class ArchiveRequest(BaseModel):
    older_than_days: int = Field(default=90, ge=0)


class ArchiveResponse(BaseModel):
    archived_routes: int
    archived_orders: int


class DashboardKPI(BaseModel):
    new_orders: int
    assigned_orders: int
    unallocated_orders: int
    waiting_pool_orders: int
    in_transit_orders: int
    delivered_orders: int
    active_routes: int
    draft_routes: int
    available_vehicles: int
    avg_profit_margin_pct: float
    total_planned_profit: float
    total_planned_revenue: float
    total_planned_cost: float


class RouteProfitabilityItem(BaseModel):
    route_id: int
    planned_date: date
    status: RouteStatus
    vehicle_id: int
    plate_number: str
    is_external: bool
    driver_id: int | None
    stops_count: int
    total_distance_km: float
    estimated_duration_min: int
    estimated_cost: float
    estimated_revenue: float
    estimated_profit: float
    profit_margin_pct: float
    is_profitable: bool


class ArchiveRequest(BaseModel):
    older_than_days: int = Field(default=90, ge=0)


class ArchiveResponse(BaseModel):
    archived_routes: int
    archived_orders: int
