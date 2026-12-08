from datetime import date

from fastapi import APIRouter, Body, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.modules.analytics.schemas import (
    ArchiveRequest,
    ArchiveResponse,
    DashboardKPI,
    MonthlyRevenueItem,
    RouteProfitabilityItem,
    SystemSettingsOut,
    SystemSettingsUpdate,
)
from app.modules.analytics.service import (
    archive_completed_routes,
    get_dashboard_kpi,
    get_monthly_revenue,
    get_profitability_report,
    get_system_settings,
    update_system_settings,
)
from app.modules.auth.models import UserRole
from app.modules.auth.security import require_role
from app.modules.routing.models import RouteStatus

router = APIRouter(prefix="/api/analytics", tags=["Analytics"])


@router.get(
    "/kpi",
    response_model=DashboardKPI,
    dependencies=[Depends(require_role(UserRole.DISPATCHER))],
)
def dashboard_kpi(db: Session = Depends(get_db)):
    return get_dashboard_kpi(db)


@router.get(
    "/settings",
    response_model=SystemSettingsOut,
    dependencies=[Depends(require_role(UserRole.DISPATCHER, UserRole.ADMIN))],
)
def read_settings(db: Session = Depends(get_db)):
    return get_system_settings(db)


@router.patch(
    "/settings",
    response_model=SystemSettingsOut,
    dependencies=[Depends(require_role(UserRole.ADMIN))],
)
def edit_settings(data: SystemSettingsUpdate, db: Session = Depends(get_db)):
    return update_system_settings(db, data)


@router.get(
    "/profitability",
    response_model=list[RouteProfitabilityItem],
    dependencies=[Depends(require_role(UserRole.DISPATCHER))],
)
def profitability_report(
    planned_date: date | None = None,
    status_filter: RouteStatus | None = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
):
    return get_profitability_report(db, planned_date=planned_date, status_filter=status_filter)


@router.post(
    "/archive",
    response_model=ArchiveResponse,
    dependencies=[Depends(require_role(UserRole.DISPATCHER))],
)
def archive_routes(
    older_than_days: int | None = Query(default=None, ge=0),
    data: ArchiveRequest | None = Body(default=None),
    db: Session = Depends(get_db),
):
    days = (
        older_than_days
        if older_than_days is not None
        else (data.older_than_days if data is not None else 90)
    )
    return archive_completed_routes(db, days)


@router.get(
    "/archive",
    response_model=list[RouteProfitabilityItem],
    dependencies=[Depends(require_role(UserRole.DISPATCHER))],
)
def list_archived_routes(
    planned_date: date | None = None,
    db: Session = Depends(get_db),
):
    return get_profitability_report(db, planned_date=planned_date, status_filter=RouteStatus.ARCHIVED)


@router.get(
    "/monthly-revenue",
    response_model=list[MonthlyRevenueItem],
    dependencies=[Depends(require_role(UserRole.DISPATCHER))],
)
def monthly_revenue(db: Session = Depends(get_db)):
    return get_monthly_revenue(db, months=6)
