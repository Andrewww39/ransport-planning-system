from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.modules.auth.models import User, UserRole
from app.modules.auth.security import require_role
from app.modules.orders.models import Vehicle, VehicleStatus
from app.modules.orders.schemas import (
    DriverOptionOut,
    VehicleCreate,
    VehicleImportResult,
    VehicleOut,
    VehicleUpdate,
)
from app.modules.orders.service import MAX_IMPORT_BYTES, import_vehicles
from app.modules.routing.models import Route

router = APIRouter(
    prefix="/api/vehicles",
    tags=["Vehicles"],
    dependencies=[Depends(require_role(UserRole.DISPATCHER, UserRole.ADMIN))],
)


def _validate_driver(db: Session, driver_id: int | None) -> None:
    if driver_id is None:
        return
    driver = db.get(User, driver_id)
    if driver is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Driver not found")
    if driver.role != UserRole.DRIVER:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Assigned user must have driver role",
        )


@router.get("/drivers", response_model=list[DriverOptionOut])
def list_drivers(db: Session = Depends(get_db)):
    stmt = (
        select(User)
        .where(User.role == UserRole.DRIVER, User.is_active.is_(True))
        .order_by(User.full_name.asc())
    )
    return list(db.scalars(stmt).all())


@router.get("/", response_model=list[VehicleOut])
def list_vehicles(
    status_filter: VehicleStatus | None = Query(default=None, alias="status"),
    is_external: bool | None = None,
    db: Session = Depends(get_db),
):
    stmt = select(Vehicle).order_by(Vehicle.id.asc())
    if status_filter is not None:
        stmt = stmt.where(Vehicle.status == status_filter)
    if is_external is not None:
        stmt = stmt.where(Vehicle.is_external.is_(is_external))
    return list(db.scalars(stmt).all())


@router.post("/", response_model=VehicleOut, status_code=status.HTTP_201_CREATED)
def create_vehicle(data: VehicleCreate, db: Session = Depends(get_db)):
    if (
        db.scalar(
            select(Vehicle.id).where(
                func.lower(Vehicle.plate_number) == data.plate_number.lower()
            )
        )
        is not None
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Vehicle with this plate number already exists",
        )
    _validate_driver(db, data.driver_id)

    vehicle = Vehicle(
        plate_number=data.plate_number,
        model_name=data.model_name,
        max_weight_kg=data.max_weight_kg,
        max_volume_m3=data.max_volume_m3,
        fuel_consumption_l_100km=data.fuel_consumption_l_100km,
        cost_per_km=data.cost_per_km,
        status=data.status,
        is_external=data.is_external,
        driver_id=data.driver_id,
    )
    db.add(vehicle)
    db.commit()
    db.refresh(vehicle)
    return vehicle


@router.post("/import", response_model=VehicleImportResult)
async def import_vehicles_file(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    content = await file.read(MAX_IMPORT_BYTES + 1)
    return import_vehicles(db, file.filename or "", content)


@router.patch("/{vehicle_id}", response_model=VehicleOut)
def update_vehicle(vehicle_id: int, data: VehicleUpdate, db: Session = Depends(get_db)):
    vehicle = db.get(Vehicle, vehicle_id)
    if vehicle is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vehicle not found")

    fields = data.model_fields_set
    if "plate_number" in fields and data.plate_number is not None:
        existing_id = db.scalar(
            select(Vehicle.id).where(
                func.lower(Vehicle.plate_number) == data.plate_number.lower(),
                Vehicle.id != vehicle_id,
            )
        )
        if existing_id is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Vehicle with this plate number already exists",
            )

    if "driver_id" in fields:
        _validate_driver(db, data.driver_id)

    for attr in fields:
        val = getattr(data, attr)
        if val is None and attr != "driver_id":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"{attr} cannot be null",
            )
        setattr(vehicle, attr, val)

    db.commit()
    db.refresh(vehicle)
    return vehicle


@router.delete("/{vehicle_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_vehicle(vehicle_id: int, db: Session = Depends(get_db)):
    vehicle = db.get(Vehicle, vehicle_id)
    if vehicle is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vehicle not found")
    if db.scalar(select(Route.id).where(Route.vehicle_id == vehicle_id).limit(1)) is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot delete a vehicle assigned to a route",
        )
    db.delete(vehicle)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
