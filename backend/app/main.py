"""Точка входу процесу latelier-api (модульний моноліт, розд. 4.1 курсової)."""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import health
from app.core.config import get_settings
from app.modules.accounts.router import router as accounts
from app.modules.admin.router import router as admin
from app.modules.analytics.router import router as analytics
from app.modules.care.router import router as care
from app.modules.catalog.router import router as catalog
from app.modules.engagement.router import router as engagement
from app.modules.monitoring.router import router as monitoring
from app.modules.notifications.router import router as notifications
from app.modules.reports.router import router as reports


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title=settings.app_name, version="1.0.0",
                  description="API платформи моніторингу б’юті-рутини та прогнозу відрощування волосся")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    for r in (health.router, accounts, catalog, care, monitoring, analytics, notifications, reports, admin, engagement):
        app.include_router(r, prefix=settings.api_prefix)
    return app


app = create_app()
