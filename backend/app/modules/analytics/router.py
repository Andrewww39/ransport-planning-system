from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.modules.analytics.schemas import (
    DashboardKPI,
    RouteProfitabilityItem,
    SystemSettingsOut,
    SystemSettingsUpdate,
)
from app.modules.analytics.service import (
    get_dashboard_kpi,
    get_profitability_report,
    get_system_settings,
    update_system_settings,
)
from app.modules.auth.models import UserRole
from app.modules.auth.security import require_role
from app.modules.routing.models import RouteStatus

router = APIRouter(
    prefix="/api/analytics",
    tags=["Analytics"],
    dependencies=[Depends(require_role(UserRole.DISPATCHER, UserRole.ADMIN))],
)


@router.get("/kpi", response_model=DashboardKPI)
def dashboard_kpi(db: Session = Depends(get_db)):
    return get_dashboard_kpi(db)


@router.get("/settings", response_model=SystemSettingsOut)
def read_settings(db: Session = Depends(get_db)):
    return get_system_settings(db)


@router.patch("/settings", response_model=SystemSettingsOut)
def edit_settings(data: SystemSettingsUpdate, db: Session = Depends(get_db)):
    return update_system_settings(db, data)


@router.get("/profitability", response_model=list[RouteProfitabilityItem])
def profitability_report(
    planned_date: date | None = None,
    status_filter: RouteStatus | None = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
):
    return get_profitability_report(db, planned_date=planned_date, status_filter=status_filter)
