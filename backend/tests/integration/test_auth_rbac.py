from datetime import datetime, timedelta, timezone

from app.modules.auth.models import RegistrationKey, UserRole


def test_login_and_registration_key_lifecycle(client, db, admin_user, admin_headers):
    bad_login = client.post(
        "/api/auth/login",
        json={"email": "admin@test.ua", "password": "WrongPassword1"},
    )
    assert bad_login.status_code == 401

    good_login = client.post(
        "/api/auth/login",
        json={"email": "admin@test.ua", "password": "Test1234!"},
    )
    assert good_login.status_code == 200
    assert good_login.json()["user"]["role"] == "admin"

    key_resp = client.post(
        "/api/admin/keys",
        headers=admin_headers,
        json={"target_role": "driver", "expires_in_hours": 24},
    )
    assert key_resp.status_code == 201
    key_code = key_resp.json()["key_code"]

    reg_payload = {
        "key_code": key_code,
        "email": "newdriver@test.ua",
        "full_name": "Новий Водій",
        "phone": "+380671112233",
        "password": "Password123",
    }
    reg_resp = client.post("/api/auth/register", json=reg_payload)
    assert reg_resp.status_code == 201
    assert reg_resp.json()["user"]["role"] == "driver"

    reuse_resp = client.post(
        "/api/auth/register",
        json={**reg_payload, "email": "another@test.ua"},
    )
    assert reuse_resp.status_code == 400
    assert "already been used" in reuse_resp.json()["detail"]

    expired_key = RegistrationKey(
        key_code="LOGI-EXPD-0001",
        target_role=UserRole.DISPATCHER,
        is_used=False,
        expires_at=datetime.now(timezone.utc) - timedelta(hours=1),
        created_by=admin_user.id,
    )
    db.add(expired_key)
    db.commit()

    exp_resp = client.post(
        "/api/auth/register",
        json={**reg_payload, "key_code": "LOGI-EXPD-0001", "email": "exp@test.ua"},
    )
    assert exp_resp.status_code == 400
    assert "expired" in exp_resp.json()["detail"]


def test_strict_rbac_boundaries(
    client,
    system_settings,
    admin_headers,
    dispatcher_headers,
    driver_headers,
):
    for path in (
        "/api/orders/",
        "/api/vehicles/",
        "/api/vehicles/drivers",
        "/api/routing/routes",
        "/api/analytics/kpi",
        "/api/analytics/profitability",
        "/api/analytics/monthly-revenue",
        "/api/analytics/archive",
    ):
        assert client.get(path, headers=admin_headers).status_code == 403

    for path in (
        "/api/admin/users",
        "/api/admin/keys",
        "/api/analytics/settings",
        "/api/orders/compatibility",
    ):
        assert client.get(path, headers=admin_headers).status_code == 200

    for path in ("/api/admin/users", "/api/admin/keys"):
        assert client.get(path, headers=dispatcher_headers).status_code == 403

    assert (
        client.patch(
            "/api/analytics/settings",
            headers=dispatcher_headers,
            json={"min_profit_margin_pct": 12.0},
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/orders/compatibility",
            headers=dispatcher_headers,
            json={"category_a": "А", "category_b": "Б", "is_compatible": False},
        ).status_code
        == 403
    )

    for path in ("/api/orders/", "/api/vehicles/", "/api/routing/routes", "/api/analytics/kpi"):
        assert client.get(path, headers=dispatcher_headers).status_code == 200

    for path in (
        "/api/orders/",
        "/api/vehicles/",
        "/api/routing/routes",
        "/api/analytics/kpi",
        "/api/admin/users",
        "/api/admin/keys",
    ):
        assert client.get(path, headers=driver_headers).status_code == 403

    assert client.get("/api/driver/routes", headers=driver_headers).status_code == 200


def test_sole_admin_protection(client, admin_user, admin_headers):
    deact = client.patch(
        f"/api/admin/users/{admin_user.id}/status",
        headers=admin_headers,
        json={"is_active": False},
    )
    assert deact.status_code == 400

    delete_self = client.delete(
        f"/api/admin/users/{admin_user.id}",
        headers=admin_headers,
    )
    assert delete_self.status_code == 400

    demote = client.patch(
        f"/api/admin/users/{admin_user.id}/role",
        headers=admin_headers,
        json={"role": "dispatcher"},
    )
    assert demote.status_code == 400
