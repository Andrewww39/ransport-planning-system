# Система планування перевезень

Базовий каркас вебзастосунку за архітектурою модульного моноліту.

## Структура проєкту

- `backend/` - серверна частина на FastAPI (SQLAlchemy 2.0, Alembic, Pydantic v2) та підпакети модулів:
  - `app/core/` - конфігурація та підключення до PostgreSQL / PostGIS
  - `app/modules/auth/` - автентифікація
  - `app/modules/orders/` - замовлення
  - `app/modules/routing/` - маршрутизація
  - `app/modules/analytics/` - аналітика
  - `app/modules/communications/` - комунікації
- `frontend/` - клієнтська частина на React 18 (Vite, Tailwind CSS, i18next)
- `nginx/` - конфігурація зворотного проксі Nginx 1.24 (`/api/`, `/ws/`, `/`)
- `docker-compose.yml` - оркестрація сервісів `db`, `backend`, `frontend`, `nginx`

## Запуск через Docker

1. Скопіюйте файл змінних середовища (за потреби відкоригуйте значення):

   ```bash
   cp .env.example .env
   ```

2. Зберіть та запустіть контейнери:

   ```bash
   docker compose up --build -d
   ```

3. Перевірте роботу застосунку:
   - Вебінтерфейс: `http://localhost`
   - Перевірка стану API та БД: `http://localhost/api/health`
