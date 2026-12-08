from datetime import datetime, time, timedelta, timezone

import bcrypt
from sqlalchemy import select

from app.core.database import SessionLocal
from app.modules.analytics.models import SystemSettings
from app.modules.auth.models import RegistrationKey, User, UserRole
from app.modules.orders.models import (
    CargoCompatibility,
    Order,
    OrderStatus,
    Vehicle,
    VehicleStatus,
)
from app.modules.routing import models as routing_models  # noqa: F401
from app.seed_archive import seed_archive


def hash_password(raw: str) -> str:
    return bcrypt.hashpw(raw.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def seed() -> None:
    db = SessionLocal()
    try:
        if db.scalar(select(User.id).limit(1)) is not None:
            print("Database already seeded, skipping.")
            return

        admin = User(
            email="admin@logiflow.ua",
            password_hash=hash_password("Admin1234!"),
            full_name="Олександр Коваленко",
            phone="+380671000001",
            role=UserRole.ADMIN,
        )
        dispatcher = User(
            email="dispatcher@logiflow.ua",
            password_hash=hash_password("Disp1234!"),
            full_name="Ірина Мельник",
            phone="+380671000002",
            role=UserRole.DISPATCHER,
        )
        driver1 = User(
            email="driver1@logiflow.ua",
            password_hash=hash_password("Driver1234!"),
            full_name="Тарас Шевчук",
            phone="+380671000101",
            role=UserRole.DRIVER,
        )
        driver2 = User(
            email="driver2@logiflow.ua",
            password_hash=hash_password("Driver1234!"),
            full_name="Василь Бондаренко",
            phone="+380671000102",
            role=UserRole.DRIVER,
        )
        driver3 = User(
            email="driver3@logiflow.ua",
            password_hash=hash_password("Driver1234!"),
            full_name="Дмитро Ткаченко",
            phone="+380671000103",
            role=UserRole.DRIVER,
        )

        db.add_all([admin, dispatcher, driver1, driver2, driver3])
        db.flush()

        expires = datetime.now(timezone.utc) + timedelta(days=30)
        db.add_all(
            [
                RegistrationKey(
                    key_code="LOGI-DISP-2026-001",
                    target_role=UserRole.DISPATCHER,
                    is_used=False,
                    expires_at=expires,
                    created_by=admin.id,
                ),
                RegistrationKey(
                    key_code="LOGI-DRIV-2026-001",
                    target_role=UserRole.DRIVER,
                    is_used=False,
                    expires_at=expires,
                    created_by=admin.id,
                ),
            ]
        )

        db.add(
            SystemSettings(
                fuel_price_per_liter=54.5,
                driver_hourly_rate=180.0,
                min_profit_margin_pct=15.0,
                depot_address="м. Київ, вул. Промислова, 12",
                depot_lat=50.3958,
                depot_lon=30.5625,
            )
        )

        db.add_all(
            [
                Vehicle(
                    plate_number="КА 4821 АІ",
                    model_name="Mercedes-Benz Sprinter 316",
                    max_weight_kg=1500.0,
                    max_volume_m3=11.0,
                    fuel_consumption_l_100km=10.5,
                    cost_per_km=14.0,
                    status=VehicleStatus.AVAILABLE,
                    is_external=False,
                    driver_id=driver1.id,
                ),
                Vehicle(
                    plate_number="АІ 9104 ВХ",
                    model_name="Iveco Daily 70C18",
                    max_weight_kg=3500.0,
                    max_volume_m3=20.0,
                    fuel_consumption_l_100km=14.0,
                    cost_per_km=18.5,
                    status=VehicleStatus.AVAILABLE,
                    is_external=False,
                    driver_id=driver2.id,
                ),
                Vehicle(
                    plate_number="КА 3319 СМ",
                    model_name="MAN TGL 12.250",
                    max_weight_kg=6000.0,
                    max_volume_m3=36.0,
                    fuel_consumption_l_100km=19.5,
                    cost_per_km=24.0,
                    status=VehicleStatus.AVAILABLE,
                    is_external=False,
                    driver_id=driver3.id,
                ),
                Vehicle(
                    plate_number="АІ 7740 ЕО",
                    model_name="DAF LF 260",
                    max_weight_kg=10000.0,
                    max_volume_m3=48.0,
                    fuel_consumption_l_100km=24.0,
                    cost_per_km=30.0,
                    status=VehicleStatus.AVAILABLE,
                    is_external=False,
                    driver_id=None,
                ),
            ]
        )

        db.add_all(
            [
                CargoCompatibility(
                    category_a="Продукти харчування",
                    category_b="Побутова хімія",
                    is_compatible=False,
                ),
                CargoCompatibility(
                    category_a="Продукти харчування",
                    category_b="Паливно-мастильні матеріали",
                    is_compatible=False,
                ),
                CargoCompatibility(
                    category_a="Продукти харчування",
                    category_b="Будівельні матеріали",
                    is_compatible=False,
                ),
                CargoCompatibility(
                    category_a="Паливно-мастильні матеріали",
                    category_b="Текстиль та одяг",
                    is_compatible=False,
                ),
                CargoCompatibility(
                    category_a="Паливно-мастильні матеріали",
                    category_b="Електроніка",
                    is_compatible=False,
                ),
                CargoCompatibility(
                    category_a="Продукти харчування",
                    category_b="Напої",
                    is_compatible=True,
                ),
                CargoCompatibility(
                    category_a="Побутова хімія",
                    category_b="Будівельні матеріали",
                    is_compatible=True,
                ),
                CargoCompatibility(
                    category_a="Електроніка",
                    category_b="Текстиль та одяг",
                    is_compatible=True,
                ),
            ]
        )

        orders_data = [
            (
                "ORD-1001",
                "ТОВ «Сільпо-Фуд»",
                "м. Київ, Оболонський просп., 1Б",
                50.5019,
                30.4986,
                820.0,
                3.4,
                "Продукти харчування",
                time(8, 0),
                time(11, 0),
                2450.0,
                2,
            ),
            (
                "ORD-1002",
                "ФОП Савченко О.М.",
                "м. Київ, вул. Костянтинівська, 24",
                50.4667,
                30.5142,
                340.0,
                1.6,
                "Напої",
                time(9, 0),
                time(12, 0),
                1350.0,
                1,
            ),
            (
                "ORD-1003",
                "ТРЦ «Гулівер» Логістика",
                "м. Київ, пл. Спортивна, 1А",
                50.4388,
                30.5234,
                460.0,
                2.2,
                "Текстиль та одяг",
                time(10, 0),
                time(13, 30),
                1980.0,
                2,
            ),
            (
                "ORD-1004",
                "ТОВ «Епіцентр К» Бровари",
                "м. Бровари, вул. Київська, 253",
                50.5204,
                30.8077,
                2150.0,
                7.8,
                "Будівельні матеріали",
                time(8, 30),
                time(12, 30),
                4200.0,
                1,
            ),
            (
                "ORD-1005",
                "Аеропорт Логістик Сервіс",
                "м. Бориспіль, вул. Київський Шлях, 76",
                50.3514,
                30.9469,
                1280.0,
                5.0,
                "Електроніка",
                time(9, 30),
                time(14, 0),
                3650.0,
                3,
            ),
            (
                "ORD-1006",
                "ТОВ «АТБ-Маркет» Ірпінь",
                "м. Ірпінь, вул. Соборна, 118",
                50.5217,
                30.2442,
                940.0,
                4.1,
                "Продукти харчування",
                time(8, 0),
                time(11, 30),
                2790.0,
                2,
            ),
            (
                "ORD-1007",
                "ТзОВ «Євромаркет» Вишневе",
                "м. Вишневе, вул. Київська, 4",
                50.3894,
                30.3698,
                610.0,
                2.9,
                "Побутова хімія",
                time(11, 0),
                time(15, 0),
                2100.0,
                1,
            ),
            (
                "ORD-1008",
                "ПП «Автотрейд» Обухів",
                "м. Обухів, вул. Київська, 121",
                50.1095,
                30.6258,
                1640.0,
                5.6,
                "Паливно-мастильні матеріали",
                time(10, 0),
                time(16, 0),
                3900.0,
                2,
            ),
            (
                "ORD-1009",
                "ТОВ «Фора» Троєщина",
                "м. Київ, просп. Червоної Калини, 43/2",
                50.5141,
                30.6085,
                710.0,
                3.1,
                "Продукти харчування",
                time(8, 30),
                time(12, 0),
                2250.0,
                1,
            ),
            (
                "ORD-1010",
                "ТОВ «ТехноПостач»",
                "м. Київ, просп. Берестейський, 98",
                50.4573,
                30.3915,
                530.0,
                2.4,
                "Електроніка",
                time(12, 0),
                time(16, 30),
                2600.0,
                2,
            ),
            (
                "ORD-1011",
                "Мережа «Novus» Позняки",
                "м. Київ, просп. Миколи Бажана, 8",
                50.3976,
                30.6335,
                1120.0,
                4.8,
                "Напої",
                time(9, 0),
                time(13, 0),
                2850.0,
                1,
            ),
            (
                "ORD-1012",
                "ТОВ «ХімПромЗбут»",
                "м. Київ, просп. Академіка Глушкова, 13Б",
                50.3712,
                30.4678,
                1850.0,
                6.5,
                "Побутова хімія",
                time(13, 0),
                time(17, 30),
                3300.0,
                1,
            ),
        ]

        db.add_all(
            [
                Order(
                    external_id=ext_id,
                    customer_name=customer,
                    address=address,
                    latitude=lat,
                    longitude=lon,
                    weight_kg=weight,
                    volume_m3=volume,
                    cargo_category=category,
                    time_window_start=start,
                    time_window_end=end,
                    revenue=revenue,
                    status=OrderStatus.NEW,
                    priority=priority,
                )
                for (
                    ext_id,
                    customer,
                    address,
                    lat,
                    lon,
                    weight,
                    volume,
                    category,
                    start,
                    end,
                    revenue,
                    priority,
                ) in orders_data
            ]
        )

        db.commit()
        print("Seed completed successfully.")
        seed_archive(db)
    finally:
        db.close()


if __name__ == "__main__":
    seed()
