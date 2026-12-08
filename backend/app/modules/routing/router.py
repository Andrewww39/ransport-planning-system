from datetime import date

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.modules.auth.models import UserRole
from app.modules.auth.security import require_role
from app.modules.orders.schemas import OrderOut
from app.modules.routing.models import RouteStatus
from app.modules.routing.schemas import (
    AssignExternalRequest,
    PlanRequest,
    PlanResponse,
    RouteApproveRequest,
    RouteDetailOut,
    RouteStopsUpdateRequest,
    RouteSummaryOut,
    RouteVehicleUpdateRequest,
)
from app.modules.routing.service import (
    approve_route,
    archive_route,
    assign_external_vehicle,
    delete_draft_route,
    get_route_detail,
    list_routes,
    move_unallocated_to_wait,
    plan_routes,
    update_route_stops,
    update_route_vehicle,
)

router = APIRouter(
    prefix="/api/routing",
    tags=["Routing"],
    dependencies=[Depends(require_role(UserRole.DISPATCHER, UserRole.ADMIN))],
)


@router.post("/plan", response_model=PlanResponse)
def run_planning(data: PlanRequest, db: Session = Depends(get_db)):
    return plan_routes(db, data)


@router.get("/routes", response_model=list[RouteSummaryOut])
def get_routes(
    status_filter: RouteStatus | None = Query(default=None, alias="status"),
    planned_date: date | None = None,
    db: Session = Depends(get_db),
):
    return list_routes(db, status_filter=status_filter, planned_date=planned_date)


@router.get("/routes/{route_id}", response_model=RouteDetailOut)
def read_route(route_id: int, db: Session = Depends(get_db)):
    return get_route_detail(db, route_id)


@router.patch("/routes/{route_id}/stops", response_model=RouteDetailOut)
def edit_route_stops(
    route_id: int,
    data: RouteStopsUpdateRequest,
    db: Session = Depends(get_db),
):
    return update_route_stops(db, route_id, data.order_ids)


@router.patch("/routes/{route_id}/vehicle", response_model=RouteDetailOut)
def edit_route_vehicle(
    route_id: int,
    data: RouteVehicleUpdateRequest,
    db: Session = Depends(get_db),
):
    return update_route_vehicle(db, route_id, data.vehicle_id)


@router.post("/routes/{route_id}/approve", response_model=RouteDetailOut)
async def approve(
    route_id: int,
    data: RouteApproveRequest = RouteApproveRequest(),
    db: Session = Depends(get_db),
):
    return await approve_route(db, route_id, data)


@router.delete("/routes/{route_id}", status_code=status.HTTP_204_NO_CONTENT)
def cancel_draft_route(route_id: int, db: Session = Depends(get_db)):
    delete_draft_route(db, route_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/routes/{route_id}/archive", response_model=RouteDetailOut)
def archive_single_route(route_id: int, db: Session = Depends(get_db)):
    return archive_route(db, route_id)


@router.post("/unallocated/{order_id}/wait", response_model=OrderOut)
def wait_unallocated_order(order_id: int, db: Session = Depends(get_db)):
    return move_unallocated_to_wait(db, order_id)


@router.post(
    "/unallocated/assign-external",
    response_model=RouteDetailOut,
    status_code=status.HTTP_201_CREATED,
)
def assign_external(data: AssignExternalRequest, db: Session = Depends(get_db)):
    return assign_external_vehicle(db, data)
