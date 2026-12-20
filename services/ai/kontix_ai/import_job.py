"""The import jobs: import_bank (a bank statement) and import_excel (a chart of accounts), #123's names.

queue_import (#155) queues one after the browser uploaded the file to imports/{company_id}/{batch_id}.
The job marks the batch reading, reads the file with the parsers of #123 (`imports/`), and in one
transaction writes import_rows, the batch's summary and file hash, status ready, and the job done.
A refused file (empty, too large, a formula, no header...) fails the job, and `fail_job` marks the
batch failed with the parser's code, which the preview of #196 shows. Nothing is confirmed or posted
here: `confirm_import` and the user's "Konfirmo" do that.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Protocol

from .exports import FileUpload
from .imports import ImportRefused, ParseResult, parse_bank_statement, parse_chart_of_accounts, parse_opening_balances
from .repository import MAX_ATTEMPTS, Job

log = logging.getLogger("kontix_ai.import_job")

IMPORT_JOB_TYPES = ("import_bank", "import_excel")
# The batch kinds each job reads, and the parser for each kind. import_excel reads the chart of accounts and
# the opening balances (#232): both are tables of account codes.
JOB_KINDS = {"import_bank": ("bank_statement",), "import_excel": ("chart_of_accounts", "opening_balances")}
PARSERS = {
    "bank_statement": parse_bank_statement,
    "chart_of_accounts": parse_chart_of_accounts,
    "opening_balances": parse_opening_balances,
}


@dataclass(frozen=True)
class ImportBatch:
    id: str
    company_id: str
    kind: str


class ImportRepository(Protocol):
    def import_batch(self, job: Job) -> ImportBatch | None: ...

    def start_import(self, job: Job) -> bool:
        """Batch to reading, only from uploading or reading. False when it is past that (cancelled...)."""

    def complete_import(self, job: Job, result: ParseResult) -> bool:
        """In ONE transaction: import_rows, the batch ready with its summary and hash, the job done.
        False (and nothing written) when the batch is no longer reading."""

    def fail_job(self, job: Job, error_code: str, *, retry: bool) -> None:
        """For an import job that is not retried, the batch is marked failed with the same code."""


class FileDownload(FileUpload, Protocol):
    def download(self, storage_path: str) -> bytes: ...


def process_import(job: Job, repo: ImportRepository, files: FileDownload) -> None:
    """Read the uploaded file into import_rows. Errors are codes, never file contents."""

    def fail(code: str, retry: bool) -> None:
        will_retry = retry and job.attempts < MAX_ATTEMPTS
        log.info("job %s %s (%s)", job.id, "requeued" if will_retry else "failed", code)
        repo.fail_job(job, code, retry=will_retry)

    batch = repo.import_batch(job)
    if batch is None or batch.kind not in JOB_KINDS.get(job.type, ()):
        return fail("batch_missing", False)
    if not repo.start_import(job):
        return fail("batch_closed", False)
    try:
        data = files.download(f"imports/{batch.company_id}/{batch.id}")
    except Exception:  # noqa: BLE001 - any storage problem is a retry, and its text is not logged
        return fail("download_failed", True)
    try:
        result = PARSERS[batch.kind](data)
    except ImportRefused as exc:
        return fail(exc.code, False)
    except Exception:  # noqa: BLE001 - the same file would fail again; its text could hold file data
        return fail("parse_failed", False)
    if not repo.complete_import(job, result):
        return fail("batch_closed", False)
    log.info("job %s done: %d rows, %d errors", job.id, len(result.rows), len(result.errors))
