from datetime import date, datetime, time
from typing import Literal

from pydantic import BaseModel, ConfigDict

from app.modules.routing.models import RouteStatus, StopStatus


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    type: str
    title: str
    message: str
    payload: dict | None
    is_read: bool
    created_at: datetime


class ReadAllOut(BaseModel):
    updated_count: int


class DriverStopOut(BaseModel):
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
    time_window_start: time
    time_window_end: time
    weight_kg: float
    volume_m3: float
    cargo_category: str


class DriverRouteOut(BaseModel):
    id: int
    vehicle_id: int
    plate_number: str
    model_name: str
    is_external: bool
    driver_id: int | None
    status: RouteStatus
    total_distance_km: float
    estimated_duration_min: int
    planned_date: date
    stops_count: int
    created_at: datetime
    stops: list[DriverStopOut]
    geometry: dict


class StopStatusUpdate(BaseModel):
    status: Literal[StopStatus.DELIVERED, StopStatus.FAILED]
    confirmed_at: datetime | None = None


class StopStatusOut(BaseModel):
    stop: DriverStopOut
    route_id: int
    route_status: RouteStatus
    route_completed: bool


class DriverSyncEvent(BaseModel):
    type: Literal["confirm_route", "update_stop"]
    id: int
    status: StopStatus | None = None
    confirmed_at: datetime | None = None


class DriverSyncRequest(BaseModel):
    events: list[DriverSyncEvent]


class DriverSyncResponse(BaseModel):
    synced_count: int
    errors: list[str]
