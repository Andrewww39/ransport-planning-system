from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, selectinload

from app.core.database import get_db
from app.core.maps import get_route_geometry
from app.modules.analytics.models import SystemSettings
from app.modules.analytics.service import get_system_settings
from app.modules.auth.models import User, UserRole
from app.modules.auth.security import require_role
from app.modules.communications.schemas import (
    DriverRouteOut,
    DriverStopOut,
    DriverSyncRequest,
    DriverSyncResponse,
    StopStatusOut,
    StopStatusUpdate,
)
from app.modules.communications.service import notify_dispatchers
from app.modules.orders.models import OrderStatus, VehicleStatus
from app.modules.routing.models import Route, RouteStatus, RouteStop, StopStatus

router = APIRouter(
    prefix="/api/driver",
    tags=["Driver"],
    dependencies=[Depends(require_role(UserRole.DRIVER))],
)

DONE_STOP_STATUSES = {StopStatus.DELIVERED, StopStatus.FAILED}


def _build_driver_stop(stop: RouteStop) -> DriverStopOut:
    order = stop.order
    return DriverStopOut(
        id=stop.id,
        order_id=stop.order_id,
        sequence_number=stop.sequence_number,
        estimated_arrival=stop.estimated_arrival,
        status=stop.status,
        confirmed_at=stop.confirmed_at,
        customer_name=order.customer_name,
        address=order.address,
        latitude=order.latitude,
        longitude=order.longitude,
        time_window_start=order.time_window_start,
        time_window_end=order.time_window_end,
        weight_kg=order.weight_kg,
        volume_m3=order.volume_m3,
        cargo_category=order.cargo_category,
    )


def _build_driver_route(route: Route, settings: SystemSettings) -> DriverRouteOut:
    sorted_stops = sorted(route.stops, key=lambda s: s.sequence_number)
    depot = (settings.depot_lat, settings.depot_lon)
    coords = [
        (s.order.latitude, s.order.longitude)
        for s in sorted_stops
        if s.order.latitude is not None and s.order.longitude is not None
    ]
    if len(coords) == len(sorted_stops) and coords:
        geometry = get_route_geometry([depot] + coords + [depot])["geometry"]
    else:
        geometry = {"type": "LineString", "coordinates": []}

    vehicle = route.vehicle
    return DriverRouteOut(
        id=route.id,
        vehicle_id=route.vehicle_id,
        plate_number=vehicle.plate_number,
        model_name=vehicle.model_name,
        is_external=vehicle.is_external,
        driver_id=route.driver_id,
        status=route.status,
        total_distance_km=route.total_distance_km,
        estimated_duration_min=route.estimated_duration_min,
        planned_date=route.planned_date,
        stops_count=len(sorted_stops),
        created_at=route.created_at,
        stops=[_build_driver_stop(s) for s in sorted_stops],
        geometry=geometry,
    )


def _load_driver_route(db: Session, route_id: int) -> Route | None:
    return db.scalar(
        select(Route)
        .options(selectinload(Route.stops).selectinload(RouteStop.order), selectinload(Route.vehicle))
        .where(Route.id == route_id)
    )


def _load_driver_stop(db: Session, stop_id: int) -> RouteStop | None:
    return db.scalar(
        select(RouteStop)
        .options(
            selectinload(RouteStop.order),
            selectinload(RouteStop.route).selectinload(Route.stops).selectinload(RouteStop.order),
            selectinload(RouteStop.route).selectinload(Route.vehicle),
        )
        .where(RouteStop.id == stop_id)
    )


def _commit_confirm_route(db: Session, route: Route) -> None:
    route.status = RouteStatus.IN_PROGRESS
    for stop in route.stops:
        stop.order.status = OrderStatus.IN_TRANSIT
    db.commit()
    db.refresh(route)


def _commit_stop_status(
    db: Session,
    stop: RouteStop,
    new_status: StopStatus,
    confirmed_at: datetime | None,
) -> bool:
    route = stop.route
    stop.status = new_status
    stop.confirmed_at = confirmed_at or datetime.now(timezone.utc)
    if new_status == StopStatus.DELIVERED:
        stop.order.status = OrderStatus.DELIVERED

    all_done = all(s.status in DONE_STOP_STATUSES for s in route.stops)
    if all_done:
        route.status = RouteStatus.COMPLETED
        route.vehicle.status = VehicleStatus.AVAILABLE

    db.commit()
    db.refresh(stop)
    db.refresh(route)
    return all_done


async def _push_confirm_notification(db: Session, route: Route, driver: User) -> None:
    await notify_dispatchers(
        db=db,
        notif_type="driver_confirmed",
        title=f"Водій підтвердив рейс #{route.id}",
        message=f"{driver.full_name} підтвердив готовність до рейсу #{route.id}",
        payload={"route_id": route.id, "driver_id": driver.id},
    )


async def _push_stop_notification(
    db: Session,
    stop: RouteStop,
    driver: User,
    all_done: bool,
) -> None:
    route = stop.route
    if all_done:
        await notify_dispatchers(
            db=db,
            notif_type="route_completed",
            title=f"Рейс #{route.id} завершено",
            message=f"Водій {driver.full_name} завершив рейс #{route.id}",
            payload={"route_id": route.id, "stop_id": stop.id, "driver_id": driver.id},
        )
    else:
        await notify_dispatchers(
            db=db,
            notif_type="stop_updated",
            title=f"Оновлено зупинку #{stop.sequence_number} рейсу #{route.id}",
            message=f"Статус зупинки змінено на {stop.status.value}",
            payload={
                "route_id": route.id,
                "stop_id": stop.id,
                "order_id": stop.order_id,
                "status": stop.status.value,
                "confirmed_at": stop.confirmed_at.isoformat() if stop.confirmed_at else None,
            },
        )


@router.get("/routes", response_model=list[DriverRouteOut])
def list_driver_routes(
    status_filter: RouteStatus | None = Query(default=None, alias="status"),
    current_user: User = Depends(require_role(UserRole.DRIVER)),
    db: Session = Depends(get_db),
):
    stmt = (
        select(Route)
        .options(selectinload(Route.stops).selectinload(RouteStop.order), selectinload(Route.vehicle))
        .where(Route.driver_id == current_user.id)
        .order_by(Route.planned_date.desc(), Route.id.desc())
    )
    if status_filter is not None:
        stmt = stmt.where(Route.status == status_filter)
    routes = list(db.scalars(stmt).all())
    settings = get_system_settings(db)
    return [_build_driver_route(route, settings) for route in routes]


@router.post("/routes/{route_id}/confirm", response_model=DriverRouteOut)
async def confirm_route(
    route_id: int,
    current_user: User = Depends(require_role(UserRole.DRIVER)),
    db: Session = Depends(get_db),
):
    route = _load_driver_route(db, route_id)
    if route is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Route not found")
    if route.driver_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Route is assigned to another driver",
        )
    if route.status != RouteStatus.APPROVED:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only approved routes can be confirmed",
        )

    try:
        _commit_confirm_route(db, route)
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to confirm route",
        )

    await _push_confirm_notification(db, route, current_user)
    settings = get_system_settings(db)
    return _build_driver_route(route, settings)


@router.patch("/stops/{stop_id}/status", response_model=StopStatusOut)
async def update_stop_status(
    stop_id: int,
    data: StopStatusUpdate,
    current_user: User = Depends(require_role(UserRole.DRIVER)),
    db: Session = Depends(get_db),
):
    stop = _load_driver_stop(db, stop_id)
    if stop is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Stop not found")

    route = stop.route
    if route.driver_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Stop belongs to another driver's route",
        )
    if route.status != RouteStatus.IN_PROGRESS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Route must be in_progress to update stops",
        )

    try:
        all_done = _commit_stop_status(db, stop, data.status, data.confirmed_at)
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to update stop status",
        )

    await _push_stop_notification(db, stop, current_user, all_done)
    return StopStatusOut(
        stop=_build_driver_stop(stop),
        route_id=route.id,
        route_status=route.status,
        route_completed=all_done,
    )


@router.post("/sync", response_model=DriverSyncResponse)
async def sync_driver_events(
    data: DriverSyncRequest,
    current_user: User = Depends(require_role(UserRole.DRIVER)),
    db: Session = Depends(get_db),
):
    synced_count = 0
    errors: list[str] = []

    for idx, event in enumerate(data.events, start=1):
        if event.type == "confirm_route":
            route = _load_driver_route(db, event.id)
            if route is None:
                errors.append(f"Event {idx}: route {event.id} not found")
                continue
            if route.driver_id != current_user.id:
                errors.append(f"Event {idx}: access denied for route {event.id}")
                continue
            if route.status in {RouteStatus.IN_PROGRESS, RouteStatus.COMPLETED, RouteStatus.ARCHIVED}:
                continue
            if route.status != RouteStatus.APPROVED:
                errors.append(f"Event {idx}: route {event.id} cannot be confirmed from status {route.status.value}")
                continue

            try:
                _commit_confirm_route(db, route)
            except SQLAlchemyError:
                db.rollback()
                errors.append(f"Event {idx}: database error confirming route {event.id}")
                continue

            await _push_confirm_notification(db, route, current_user)
            synced_count += 1
            continue

        if event.status not in DONE_STOP_STATUSES:
            errors.append(f"Event {idx}: invalid stop status for stop {event.id}")
            continue

        stop = _load_driver_stop(db, event.id)
        if stop is None:
            errors.append(f"Event {idx}: stop {event.id} not found")
            continue

        route = stop.route
        if route.driver_id != current_user.id:
            errors.append(f"Event {idx}: access denied for stop {event.id}")
            continue
        if stop.status == event.status:
            continue
        if route.status != RouteStatus.IN_PROGRESS:
            errors.append(f"Event {idx}: route {route.id} is not in_progress")
            continue

        try:
            all_done = _commit_stop_status(db, stop, event.status, event.confirmed_at)
        except SQLAlchemyError:
            db.rollback()
            errors.append(f"Event {idx}: database error updating stop {event.id}")
            continue

        await _push_stop_notification(db, stop, current_user, all_done)
        synced_count += 1

    return DriverSyncResponse(synced_count=synced_count, errors=errors)
