from types import SimpleNamespace

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import sessionmaker

from app.core import maps
from app.core.config import settings
from app.core.database import Base, get_db
from app.main import app
from app.modules.analytics import models as analytics_models  # noqa: F401
from app.modules.analytics.models import SystemSettings
from app.modules.auth import models as auth_models  # noqa: F401
from app.modules.auth.models import User, UserRole
from app.modules.auth.security import create_access_token, hash_password
from app.modules.communications import models as comm_models  # noqa: F401
from app.modules.orders import models as orders_models  # noqa: F401
from app.modules.routing import models as routing_models  # noqa: F401

TEST_DB_NAME = "logiflow_test"


def _truncate_all(engine) -> None:
    tables = ", ".join(f'"{t.name}"' for t in reversed(Base.metadata.sorted_tables))
    if not tables:
        return
    with engine.begin() as conn:
        conn.execute(text(f"TRUNCATE TABLE {tables} RESTART IDENTITY CASCADE"))


@pytest.fixture(scope="session")
def test_engine():
    base_url = make_url(settings.db_url)
    test_url = base_url.set(database=TEST_DB_NAME)
    assert test_url.database != base_url.database

    admin_url = base_url.set(database="postgres")
    admin_engine = create_engine(admin_url, isolation_level="AUTOCOMMIT", pool_pre_ping=True)
    with admin_engine.connect() as conn:
        exists = conn.execute(
            text("SELECT 1 FROM pg_database WHERE datname = :name"),
            {"name": TEST_DB_NAME},
        ).scalar()
        if not exists:
            conn.execute(text(f'CREATE DATABASE "{TEST_DB_NAME}"'))
    admin_engine.dispose()

    engine = create_engine(test_url, pool_pre_ping=True)
    Base.metadata.create_all(bind=engine)
    yield engine
    engine.dispose()


@pytest.fixture()
def db(test_engine):
    _truncate_all(test_engine)
    SessionTesting = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)
    session = SessionTesting()
    try:
        yield session
    finally:
        session.close()
        _truncate_all(test_engine)


@pytest.fixture()
def client(test_engine, db):
    SessionTesting = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)

    def override_get_db():
        session = SessionTesting()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_get_db
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()


@pytest.fixture(autouse=True)
def mock_maps(monkeypatch):
    maps._geocode_cache.clear()
    maps._matrix_cache.clear()
    maps._geometry_cache.clear()

    def fake_get(url, params=None, headers=None, timeout=None):
        if url.startswith(maps.NOMINATIM_URL):
            query = (params or {}).get("q", "").lower()
            if "unknown" in query:
                payload = []
            else:
                payload = [
                    {
                        "lat": "50.4501",
                        "lon": "30.5234",
                        "display_name": "Київ, Україна",
                        "importance": 0.75,
                    }
                ]
            return SimpleNamespace(raise_for_status=lambda: None, json=lambda: payload)
        raise httpx.ConnectError("mocked external HTTP")

    monkeypatch.setattr(maps.httpx, "get", fake_get)


@pytest.fixture()
def system_settings(db):
    row = SystemSettings(
        fuel_price_per_liter=54.5,
        driver_hourly_rate=180.0,
        min_profit_margin_pct=15.0,
        depot_address="м. Київ, вул. Промислова, 12",
        depot_lat=50.3958,
        depot_lon=30.5625,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def _create_user(db, email: str, full_name: str, role: UserRole) -> User:
    user = User(
        email=email,
        password_hash=hash_password("Test1234!"),
        full_name=full_name,
        phone="+380671000099",
        role=role,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@pytest.fixture()
def admin_user(db):
    return _create_user(db, "admin@test.ua", "Адмін Тест", UserRole.ADMIN)


@pytest.fixture()
def dispatcher_user(db):
    return _create_user(db, "disp@test.ua", "Диспетчер Тест", UserRole.DISPATCHER)


@pytest.fixture()
def driver_user(db):
    return _create_user(db, "driver@test.ua", "Водій Тест", UserRole.DRIVER)


def auth_headers(user: User) -> dict[str, str]:
    token = create_access_token(user.id, user.email, user.role)
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture()
def admin_headers(admin_user):
    return auth_headers(admin_user)


@pytest.fixture()
def dispatcher_headers(dispatcher_user):
    return auth_headers(dispatcher_user)


@pytest.fixture()
def driver_headers(driver_user):
    return auth_headers(driver_user)
