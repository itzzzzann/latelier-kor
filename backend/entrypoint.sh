#!/bin/sh
set -e
alembic upgrade head
python -m app.cli seed
if [ -n "$ADMIN_EMAIL" ] && [ -n "$ADMIN_PASSWORD" ]; then
  python -m app.cli create-admin "$ADMIN_EMAIL" "$ADMIN_PASSWORD"
fi
if [ "$SEED_DEMO" = "1" ]; then
  python -m app.cli demo
fi
exec uvicorn app.main:app --host 0.0.0.0 --port 8000
