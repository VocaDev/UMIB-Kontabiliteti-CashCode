"""The import jobs (#155): import_bank and import_excel, with a fake repository and store, and the SQL
of PgRepository against the recording connection. No database and no Storage (pgTAP covers the rights)."""

from __future__ import annotations

import json
from dataclasses import replace
from pathlib import Path
from typing import Any

import pytest

from kontix_ai import import_job
from kontix_ai.config import Settings
from kontix_ai.import_job import ImportBatch, process_import
from kontix_ai.imports import ParsedRow, ParseResult
from kontix_ai.jobs import run_pass
from kontix_ai.pg_repository import PgRepository
from kontix_ai.repository import MAX_ATTEMPTS, Job
from test_pg_repository import Conn

FIXTURES = Path(__file__).parent / "fixtures" / "imports"
BANK_JOB = Job("job-1", "c1", "b1", 1, "import_bank")
CHART_JOB = Job("job-2", "c1", "b2", 1, "import_excel")


class Repo:
    """Records what the job does. It has no way to confirm an import or post."""

    def __init__(self, kind: str = "bank_statement", *, started: bool = True, completed: bool = True) -> None:
        self.batch: ImportBatch | None = ImportBatch("b1", "c1", kind)
        self.started, self.complete_ok = started, completed
        self.queue: list[Job] = []
        self.starts: list[str] = []
        self.done: list[tuple[str, ParseResult]] = []
        self.failed: list[tuple[str, str, bool]] = []

    def claim_next_job(self) -> Job | None:
        return self.queue.pop(0) if self.queue else None

    def import_batch(self, job: Job) -> ImportBatch | None:
        return self.batch

    def start_import(self, job: Job) -> bool:
        self.starts.append(job.id)
        return self.started

    def complete_import(self, job: Job, result: ParseResult) -> bool:
        if self.complete_ok:
            self.done.append((job.id, result))
        return self.complete_ok

    def fail_job(self, job: Job, error_code: str, *, retry: bool) -> None:
        self.failed.append((job.id, error_code, retry))


class Store:
    def __init__(self, data: bytes = b"", error: Exception | None = None) -> None:
        self.data, self.error = data, error
        self.downloaded: list[str] = []

    def download(self, storage_path: str) -> bytes:
        self.downloaded.append(storage_path)
        if self.error:
            raise self.error
        return self.data

    def upload(self, storage_path: str, data: bytes, content_type: str) -> None:
        raise AssertionError("an import never writes to Storage")


def fixture(name: str) -> bytes:
    return (FIXTURES / name).read_bytes()


# ---- process_import ------------------------------------------------------------------
def test_a_bank_statement_is_read_into_rows_and_a_summary() -> None:
    repo, store = Repo(), Store(fixture("bank_sq_semicolon.csv"))
    process_import(BANK_JOB, repo, store)
    assert store.downloaded == ["imports/c1/b1"] and repo.starts == ["job-1"] and repo.failed == []
    (job_id, result), = repo.done
    assert job_id == "job-1" and result.kind == "bank_statement" and len(result.file_sha256) == 64
    assert [r.row_no for r in result.rows] == [3, 4, 6, 7] and result.errors == []
    assert result.summary["line_count"] == 4
    assert (result.summary["opening_balance"], result.summary["closing_balance"]) == ("1000.00", "1676.00")
    # The two equal coffees stay two lines.
    assert len({r.fields["line_hash"] for r in result.rows}) == 4


def test_a_chart_of_accounts_goes_to_the_chart_parser() -> None:
    repo, store = Repo("chart_of_accounts"), Store(fixture("chart_of_accounts.csv"))
    process_import(CHART_JOB, repo, store)
    (_, result), = repo.done
    assert result.kind == "chart_of_accounts" and result.rows[0].fields["code"] == "1000"


def test_opening_balances_go_to_the_opening_parser() -> None:
    repo, store = Repo("opening_balances"), Store(fixture("opening_balances.csv"))
    process_import(CHART_JOB, repo, store)
    (_, result), = repo.done
    assert result.kind == "opening_balances" and result.summary["balanced"] is True
    assert [r.fields["code"] for r in result.rows] == ["2610", "2410", "4010", "3100"]
    assert store.downloaded == ["imports/c1/b1"] and repo.failed == []


def test_an_opening_batch_is_not_read_by_a_bank_job() -> None:
    repo, store = Repo("opening_balances"), Store(fixture("opening_balances.csv"))
    process_import(BANK_JOB, repo, store)
    assert repo.failed == [("job-1", "batch_missing", False)] and repo.done == [] and store.downloaded == []


@pytest.mark.parametrize("data, code", [
    (b"", "empty_file"),
    (b"code,name_sq,name_en,type\n=1+1,a,b,asset\n", "formula_refused"),
    (b"nothing,we,know\n1,2,3\n", "bad_header"),
])
def test_a_refused_file_fails_at_once_with_the_parsers_code(data: bytes, code: str) -> None:
    repo = Repo()
    process_import(BANK_JOB, repo, Store(data))
    assert repo.failed == [("job-1", code, False)] and repo.done == []


def test_a_download_problem_is_retried_until_the_last_attempt() -> None:
    repo = Repo()
    process_import(BANK_JOB, repo, Store(error=OSError("secret path")))
    assert repo.failed == [("job-1", "download_failed", True)]
    repo = Repo()
    process_import(replace(BANK_JOB, attempts=MAX_ATTEMPTS), repo, Store(error=OSError("x")))
    assert repo.failed == [("job-1", "download_failed", False)] and repo.done == []


def test_a_missing_or_wrong_batch_is_not_read() -> None:
    repo = Repo()
    repo.batch = None
    store = Store(fixture("bank_sq_semicolon.csv"))
    process_import(BANK_JOB, repo, store)
    assert repo.failed == [("job-1", "batch_missing", False)] and repo.starts == [] and store.downloaded == []
    repo = Repo("chart_of_accounts")  # an import_bank job for a chart batch
    process_import(BANK_JOB, repo, store)
    assert repo.failed == [("job-1", "batch_missing", False)] and store.downloaded == []


def test_a_batch_cancelled_before_or_during_the_read_gets_no_rows() -> None:
    repo, store = Repo(started=False), Store(fixture("bank_sq_semicolon.csv"))
    process_import(BANK_JOB, repo, store)
    assert repo.failed == [("job-1", "batch_closed", False)] and store.downloaded == []
    repo = Repo(completed=False)
    process_import(BANK_JOB, repo, store)
    assert repo.failed == [("job-1", "batch_closed", False)] and repo.done == []


def test_a_parser_crash_is_a_code_and_not_retried(monkeypatch: pytest.MonkeyPatch) -> None:
    def boom(data: bytes) -> ParseResult:
        raise ValueError("cell text from the file")

    monkeypatch.setitem(import_job.PARSERS, "bank_statement", boom)
    repo = Repo()
    process_import(BANK_JOB, repo, Store(b"x"))
    assert repo.failed == [("job-1", "parse_failed", False)]


def test_the_loop_sends_both_import_jobs_to_the_import_and_never_calls_the_model() -> None:
    repo, store = Repo(), Store(fixture("bank_sq_semicolon.csv"))
    repo.queue = [BANK_JOB, replace(CHART_JOB, target_id="b1")]

    def extractor(data: bytes) -> Any:
        raise AssertionError("an import never calls the model")

    # The second job is an import_excel job for a bank batch: it reaches process_import and fails there.
    assert run_pass(repo, store, Settings(), extractor=extractor) == 2  # type: ignore[arg-type]
    assert [job_id for job_id, _ in repo.done] == ["job-1"] and repo.failed == [("job-2", "batch_missing", False)]


# ---- PgRepository --------------------------------------------------------------------
def test_claim_takes_import_jobs_too_and_still_the_others() -> None:
    conn = Conn({"attempts < %s": [("job-1", "c1", "b1", 0, "import_bank", None)]})
    assert PgRepository(conn).claim_next_job() == BANK_JOB
    assert "type in ('read_document', 'export_pdf', 'export_backup', 'import_bank', 'import_excel')" in conn.statements[1][0]


def test_import_batch_and_start_import_are_scoped_to_the_jobs_company() -> None:
    conn = Conn({"from public.import_batches where id": [("b1", "c1", "bank_statement")]})
    assert PgRepository(conn).import_batch(BANK_JOB) == ImportBatch("b1", "c1", "bank_statement")
    assert conn.statements[0][1] == ("b1", "c1")
    assert PgRepository(Conn()).import_batch(BANK_JOB) is None
    conn = Conn({"set status = 'reading'": [("b1",)]})
    assert PgRepository(conn).start_import(BANK_JOB) is True and conn.commits == 1
    sql, params = conn.statements[0]
    assert "status in ('uploading', 'reading')" in sql and params == ("b1", "c1")
    assert PgRepository(Conn()).start_import(BANK_JOB) is False


def test_complete_import_writes_rows_batch_and_job_in_one_transaction() -> None:
    result = ParseResult("bank_statement", "a" * 64, summary={"line_count": 1, "opening_balance": "0.00"})
    result.rows.append(ParsedRow(3, {"amount": "118.00"}))
    conn = Conn({"for update": [("b1",)]})
    assert PgRepository(conn).complete_import(BANK_JOB, result) is True
    assert conn.commits == 1 and conn.rollbacks == 0 and len(conn.statements) == 4
    lock, rows, batch, job = conn.statements
    assert "status = 'reading' for update" in lock[0]
    assert "jsonb_to_recordset" in rows[0] and rows[1][:2] == ("b1", "c1")
    assert json.loads(rows[1][2]) == [{"row_no": 3, "fields": {"amount": "118.00"}, "error_code": None}]
    assert "status = 'ready'" in batch[0] and json.loads(batch[1][0]) == result.summary and batch[1][1:] == ("a" * 64, "b1", "c1")
    assert job[1] == ("job-1",) and "status = 'done'" in job[0]


def test_complete_import_writes_nothing_when_the_batch_is_no_longer_reading() -> None:
    conn = Conn()
    assert PgRepository(conn).complete_import(BANK_JOB, ParseResult("bank_statement", "a" * 64)) is False
    assert len(conn.statements) == 1 and conn.commits == 1


def test_complete_import_rolls_back_everything_if_a_write_fails() -> None:
    conn = Conn({"for update": [("b1",)]}, fail_on="set status = 'ready'")
    with pytest.raises(RuntimeError):
        PgRepository(conn).complete_import(BANK_JOB, ParseResult("bank_statement", "a" * 64))
    assert conn.rollbacks == 1 and conn.commits == 0


def test_a_failed_import_job_marks_its_batch_failed_but_a_retry_does_not() -> None:
    conn = Conn()
    PgRepository(conn).fail_job(BANK_JOB, "bad_header", retry=False)
    assert len(conn.statements) == 2 and conn.statements[0][1] == ("failed", "bad_header", "job-1")
    sql, params = conn.statements[1]
    assert "update public.import_batches set status = 'failed'" in sql and "status in ('uploading', 'reading')" in sql
    assert params == ("bad_header", "b1", "c1")
    conn = Conn()
    PgRepository(conn).fail_job(BANK_JOB, "download_failed", retry=True)
    assert len(conn.statements) == 1 and conn.statements[0][1] == ("queued", "download_failed", "job-1")
    conn = Conn()
    PgRepository(conn).fail_job(Job("j", "c1", "d1", 1), "bad_file", retry=False)  # read_document as before
    assert "documents" in conn.statements[1][0] and len(conn.statements) == 2


def test_a_crash_while_writing_fails_the_job_so_the_batch_does_not_stay_reading() -> None:
    class Crashing(Repo):
        def complete_import(self, job: Job, result: ParseResult) -> bool:
            raise RuntimeError("unique violation with row data")

    repo = Crashing()
    repo.queue = [BANK_JOB]
    assert run_pass(repo, Store(fixture("bank_sq_semicolon.csv")), Settings()) == 1  # type: ignore[arg-type]
    # PgRepository.fail_job marks the batch failed for this code (see the test above).
    assert repo.failed == [("job-1", "internal_error", False)]


def test_an_import_job_abandoned_on_its_last_attempt_fails_its_batch_too() -> None:
    # The worker died while it read the file the third time: the batch must not stay "reading" forever.
    conn = Conn({"attempts >= %s": [("job-1", "c1", "b1", 3, "import_bank", None)], "attempts < %s": []})
    assert PgRepository(conn).claim_next_job() is None
    _, fail, batch, _ = conn.statements
    assert fail[1] == ("failed", "worker_lost", "job-1")
    assert "import_batches set status = 'failed'" in batch[0] and batch[1] == ("worker_lost", "b1", "c1")
    assert conn.commits == 1
