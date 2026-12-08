from datetime import date


def test_full_delivery_sync_and_archive_lifecycle(
    client,
    system_settings,
    admin_headers,
    dispatcher_headers,
    driver_user,
    driver_headers,
):
    o1 = client.post(
        "/api/orders/",
        headers=dispatcher_headers,
        json={
            "customer_name": "Магазин Північ",
            "address": "м. Київ, просп. Оболонський, 21",
            "latitude": 50.5126,
            "longitude": 30.4982,
            "weight_kg": 400.0,
            "volume_m3": 2.0,
            "cargo_category": "Продукти харчування",
            "time_window_start": "08:00",
            "time_window_end": "14:00",
            "revenue": 6500.0,
            "priority": 2,
        },
    ).json()
    o2 = client.post(
        "/api/orders/",
        headers=dispatcher_headers,
        json={
            "customer_name": "Магазин Південь",
            "address": "м. Київ, просп. Науки, 30",
            "latitude": 50.3941,
            "longitude": 30.5256,
            "weight_kg": 350.0,
            "volume_m3": 1.8,
            "cargo_category": "Напої",
            "time_window_start": "09:00",
            "time_window_end": "16:00",
            "revenue": 7000.0,
            "priority": 1,
        },
    ).json()
    vehicle = client.post(
        "/api/vehicles/",
        headers=dispatcher_headers,
        json={
            "plate_number": "АА 5500 СМ",
            "model_name": "Mercedes-Benz Sprinter",
            "max_weight_kg": 2500.0,
            "max_volume_m3": 14.0,
            "fuel_consumption_l_100km": 10.5,
            "cost_per_km": 14.0,
            "driver_id": driver_user.id,
        },
    ).json()

    today_str = date.today().isoformat()
    plan = client.post(
        "/api/routing/plan",
        headers=dispatcher_headers,
        json={
            "order_ids": [o1["id"], o2["id"]],
            "vehicle_ids": [vehicle["id"]],
            "planned_date": today_str,
        },
    )
    assert plan.status_code == 200
    route_id = plan.json()["routes"][0]["id"]

    approved = client.post(
        f"/api/routing/routes/{route_id}/approve",
        headers=dispatcher_headers,
        json={"driver_id": driver_user.id, "force_approve": False},
    )
    assert approved.status_code == 200
    assert approved.json()["status"] == "approved"

    driver_notifs = client.get("/api/notifications/", headers=driver_headers).json()
    assert any(n["type"] == "route_assigned" for n in driver_notifs)

    confirmed = client.post(f"/api/driver/routes/{route_id}/confirm", headers=driver_headers)
    assert confirmed.status_code == 200
    assert confirmed.json()["status"] == "in_progress"
    stops = confirmed.json()["stops"]
    assert len(stops) == 2

    disp_notifs = client.get("/api/notifications/", headers=dispatcher_headers).json()
    admin_notifs = client.get("/api/notifications/", headers=admin_headers).json()
    assert any(n["type"] == "driver_confirmed" for n in disp_notifs)
    assert admin_notifs == []

    stop1_res = client.patch(
        f"/api/driver/stops/{stops[0]['id']}/status",
        headers=driver_headers,
        json={"status": "delivered"},
    )
    assert stop1_res.status_code == 200
    assert stop1_res.json()["route_completed"] is False

    sync_payload = {
        "events": [
            {"type": "confirm_route", "id": route_id},
            {"type": "update_stop", "id": stops[0]["id"], "status": "delivered"},
            {"type": "update_stop", "id": stops[1]["id"], "status": "delivered"},
        ]
    }
    sync_1 = client.post("/api/driver/sync", headers=driver_headers, json=sync_payload)
    assert sync_1.status_code == 200
    assert sync_1.json()["synced_count"] == 1
    assert sync_1.json()["errors"] == []

    sync_2 = client.post("/api/driver/sync", headers=driver_headers, json=sync_payload)
    assert sync_2.status_code == 200
    assert sync_2.json()["synced_count"] == 0
    assert sync_2.json()["errors"] == []

    route_after = client.get(f"/api/routing/routes/{route_id}", headers=dispatcher_headers).json()
    assert route_after["status"] == "completed"
    veh_after = client.get("/api/vehicles/", headers=dispatcher_headers).json()[0]
    assert veh_after["status"] == "available"

    disp_notifs_after = client.get("/api/notifications/", headers=dispatcher_headers).json()
    assert any(n["type"] == "route_completed" for n in disp_notifs_after)

    archived = client.post(
        f"/api/routing/routes/{route_id}/archive",
        headers=dispatcher_headers,
    )
    assert archived.status_code == 200
    assert archived.json()["status"] == "archived"

    for oid in (o1["id"], o2["id"]):
        assert client.get(f"/api/orders/{oid}", headers=dispatcher_headers).json()["status"] == "archived"

    archive_list = client.get("/api/analytics/archive", headers=dispatcher_headers).json()
    assert any(r["route_id"] == route_id for r in archive_list)

    month_key = date.today().strftime("%Y-%m")
    monthly = client.get("/api/analytics/monthly-revenue", headers=dispatcher_headers).json()
    current_month = next(m for m in monthly if m["month"] == month_key)
    assert current_month["routes_count"] == 1
    assert current_month["total_revenue"] == 13500.0
