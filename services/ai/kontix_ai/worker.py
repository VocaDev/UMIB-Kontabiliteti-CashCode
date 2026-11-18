"""Builds the runner from the environment. No DATABASE_URL (or no Storage key) means no worker:
the service still answers /health and /wake, and says in the log why nothing runs.
"""

from __future__ import annotations

import logging
import os

from .config import Settings
from .jobs import Runner, run_pass
from .pg_repository import PgRepository
from .storage import SupabaseFiles

log = logging.getLogger("kontix_ai.worker")


def connect(dsn: str):  # noqa: ANN201
    """Open a connection as kontix_worker. The driver is imported here, so the rest of the
    service (and every test) runs without one installed."""
    import psycopg  # type: ignore[import-not-found]

    # prepare_threshold=None: Supabase's pooler in transaction mode can't keep prepared statements.
    return psycopg.connect(dsn, prepare_threshold=None)


def make_runner(settings: Settings) -> Runner | None:
    dsn = os.environ.get("DATABASE_URL", "").strip()
    url = os.environ.get("SUPABASE_URL", "").strip()
    key = os.environ.get("SUPABASE_SECRET_KEY", "").strip()
    missing = [name for name, value in (("DATABASE_URL", dsn), ("SUPABASE_URL", url), ("SUPABASE_SECRET_KEY", key)) if not value]
    if missing:
        log.warning("job loop is off: %s not set", ", ".join(missing))
        return None
    files = SupabaseFiles(url, key, settings.max_file_bytes)

    def one_pass() -> int:
        conn = connect(dsn)
        try:
            return run_pass(PgRepository(conn), files, settings)
        finally:
            conn.close()

    return Runner(one_pass)
