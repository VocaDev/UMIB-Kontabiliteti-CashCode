"""The SQL module against a recording fake connection: it checks the shape of what is sent,
not the database. The real run happens when #108's tables exist (pgTAP covers the rights)."""

from __future__ import annotations

import urllib.request
from datetime import date
from decimal import Decimal
from typing import Any

import pytest

from kontix_ai.config import Settings
from kontix_ai.pg_repository import PgRepository
from kontix_ai.repository import DraftLine, Job, NewDraft
from kontix_ai.storage import SupabaseFiles
from kontix_ai.worker import make_runner


class Cursor:
    def __init__(self, conn: "Conn") -> None:
        self.conn, self.description, self._rows = conn, None, []

    def __enter__(self) -> "Cursor":
        return self

    def __exit__(self, *exc: Any) -> None:
        return None

    def execute(self, sql: str, params: Any = None) -> None:
        self.conn.statements.append((" ".join(sql.split()), params))
        if self.conn.fail_on and self.conn.fail_on in sql:
            raise RuntimeError("boom")
        self._rows = self.conn.answer(sql)
        self.description = [("c",)] if self._rows is not None else None
        self._rows = self._rows or []

    def fetchall(self) -> list[Any]:
        return self._rows


class Conn:
    def __init__(self, answers: dict[str, list[Any]] | None = None, fail_on: str | None = None) -> None:
        self.statements: list[tuple[str, Any]] = []
        self.answers, self.fail_on = answers or {}, fail_on
        self.commits = self.rollbacks = 0

    def answer(self, sql: str) -> list[Any] | None:
        for key, rows in self.answers.items():
            if key in sql:
                return rows
        return None

    def cursor(self) -> Cursor:
        return Cursor(self)

    def commit(self) -> None:
        self.commits += 1

    def rollback(self) -> None:
        self.rollbacks += 1


JOB = Job("j1", "c1", "d1", 1)
DRAFT = NewDraft(
    "c1", "d1", date(2026, 9, 3), "Shitesi F1", "p1", "cat1", "safe", "arsye", None, None,
    {"fields": {"total_gross": "1.00"}, "confidence": {"date": 1.0}},
    [DraftLine("a1", Decimal("1.00"), Decimal(0), "x"), DraftLine("a2", Decimal(0), Decimal("1.00"), "x")],
    "model-x",
)


def test_claim_takes_one_queued_job_with_skip_locked_and_marks_it_running() -> None:
    conn = Conn({"for update skip locked": [("j1", "c1", "d1", 0)]})
    job = PgRepository(conn).claim_next_job()
    assert job == Job("j1", "c1", "d1", 1) and conn.commits == 1
    select, update = conn.statements
    assert "type = 'read_document'" in select[0] and "for update skip locked" in select[0] and "limit 1" in select[0]
    assert update[0].startswith("update public.jobs set status = 'running'")


def test_claim_on_an_empty_queue_returns_none() -> None:
    assert PgRepository(Conn({"for update skip locked": []})).claim_next_job() is None


def test_complete_job_is_one_transaction_and_logs_the_group_that_stands() -> None:
    conn = Conn({"insert into public.entry_drafts": [("draft-1", "decide")]})  # the trigger turned safe into decide
    PgRepository(conn).complete_job(JOB, DRAFT)
    assert conn.commits == 1 and conn.rollbacks == 0
    kinds = [sql.split("(")[0].strip() for sql, _ in conn.statements]
    assert kinds[0].startswith("insert into public.entry_drafts")
    assert sum(k.startswith("insert into public.entry_draft_lines") for k in kinds) == 2
    decision = next(p for sql, p in conn.statements if sql.startswith("insert into public.ai_decisions"))
    assert decision[1] == "draft-1" and decision[5] == "decide"
    assert any(sql.startswith("update public.jobs set status = 'done'") for sql, _ in conn.statements)
    assert any(sql.startswith("update public.documents set status = 'waiting'") for sql, _ in conn.statements)


def test_a_failed_write_rolls_everything_back() -> None:
    conn = Conn({"insert into public.entry_drafts": [("draft-1", "safe")]}, fail_on="insert into public.ai_decisions")
    with pytest.raises(RuntimeError):
        PgRepository(conn).complete_job(JOB, DRAFT)
    assert conn.commits == 0 and conn.rollbacks == 1


def test_fail_job_requeues_or_fails_and_rejects_the_document() -> None:
    conn = Conn()
    PgRepository(conn).fail_job(JOB, "api_error", retry=True)
    assert conn.statements[0][1] == ("queued", "api_error", "j1") and len(conn.statements) == 1
    conn = Conn()
    PgRepository(conn).fail_job(JOB, "refused", retry=False)
    assert conn.statements[0][1][0] == "failed" and "documents set status = 'rejected'" in conn.statements[1][0]


def test_no_statement_touches_the_journal() -> None:
    conn = Conn({"insert into public.entry_drafts": [("d", "safe")], "for update skip locked": [("j1", "c1", "d1", 0)]})
    repo = PgRepository(conn)
    repo.claim_next_job()
    repo.complete_job(JOB, DRAFT)
    repo.fail_job(JOB, "x", retry=False)
    repo.reserve_usage("c1", 50)
    sql = " ".join(s for s, _ in conn.statements)
    for forbidden in ("journal_", "account_balances", "periods", "chain_heads", "post_entry", "post_draft", "invoices"):
        assert forbidden not in sql


def test_the_worker_is_off_without_its_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    assert make_runner(Settings()) is None
    monkeypatch.setenv("DATABASE_URL", "postgresql://x")
    assert make_runner(Settings()) is None  # still no Storage settings
    monkeypatch.setenv("SUPABASE_URL", "https://x.supabase.co")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "k")
    assert make_runner(Settings()) is not None


def test_storage_download_builds_a_safe_url_and_limits_the_size(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: dict[str, Any] = {}

    class Response:
        def __enter__(self) -> "Response":
            return self

        def __exit__(self, *exc: Any) -> None:
            return None

        def read(self, n: int) -> bytes:
            seen["n"] = n
            return b"data"

    def fake_open(request: urllib.request.Request, timeout: float) -> Response:
        seen["url"], seen["auth"] = request.full_url, request.get_header("Authorization")
        return Response()

    monkeypatch.setattr(urllib.request, "urlopen", fake_open)
    files = SupabaseFiles("https://x.supabase.co/", "secret", max_bytes=100)
    assert files.download("documents/c1/d 1") == b"data"
    assert seen == {"url": "https://x.supabase.co/storage/v1/object/documents/c1/d%201", "auth": "Bearer secret", "n": 101}
    for bad in ("documents", "/x", "documents/../other/x"):
        with pytest.raises(ValueError):
            files.download(bad)
