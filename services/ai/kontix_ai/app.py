"""HTTP endpoints of the AI service (notes/architecture.md, section 10).

Run locally with:  uvicorn kontix_ai.app:app --port 8000
"""

from __future__ import annotations

import hmac
import threading
from contextlib import asynccontextmanager

from fastapi import BackgroundTasks, FastAPI, Header, HTTPException, status

from . import __version__
from .config import Settings
from .jobs import Runner
from .worker import make_runner

_runner: Runner | None = None


def get_runner() -> Runner | None:
    """The job runner, built once. None when the database settings are missing."""
    global _runner
    if _runner is None:
        _runner = make_runner(Settings.from_env())
    return _runner


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Read the settings once at start: a bad AI_EFFORT or AI_VAT_RATES stops the service,
    # so Render never marks it live with a /wake that answers 500.
    Settings.from_env()
    # A job may be waiting from before the service slept or restarted: look once at start.
    runner = get_runner()
    if runner is not None:
        threading.Thread(target=runner.wake, daemon=True).start()
    yield


# No /docs, /redoc or /openapi.json: nothing about the service is published.
app = FastAPI(
    title="Kontix AI worker",
    version=__version__,
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
    lifespan=lifespan,
)


def _token_ok(authorization: str | None, expected: str) -> bool:
    """Constant-time check of an `Authorization: Bearer <token>` header."""
    if not expected:
        # No token configured: refuse everything rather than run open.
        return False
    if not authorization or not authorization.startswith("Bearer "):
        return False
    given = authorization[len("Bearer ") :]
    return hmac.compare_digest(given.encode("utf-8"), expected.encode("utf-8"))


@app.get("/health")
def health() -> dict[str, str]:
    # Public, for Render's health check: no config, no secrets, nothing from the environment.
    return {"status": "ok", "version": __version__}


@app.post("/wake", status_code=status.HTTP_202_ACCEPTED)
def wake(background: BackgroundTasks, authorization: str | None = Header(default=None)) -> dict[str, str]:
    settings = Settings.from_env()
    if not _token_ok(authorization, settings.service_token):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="invalid token",
            headers={"WWW-Authenticate": "Bearer"},
        )
    # Answer at once; the pass runs after the response. If one is already running, it just
    # looks again when it finishes, so a job added during a pass is not missed.
    runner = get_runner()
    if runner is not None:
        background.add_task(runner.wake)
    return {"status": "accepted"}
