# L’Atelier Kor

Вебплатформа для моніторингу б’юті-рутини та прогнозування динаміки відрощування волосся.

Програмна реалізація курсової роботи «Проєктування та розробка програмного продукту для моніторингу б’юті-рутини та прогнозування динаміки відрощування волосся L’Atelier Kor» (НТУ «ХПІ», каф. УПІТ, КН-1223а, Корнет А. В.).

## Стек

| Рівень | Технології |
|---|---|
| Клієнт | React 18, TypeScript, Vite |
| Сервер | Python 3.12, FastAPI, SQLAlchemy 2, Alembic |
| Дані | PostgreSQL 16, MinIO (S3) для фото |
| Обчислення | NumPy (модель прогнозу), OpenCV (якість фото) |
| Розгортання | Docker Compose, Nginx |

## Структура

```
backend/            FastAPI (модульний моноліт)
  app/modules/      accounts, catalog, care, monitoring, analytics, notifications
  app/core/         налаштування
  app/db/           підключення до БД
  tests/
frontend/           React + Vite, дизайн-система в src/styles/tokens.css
docker-compose.yml  db, minio, api, web
```

## Запуск

Потрібен Docker Desktop.

```bash
cp .env.example .env
docker compose up --build
```

- вебклієнт: http://localhost:8080
- API та Swagger: http://localhost:8000/docs
- консоль MinIO: http://localhost:9001 (minioadmin / minioadmin)

### Розробка без Docker

```bash
# бекенд
cd backend
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload

# фронтенд (в іншому терміналі)
cd frontend
npm install
npm run dev        # http://localhost:5173, запити /api проксіюються на :8000
```

Тести: `cd backend && pytest`.

## Етапи реалізації

- [x] 1. Каркас монорепозиторію
- [ ] 2. Модель даних і міграції
- [ ] 3. Автентифікація
- [ ] 4. Профіль, ціль, план, щоденник
- [ ] 5. Чекін із фото
- [ ] 6. Модуль прогнозу та рекомендацій
- [ ] 7. Сповіщення й планувальник
- [ ] 8. Інтерфейс за макетами
- [ ] 9. Друковані форми й адмін-панель
- [ ] 10. Документація й тести
