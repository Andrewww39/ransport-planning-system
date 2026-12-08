from datetime import date

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, selectinload

from app.core.maps import get_route_geometry
from app.modules.analytics.models import SystemSettings
from app.modules.analytics.service import calc_route_financials, get_system_settings
from app.modules.auth.models import User, UserRole
from app.modules.communications.service import create_and_push_notification
from app.modules.orders.models import (
    CargoCompatibility,
    Order,
    OrderStatus,
    Vehicle,
    VehicleStatus,
)
from app.modules.orders.service import check_orders_compatibility
from app.modules.routing.models import Route, RouteStatus, RouteStop, StopStatus
from app.modules.routing.schemas import (
    AssignExternalRequest,
    PlanRequest,
    PlanResponse,
    RouteApproveRequest,
    RouteDetailOut,
    RouteStopOut,
    RouteSummaryOut,
)
from app.modules.routing.solver import (
    MAX_STOPS_PER_ROUTE,
    evaluate_route_geometry,
    order_stops_sequence,
    solve_transport_problem,
)

MAX_PLAN_ORDERS = 500
MAX_PLAN_VEHICLES = 50
ASSIGNABLE_STATUSES = {OrderStatus.NEW, OrderStatus.UNALLOCATED, OrderStatus.WAITING_POOL}


def _build_stop_out(stop: RouteStop) -> RouteStopOut:
    order = stop.order
    return RouteStopOut(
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
        weight_kg=order.weight_kg,
        volume_m3=order.volume_m3,
        cargo_category=order.cargo_category,
        revenue=order.revenue,
        time_window_start=order.time_window_start,
        time_window_end=order.time_window_end,
    )


def _build_route_detail(
    route: Route,
    vehicle: Vehicle,
    stops: list[RouteStop],
    settings: SystemSettings,
    geometry: dict | None = None,
) -> RouteDetailOut:
    sorted_stops = sorted(stops, key=lambda s: s.sequence_number)
    financials = calc_route_financials(
        route.total_distance_km,
        route.estimated_duration_min,
        vehicle,
        route.estimated_revenue,
        settings,
    )
    if geometry is None:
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

    return RouteDetailOut(
        id=route.id,
        vehicle_id=route.vehicle_id,
        plate_number=vehicle.plate_number,
        model_name=vehicle.model_name,
        is_external=vehicle.is_external,
        driver_id=route.driver_id,
        status=route.status,
        total_distance_km=route.total_distance_km,
        estimated_duration_min=route.estimated_duration_min,
        estimated_cost=route.estimated_cost,
        estimated_revenue=route.estimated_revenue,
        profit_margin_pct=route.profit_margin_pct,
        is_profitable=route.profit_margin_pct >= settings.min_profit_margin_pct,
        planned_date=route.planned_date,
        stops_count=len(sorted_stops),
        created_at=route.created_at,
        stops=[_build_stop_out(s) for s in sorted_stops],
        financials=financials,
        geometry=geometry,
    )


def _load_route(db: Session, route_id: int) -> Route:
    route = db.scalar(
        select(Route)
        .options(selectinload(Route.stops).selectinload(RouteStop.order), selectinload(Route.vehicle))
        .where(Route.id == route_id)
    )
    if route is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Route not found")
    return route


def plan_routes(db: Session, data: PlanRequest) -> PlanResponse:
    if data.order_ids is None:
        orders = list(
            db.scalars(select(Order).where(Order.status == OrderStatus.NEW).order_by(Order.id.asc())).all()
        )
    else:
        unique_order_ids = list(dict.fromkeys(data.order_ids))
        orders = list(
            db.scalars(select(Order).where(Order.id.in_(unique_order_ids)).order_by(Order.id.asc())).all()
        )
        if len(orders) != len(unique_order_ids):
            found = {o.id for o in orders}
            missing = [oid for oid in unique_order_ids if oid not in found]
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Orders not found: {missing}",
            )
        invalid_status = [o.id for o in orders if o.status not in ASSIGNABLE_STATUSES]
        if invalid_status:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Orders are not eligible for planning: {invalid_status}",
            )

    if not orders:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No orders available for planning",
        )
    if len(orders) > MAX_PLAN_ORDERS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Maximum {MAX_PLAN_ORDERS} orders allowed per optimization run",
        )

    missing_coords = [o.id for o in orders if o.latitude is None or o.longitude is None]
    if missing_coords:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Orders missing coordinates: {missing_coords}",
        )

    if data.vehicle_ids is None:
        vehicles = list(
            db.scalars(
                select(Vehicle)
                .where(Vehicle.status == VehicleStatus.AVAILABLE)
                .order_by(Vehicle.id.asc())
            ).all()
        )
    else:
        unique_vehicle_ids = list(dict.fromkeys(data.vehicle_ids))
        vehicles = list(
            db.scalars(
                select(Vehicle).where(Vehicle.id.in_(unique_vehicle_ids)).order_by(Vehicle.id.asc())
            ).all()
        )
        if len(vehicles) != len(unique_vehicle_ids):
            found = {v.id for v in vehicles}
            missing = [vid for vid in unique_vehicle_ids if vid not in found]
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Vehicles not found: {missing}",
            )
        unavailable = [v.id for v in vehicles if v.status != VehicleStatus.AVAILABLE]
        if unavailable:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Vehicles are not available: {unavailable}",
            )

    if not vehicles:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No available vehicles for planning",
        )
    if len(vehicles) > MAX_PLAN_VEHICLES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Maximum {MAX_PLAN_VEHICLES} vehicles allowed per optimization run",
        )

    settings = get_system_settings(db)
    rules = list(db.scalars(select(CargoCompatibility)).all())
    blocked_pairs = {
        frozenset((r.category_a.strip().lower(), r.category_b.strip().lower()))
        for r in rules
        if not r.is_compatible
    }

    try:
        solution = solve_transport_problem(
            orders=orders,
            vehicles=vehicles,
            blocked_pairs=blocked_pairs,
            settings=settings,
            priority=data.priority.value,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))

    created_pairs: list[tuple[Route, Vehicle, list[RouteStop], dict]] = []
    try:
        for item in solution["assignments"]:
            vehicle: Vehicle = item["vehicle"]
            assigned_orders: list[Order] = item["orders"]
            total_revenue = sum(o.revenue for o in assigned_orders)
            financials = calc_route_financials(
                item["distance_km"],
                item["duration_min"],
                vehicle,
                total_revenue,
                settings,
            )
            route = Route(
                vehicle_id=vehicle.id,
                driver_id=vehicle.driver_id,
                status=RouteStatus.DRAFT,
                total_distance_km=item["distance_km"],
                estimated_duration_min=item["duration_min"],
                estimated_cost=financials.estimated_cost,
                estimated_revenue=financials.estimated_revenue,
                profit_margin_pct=financials.profit_margin_pct,
                planned_date=data.planned_date,
            )
            db.add(route)
            db.flush()

            stops: list[RouteStop] = []
            for seq, (order, arrival) in enumerate(
                zip(assigned_orders, item["arrivals"]), start=1
            ):
                stop = RouteStop(
                    route_id=route.id,
                    order_id=order.id,
                    sequence_number=seq,
                    estimated_arrival=arrival,
                    status=StopStatus.PENDING,
                )
                db.add(stop)
                stops.append(stop)
                order.status = OrderStatus.ASSIGNED

            db.flush()
            created_pairs.append((route, vehicle, stops, item["geometry"]))

        for order in solution["unallocated_orders"]:
            order.status = OrderStatus.UNALLOCATED

        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to persist planned routes: {exc.__class__.__name__}",
        )

    route_details = [
        _build_route_detail(route, vehicle, stops, settings, geometry)
        for route, vehicle, stops, geometry in created_pairs
    ]
    return PlanResponse(
        routes=route_details,
        unallocated_order_ids=[o.id for o in solution["unallocated_orders"]],
        solver_status=solution["solver_status"],
    )


def list_routes(
    db: Session,
    status_filter: RouteStatus | None = None,
    planned_date: date | None = None,
) -> list[RouteSummaryOut]:
    settings = get_system_settings(db)
    stops_subq = (
        select(RouteStop.route_id, func.count(RouteStop.id).label("stops_count"))
        .group_by(RouteStop.route_id)
        .subquery()
    )
    stmt = (
        select(Route, Vehicle, func.coalesce(stops_subq.c.stops_count, 0))
        .join(Vehicle, Vehicle.id == Route.vehicle_id)
        .outerjoin(stops_subq, stops_subq.c.route_id == Route.id)
        .order_by(Route.planned_date.desc(), Route.id.desc())
    )
    if status_filter is not None:
        stmt = stmt.where(Route.status == status_filter)
    if planned_date is not None:
        stmt = stmt.where(Route.planned_date == planned_date)

    rows = db.execute(stmt).all()
    return [
        RouteSummaryOut(
            id=route.id,
            vehicle_id=route.vehicle_id,
            plate_number=vehicle.plate_number,
            model_name=vehicle.model_name,
            is_external=vehicle.is_external,
            driver_id=route.driver_id,
            status=route.status,
            total_distance_km=route.total_distance_km,
            estimated_duration_min=route.estimated_duration_min,
            estimated_cost=route.estimated_cost,
            estimated_revenue=route.estimated_revenue,
            profit_margin_pct=route.profit_margin_pct,
            is_profitable=route.profit_margin_pct >= settings.min_profit_margin_pct,
            planned_date=route.planned_date,
            stops_count=int(stops_count),
            created_at=route.created_at,
        )
        for route, vehicle, stops_count in rows
    ]


def get_route_detail(db: Session, route_id: int) -> RouteDetailOut:
    route = _load_route(db, route_id)
    settings = get_system_settings(db)
    return _build_route_detail(route, route.vehicle, route.stops, settings)


def update_route_stops(db: Session, route_id: int, order_ids: list[int]) -> RouteDetailOut:
    route = _load_route(db, route_id)
    if route.status != RouteStatus.DRAFT:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only draft routes can be edited",
        )
    if len(order_ids) > MAX_STOPS_PER_ROUTE:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Maximum {MAX_STOPS_PER_ROUTE} stops per route",
        )

    fetched = list(db.scalars(select(Order).where(Order.id.in_(order_ids))).all())
    order_map = {o.id: o for o in fetched}
    if len(order_map) != len(order_ids):
        missing = [oid for oid in order_ids if oid not in order_map]
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Orders not found: {missing}",
        )

    ordered_orders = [order_map[oid] for oid in order_ids]
    current_order_ids = {s.order_id for s in route.stops}
    new_order_ids = set(order_ids)

    for order in ordered_orders:
        if order.latitude is None or order.longitude is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Order {order.id} is missing coordinates",
            )
        if order.id not in current_order_ids and order.status not in ASSIGNABLE_STATUSES:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Order {order.id} is already assigned or completed",
            )

    vehicle = route.vehicle
    total_weight = sum(o.weight_kg for o in ordered_orders)
    total_volume = sum(o.volume_m3 for o in ordered_orders)
    if total_weight > vehicle.max_weight_kg:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Total weight {total_weight:.1f} kg exceeds vehicle limit {vehicle.max_weight_kg:.1f} kg",
        )
    if total_volume > vehicle.max_volume_m3:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Total volume {total_volume:.1f} m3 exceeds vehicle limit {vehicle.max_volume_m3:.1f} m3",
        )

    compatible, conflicts = check_orders_compatibility(db, ordered_orders)
    if not compatible:
        pairs = ", ".join(f"{a} + {b}" for a, b in conflicts)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Incompatible cargo categories: {pairs}",
        )

    settings = get_system_settings(db)
    depot = (settings.depot_lat, settings.depot_lon)
    evaluated = evaluate_route_geometry(depot, ordered_orders)
    total_revenue = sum(o.revenue for o in ordered_orders)
    financials = calc_route_financials(
        evaluated["distance_km"],
        evaluated["duration_min"],
        vehicle,
        total_revenue,
        settings,
    )

    removed_ids = current_order_ids - new_order_ids
    if removed_ids:
        for stop in route.stops:
            if stop.order_id in removed_ids:
                stop.order.status = OrderStatus.NEW

    route.stops.clear()
    db.flush()

    new_stops: list[RouteStop] = []
    for seq, (order, arrival) in enumerate(zip(ordered_orders, evaluated["arrivals"]), start=1):
        stop = RouteStop(
            route_id=route.id,
            order_id=order.id,
            sequence_number=seq,
            estimated_arrival=arrival,
            status=StopStatus.PENDING,
        )
        order.status = OrderStatus.ASSIGNED
        route.stops.append(stop)
        new_stops.append(stop)

    route.total_distance_km = evaluated["distance_km"]
    route.estimated_duration_min = evaluated["duration_min"]
    route.estimated_cost = financials.estimated_cost
    route.estimated_revenue = financials.estimated_revenue
    route.profit_margin_pct = financials.profit_margin_pct

    db.commit()
    db.refresh(route)
    return _build_route_detail(route, vehicle, new_stops, settings, evaluated["geometry"])


def update_route_vehicle(db: Session, route_id: int, vehicle_id: int) -> RouteDetailOut:
    route = _load_route(db, route_id)
    if route.status != RouteStatus.DRAFT:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only draft routes can change vehicle",
        )

    vehicle = db.get(Vehicle, vehicle_id)
    if vehicle is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vehicle not found")
    if vehicle.status != VehicleStatus.AVAILABLE and vehicle.id != route.vehicle_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Selected vehicle is not available",
        )

    orders = [s.order for s in route.stops]
    total_weight = sum(o.weight_kg for o in orders)
    total_volume = sum(o.volume_m3 for o in orders)
    if total_weight > vehicle.max_weight_kg:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Route weight {total_weight:.1f} kg exceeds vehicle limit {vehicle.max_weight_kg:.1f} kg",
        )
    if total_volume > vehicle.max_volume_m3:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Route volume {total_volume:.1f} m3 exceeds vehicle limit {vehicle.max_volume_m3:.1f} m3",
        )

    settings = get_system_settings(db)
    financials = calc_route_financials(
        route.total_distance_km,
        route.estimated_duration_min,
        vehicle,
        route.estimated_revenue,
        settings,
    )
    route.vehicle_id = vehicle.id
    route.driver_id = vehicle.driver_id
    route.estimated_cost = financials.estimated_cost
    route.profit_margin_pct = financials.profit_margin_pct

    db.commit()
    db.refresh(route)
    return _build_route_detail(route, vehicle, route.stops, settings)


async def approve_route(db: Session, route_id: int, data: RouteApproveRequest) -> RouteDetailOut:
    route = _load_route(db, route_id)
    if route.status != RouteStatus.DRAFT:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only draft routes can be approved",
        )

    vehicle = route.vehicle
    if vehicle.status != VehicleStatus.AVAILABLE:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Assigned vehicle is no longer available",
        )

    driver_id = data.driver_id if data.driver_id is not None else vehicle.driver_id
    if driver_id is not None:
        driver = db.get(User, driver_id)
        if driver is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Driver not found")
        if driver.role != UserRole.DRIVER or not driver.is_active:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Assigned user must be an active driver",
            )
        busy_route_id = db.scalar(
            select(Route.id).where(
                Route.driver_id == driver_id,
                Route.planned_date == route.planned_date,
                Route.status.in_([RouteStatus.APPROVED, RouteStatus.IN_PROGRESS]),
                Route.id != route.id,
            )
        )
        if busy_route_id is not None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Driver is already assigned to active route #{busy_route_id} on {route.planned_date}",
            )

    settings = get_system_settings(db)
    if route.profit_margin_pct < settings.min_profit_margin_pct and not data.force_approve:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Route profit margin ({route.profit_margin_pct:.2f}%) is below minimum "
                f"({settings.min_profit_margin_pct:.2f}%). Change vehicle or use force_approve=true."
            ),
        )

    route.status = RouteStatus.APPROVED
    route.driver_id = driver_id
    vehicle.status = VehicleStatus.IN_TRANSIT

    try:
        db.commit()
        db.refresh(route)
    except SQLAlchemyError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to approve route: {exc.__class__.__name__}",
        )

    if route.driver_id is not None:
        await create_and_push_notification(
            db=db,
            user_id=route.driver_id,
            notif_type="route_assigned",
            title=f"Призначено рейс #{route.id}",
            message=f"Вам призначено рейс #{route.id} на {route.planned_date.isoformat()} ({len(route.stops)} зуп.)",
            payload={
                "route_id": route.id,
                "planned_date": route.planned_date.isoformat(),
                "stops_count": len(route.stops),
            },
        )

    return _build_route_detail(route, vehicle, route.stops, settings)


def delete_draft_route(db: Session, route_id: int) -> None:
    route = _load_route(db, route_id)
    if route.status != RouteStatus.DRAFT:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only draft routes can be cancelled",
        )
    for stop in route.stops:
        stop.order.status = OrderStatus.NEW
    db.delete(route)
    db.commit()


def archive_route(db: Session, route_id: int) -> RouteDetailOut:
    route = _load_route(db, route_id)
    if route.status not in {RouteStatus.COMPLETED, RouteStatus.CANCELLED}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only completed or cancelled routes can be archived",
        )

    try:
        route.status = RouteStatus.ARCHIVED
        for stop in route.stops:
            if stop.order and stop.order.status == OrderStatus.DELIVERED:
                stop.order.status = OrderStatus.ARCHIVED
        db.commit()
        db.refresh(route)
    except SQLAlchemyError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to archive route: {exc.__class__.__name__}",
        )

    settings = get_system_settings(db)
    return _build_route_detail(route, route.vehicle, route.stops, settings)


def move_unallocated_to_wait(db: Session, order_id: int) -> Order:
    order = db.get(Order, order_id)
    if order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    if order.status != OrderStatus.UNALLOCATED:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only unallocated orders can be moved to waiting pool",
        )
    order.status = OrderStatus.WAITING_POOL
    db.commit()
    db.refresh(order)
    return order


def assign_external_vehicle(db: Session, data: AssignExternalRequest) -> RouteDetailOut:
    orders = list(
        db.scalars(select(Order).where(Order.id.in_(data.order_ids)).order_by(Order.id.asc())).all()
    )
    if len(orders) != len(data.order_ids):
        found = {o.id for o in orders}
        missing = [oid for oid in data.order_ids if oid not in found]
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Orders not found: {missing}",
        )

    unallocated_statuses = {OrderStatus.UNALLOCATED, OrderStatus.WAITING_POOL}
    invalid_status = [o.id for o in orders if o.status not in unallocated_statuses]
    if invalid_status:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Orders must be unallocated or waiting_pool: {invalid_status}",
        )

    missing_coords = [o.id for o in orders if o.latitude is None or o.longitude is None]
    if missing_coords:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Orders missing coordinates: {missing_coords}",
        )

    compatible, conflicts = check_orders_compatibility(db, orders)
    if not compatible:
        pairs = ", ".join(f"{a} + {b}" for a, b in conflicts)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Incompatible cargo categories: {pairs}",
        )

    if data.driver_id is not None:
        driver = db.get(User, data.driver_id)
        if driver is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Driver not found")
        if driver.role != UserRole.DRIVER or not driver.is_active:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Assigned user must be an active driver",
            )

    new_vehicle = False
    if data.vehicle_id is not None:
        vehicle = db.get(Vehicle, data.vehicle_id)
        if vehicle is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vehicle not found")
        if not vehicle.is_external:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Selected vehicle must be external",
            )
        if vehicle.status != VehicleStatus.AVAILABLE:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Selected vehicle is not available",
            )
        effective_driver_id = data.driver_id if data.driver_id is not None else vehicle.driver_id
    else:
        v_data = data.vehicle
        existing = db.scalar(
            select(Vehicle.id).where(func.lower(Vehicle.plate_number) == v_data.plate_number.lower())
        )
        if existing is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Vehicle with this plate number already exists",
            )
        vehicle = Vehicle(
            plate_number=v_data.plate_number,
            model_name=v_data.model_name,
            max_weight_kg=v_data.max_weight_kg,
            max_volume_m3=v_data.max_volume_m3,
            fuel_consumption_l_100km=v_data.fuel_consumption_l_100km,
            cost_per_km=v_data.cost_per_km,
            status=VehicleStatus.AVAILABLE,
            is_external=True,
            driver_id=data.driver_id,
        )
        effective_driver_id = data.driver_id
        new_vehicle = True

    total_weight = sum(o.weight_kg for o in orders)
    total_volume = sum(o.volume_m3 for o in orders)
    if total_weight > vehicle.max_weight_kg:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Total weight {total_weight:.1f} kg exceeds vehicle limit {vehicle.max_weight_kg:.1f} kg",
        )
    if total_volume > vehicle.max_volume_m3:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Total volume {total_volume:.1f} m3 exceeds vehicle limit {vehicle.max_volume_m3:.1f} m3",
        )

    settings = get_system_settings(db)
    depot = (settings.depot_lat, settings.depot_lon)
    ordered_orders = order_stops_sequence(depot, orders)
    evaluated = evaluate_route_geometry(depot, ordered_orders)
    total_revenue = sum(o.revenue for o in ordered_orders)
    financials = calc_route_financials(
        evaluated["distance_km"],
        evaluated["duration_min"],
        vehicle,
        total_revenue,
        settings,
    )

    try:
        if new_vehicle:
            db.add(vehicle)
            db.flush()

        route = Route(
            vehicle_id=vehicle.id,
            driver_id=effective_driver_id,
            status=RouteStatus.DRAFT,
            total_distance_km=evaluated["distance_km"],
            estimated_duration_min=evaluated["duration_min"],
            estimated_cost=financials.estimated_cost,
            estimated_revenue=financials.estimated_revenue,
            profit_margin_pct=financials.profit_margin_pct,
            planned_date=data.planned_date,
        )
        db.add(route)
        db.flush()

        stops: list[RouteStop] = []
        for seq, (order, arrival) in enumerate(
            zip(ordered_orders, evaluated["arrivals"]), start=1
        ):
            stop = RouteStop(
                route_id=route.id,
                order_id=order.id,
                sequence_number=seq,
                estimated_arrival=arrival,
                status=StopStatus.PENDING,
            )
            db.add(stop)
            stops.append(stop)
            order.status = OrderStatus.ASSIGNED

        db.commit()
        db.refresh(route)
    except SQLAlchemyError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to assign external vehicle: {exc.__class__.__name__}",
        )

    return _build_route_detail(route, vehicle, stops, settings, evaluated["geometry"])
