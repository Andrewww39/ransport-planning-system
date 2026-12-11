from datetime import date, datetime, time
from enum import Enum

from pydantic import BaseModel, Field, field_validator, model_validator

from app.core.validators import validate_plate_number, validate_vehicle_model
from app.modules.analytics.schemas import RouteFinancials
from app.modules.routing.models import RouteStatus, StopStatus


class OptimizationPriority(str, Enum):
    COST = "cost"
    DISTANCE = "distance"
    TIME = "time"


class PlanRequest(BaseModel):
    order_ids: list[int] | None = None
    vehicle_ids: list[int] | None = None
    priority: OptimizationPriority = OptimizationPriority.COST
    planned_date: date = Field(default_factory=date.today)


class RouteStopOut(BaseModel):
    id: int
    order_id: int
    sequence_number: int
    estimated_arrival: time | None
    status: StopStatus
    confirmed_at: datetime | None
    customer_name: str
    address: str
    latitude: float | None
    longitude: float | None
    weight_kg: float
    volume_m3: float
    cargo_category: str
    revenue: float
    time_window_start: time
    time_window_end: time


class RouteSummaryOut(BaseModel):
    id: int
    vehicle_id: int
    plate_number: str
    model_name: str
    is_external: bool
    driver_id: int | None
    status: RouteStatus
    total_distance_km: float
    estimated_duration_min: int
    estimated_cost: float
    estimated_revenue: float
    profit_margin_pct: float
    is_profitable: bool
    planned_date: date
    stops_count: int
    created_at: datetime


class RouteDetailOut(RouteSummaryOut):
    stops: list[RouteStopOut]
    financials: RouteFinancials
    geometry: dict


class PlanResponse(BaseModel):
    routes: list[RouteDetailOut]
    unallocated_order_ids: list[int]
    solver_status: str


class RouteStopsUpdateRequest(BaseModel):
    order_ids: list[int] = Field(min_length=1, max_length=30)

    @field_validator("order_ids")
    @classmethod
    def unique_orders(cls, v: list[int]) -> list[int]:
        if len(set(v)) != len(v):
            raise ValueError("order_ids must not contain duplicates")
        return v


class RouteVehicleUpdateRequest(BaseModel):
    vehicle_id: int


class RouteApproveRequest(BaseModel):
    driver_id: int | None = None
    force_approve: bool = False


class ExternalVehicleInput(BaseModel):
    plate_number: str = Field(min_length=4, max_length=32)
    model_name: str = Field(min_length=3, max_length=100)
    max_weight_kg: float = Field(gt=0)
    max_volume_m3: float = Field(gt=0)
    fuel_consumption_l_100km: float = Field(gt=0)
    cost_per_km: float = Field(ge=0)

    @field_validator("plate_number")
    @classmethod
    def clean_plate(cls, v: str) -> str:
        return validate_plate_number(v)

    @field_validator("model_name")
    @classmethod
    def clean_model(cls, v: str) -> str:
        return validate_vehicle_model(v)


class AssignExternalRequest(BaseModel):
    order_ids: list[int] = Field(min_length=1, max_length=30)
    vehicle_id: int | None = None
    vehicle: ExternalVehicleInput | None = None
    driver_id: int | None = None
    planned_date: date = Field(default_factory=date.today)

    @field_validator("order_ids")
    @classmethod
    def unique_orders(cls, v: list[int]) -> list[int]:
        if len(set(v)) != len(v):
            raise ValueError("order_ids must not contain duplicates")
        return v

    @model_validator(mode="after")
    def validate_vehicle_choice(self):
        if (self.vehicle_id is None) == (self.vehicle is None):
            raise ValueError("Provide either vehicle_id or vehicle")
        return self
