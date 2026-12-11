from datetime import datetime, time

from pydantic import BaseModel, ConfigDict, Field, computed_field, field_validator, model_validator

from app.core.validators import (
    normalize_spaces,
    validate_meaningful_text,
    validate_plate_number,
    validate_vehicle_model,
)
from app.modules.orders.models import OrderStatus, VehicleStatus


def _strip_required(value: str, label: str) -> str:
    text = normalize_spaces(value)
    if not text:
        raise ValueError(f"{label} cannot be empty")
    return text


class OrderCreate(BaseModel):
    external_id: str | None = Field(default=None, max_length=64)
    customer_name: str = Field(min_length=1, max_length=255)
    address: str = Field(min_length=1, max_length=500)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    weight_kg: float = Field(gt=0)
    volume_m3: float = Field(gt=0)
    cargo_category: str = Field(min_length=1, max_length=100)
    time_window_start: time
    time_window_end: time
    revenue: float = Field(ge=0)
    priority: int = Field(default=1, ge=1, le=5)

    @field_validator("customer_name")
    @classmethod
    def clean_customer(cls, v: str) -> str:
        return validate_meaningful_text(
            v, min_len=2, max_len=255, min_letters=2, label_uk="Клієнт"
        )

    @field_validator("address")
    @classmethod
    def clean_address(cls, v: str) -> str:
        return validate_meaningful_text(
            v, min_len=5, max_len=500, min_letters=3, label_uk="Адреса доставки"
        )

    @field_validator("cargo_category")
    @classmethod
    def clean_category(cls, v: str) -> str:
        return _strip_required(v, "cargo_category")

    @model_validator(mode="after")
    def validate_rules(self):
        if self.time_window_end <= self.time_window_start:
            raise ValueError("time_window_end must be greater than time_window_start")
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("latitude and longitude must both be provided or both omitted")
        return self


class OrderUpdate(BaseModel):
    external_id: str | None = Field(default=None, max_length=64)
    customer_name: str | None = Field(default=None, min_length=1, max_length=255)
    address: str | None = Field(default=None, min_length=1, max_length=500)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    weight_kg: float | None = Field(default=None, gt=0)
    volume_m3: float | None = Field(default=None, gt=0)
    cargo_category: str | None = Field(default=None, min_length=1, max_length=100)
    time_window_start: time | None = None
    time_window_end: time | None = None
    revenue: float | None = Field(default=None, ge=0)
    status: OrderStatus | None = None
    priority: int | None = Field(default=None, ge=1, le=5)

    @field_validator("customer_name")
    @classmethod
    def clean_customer(cls, v: str | None) -> str | None:
        return (
            validate_meaningful_text(
                v, min_len=2, max_len=255, min_letters=2, label_uk="Клієнт"
            )
            if v is not None
            else None
        )

    @field_validator("address")
    @classmethod
    def clean_address(cls, v: str | None) -> str | None:
        return (
            validate_meaningful_text(
                v, min_len=5, max_len=500, min_letters=3, label_uk="Адреса доставки"
            )
            if v is not None
            else None
        )

    @field_validator("cargo_category")
    @classmethod
    def clean_category(cls, v: str | None) -> str | None:
        return _strip_required(v, "cargo_category") if v is not None else None

    @model_validator(mode="after")
    def validate_window(self):
        if (
            self.time_window_start is not None
            and self.time_window_end is not None
            and self.time_window_end <= self.time_window_start
        ):
            raise ValueError("time_window_end must be greater than time_window_start")
        return self


class OrderLocationUpdate(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)


class OrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    external_id: str | None
    customer_name: str
    address: str
    latitude: float | None
    longitude: float | None
    weight_kg: float
    volume_m3: float
    cargo_category: str
    time_window_start: time
    time_window_end: time
    revenue: float
    status: OrderStatus
    priority: int
    created_at: datetime

    @computed_field
    @property
    def needs_geocoding(self) -> bool:
        return self.latitude is None or self.longitude is None


class OrderListResponse(BaseModel):
    items: list[OrderOut]
    total: int
    page: int
    page_size: int


class ImportResult(BaseModel):
    imported_count: int
    failed_count: int
    needs_geocoding_ids: list[int]
    errors: list[str]


class VehicleCreate(BaseModel):
    plate_number: str = Field(min_length=4, max_length=32)
    model_name: str = Field(min_length=3, max_length=100)
    max_weight_kg: float = Field(gt=0)
    max_volume_m3: float = Field(gt=0)
    fuel_consumption_l_100km: float = Field(gt=0)
    cost_per_km: float = Field(ge=0)
    status: VehicleStatus = VehicleStatus.AVAILABLE
    is_external: bool = False
    driver_id: int | None = None

    @field_validator("plate_number")
    @classmethod
    def clean_plate(cls, v: str) -> str:
        return validate_plate_number(v)

    @field_validator("model_name")
    @classmethod
    def clean_model(cls, v: str) -> str:
        return validate_vehicle_model(v)


class VehicleUpdate(BaseModel):
    plate_number: str | None = Field(default=None, min_length=4, max_length=32)
    model_name: str | None = Field(default=None, min_length=3, max_length=100)
    max_weight_kg: float | None = Field(default=None, gt=0)
    max_volume_m3: float | None = Field(default=None, gt=0)
    fuel_consumption_l_100km: float | None = Field(default=None, gt=0)
    cost_per_km: float | None = Field(default=None, ge=0)
    status: VehicleStatus | None = None
    is_external: bool | None = None
    driver_id: int | None = None

    @field_validator("plate_number")
    @classmethod
    def clean_plate(cls, v: str | None) -> str | None:
        return validate_plate_number(v) if v is not None else None

    @field_validator("model_name")
    @classmethod
    def clean_model(cls, v: str | None) -> str | None:
        return validate_vehicle_model(v) if v is not None else None


class VehicleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    plate_number: str
    model_name: str
    max_weight_kg: float
    max_volume_m3: float
    fuel_consumption_l_100km: float
    cost_per_km: float
    status: VehicleStatus
    is_external: bool
    driver_id: int | None


class VehicleImportResult(BaseModel):
    imported_count: int
    failed_count: int
    errors: list[str]


class DriverOptionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    phone: str | None
    is_active: bool


class CompatibilityCreate(BaseModel):
    category_a: str = Field(min_length=1, max_length=100)
    category_b: str = Field(min_length=1, max_length=100)
    is_compatible: bool

    @field_validator("category_a", "category_b")
    @classmethod
    def clean_cat(cls, v: str) -> str:
        return _strip_required(v, "category")

    @model_validator(mode="after")
    def validate_distinct(self):
        if self.category_a.lower() == self.category_b.lower():
            raise ValueError("category_a and category_b must be different")
        return self


class CompatibilityOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    category_a: str
    category_b: str
    is_compatible: bool
