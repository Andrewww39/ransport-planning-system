from logging.config import fileConfig

from alembic import context
from sqlalchemy import engine_from_config, pool, text

from app.core.config import settings
from app.core.database import Base
from app.modules.analytics import models as analytics_models  # noqa: F401
from app.modules.auth import models as auth_models  # noqa: F401
from app.modules.communications import models as communications_models  # noqa: F401
from app.modules.orders import models as orders_models  # noqa: F401
from app.modules.routing import models as routing_models  # noqa: F401

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

config.set_main_option("sqlalchemy.url", settings.db_url.replace("%", "%%"))

target_metadata = Base.metadata

POSTGIS_TABLES = {"spatial_ref_sys", "topology", "layer"}
ignored_tables = set(POSTGIS_TABLES)


def include_object(obj, name, type_, reflected, compare_to):
    if type_ == "table" and name in ignored_tables:
        return False
    return True


def run_migrations_offline() -> None:
    url = config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        include_object=include_object,
    )

    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    connectable = engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    with connectable.connect() as connection:
        rows = connection.execute(
            text("SELECT tablename FROM pg_tables WHERE schemaname IN ('tiger', 'topology')")
        )
        ignored_tables.update(row[0] for row in rows)
        connection.commit()

        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            include_object=include_object,
        )

        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
