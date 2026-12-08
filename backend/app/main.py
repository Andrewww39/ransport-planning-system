import asyncio
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import Base, engine, get_db
from app.modules.analytics.router import router as analytics_router
from app.modules.auth.admin_router import router as admin_router
from app.modules.auth.router import router as auth_router
from app.modules.communications.driver_router import router as driver_router
from app.modules.communications.router import router as notifications_router
from app.modules.communications.router import ws_router
from app.modules.orders.router import router as orders_router
from app.modules.orders.vehicles_router import router as vehicles_router
from app.modules.routing.router import router as routing_router


async def check_db(attempts: int = 5, delay: float = 1.0) -> None:
    for attempt in range(attempts):
        try:
            with engine.connect() as conn:
                conn.execute(text("SELECT 1"))
            return
        except SQLAlchemyError:
            if attempt == attempts - 1:
                raise
            await asyncio.sleep(delay)


@asynccontextmanager
async def lifespan(_: FastAPI):
    await check_db()
    import app.modules.analytics.models  # noqa: F401
    import app.modules.auth.models  # noqa: F401
    import app.modules.communications.models  # noqa: F401
    import app.modules.orders.models  # noqa: F401
    import app.modules.routing.models  # noqa: F401
    from app.seed import seed

    Base.metadata.create_all(bind=engine)
    seed()
    yield


app = FastAPI(
    title="Система планування перевезень",
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(admin_router)
app.include_router(orders_router)
app.include_router(vehicles_router)
app.include_router(analytics_router)
app.include_router(routing_router)
app.include_router(notifications_router)
app.include_router(ws_router)
app.include_router(driver_router)


@app.get("/api/health")
def health(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
    except SQLAlchemyError:
        raise HTTPException(
            status_code=503,
            detail={"status": "error", "database": "disconnected"},
        )
    return {"status": "ok", "database": "connected"}
