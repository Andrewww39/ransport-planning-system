from datetime import date


def _create_order(client, headers, name, lat, lon, weight=400.0, volume=2.0, revenue=4500.0):
    res = client.post(
        "/api/orders/",
        headers=headers,
        json={
            "customer_name": name,
            "address": f"м. Київ, {name}",
            "latitude": lat,
            "longitude": lon,
            "weight_kg": weight,
            "volume_m3": volume,
            "cargo_category": "Продукти харчування",
            "time_window_start": "08:00",
            "time_window_end": "16:00",
            "revenue": revenue,
            "priority": 2,
        },
    )
    assert res.status_code == 201
    return res.json()


def _create_vehicle(
    client,
    headers,
    plate,
    max_weight=2000.0,
    max_volume=12.0,
    cost_per_km=15.0,
    is_external=False,
    driver_id=None,
):
    res = client.post(
        "/api/vehicles/",
        headers=headers,
        json={
            "plate_number": plate,
            "model_name": "Iveco Daily",
            "max_weight_kg": max_weight,
            "max_volume_m3": max_volume,
            "fuel_consumption_l_100km": 11.0,
            "cost_per_km": cost_per_km,
            "is_external": is_external,
            "driver_id": driver_id,
        },
    )
    assert res.status_code == 201
    return res.json()


def test_plan_edit_stops_swap_vehicle_and_delete_draft(
    client,
    system_settings,
    dispatcher_headers,
    driver_user,
):
    o1 = _create_order(client, dispatcher_headers, "Точка 1", 50.45, 30.52, revenue=5000.0)
    o2 = _create_order(client, dispatcher_headers, "Точка 2", 50.50, 30.49, revenue=5500.0)
    v1 = _create_vehicle(
        client, dispatcher_headers, "АА 1001 КТ", cost_per_km=14.0, driver_id=driver_user.id
    )
    v2 = _create_vehicle(client, dispatcher_headers, "АА 1002 КТ", cost_per_km=28.0)

    plan = client.post(
        "/api/routing/plan",
        headers=dispatcher_headers,
        json={
            "order_ids": [o1["id"], o2["id"]],
            "vehicle_ids": [v1["id"]],
            "priority": "cost",
            "planned_date": date.today().isoformat(),
        },
    )
    assert plan.status_code == 200
    routes = plan.json()["routes"]
    assert len(routes) == 1
    route = routes[0]
    rid = route["id"]
    assert route["status"] == "draft"

    for oid in (o1["id"], o2["id"]):
        assert client.get(f"/api/orders/{oid}", headers=dispatcher_headers).json()["status"] == "assigned"

    reversed_ids = [s["order_id"] for s in reversed(route["stops"])]
    reordered = client.patch(
        f"/api/routing/routes/{rid}/stops",
        headers=dispatcher_headers,
        json={"order_ids": reversed_ids},
    )
    assert reordered.status_code == 200
    assert [s["order_id"] for s in reordered.json()["stops"]] == reversed_ids

    swapped = client.patch(
        f"/api/routing/routes/{rid}/vehicle",
        headers=dispatcher_headers,
        json={"vehicle_id": v2["id"]},
    )
    assert swapped.status_code == 200
    assert swapped.json()["vehicle_id"] == v2["id"]
    assert swapped.json()["estimated_cost"] > route["estimated_cost"]

    deleted = client.delete(f"/api/routing/routes/{rid}", headers=dispatcher_headers)
    assert deleted.status_code == 204
    for oid in (o1["id"], o2["id"]):
        assert client.get(f"/api/orders/{oid}", headers=dispatcher_headers).json()["status"] == "new"


def test_low_margin_approval_requires_force_and_external_assignment(
    client,
    system_settings,
    dispatcher_headers,
    driver_user,
):
    low_order = _create_order(
        client,
        dispatcher_headers,
        "Далекий клієнт",
        50.11,
        30.63,
        weight=700.0,
        revenue=500.0,
    )
    overflow_order = _create_order(
        client,
        dispatcher_headers,
        "Позалімітний клієнт",
        50.52,
        30.24,
        weight=1200.0,
        revenue=6000.0,
    )
    own_v = _create_vehicle(
        client,
        dispatcher_headers,
        "КА 2001 МТ",
        max_weight=1000.0,
        cost_per_km=25.0,
        driver_id=driver_user.id,
    )
    ext_v = _create_vehicle(
        client,
        dispatcher_headers,
        "КА 9999 ЕХ",
        max_weight=3000.0,
        cost_per_km=20.0,
        is_external=True,
    )

    plan = client.post(
        "/api/routing/plan",
        headers=dispatcher_headers,
        json={
            "order_ids": [low_order["id"], overflow_order["id"]],
            "vehicle_ids": [own_v["id"]],
            "planned_date": date.today().isoformat(),
        },
    )
    assert plan.status_code == 200
    data = plan.json()
    assert len(data["routes"]) == 1
    assert data["unallocated_order_ids"] == [overflow_order["id"]]

    draft_route = data["routes"][0]
    rid = draft_route["id"]
    unalloc_id = overflow_order["id"]
    assert draft_route["is_profitable"] is False

    blocked_approve = client.post(
        f"/api/routing/routes/{rid}/approve",
        headers=dispatcher_headers,
        json={"driver_id": driver_user.id, "force_approve": False},
    )
    assert blocked_approve.status_code == 400
    assert "force_approve" in blocked_approve.json()["detail"]

    forced_approve = client.post(
        f"/api/routing/routes/{rid}/approve",
        headers=dispatcher_headers,
        json={"driver_id": driver_user.id, "force_approve": True},
    )
    assert forced_approve.status_code == 200
    assert forced_approve.json()["status"] == "approved"

    unalloc_now = client.get(f"/api/orders/{unalloc_id}", headers=dispatcher_headers).json()
    assert unalloc_now["status"] == "unallocated"

    ext_route = client.post(
        "/api/routing/unallocated/assign-external",
        headers=dispatcher_headers,
        json={
            "order_ids": [unalloc_id],
            "vehicle_id": ext_v["id"],
            "planned_date": date.today().isoformat(),
        },
    )
    assert ext_route.status_code == 201
    assert ext_route.json()["is_external"] is True
    assert client.get(f"/api/orders/{unalloc_id}", headers=dispatcher_headers).json()["status"] == "assigned"
