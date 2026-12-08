FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

RUN groupadd --system appuser && useradd --system --gid appuser --create-home appuser

COPY requirements.lock .
RUN pip install --no-cache-dir --only-binary :all: --require-hashes -r requirements.lock

COPY alembic.ini .
COPY pytest.ini .
COPY alembic ./alembic
COPY app ./app
COPY tests ./tests
COPY start.sh ./start.sh

RUN sed -i 's/\r$//' /app/start.sh && chmod 755 /app/start.sh

USER appuser

EXPOSE 8000

CMD ["/app/start.sh"]
