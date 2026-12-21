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
from kontix_ai.repository import DraftLine, Job, NewDraft, SupplierInfo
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
EXPORT_JOB = Job("j2", "c1", "p1", 1, "export_pdf", "reports")
BACKUP_JOB = Job("j3", "c1", "c1", 1, "export_backup")
DRAFT = NewDraft(
    "c1", "d1", date(2026, 9, 3), "Shitesi F1", "p1", "cat1", "safe", "arsye", None, None,
    {"fields": {"total_gross": "1.00"}, "confidence": {"date": 1.0}},
    [DraftLine("a1", Decimal("1.00"), Decimal(0), "x"), DraftLine("a2", Decimal(0), Decimal("1.00"), "x")],
    "model-x",
)


def test_claim_takes_one_queued_job_with_skip_locked_and_marks_it_running() -> None:
    conn = Conn({"attempts < %s": [("j1", "c1", "d1", 0, "read_document", None)]})
    job = PgRepository(conn).claim_next_job()
    assert job == Job("j1", "c1", "d1", 1) and conn.commits == 1
    stale, select, update = conn.statements
    assert "status = 'running' and attempts >= %s" in stale[0] and stale[1] == (3,)
    assert "type in ('read_document', 'export_pdf', 'export_backup', 'import_bank', 'import_excel')" in stale[0]
    assert "type in ('read_document', 'export_pdf', 'export_backup', 'import_bank', 'import_excel')" in select[0] and "for update skip locked" in select[0] and "limit 1" in select[0]
    assert update[0].startswith("update public.jobs set status = 'running'")


def test_a_job_abandoned_on_its_last_attempt_is_failed_before_the_next_claim() -> None:
    # Its worker died while it ran the third time: the claim never takes it again, so it is failed here,
    # in the same transaction, with what fail_job does (a document job also rejects its document).
    conn = Conn({"attempts >= %s": [("j9", "c1", "d9", 3, "read_document", None), ("j8", "c1", "p8", 3, "export_pdf", "reports")],
                 "attempts < %s": []})
    assert PgRepository(conn).claim_next_job() is None
    assert conn.commits == 1 and conn.rollbacks == 0
    stale, fail9, reject9, fail8, claim = conn.statements
    assert "for update skip locked" in stale[0] and "updated_at < now() - interval '10 minutes'" in stale[0]
    assert fail9[1] == ("failed", "worker_lost", "j9") and fail8[1] == ("failed", "worker_lost", "j8")
    assert "documents set status = 'rejected'" in reject9[0] and reject9[1] == ("d9", "c1")
    assert "attempts < %s" in claim[0]


def test_claim_on_an_empty_queue_returns_none() -> None:
    assert PgRepository(Conn({"attempts < %s": []})).claim_next_job() is None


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


def test_find_supplier_brings_what_was_confirmed() -> None:
    partner = {"from public.partners": [("p1",)]}
    conn = Conn({**partner, "to_regclass": [(True,)], "from public.supplier_rules": [("a1", "Energjia", "cat1", "v1")]})
    assert PgRepository(conn).find_supplier("c1", "811000356") == SupplierInfo("p1", "a1", "Energjia", "cat1", "v1")
    assert conn.statements[-1][1] == ("c1", "p1") and all(sql.startswith("select") for sql, _ in conn.statements)
    # No rule yet, no table yet, no supplier
    assert PgRepository(Conn({**partner, "to_regclass": [(True,)], "from public.supplier_rules": []})).find_supplier("c1", "8") == SupplierInfo("p1")
    assert PgRepository(Conn({**partner, "to_regclass": [(False,)]}, fail_on="supplier_rules r")).find_supplier("c1", "8") == SupplierInfo("p1")
    assert PgRepository(Conn({"from public.partners": []})).find_supplier("c1", "8") is None


def test_load_context_reads_the_own_nui_once_the_worker_may() -> None:
    answers = {"c.vat_registered": [(True, None, False)], "has_column_privilege": [(True,)], "select nui": [("811299001",)]}
    conn = Conn(answers)
    assert PgRepository(conn).load_context(Job("j1", "c1", "doc-1", 1), date(2026, 9, 1)).nui == "811299001"

    # Before the migration the worker still reads documents, and never asks for the column it may not read.
    conn = Conn({**answers, "has_column_privilege": [(False,)]})
    assert PgRepository(conn).load_context(Job("j1", "c1", "doc-1", 1), date(2026, 9, 1)).nui is None
    assert not any("select nui" in sql for sql, _ in conn.statements)


def test_no_statement_touches_the_journal() -> None:
    conn = Conn({"insert into public.entry_drafts": [("d", "safe")], "attempts < %s": [("j1", "c1", "d1", 0, "read_document", None)],
                 "export_pdf_data": [({"kind": "reports"},)], "backup_data": [('{"tables": {}}',)]})
    repo = PgRepository(conn)
    repo.claim_next_job()
    repo.complete_job(JOB, DRAFT)
    repo.fail_job(JOB, "x", retry=False)
    repo.reserve_usage("c1", 50)
    repo.export_data(EXPORT_JOB)
    repo.backup_data(BACKUP_JOB)
    repo.complete_export(EXPORT_JOB)
    repo.fail_job(EXPORT_JOB, "x", retry=False)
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


def test_claim_takes_an_export_job_with_its_kind() -> None:
    conn = Conn({"attempts < %s": [("j2", "c1", "p1", 0, "export_pdf", "reports")]})
    assert PgRepository(conn).claim_next_job() == EXPORT_JOB


def test_an_export_job_reads_only_through_export_pdf_data_and_never_rejects_a_document() -> None:
    conn = Conn({"export_pdf_data": [('{"kind": "invoice"}',)]})
    invoice_job = Job("j5", "c1", "i1", 1, "export_pdf", "invoice")
    assert PgRepository(conn).export_data(invoice_job) == {"kind": "invoice"}  # a driver that returns jsonb as text
    assert conn.statements[0] == ("select public.export_pdf_data(%s)", ("j5",)) and conn.commits == 1
    conn = Conn({"export_pdf_data": [({"kind": "reports"},)]})
    assert PgRepository(conn).export_data(EXPORT_JOB) == {"kind": "reports"}
    # The reports carry the time of the read (#390), from the same statement as the figures.
    (sql, params), = conn.statements
    assert sql.startswith("select public.export_pdf_data(%s) || jsonb_build_object('read_at'") and params == ("j2",)
    conn = Conn()
    PgRepository(conn).fail_job(EXPORT_JOB, "render_failed", retry=False)
    assert len(conn.statements) == 1 and conn.statements[0][1] == ("failed", "render_failed", "j2")
    conn = Conn()
    PgRepository(conn).complete_export(EXPORT_JOB)
    assert conn.statements == [("update public.jobs set status = 'done', error_code = null, updated_at = now() where id = %s", ("j2",))]
    assert conn.commits == 1


@pytest.mark.parametrize("kind", ["vat_sales", "vat_purchases"])
def test_a_vat_book_job_reads_only_through_vat_book_pdf_data(kind: str) -> None:
    conn = Conn({"vat_book_pdf_data": [({"kind": kind, "rows": []},)]})
    job = Job("j4", "c1", "p1", 1, "export_pdf", kind)
    assert PgRepository(conn).export_data(job) == {"kind": kind, "rows": []}
    assert conn.statements == [("select public.vat_book_pdf_data(%s)", ("j4",))]


def test_an_annual_pack_job_reads_only_through_annual_pack_pdf_data() -> None:
    conn = Conn({"annual_pack_pdf_data": [({"kind": "annual_pack"},)]})
    assert PgRepository(conn).export_data(Job("j5", "c1", "p12", 1, "export_pdf", "annual_pack")) == {"kind": "annual_pack"}
    assert conn.statements == [("select public.annual_pack_pdf_data(%s)", ("j5",))]


def test_storage_upload_posts_the_pdf_with_upsert(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: dict[str, Any] = {}

    class Response:
        def __enter__(self) -> "Response":
            return self

        def __exit__(self, *exc: Any) -> None:
            return None

        def read(self) -> bytes:
            return b"{}"

    def fake_open(request: urllib.request.Request, timeout: float) -> Response:
        seen.update(url=request.full_url, method=request.get_method(), data=request.data,
                    type=request.get_header("Content-type"), upsert=request.get_header("X-upsert"),
                    auth=request.get_header("Authorization"))
        return Response()

    monkeypatch.setattr(urllib.request, "urlopen", fake_open)
    files = SupabaseFiles("https://x.supabase.co", "secret", max_bytes=100)
    files.upload("exports/c1/j2", b"%PDF-1.4", "application/pdf")
    assert seen == {"url": "https://x.supabase.co/storage/v1/object/exports/c1/j2", "method": "POST", "data": b"%PDF-1.4",
                    "type": "application/pdf", "upsert": "true", "auth": "Bearer secret"}
    with pytest.raises(ValueError):
        files.upload("exports/../documents/x", b"", "application/pdf")


def test_a_backup_job_reads_only_through_backup_data() -> None:
    conn = Conn({"backup_data": [('{"tables": {}}',)]})
    assert PgRepository(conn).backup_data(BACKUP_JOB) == {"tables": {}}
    assert conn.statements == [("select public.backup_data(%s)::text", ("j3",))] and conn.commits == 1
