from fastapi import APIRouter

router = APIRouter(tags=["service"])


@router.get("/health")
def health() -> dict[str, str]:
    """Перевірка доступності API (використовується Docker healthcheck)."""
    return {"status": "ok"}
