"""HTTP endpoints of the AI service (notes/architecture.md, section 10).

Run locally with:  uvicorn kontix_ai.app:app --port 8000
"""

from __future__ import annotations

import hmac
from contextlib import asynccontextmanager

from fastapi import FastAPI, Header, HTTPException, status

from . import __version__
from .config import Settings


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Read the settings once at start: a bad AI_EFFORT or AI_VAT_RATES stops the service,
    # so Render never marks it live with a /wake that answers 500.
    Settings.from_env()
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
def wake(authorization: str | None = Header(default=None)) -> dict[str, str]:
    settings = Settings.from_env()
    if not _token_ok(authorization, settings.service_token):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="invalid token",
            headers={"WWW-Authenticate": "Bearer"},
        )
    # TODO(#76 follow-up): there is no `jobs` table yet. Once its migration lands,
    # take the next `read_document` job with FOR UPDATE SKIP LOCKED, download the
    # file, call `extract_document`, and write a draft and the job result as the
    # `kontix_worker` role. See notes/architecture.md, section 10 ("The contract
    # with the Python service"). The worker never writes journal entries.
    return {"status": "accepted"}
