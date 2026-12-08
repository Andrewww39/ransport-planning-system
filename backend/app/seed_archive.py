from datetime import date, datetime, time, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.modules.analytics.models import SystemSettings
from app.modules.analytics.service import calc_route_financials
from app.modules.auth.models import User, UserRole
from app.modules.orders.models import Order, OrderStatus, Vehicle
from app.modules.routing.models import Route, RouteStatus, RouteStop, StopStatus

ARCHIVE_SCHEDULE = [
    (2026, 7, (6, 15, 24), (12500.0, 14100.0, 15400.0)),
    (2026, 8, (5, 14, 25), (15200.0, 16300.0, 17500.0)),
    (2026, 9, (4, 16, 26), (17400.0, 18800.0, 19800.0)),
    (2026, 10, (6, 15, 27), (19600.0, 21100.0, 22300.0)),
    (2026, 11, (5, 16, 25), (22200.0, 23800.0, 25000.0)),
    (2026, 12, (2, 5, 7), (25100.0, 26800.0, 28100.0)),
]

ROUTE_STOPS_TEMPLATES = [
    [
        ("ТОВ «Сільпо-Фуд» Оболонь", "м. Київ, Оболонський просп., 1Б", 50.5019, 30.4986, "Продукти харчування", 420.0, 1.9),
        ("Мережа «АкваТрейд»", "м. Київ, просп. Степана Бандери, 23", 50.4889, 30.4946, "Напої", 380.0, 1.7),
        ("ТОВ «Вишгород Продукт»", "м. Вишгород, вул. Набережна, 6", 50.5831, 30.4867, "Продукти харчування", 460.0, 2.1),
    ],
    [
        ("ТОВ «Епіцентр К» Бровари", "м. Бровари, вул. Київська, 253", 50.5204, 30.8077, "Будівельні матеріали", 1120.0, 4.4),
        ("ТзОВ «Чистий Дім» Бровари", "м. Бровари, вул. Гагаріна, 16", 50.5114, 30.7892, "Побутова хімія", 490.0, 2.2),
        ("ПП «БудСервіс» Бориспіль", "м. Бориспіль, вул. Київський Шлях, 84", 50.3526, 30.9514, "Будівельні матеріали", 890.0, 3.6),
    ],
    [
        ("ТОВ «ТехноПостач» Київ", "м. Київ, просп. Берестейський, 98", 50.4573, 30.3915, "Електроніка", 410.0, 2.0),
        ("ТРЦ «Гулівер» Логістика", "м. Київ, пл. Спортивна, 1А", 50.4388, 30.5234, "Текстиль та одяг", 360.0, 1.8),
        ("Мережа «МегаБайт» Ірпінь", "м. Ірпінь, вул. Соборна, 142", 50.5241, 30.2412, "Електроніка", 520.0, 2.4),
        ("ПП «ФармаЛогістик» Буча", "м. Буча, вул. Нове Шосе, 14", 50.5434, 30.2121, "Фармацевтика", 290.0, 1.4),
    ],
    [
        ("Мережа «Novus» Позняки", "м. Київ, просп. Миколи Бажана, 8", 50.3976, 30.6335, "Продукти харчування", 640.0, 2.8),
        ("ТОВ «Фора» Дарниця", "м. Київ, Харківське шосе, 144", 50.4167, 30.6548, "Напої", 510.0, 2.3),
        ("ТОВ «АТБ-Маркет» Обухів", "м. Обухів, вул. Київська, 121", 50.1095, 30.6258, "Продукти харчування", 720.0, 3.1),
    ],
    [
        ("ТзОВ «Євромаркет» Вишневе", "м. Вишневе, вул. Київська, 4", 50.3894, 30.3698, "Побутова хімія", 580.0, 2.6),
        ("ПП «БудМайстер» Васильків", "м. Васильків, вул. Соборна, 68", 50.1782, 30.3214, "Будівельні матеріали", 980.0, 3.9),
        ("ТОВ «ХімПромЗбут» Київ", "м. Київ, просп. Академіка Глушкова, 13Б", 50.3712, 30.4678, "Побутова хімія", 690.0, 2.9),
    ],
    [
        ("ТОВ «КиївХліб Логістик»", "м. Київ, вул. Верхній Вал, 28", 50.4662, 30.5124, "Продукти харчування", 540.0, 2.5),
        ("ФОП Савченко О.М.", "м. Київ, вул. Костянтинівська, 24", 50.4667, 30.5142, "Напої", 390.0, 1.8),
        ("ТОВ «СмартМаркет» Ірпінь", "м. Ірпінь, вул. Соборна, 118", 50.5217, 30.2442, "Продукти харчування", 610.0, 2.7),
        ("ТОВ «АкваМаркет» Буча", "м. Буча, вул. Вокзальна, 101", 50.5562, 30.2089, "Напої", 430.0, 2.0),
    ],
]


def seed_archive(db: Session | None = None) -> int:
    owns_session = db is None
    session = db or SessionLocal()
    try:
        archived_count = (
            session.scalar(
                select(func.count(Route.id)).where(Route.status == RouteStatus.ARCHIVED)
            )
            or 0
        )
        if archived_count >= 15:
            print(f"Archive already populated ({archived_count} routes), skipping.")
            return 0

        settings = session.scalar(select(SystemSettings).order_by(SystemSettings.id.asc()).limit(1))
        vehicles = list(session.scalars(select(Vehicle).order_by(Vehicle.id.asc())).all())
        drivers = list(
            session.scalars(
                select(User).where(User.role == UserRole.DRIVER).order_by(User.id.asc())
            ).all()
        )
        if settings is None or not vehicles:
            print("Missing system settings or vehicles, skipping archive seed.")
            return 0

        created_routes = 0
        route_index = 0

        for year, month, days, revenues in ARCHIVE_SCHEDULE:
            for slot_idx, (day_num, target_rev) in enumerate(zip(days, revenues)):
                planned = date(year, month, day_num)
                vehicle = vehicles[route_index % len(vehicles)]
                driver_id = vehicle.driver_id or (
                    drivers[route_index % len(drivers)].id if drivers else None
                )
                stops_tpl = ROUTE_STOPS_TEMPLATES[route_index % len(ROUTE_STOPS_TEMPLATES)]

                distance_km = round(42.0 + (route_index % 5) * 11.5 + slot_idx * 4.5, 1)
                duration_min = int(95 + (route_index % 4) * 20 + len(stops_tpl) * 18)

                share_base = round(target_rev / len(stops_tpl), 2)
                orders: list[Order] = []
                for stop_idx, (customer, addr, lat, lon, cat, wt, vol) in enumerate(stops_tpl):
                    rev = (
                        round(target_rev - share_base * (len(stops_tpl) - 1), 2)
                        if stop_idx == len(stops_tpl) - 1
                        else share_base
                    )
                    ext_id = f"ARC-{year}{month:02d}-{slot_idx + 1:02d}-{stop_idx + 1}"
                    start_hour = 8 + stop_idx
                    order = Order(
                        external_id=ext_id,
                        customer_name=customer,
                        address=addr,
                        latitude=lat,
                        longitude=lon,
                        weight_kg=wt,
                        volume_m3=vol,
                        cargo_category=cat,
                        time_window_start=time(start_hour, 0),
                        time_window_end=time(start_hour + 4, 0),
                        revenue=rev,
                        status=OrderStatus.ARCHIVED,
                        priority=(stop_idx % 3) + 1,
                        created_at=datetime(year, month, day_num, 7, 30, tzinfo=timezone.utc),
                    )
                    session.add(order)
                    orders.append(order)

                session.flush()

                total_rev = round(sum(o.revenue for o in orders), 2)
                financials = calc_route_financials(
                    distance_km,
                    duration_min,
                    vehicle,
                    total_rev,
                    settings,
                )

                route = Route(
                    vehicle_id=vehicle.id,
                    driver_id=driver_id,
                    status=RouteStatus.ARCHIVED,
                    total_distance_km=distance_km,
                    estimated_duration_min=duration_min,
                    estimated_cost=financials.estimated_cost,
                    estimated_revenue=financials.estimated_revenue,
                    profit_margin_pct=financials.profit_margin_pct,
                    planned_date=planned,
                    created_at=datetime(year, month, day_num, 8, 0, tzinfo=timezone.utc),
                )
                session.add(route)
                session.flush()

                for seq, order in enumerate(orders, start=1):
                    arr_hour = 9 + seq
                    stop = RouteStop(
                        route_id=route.id,
                        order_id=order.id,
                        sequence_number=seq,
                        estimated_arrival=time(arr_hour, 15),
                        status=StopStatus.DELIVERED,
                        confirmed_at=datetime(year, month, day_num, arr_hour, 25, tzinfo=timezone.utc),
                    )
                    session.add(stop)

                created_routes += 1
                route_index += 1

        session.commit()
        print(f"Archive seed completed: {created_routes} archived routes created.")
        return created_routes
    finally:
        if owns_session:
            session.close()


if __name__ == "__main__":
    seed_archive()
