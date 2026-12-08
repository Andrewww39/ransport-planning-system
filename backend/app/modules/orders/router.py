from typing import Literal

from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile, status
from sqlalchemy import and_, case, func, or_, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.maps import geocode_address
from app.modules.auth.models import UserRole
from app.modules.auth.security import require_role
from app.modules.orders.models import CargoCompatibility, Order, OrderStatus
from app.modules.orders.schemas import (
    CompatibilityCreate,
    CompatibilityOut,
    ImportResult,
    OrderCreate,
    OrderListResponse,
    OrderLocationUpdate,
    OrderOut,
    OrderUpdate,
)
from app.modules.orders.service import MAX_IMPORT_BYTES, import_orders
from app.modules.routing.models import RouteStop

router = APIRouter(prefix="/api/orders", tags=["Orders"])


@router.get(
    "/",
    response_model=OrderListResponse,
    dependencies=[Depends(require_role(UserRole.DISPATCHER))],
)
def list_orders(
    status_filter: OrderStatus | None = Query(default=None, alias="status"),
    cargo_category: str | None = None,
    search: str | None = None,
    sort_by: Literal["id", "status", "revenue", "weight_kg", "volume_m3"] = Query(default="id"),
    sort_dir: Literal["asc", "desc"] = Query(default="desc"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    filters = []
    if status_filter is not None:
        filters.append(Order.status == status_filter)
    if cargo_category:
        filters.append(func.lower(Order.cargo_category) == cargo_category.strip().lower())
    if search:
        pattern = f"%{search.strip()}%"
        filters.append(or_(Order.customer_name.ilike(pattern), Order.address.ilike(pattern)))

    if sort_by == "status":
        sort_expr = case(
            (Order.status == OrderStatus.NEW, 0),
            (Order.status == OrderStatus.UNALLOCATED, 1),
            (Order.status == OrderStatus.WAITING_POOL, 2),
            (Order.status == OrderStatus.ASSIGNED, 3),
            (Order.status == OrderStatus.IN_TRANSIT, 4),
            (Order.status == OrderStatus.DELIVERED, 5),
            (Order.status == OrderStatus.ARCHIVED, 6),
            else_=7,
        )
    elif sort_by == "revenue":
        sort_expr = Order.revenue
    elif sort_by == "weight_kg":
        sort_expr = Order.weight_kg
    elif sort_by == "volume_m3":
        sort_expr = Order.volume_m3
    else:
        sort_expr = Order.id

    order_clause = sort_expr.asc() if sort_dir == "asc" else sort_expr.desc()

    total = db.scalar(select(func.count(Order.id)).where(*filters)) or 0
    stmt = (
        select(Order)
        .where(*filters)
        .order_by(order_clause, Order.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    items = list(db.scalars(stmt).all())
    return OrderListResponse(
        items=[OrderOut.model_validate(item) for item in items],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.post(
    "/",
    response_model=OrderOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_role(UserRole.DISPATCHER))],
)
def create_order(data: OrderCreate, db: Session = Depends(get_db)):
    lat = data.latitude
    lon = data.longitude
    if lat is None or lon is None:
        geo = geocode_address(data.address)
        if geo["status"] == "ok":
            lat = geo["latitude"]
            lon = geo["longitude"]

    order = Order(
        external_id=data.external_id,
        customer_name=data.customer_name,
        address=data.address,
        latitude=lat,
        longitude=lon,
        weight_kg=data.weight_kg,
        volume_m3=data.volume_m3,
        cargo_category=data.cargo_category,
        time_window_start=data.time_window_start,
        time_window_end=data.time_window_end,
        revenue=data.revenue,
        status=OrderStatus.NEW,
        priority=data.priority,
    )
    db.add(order)
    db.commit()
    db.refresh(order)
    return order


@router.post(
    "/import",
    response_model=ImportResult,
    dependencies=[Depends(require_role(UserRole.DISPATCHER))],
)
async def import_orders_file(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    content = await file.read(MAX_IMPORT_BYTES + 1)
    return import_orders(db, file.filename or "", content)


@router.get(
    "/compatibility",
    response_model=list[CompatibilityOut],
    dependencies=[Depends(require_role(UserRole.DISPATCHER, UserRole.ADMIN))],
)
def list_compatibility_rules(db: Session = Depends(get_db)):
    return list(db.scalars(select(CargoCompatibility).order_by(CargoCompatibility.id.asc())).all())


@router.post(
    "/compatibility",
    response_model=CompatibilityOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_role(UserRole.ADMIN))],
)
def create_compatibility_rule(data: CompatibilityCreate, db: Session = Depends(get_db)):
    a = data.category_a.lower()
    b = data.category_b.lower()
    existing = db.scalar(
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
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Compatibility rule for this cargo pair already exists",
        )

    rule = CargoCompatibility(
        category_a=data.category_a,
        category_b=data.category_b,
        is_compatible=data.is_compatible,
    )
    db.add(rule)
    db.commit()
    db.refresh(rule)
    return rule


@router.delete(
    "/compatibility/{rule_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_role(UserRole.ADMIN))],
)
def delete_compatibility_rule(rule_id: int, db: Session = Depends(get_db)):
    rule = db.get(CargoCompatibility, rule_id)
    if rule is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Compatibility rule not found",
        )
    db.delete(rule)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/{order_id}",
    response_model=OrderOut,
    dependencies=[Depends(require_role(UserRole.DISPATCHER))],
)
def get_order(order_id: int, db: Session = Depends(get_db)):
    order = db.get(Order, order_id)
    if order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    return order


@router.patch(
    "/{order_id}",
    response_model=OrderOut,
    dependencies=[Depends(require_role(UserRole.DISPATCHER))],
)
def update_order(order_id: int, data: OrderUpdate, db: Session = Depends(get_db)):
    order = db.get(Order, order_id)
    if order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")

    fields = data.model_fields_set
    new_start = data.time_window_start if "time_window_start" in fields else order.time_window_start
    new_end = data.time_window_end if "time_window_end" in fields else order.time_window_end
    if new_start is None or new_end is None or new_end <= new_start:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="time_window_end must be greater than time_window_start",
        )

    new_lat = data.latitude if "latitude" in fields else order.latitude
    new_lon = data.longitude if "longitude" in fields else order.longitude
    if (new_lat is None) != (new_lon is None):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="latitude and longitude must both be set or both null",
        )

    for attr in fields:
        val = getattr(data, attr)
        if val is None and attr not in {"external_id", "latitude", "longitude"}:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"{attr} cannot be null",
            )
        setattr(order, attr, val)

    db.commit()
    db.refresh(order)
    return order


@router.patch(
    "/{order_id}/location",
    response_model=OrderOut,
    dependencies=[Depends(require_role(UserRole.DISPATCHER))],
)
def update_order_location(
    order_id: int,
    data: OrderLocationUpdate,
    db: Session = Depends(get_db),
):
    order = db.get(Order, order_id)
    if order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    order.latitude = data.latitude
    order.longitude = data.longitude
    db.commit()
    db.refresh(order)
    return order


@router.delete(
    "/{order_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_role(UserRole.DISPATCHER))],
)
def delete_order(order_id: int, db: Session = Depends(get_db)):
    order = db.get(Order, order_id)
    if order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    if db.scalar(select(RouteStop.id).where(RouteStop.order_id == order_id).limit(1)) is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot delete an order assigned to a route",
        )
    db.delete(order)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
