import json

from app.modules.orders.service import check_compatibility


def test_orders_crud_and_validation(client, dispatcher_headers):
    bad_weight = client.post(
        "/api/orders/",
        headers=dispatcher_headers,
        json={
            "customer_name": "Тест",
            "address": "м. Київ, вул. Хрещатик, 1",
            "weight_kg": -10,
            "volume_m3": 1.0,
            "cargo_category": "Напої",
            "time_window_start": "09:00",
            "time_window_end": "12:00",
            "revenue": 1500.0,
        },
    )
    assert bad_weight.status_code == 422

    bad_window = client.post(
        "/api/orders/",
        headers=dispatcher_headers,
        json={
            "customer_name": "Тест",
            "address": "м. Київ, вул. Хрещатик, 1",
            "weight_kg": 100,
            "volume_m3": 1.0,
            "cargo_category": "Напої",
            "time_window_start": "14:00",
            "time_window_end": "10:00",
            "revenue": 1500.0,
        },
    )
    assert bad_window.status_code == 422

    created = client.post(
        "/api/orders/",
        headers=dispatcher_headers,
        json={
            "external_id": "TST-1",
            "customer_name": "ТОВ «Альфа»",
            "address": "м. Київ, вул. Хрещатик, 10",
            "weight_kg": 450.0,
            "volume_m3": 2.0,
            "cargo_category": "Напої",
            "time_window_start": "08:00",
            "time_window_end": "12:00",
            "revenue": 2200.0,
            "priority": 2,
        },
    )
    assert created.status_code == 201
    oid = created.json()["id"]
    assert created.json()["latitude"] == 50.4501

    listed = client.get("/api/orders/", headers=dispatcher_headers)
    assert listed.status_code == 200
    assert listed.json()["total"] == 1

    patched = client.patch(
        f"/api/orders/{oid}",
        headers=dispatcher_headers,
        json={"revenue": 2600.0},
    )
    assert patched.status_code == 200
    assert patched.json()["revenue"] == 2600.0

    loc = client.patch(
        f"/api/orders/{oid}/location",
        headers=dispatcher_headers,
        json={"latitude": 50.46, "longitude": 30.51},
    )
    assert loc.status_code == 200
    assert loc.json()["latitude"] == 50.46

    deleted = client.delete(f"/api/orders/{oid}", headers=dispatcher_headers)
    assert deleted.status_code == 204


def test_vehicles_crud_and_duplicate_plate(client, dispatcher_headers):
    payload = {
        "plate_number": "АА 1122 ВВ",
        "model_name": "Mercedes-Benz Sprinter",
        "max_weight_kg": 1800.0,
        "max_volume_m3": 12.0,
        "fuel_consumption_l_100km": 10.5,
        "cost_per_km": 14.0,
        "is_external": False,
    }
    res1 = client.post("/api/vehicles/", headers=dispatcher_headers, json=payload)
    assert res1.status_code == 201
    vid = res1.json()["id"]

    dup = client.post("/api/vehicles/", headers=dispatcher_headers, json=payload)
    assert dup.status_code == 409

    upd = client.patch(
        f"/api/vehicles/{vid}",
        headers=dispatcher_headers,
        json={"max_weight_kg": 2000.0},
    )
    assert upd.status_code == 200
    assert upd.json()["max_weight_kg"] == 2000.0

    assert client.delete(f"/api/vehicles/{vid}", headers=dispatcher_headers).status_code == 204


def test_import_orders_and_vehicles_partial_errors(client, dispatcher_headers):
    orders_csv = (
        "external_id,customer_name,address,latitude,longitude,weight_kg,volume_m3,"
        "cargo_category,time_window_start,time_window_end,revenue,priority\n"
        'IMP-1,ТОВ "Бета","м. Київ, вул. Лугова, 12",50.5063,30.4718,500,2.2,Напої,08:00,12:00,2100,2\n'
        'IMP-2,ТОВ "Невідома","unknown address",,,400,1.5,Електроніка,09:00,13:00,1800,1\n'
        'IMP-BAD,ТОВ "Помилка","м. Київ, вул. Лугова, 1",-50,2.0,Напої,08:00,12:00,1000,1\n'
    ).encode("utf-8")

    ord_imp = client.post(
        "/api/orders/import",
        headers=dispatcher_headers,
        files={"file": ("orders.csv", orders_csv, "text/csv")},
    )
    assert ord_imp.status_code == 200
    body = ord_imp.json()
    assert body["imported_count"] == 2
    assert body["failed_count"] == 1
    assert len(body["needs_geocoding_ids"]) == 1

    orders_json = json.dumps(
        {
            "orders": [
                {
                    "external_id": "JSON-1",
                    "customer_name": "ПП «Гамма»",
                    "address": "м. Київ, вул. Полярна, 20",
                    "latitude": 50.5194,
                    "longitude": 30.4611,
                    "weight_kg": 350,
                    "volume_m3": 1.4,
                    "cargo_category": "Напої",
                    "time_window_start": "10:00",
                    "time_window_end": "14:00",
                    "revenue": 1950.0,
                }
            ]
        }
    ).encode("utf-8")
    json_imp = client.post(
        "/api/orders/import",
        headers=dispatcher_headers,
        files={"file": ("orders.json", orders_json, "application/json")},
    )
    assert json_imp.status_code == 200
    assert json_imp.json()["imported_count"] == 1

    vehicles_csv = (
        "plate_number,model_name,max_weight_kg,max_volume_m3,fuel_consumption_l_100km,cost_per_km,status,is_external\n"
        "АА 3001 КА,Ford Transit,1600,11.0,9.5,14.0,available,false\n"
        "АА 3001 КА,Ford Transit Dup,1600,11.0,9.5,14.0,available,false\n"
        "КА 3002 КА,Iveco Daily,3500,19.0,13.5,18.0,available,true\n"
    ).encode("utf-8")

    veh_imp = client.post(
        "/api/vehicles/import",
        headers=dispatcher_headers,
        files={"file": ("vehicles.csv", vehicles_csv, "text/csv")},
    )
    assert veh_imp.status_code == 200
    v_body = veh_imp.json()
    assert v_body["imported_count"] == 2
    assert v_body["failed_count"] == 1


def test_compatibility_rules_are_symmetric(client, db, admin_headers, dispatcher_headers):
    created = client.post(
        "/api/orders/compatibility",
        headers=admin_headers,
        json={
            "category_a": "Продукти харчування",
            "category_b": "Побутова хімія",
            "is_compatible": False,
        },
    )
    assert created.status_code == 201
    rule_id = created.json()["id"]

    reversed_dup = client.post(
        "/api/orders/compatibility",
        headers=admin_headers,
        json={
            "category_a": "Побутова хімія",
            "category_b": "Продукти харчування",
            "is_compatible": True,
        },
    )
    assert reversed_dup.status_code == 409

    assert check_compatibility(db, "Продукти харчування", "Побутова хімія") is False
    assert check_compatibility(db, "Побутова хімія", "Продукти харчування") is False

    listed = client.get("/api/orders/compatibility", headers=dispatcher_headers)
    assert listed.status_code == 200
    assert len(listed.json()) == 1

    assert (
        client.delete(f"/api/orders/compatibility/{rule_id}", headers=admin_headers).status_code
        == 204
    )
