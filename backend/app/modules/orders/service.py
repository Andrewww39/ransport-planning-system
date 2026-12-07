import csv
import io
import json

from fastapi import HTTPException, status
from pydantic import ValidationError
from sqlalchemy import and_, func, or_, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.maps import geocode_address
from app.modules.auth.models import User, UserRole
from app.modules.orders.models import CargoCompatibility, Order, OrderStatus, Vehicle
from app.modules.orders.schemas import ImportResult, OrderCreate, VehicleCreate, VehicleImportResult

MAX_IMPORT_BYTES = 10 * 1024 * 1024


def _clean_csv_row(row: dict[str | None, str | None]) -> dict:
    cleaned = {}
    for raw_k, raw_v in row.items():
        if raw_k is None:
            continue
        k = raw_k.strip()
        v = raw_v.strip() if isinstance(raw_v, str) else raw_v
        if v == "":
            if k in {"external_id", "latitude", "longitude"}:
                cleaned[k] = None
            elif k != "priority":
                cleaned[k] = v
            continue
        cleaned[k] = v
    return cleaned


def parse_import_file(filename: str, content: bytes) -> list[dict]:
    if len(content) > MAX_IMPORT_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="File size exceeds 10 MB limit",
        )

    lower_name = (filename or "").lower()
    if not (lower_name.endswith(".csv") or lower_name.endswith(".json")):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only CSV and JSON files are supported",
        )

    try:
        text_data = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File must be UTF-8 encoded",
        )

    if lower_name.endswith(".csv"):
        reader = csv.DictReader(io.StringIO(text_data))
        if not reader.fieldnames:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="CSV file is empty or missing headers",
            )
        return [_clean_csv_row(row) for row in reader]

    try:
        parsed = json.loads(text_data)
    except json.JSONDecodeError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid JSON: {exc.msg}",
        )

    if isinstance(parsed, dict) and isinstance(parsed.get("orders"), list):
        return parsed["orders"]
    if isinstance(parsed, list):
        return parsed
    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="JSON must be a list of orders or an object with an 'orders' list",
    )


def import_orders(db: Session, filename: str, content: bytes) -> ImportResult:
    rows = parse_import_file(filename, content)
    imported_count = 0
    failed_count = 0
    needs_geocoding_ids: list[int] = []
    errors: list[str] = []

    for idx, raw_row in enumerate(rows, start=1):
        try:
            item = OrderCreate.model_validate(raw_row)
        except ValidationError as exc:
            failed_count += 1
            msg = "; ".join(err["msg"] for err in exc.errors())
            errors.append(f"Row {idx}: {msg}")
            continue

        lat = item.latitude
        lon = item.longitude
        if lat is None or lon is None:
            geo = geocode_address(item.address)
            if geo["status"] == "ok":
                lat = geo["latitude"]
                lon = geo["longitude"]

        order = Order(
            external_id=item.external_id,
            customer_name=item.customer_name,
            address=item.address,
            latitude=lat,
            longitude=lon,
            weight_kg=item.weight_kg,
            volume_m3=item.volume_m3,
            cargo_category=item.cargo_category,
            time_window_start=item.time_window_start,
            time_window_end=item.time_window_end,
            revenue=item.revenue,
            status=OrderStatus.NEW,
            priority=item.priority,
        )

        try:
            with db.begin_nested():
                db.add(order)
                db.flush()
        except SQLAlchemyError as exc:
            failed_count += 1
            errors.append(f"Row {idx}: database error ({exc.__class__.__name__})")
            continue

        imported_count += 1
        if order.latitude is None or order.longitude is None:
            needs_geocoding_ids.append(order.id)

    db.commit()
    return ImportResult(
        imported_count=imported_count,
        failed_count=failed_count,
        needs_geocoding_ids=needs_geocoding_ids,
        errors=errors,
    )


def _clean_vehicle_csv_row(row: dict[str | None, str | None]) -> dict:
    cleaned = {}
    for raw_k, raw_v in row.items():
        if raw_k is None:
            continue
        k = raw_k.strip()
        v = raw_v.strip() if isinstance(raw_v, str) else raw_v
        if v == "":
            if k == "driver_id":
                cleaned[k] = None
            elif k not in {"status", "is_external"}:
                cleaned[k] = v
            continue
        cleaned[k] = v
    return cleaned


def parse_vehicle_import_file(filename: str, content: bytes) -> list[dict]:
    if len(content) > MAX_IMPORT_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="File size exceeds 10 MB limit",
        )

    lower_name = (filename or "").lower()
    if not (lower_name.endswith(".csv") or lower_name.endswith(".json")):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only CSV and JSON files are supported",
        )

    try:
        text_data = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File must be UTF-8 encoded",
        )

    if lower_name.endswith(".csv"):
        reader = csv.DictReader(io.StringIO(text_data))
        if not reader.fieldnames:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="CSV file is empty or missing headers",
            )
        return [_clean_vehicle_csv_row(row) for row in reader]

    try:
        parsed = json.loads(text_data)
    except json.JSONDecodeError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid JSON: {exc.msg}",
        )

    if isinstance(parsed, dict) and isinstance(parsed.get("vehicles"), list):
        return parsed["vehicles"]
    if isinstance(parsed, list):
        return parsed
    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="JSON must be a list of vehicles or an object with a 'vehicles' list",
    )


def import_vehicles(db: Session, filename: str, content: bytes) -> VehicleImportResult:
    rows = parse_vehicle_import_file(filename, content)
    existing_plates = {
        p.lower() for p in db.scalars(select(Vehicle.plate_number)).all() if p
    }
    imported_count = 0
    failed_count = 0
    errors: list[str] = []

    for idx, raw_row in enumerate(rows, start=1):
        try:
            item = VehicleCreate.model_validate(raw_row)
        except ValidationError as exc:
            failed_count += 1
            msg = "; ".join(err["msg"] for err in exc.errors())
            errors.append(f"Row {idx}: {msg}")
            continue

        plate_key = item.plate_number.lower()
        if plate_key in existing_plates:
            failed_count += 1
            errors.append(
                f"Row {idx}: Vehicle with plate number '{item.plate_number}' already exists"
            )
            continue

        if item.driver_id is not None:
            driver = db.get(User, item.driver_id)
            if driver is None or driver.role != UserRole.DRIVER:
                failed_count += 1
                errors.append(f"Row {idx}: Invalid driver_id {item.driver_id}")
                continue

        vehicle = Vehicle(
            plate_number=item.plate_number,
            model_name=item.model_name,
            max_weight_kg=item.max_weight_kg,
            max_volume_m3=item.max_volume_m3,
            fuel_consumption_l_100km=item.fuel_consumption_l_100km,
            cost_per_km=item.cost_per_km,
            status=item.status,
            is_external=item.is_external,
            driver_id=item.driver_id,
        )

        try:
            with db.begin_nested():
                db.add(vehicle)
                db.flush()
        except SQLAlchemyError as exc:
            failed_count += 1
            errors.append(f"Row {idx}: database error ({exc.__class__.__name__})")
            continue

        existing_plates.add(plate_key)
        imported_count += 1

    db.commit()
    return VehicleImportResult(
        imported_count=imported_count,
        failed_count=failed_count,
        errors=errors,
    )


def check_compatibility(db: Session, category_a: str, category_b: str) -> bool:
    a = category_a.strip().lower()
    b = category_b.strip().lower()
    if a == b:
        return True

    rule = db.scalar(
        select(CargoCompatibility).where(
            or_(
                and_(
                    func.lower(CargoCompatibility.category_a) == a,
                    func.lower(CargoCompatibility.category_b) == b,
                ),
                and_(
                    func.lower(CargoCompatibility.category_a) == b,
                    func.lower(CargoCompatibility.category_b) == a,
                ),
            )
        )
    )
    return rule.is_compatible if rule is not None else True


def check_orders_compatibility(
    db: Session, orders: list[Order]
) -> tuple[bool, list[tuple[str, str]]]:
    categories: list[str] = []
    seen: set[str] = set()
    for order in orders:
        low = order.cargo_category.strip().lower()
        if low not in seen:
            seen.add(low)
            categories.append(order.cargo_category.strip())

    if len(categories) < 2:
        return True, []

    rules = list(db.scalars(select(CargoCompatibility)).all())
    blocked_pairs = {
        frozenset((r.category_a.strip().lower(), r.category_b.strip().lower()))
        for r in rules
        if not r.is_compatible
    }

    conflicts: list[tuple[str, str]] = []
    for i in range(len(categories)):
        for j in range(i + 1, len(categories)):
            pair = frozenset((categories[i].lower(), categories[j].lower()))
            if pair in blocked_pairs:
                conflicts.append((categories[i], categories[j]))

    return len(conflicts) == 0, conflicts
