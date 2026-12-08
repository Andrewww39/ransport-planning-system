from types import SimpleNamespace

from app.modules.analytics.service import calc_route_financials


def _vehicle(fuel=15.0, cost_per_km=20.0):
    return SimpleNamespace(fuel_consumption_l_100km=fuel, cost_per_km=cost_per_km)


def _settings(fuel_price=50.0, driver_rate=180.0, min_margin=15.0):
    return SimpleNamespace(
        fuel_price_per_liter=fuel_price,
        driver_hourly_rate=driver_rate,
        min_profit_margin_pct=min_margin,
    )


def test_profitable_route_financials():
    fin = calc_route_financials(
        distance_km=100.0,
        duration_min=120.0,
        vehicle=_vehicle(fuel=12.0, cost_per_km=18.0),
        total_revenue=5000.0,
        settings=_settings(fuel_price=50.0, driver_rate=200.0, min_margin=15.0),
    )
    assert fin.fuel_cost == 600.0
    assert fin.amortization_cost == 1800.0
    assert fin.driver_cost == 400.0
    assert fin.estimated_cost == 2800.0
    assert fin.estimated_revenue == 5000.0
    assert fin.estimated_profit == 2200.0
    assert fin.profit_margin_pct == 44.0
    assert fin.is_profitable is True


def test_unprofitable_and_below_threshold_routes():
    below = calc_route_financials(
        distance_km=100.0,
        duration_min=60.0,
        vehicle=_vehicle(fuel=10.0, cost_per_km=20.0),
        total_revenue=3000.0,
        settings=_settings(fuel_price=50.0, driver_rate=200.0, min_margin=15.0),
    )
    assert below.estimated_cost == 2700.0
    assert below.estimated_profit == 300.0
    assert below.profit_margin_pct == 10.0
    assert below.is_profitable is False

    loss = calc_route_financials(
        distance_km=100.0,
        duration_min=60.0,
        vehicle=_vehicle(fuel=10.0, cost_per_km=20.0),
        total_revenue=2000.0,
        settings=_settings(fuel_price=50.0, driver_rate=200.0, min_margin=15.0),
    )
    assert loss.estimated_profit == -700.0
    assert loss.profit_margin_pct == -35.0
    assert loss.is_profitable is False


def test_zero_revenue_no_zero_division():
    fin = calc_route_financials(
        distance_km=50.0,
        duration_min=60.0,
        vehicle=_vehicle(fuel=10.0, cost_per_km=10.0),
        total_revenue=0.0,
        settings=_settings(fuel_price=50.0, driver_rate=100.0, min_margin=15.0),
    )
    assert fin.estimated_cost == 850.0
    assert fin.estimated_profit == -850.0
    assert fin.profit_margin_pct == 0.0
    assert fin.is_profitable is False


def test_fractional_rounding_precision():
    fin = calc_route_financials(
        distance_km=33.33,
        duration_min=47.0,
        vehicle=_vehicle(fuel=11.3, cost_per_km=14.75),
        total_revenue=2500.345,
        settings=_settings(fuel_price=54.5, driver_rate=185.0, min_margin=15.0),
    )
    expected_fuel = round((33.33 / 100.0) * 11.3 * 54.5, 2)
    expected_amort = round(33.33 * 14.75, 2)
    expected_driver = round((47.0 / 60.0) * 185.0, 2)
    expected_cost = round(expected_fuel + expected_amort + expected_driver, 2)
    assert fin.fuel_cost == expected_fuel
    assert fin.amortization_cost == expected_amort
    assert fin.driver_cost == expected_driver
    assert fin.estimated_cost == expected_cost
