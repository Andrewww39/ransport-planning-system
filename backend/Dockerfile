FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

RUN groupadd --system appuser && useradd --system --gid appuser --create-home appuser

COPY requirements.lock .
RUN pip install --no-cache-dir --only-binary :all: --require-hashes -r requirements.lock

COPY --chown=appuser:appuser alembic.ini .
COPY --chown=appuser:appuser pytest.ini .
COPY --chown=appuser:appuser alembic ./alembic
COPY --chown=appuser:appuser app ./app
COPY --chown=appuser:appuser tests ./tests
COPY --chown=appuser:appuser start.sh ./start.sh

RUN sed -i 's/\r$//' /app/start.sh && chmod +x /app/start.sh && chown appuser:appuser /app

USER appuser

EXPOSE 8000

CMD ["/app/start.sh"]
