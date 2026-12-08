from datetime import date, datetime, timedelta, timezone

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.modules.analytics.models import SystemSettings
from app.modules.analytics.schemas import (
    ArchiveResponse,
    DashboardKPI,
    MonthlyRevenueItem,
    RouteFinancials,
    RouteProfitabilityItem,
    SystemSettingsUpdate,
)
from app.modules.orders.models import Order, OrderStatus, Vehicle, VehicleStatus
from app.modules.routing.models import Route, RouteStatus, RouteStop


def get_system_settings(db: Session) -> SystemSettings:
    settings = db.scalar(select(SystemSettings).order_by(SystemSettings.id.asc()).limit(1))
    if settings is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="System settings are not configured",
        )
    return settings


def update_system_settings(db: Session, data: SystemSettingsUpdate) -> SystemSettings:
    settings = get_system_settings(db)
    for attr in data.model_fields_set:
        val = getattr(data, attr)
        if val is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"{attr} cannot be null",
            )
        setattr(settings, attr, val)
    db.commit()
    db.refresh(settings)
    return settings


def calc_route_financials(
    distance_km: float,
    duration_min: float,
    vehicle: Vehicle,
    total_revenue: float,
    settings: SystemSettings,
) -> RouteFinancials:
    fuel_cost = round(
        (distance_km / 100.0) * vehicle.fuel_consumption_l_100km * settings.fuel_price_per_liter,
        2,
    )
    amortization_cost = round(distance_km * vehicle.cost_per_km, 2)
    driver_cost = round((duration_min / 60.0) * settings.driver_hourly_rate, 2)
    estimated_cost = round(fuel_cost + amortization_cost + driver_cost, 2)
    estimated_revenue = round(total_revenue, 2)
    estimated_profit = round(estimated_revenue - estimated_cost, 2)
    profit_margin_pct = (
        round((estimated_profit / estimated_revenue) * 100.0, 2)
        if estimated_revenue > 0
        else 0.0
    )
    return RouteFinancials(
        fuel_cost=fuel_cost,
        amortization_cost=amortization_cost,
        driver_cost=driver_cost,
        estimated_cost=estimated_cost,
        estimated_revenue=estimated_revenue,
        estimated_profit=estimated_profit,
        profit_margin_pct=profit_margin_pct,
        is_profitable=profit_margin_pct >= settings.min_profit_margin_pct,
    )


def get_dashboard_kpi(db: Session) -> DashboardKPI:
    order_rows = db.execute(select(Order.status, func.count(Order.id)).group_by(Order.status)).all()
    order_counts = {row[0]: int(row[1]) for row in order_rows}

    available_vehicles = (
        db.scalar(
            select(func.count(Vehicle.id)).where(Vehicle.status == VehicleStatus.AVAILABLE)
        )
        or 0
    )

    planned_statuses = (
        RouteStatus.DRAFT,
        RouteStatus.APPROVED,
        RouteStatus.IN_PROGRESS,
        RouteStatus.COMPLETED,
    )
    routes = list(db.scalars(select(Route).where(Route.status.in_(planned_statuses))).all())

    active_routes = sum(
        1 for r in routes if r.status in {RouteStatus.DRAFT, RouteStatus.APPROVED, RouteStatus.IN_PROGRESS}
    )
    draft_routes = sum(1 for r in routes if r.status == RouteStatus.DRAFT)
    total_revenue = round(sum(r.estimated_revenue for r in routes), 2)
    total_cost = round(sum(r.estimated_cost for r in routes), 2)
    total_profit = round(total_revenue - total_cost, 2)
    avg_margin = round(sum(r.profit_margin_pct for r in routes) / len(routes), 2) if routes else 0.0

    return DashboardKPI(
        new_orders=order_counts.get(OrderStatus.NEW, 0),
        assigned_orders=order_counts.get(OrderStatus.ASSIGNED, 0),
        unallocated_orders=order_counts.get(OrderStatus.UNALLOCATED, 0),
        waiting_pool_orders=order_counts.get(OrderStatus.WAITING_POOL, 0),
        in_transit_orders=order_counts.get(OrderStatus.IN_TRANSIT, 0),
        delivered_orders=order_counts.get(OrderStatus.DELIVERED, 0),
        active_routes=active_routes,
        draft_routes=draft_routes,
        available_vehicles=available_vehicles,
        avg_profit_margin_pct=avg_margin,
        total_planned_profit=total_profit,
        total_planned_revenue=total_revenue,
        total_planned_cost=total_cost,
    )


def get_profitability_report(
    db: Session,
    planned_date: date | None = None,
    status_filter: RouteStatus | None = None,
) -> list[RouteProfitabilityItem]:
    settings = get_system_settings(db)
    stops_subq = (
        select(RouteStop.route_id, func.count(RouteStop.id).label("stops_count"))
        .group_by(RouteStop.route_id)
        .subquery()
    )
    stmt = (
        select(
            Route,
            Vehicle.plate_number,
            Vehicle.is_external,
            func.coalesce(stops_subq.c.stops_count, 0),
        )
        .join(Vehicle, Vehicle.id == Route.vehicle_id)
        .outerjoin(stops_subq, stops_subq.c.route_id == Route.id)
        .order_by(Route.planned_date.desc(), Route.id.desc())
    )
    if planned_date is not None:
        stmt = stmt.where(Route.planned_date == planned_date)
    if status_filter is not None:
        stmt = stmt.where(Route.status == status_filter)

    rows = db.execute(stmt).all()
    items: list[RouteProfitabilityItem] = []
    for route, plate_number, is_external, stops_count in rows:
        profit = round(route.estimated_revenue - route.estimated_cost, 2)
        items.append(
            RouteProfitabilityItem(
                route_id=route.id,
                planned_date=route.planned_date,
                status=route.status,
                vehicle_id=route.vehicle_id,
                plate_number=plate_number,
                is_external=is_external,
                driver_id=route.driver_id,
                stops_count=int(stops_count),
                total_distance_km=route.total_distance_km,
                estimated_duration_min=route.estimated_duration_min,
                estimated_cost=route.estimated_cost,
                estimated_revenue=route.estimated_revenue,
                estimated_profit=profit,
                profit_margin_pct=route.profit_margin_pct,
                is_profitable=route.profit_margin_pct >= settings.min_profit_margin_pct,
            )
        )
    return items


def archive_completed_routes(db: Session, older_than_days: int = 90) -> ArchiveResponse:
    cutoff_dt = datetime.now(timezone.utc) - timedelta(days=older_than_days)
    cutoff_date = date.today() - timedelta(days=older_than_days)

    routes = list(
        db.scalars(
            select(Route).where(
                Route.status.in_([RouteStatus.COMPLETED, RouteStatus.CANCELLED]),
                or_(Route.planned_date <= cutoff_date, Route.created_at <= cutoff_dt),
            )
        ).all()
    )
    if not routes:
        return ArchiveResponse(archived_routes=0, archived_orders=0)

    route_ids = [r.id for r in routes]
    orders = list(
        db.scalars(
            select(Order)
            .join(RouteStop, RouteStop.order_id == Order.id)
            .where(
                RouteStop.route_id.in_(route_ids),
                Order.status == OrderStatus.DELIVERED,
            )
            .distinct()
        ).all()
    )

    try:
        for route in routes:
            route.status = RouteStatus.ARCHIVED
        for order in orders:
            order.status = OrderStatus.ARCHIVED
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to archive routes: {exc.__class__.__name__}",
        )

    return ArchiveResponse(archived_routes=len(routes), archived_orders=len(orders))


def _last_month_keys(months: int) -> list[str]:
    today = date.today()
    total_months = today.year * 12 + (today.month - 1)
    keys: list[str] = []
    for offset in range(months - 1, -1, -1):
        val = total_months - offset
        year = val // 12
        month = (val % 12) + 1
        keys.append(f"{year:04d}-{month:02d}")
    return keys


def get_monthly_revenue(db: Session, months: int = 6) -> list[MonthlyRevenueItem]:
    month_keys = _last_month_keys(months)
    first_year, first_month = map(int, month_keys[0].split("-"))
    start_date = date(first_year, first_month, 1)

    month_expr = func.to_char(Route.planned_date, "YYYY-MM")
    stmt = (
        select(
            month_expr.label("month"),
            func.coalesce(func.sum(Route.estimated_revenue), 0.0),
            func.coalesce(func.sum(Route.estimated_cost), 0.0),
            func.count(Route.id),
        )
        .where(
            Route.status.in_([RouteStatus.COMPLETED, RouteStatus.ARCHIVED]),
            Route.planned_date >= start_date,
        )
        .group_by(month_expr)
    )

    by_month: dict[str, tuple[float, float, int]] = {}
    for m_key, rev, cost, cnt in db.execute(stmt).all():
        by_month[m_key] = (float(rev or 0.0), float(cost or 0.0), int(cnt or 0))

    items: list[MonthlyRevenueItem] = []
    for key in month_keys:
        rev, cost, cnt = by_month.get(key, (0.0, 0.0, 0))
        rev_r = round(rev, 2)
        cost_r = round(cost, 2)
        items.append(
            MonthlyRevenueItem(
                month=key,
                total_revenue=rev_r,
                total_cost=cost_r,
                total_profit=round(rev_r - cost_r, 2),
                routes_count=cnt,
            )
        )
    return items
