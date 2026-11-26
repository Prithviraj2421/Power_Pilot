"""Who may call the API, and whose datasets a caller may see.

Two independent, optional layers for a deployment other people can reach (both off on a person's own machine):

* an **access code**: a shared secret every ``/api`` request sends in ``X-PowerPilot-Access``;
* an **owner id**: a random id each browser makes once and sends in ``X-PowerPilot-Owner``, so one tester cannot see or delete another's datasets.

This is separation for a small trusted group, not accounts: the owner id lives in the browser, and the code is one secret for everybody.
"""
from __future__ import annotations

import hmac
import re
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request, status
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from app.core.config import get_settings

ACCESS_HEADER = "X-PowerPilot-Access"
OWNER_HEADER = "X-PowerPilot-Owner"
_OWNER_PATTERN = re.compile(r"^[A-Za-z0-9-]{16,64}$")
_WINDOW_SECONDS = 60.0

# Paths that never need the code: the liveness probe and the page that tells the app whether a code is needed.
_OPEN_PATHS = {"/health", "/api/v1/access/status"}

_failures: dict[str, deque[float]] = defaultdict(deque)


def reset_failures() -> None:
    _failures.clear()


def _recent_failures(client: str, now: float) -> deque[float]:
    window = _failures[client]
    while window and now - window[0] > _WINDOW_SECONDS:
        window.popleft()
    return window


class AccessCodeMiddleware:
    """Pure ASGI (not ``BaseHTTPMiddleware``) so streamed responses, like the live progress of an analysis, are not buffered."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        settings = get_settings()
        path = scope.get("path", "")
        if not settings.access_code or scope.get("method") == "OPTIONS" or not path.startswith("/api/") or path in _OPEN_PATHS:
            await self.app(scope, receive, send)
            return

        client = (scope.get("client") or ("unknown", 0))[0]
        now = time.monotonic()
        window = _recent_failures(client, now)
        if settings.access_failures_per_minute > 0 and len(window) >= settings.access_failures_per_minute:
            await self._refuse(scope, receive, send, 429, "Too many wrong access codes. Wait a minute and try again.")
            return

        sent = dict(scope.get("headers") or []).get(ACCESS_HEADER.lower().encode(), b"").decode("latin-1")
        if not hmac.compare_digest(sent.encode(), settings.access_code.encode()):
            window.append(now)
            await self._refuse(scope, receive, send, 401, "An access code is required." if not sent else "That access code is not right.")
            return
        await self.app(scope, receive, send)

    @staticmethod
    async def _refuse(scope: Scope, receive: Receive, send: Send, code: int, detail: str) -> None:
        await JSONResponse({"detail": detail}, status_code=code)(scope, receive, send)


def current_owner(request: Request) -> str:
    """The caller's owner id. Empty when owners are not required and none was sent (a person's own machine)."""
    settings = get_settings()
    owner = request.headers.get(OWNER_HEADER, "").strip()
    if owner and not _OWNER_PATTERN.match(owner):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "The owner id is not valid.")
    if settings.require_owner and not owner:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"This server keeps each person's data separate: send an owner id in the {OWNER_HEADER} header.")
    return owner


def access_status() -> dict[str, bool]:
    settings = get_settings()
    return {"access_required": bool(settings.access_code), "owner_required": settings.require_owner}

