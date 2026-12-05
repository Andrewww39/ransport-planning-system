from datetime import time

import numpy as np
from scipy.optimize import Bounds, LinearConstraint, milp
from scipy.sparse import csc_matrix

from app.core.maps import fallback_matrix, get_distance_matrix, get_route_geometry
from app.modules.analytics.models import SystemSettings
from app.modules.orders.models import Order, Vehicle

MAX_STOPS_PER_ROUTE = 30
SERVICE_TIME_MIN = 15
DEFAULT_START_MIN = 8 * 60


def build_matrix(coords: list[tuple[float, float]]) -> dict:
    if len(coords) <= 100:
        return get_distance_matrix(coords)
    return fallback_matrix(coords)


def _time_to_min(t: time) -> float:
    return t.hour * 60.0 + t.minute + t.second / 60.0


def _min_to_time(minutes: float) -> time:
    clamped = max(0, min(int(round(minutes)), 23 * 60 + 59))
    return time(hour=clamped // 60, minute=clamped % 60)


def _initial_departure_min(orders: list[Order]) -> float:
    if not orders:
        return float(DEFAULT_START_MIN)
    earliest = min(_time_to_min(o.time_window_start) for o in orders)
    return max(6 * 60.0, min(float(DEFAULT_START_MIN), earliest))


def order_stops_sequence(
    depot: tuple[float, float],
    orders: list[Order],
    dist_matrix: list[list[float]] | None = None,
    dur_matrix: list[list[float]] | None = None,
    index_map: dict[int, int] | None = None,
) -> list[Order]:
    if len(orders) <= 1:
        return list(orders)

    if dist_matrix is None or dur_matrix is None or index_map is None:
        coords = [depot] + [(o.latitude, o.longitude) for o in orders]
        mat = build_matrix(coords)
        dist_matrix = mat["distances_km"]
        dur_matrix = mat["durations_min"]
        index_map = {o.id: idx + 1 for idx, o in enumerate(orders)}

    remaining = list(orders)
    ordered: list[Order] = []
    curr_idx = 0
    curr_min = _initial_departure_min(orders)

    while remaining:
        best_pos = 0
        best_score = float("inf")
        best_next_min = curr_min
        for pos, candidate in enumerate(remaining):
            c_idx = index_map[candidate.id]
            dist_km = dist_matrix[curr_idx][c_idx]
            travel_min = dur_matrix[curr_idx][c_idx]
            arrival = curr_min + travel_min
            win_start = _time_to_min(candidate.time_window_start)
            win_end = _time_to_min(candidate.time_window_end)
            wait_min = max(0.0, win_start - arrival)
            late_min = max(0.0, arrival - win_end)
            score = dist_km + 0.25 * wait_min + 10.0 * late_min
            if score < best_score:
                best_score = score
                best_pos = pos
                best_next_min = max(arrival, win_start) + SERVICE_TIME_MIN

        chosen = remaining.pop(best_pos)
        ordered.append(chosen)
        curr_idx = index_map[chosen.id]
        curr_min = best_next_min

    return ordered


def evaluate_route_geometry(depot: tuple[float, float], ordered_orders: list[Order]) -> dict:
    order_coords = [(o.latitude, o.longitude) for o in ordered_orders]
    route_coords = [depot] + order_coords + [depot]
    geom = get_route_geometry(route_coords)

    mat = build_matrix([depot] + order_coords)
    dur_matrix = mat["durations_min"]

    arrivals: list[time] = []
    curr_idx = 0
    curr_min = _initial_departure_min(ordered_orders)
    for idx, order in enumerate(ordered_orders, start=1):
        arrival = curr_min + dur_matrix[curr_idx][idx]
        arrivals.append(_min_to_time(arrival))
        win_start = _time_to_min(order.time_window_start)
        curr_min = max(arrival, win_start) + SERVICE_TIME_MIN
        curr_idx = idx

    total_duration_min = int(round(geom["duration_min"] + len(ordered_orders) * SERVICE_TIME_MIN))
    return {
        "distance_km": round(float(geom["distance_km"]), 2),
        "duration_min": total_duration_min,
        "arrivals": arrivals,
        "geometry": geom["geometry"],
    }


def solve_transport_problem(
    orders: list[Order],
    vehicles: list[Vehicle],
    blocked_pairs: set[frozenset[str]],
    settings: SystemSettings,
    priority: str = "cost",
) -> dict:
    depot = (settings.depot_lat, settings.depot_lon)
    coords = [depot] + [(o.latitude, o.longitude) for o in orders]
    mat = build_matrix(coords)
    dist_matrix = mat["distances_km"]
    dur_matrix = mat["durations_min"]
    index_map = {o.id: idx + 1 for idx, o in enumerate(orders)}

    m = len(vehicles)
    n = len(orders)
    total_vars = m * n + n

    c = np.zeros(total_vars, dtype=float)
    for i, vehicle in enumerate(vehicles):
        for j in range(n):
            d_j = dist_matrix[0][j + 1] + dist_matrix[j + 1][0]
            t_j = dur_matrix[0][j + 1] + dur_matrix[j + 1][0]
            if priority == "distance":
                val = d_j * (1.0 + 1e-4 * vehicle.cost_per_km)
            elif priority == "time":
                val = t_j * (1.0 + 1e-4 * vehicle.cost_per_km)
            else:
                fuel = (d_j / 100.0) * vehicle.fuel_consumption_l_100km * settings.fuel_price_per_liter
                amort = d_j * vehicle.cost_per_km
                driver = (t_j / 60.0) * settings.driver_hourly_rate
                val = fuel + amort + driver
            c[i * n + j] = max(val, 0.01)

    max_c = max(float(np.max(c[: m * n])), 1.0)
    for j, order in enumerate(orders):
        c[m * n + j] = max_c * (10.0 + 2.0 * order.priority)

    rows: list[int] = []
    cols: list[int] = []
    vals: list[float] = []
    lb: list[float] = []
    ub: list[float] = []
    row_idx = 0

    for j in range(n):
        for i in range(m):
            rows.append(row_idx)
            cols.append(i * n + j)
            vals.append(1.0)
        rows.append(row_idx)
        cols.append(m * n + j)
        vals.append(1.0)
        lb.append(1.0)
        ub.append(1.0)
        row_idx += 1

    for i, vehicle in enumerate(vehicles):
        for j, order in enumerate(orders):
            rows.append(row_idx)
            cols.append(i * n + j)
            vals.append(float(order.weight_kg))
        lb.append(-np.inf)
        ub.append(float(vehicle.max_weight_kg))
        row_idx += 1

        for j, order in enumerate(orders):
            rows.append(row_idx)
            cols.append(i * n + j)
            vals.append(float(order.volume_m3))
        lb.append(-np.inf)
        ub.append(float(vehicle.max_volume_m3))
        row_idx += 1

        for j in range(n):
            rows.append(row_idx)
            cols.append(i * n + j)
            vals.append(1.0)
        lb.append(-np.inf)
        ub.append(float(MAX_STOPS_PER_ROUTE))
        row_idx += 1

    if blocked_pairs:
        cats = [o.cargo_category.strip().lower() for o in orders]
        incompatible_pairs = [
            (j, k)
            for j in range(n)
            for k in range(j + 1, n)
            if frozenset((cats[j], cats[k])) in blocked_pairs
        ]
        for j, k in incompatible_pairs:
            for i in range(m):
                rows.append(row_idx)
                cols.append(i * n + j)
                vals.append(1.0)
                rows.append(row_idx)
                cols.append(i * n + k)
                vals.append(1.0)
                lb.append(-np.inf)
                ub.append(1.0)
                row_idx += 1

    matrix = csc_matrix((vals, (rows, cols)), shape=(row_idx, total_vars))
    constraints = LinearConstraint(matrix, lb=np.array(lb), ub=np.array(ub))
    integrality = np.ones(total_vars, dtype=int)
    bounds = Bounds(lb=np.zeros(total_vars), ub=np.ones(total_vars))

    res = milp(
        c=c,
        integrality=integrality,
        bounds=bounds,
        constraints=constraints,
        options={"time_limit": 15.0},
    )
    if res.x is None:
        raise ValueError(f"Optimization failed: {res.message}")

    assignments = []
    for i, vehicle in enumerate(vehicles):
        assigned = [orders[j] for j in range(n) if res.x[i * n + j] > 0.5]
        if not assigned:
            continue
        ordered = order_stops_sequence(depot, assigned, dist_matrix, dur_matrix, index_map)
        evaluated = evaluate_route_geometry(depot, ordered)
        assignments.append(
            {
                "vehicle": vehicle,
                "orders": ordered,
                "distance_km": evaluated["distance_km"],
                "duration_min": evaluated["duration_min"],
                "arrivals": evaluated["arrivals"],
                "geometry": evaluated["geometry"],
            }
        )

    unallocated = [orders[j] for j in range(n) if res.x[m * n + j] > 0.5]
    return {
        "assignments": assignments,
        "unallocated_orders": unallocated,
        "solver_status": res.message,
    }
