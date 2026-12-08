from datetime import time
from types import SimpleNamespace

from app.modules.routing.solver import solve_transport_problem


def _settings():
    return SimpleNamespace(
        fuel_price_per_liter=54.5,
        driver_hourly_rate=180.0,
        min_profit_margin_pct=15.0,
        depot_lat=50.3958,
        depot_lon=30.5625,
    )


def _vehicle(vid, weight, volume, cost_per_km=16.0, fuel=12.0):
    return SimpleNamespace(
        id=vid,
        max_weight_kg=weight,
        max_volume_m3=volume,
        cost_per_km=cost_per_km,
        fuel_consumption_l_100km=fuel,
    )


def _order(oid, weight, volume, category="Продукти харчування", priority=1, lat=50.45, lon=30.52):
    return SimpleNamespace(
        id=oid,
        weight_kg=weight,
        volume_m3=volume,
        cargo_category=category,
        priority=priority,
        latitude=lat,
        longitude=lon,
        time_window_start=time(8, 0),
        time_window_end=time(16, 0),
        revenue=2500.0,
    )


def test_solver_respects_weight_and_volume_limits():
    vehicles = [
        _vehicle(1, weight=1000.0, volume=5.0),
        _vehicle(2, weight=1000.0, volume=5.0),
    ]
    orders = [
        _order(1, weight=600.0, volume=3.0, lat=50.45, lon=30.52),
        _order(2, weight=600.0, volume=3.0, lat=50.46, lon=30.53),
        _order(3, weight=350.0, volume=1.5, lat=50.47, lon=30.51),
    ]
    sol = solve_transport_problem(orders, vehicles, blocked_pairs=set(), settings=_settings())
    assert sol["unallocated_orders"] == []
    assigned_ids = []
    for item in sol["assignments"]:
        v = item["vehicle"]
        assert sum(o.weight_kg for o in item["orders"]) <= v.max_weight_kg
        assert sum(o.volume_m3 for o in item["orders"]) <= v.max_volume_m3
        assigned_ids.extend(o.id for o in item["orders"])
    assert sorted(assigned_ids) == [1, 2, 3]


def test_solver_enforces_cargo_compatibility():
    vehicles = [
        _vehicle(1, weight=5000.0, volume=20.0),
        _vehicle(2, weight=5000.0, volume=20.0),
    ]
    orders = [
        _order(1, weight=500.0, volume=2.0, category="Продукти харчування"),
        _order(2, weight=500.0, volume=2.0, category="Побутова хімія"),
    ]
    blocked = {frozenset(("продукти харчування", "побутова хімія"))}
    sol = solve_transport_problem(orders, vehicles, blocked_pairs=blocked, settings=_settings())
    assert sol["unallocated_orders"] == []
    assert len(sol["assignments"]) == 2
    for item in sol["assignments"]:
        cats = {o.cargo_category for o in item["orders"]}
        assert len(cats) == 1


def test_solver_open_model_marks_overflow_unallocated():
    vehicles = [_vehicle(1, weight=1000.0, volume=10.0)]
    orders = [
        _order(1, weight=600.0, volume=3.0),
        _order(2, weight=500.0, volume=3.0),
        _order(3, weight=400.0, volume=2.0),
    ]
    sol = solve_transport_problem(orders, vehicles, blocked_pairs=set(), settings=_settings())
    assert len(sol["assignments"]) == 1
    total_assigned_weight = sum(o.weight_kg for o in sol["assignments"][0]["orders"])
    assert total_assigned_weight <= 1000.0
    assert len(sol["unallocated_orders"]) >= 1


def test_solver_prioritizes_higher_priority_orders_under_scarcity():
    vehicles = [_vehicle(1, weight=600.0, volume=5.0)]
    orders = [
        _order(1, weight=500.0, volume=2.0, priority=1, lat=50.45, lon=30.52),
        _order(2, weight=500.0, volume=2.0, priority=5, lat=50.45, lon=30.52),
    ]
    sol = solve_transport_problem(orders, vehicles, blocked_pairs=set(), settings=_settings())
    assert len(sol["assignments"]) == 1
    assert [o.id for o in sol["assignments"][0]["orders"]] == [2]
    assert [o.id for o in sol["unallocated_orders"]] == [1]
