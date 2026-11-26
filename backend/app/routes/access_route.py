from fastapi import APIRouter

from app.core.access import access_status

router = APIRouter(prefix="/api/v1/access", tags=["Access"])


@router.get("/status")
def status() -> dict[str, bool]:
    """Open to everyone: does this server want an access code, and does it keep each browser's datasets separate?"""
    return access_status()


@router.post("/check")
def check() -> dict[str, bool]:
    """Reaches here only when the access code (if one is set) was right: the middleware answers 401 otherwise."""
    return {"ok": True}
