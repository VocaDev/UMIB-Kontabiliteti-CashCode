"""The job loop: from a `read_document` job to a draft, an `export_pdf` job to a PDF (`exports.py`),
an `export_backup` job to a zip (`backup.py`) and an `import_bank`/`import_excel` job to the
rows of an import preview (`import_job.py`).

One pass takes jobs one at a time until the queue is empty. For each job: download the
file, read it with the model, let our code build the draft (`drafting.py`), and save the
draft, the `ai_decisions` row and the job result in one transaction. The loop never posts:
`Repository` has no method that could.

Errors become a short code on the job, never a message: a message could carry document
data (the platform admin can read `jobs`). Failures that may pass (API down, a download
that failed) put the job back in the queue, up to MAX_ATTEMPTS; a file that breaks a limit
or a model that refuses fails it at once.
"""

from __future__ import annotations

import logging
import threading
from datetime import date
from typing import Callable, Protocol

import anthropic

from .config import Settings
from .drafting import DraftError, build_draft, parse_date
from .backup import process_backup
from .exports import process_export
from .extract import ExtractionResult, extract_document
from .files import DocumentRejected
from .import_job import IMPORT_JOB_TYPES, process_import
from .repository import MAX_ATTEMPTS, Job, Repository
from .validate import parse_money

log = logging.getLogger("kontix_ai.jobs")

# Extraction results that may come out differently on a second try.
_RETRYABLE_CODES = {"truncated", "schema_invalid", "no_output"}
MAX_JOBS_PER_PASS = 50


class FileStore(Protocol):
    def download(self, storage_path: str) -> bytes: ...

    def upload(self, storage_path: str, data: bytes, content_type: str) -> None: ...


Extractor = Callable[[bytes], ExtractionResult]


def _fail(repo: Repository, job: Job, code: str, *, retry: bool) -> None:
    will_retry = retry and job.attempts < MAX_ATTEMPTS
    log.info("job %s %s (%s)", job.id, "requeued" if will_retry else "failed", code)
    repo.fail_job(job, code, retry=will_retry)


def process_job(
    job: Job,
    repo: Repository,
    files: FileStore,
    settings: Settings,
    extractor: Extractor,
    today: date,
) -> None:
    document = repo.get_document(job)
    if document is None:
        return _fail(repo, job, "document_missing", retry=False)
    if not repo.reserve_usage(job.company_id, settings.daily_limit):
        return _fail(repo, job, "daily_limit", retry=False)
    try:
        data = files.download(document.storage_path)
    except Exception:  # noqa: BLE001 - any storage problem is a retry, and its text is not logged
        return _fail(repo, job, "download_failed", retry=True)
    try:
        result = extractor(data)
    except DocumentRejected as exc:
        return _fail(repo, job, exc.code, retry=False)
    except anthropic.APIError:
        return _fail(repo, job, "api_error", retry=True)
    if result.extraction is None:
        code = result.warnings[0].code if result.warnings else "no_output"
        return _fail(repo, job, code, retry=code in _RETRYABLE_CODES)

    extraction = result.extraction
    ctx = repo.load_context(job, parse_date(extraction.date) or today)
    supplier = repo.find_supplier(job.company_id, extraction.supplier_nui)
    duplicate = repo.is_duplicate(
        job.company_id, extraction.supplier_nui, extraction.document_number, parse_money(extraction.total_gross)
    )
    try:
        draft = build_draft(
            company_id=job.company_id,
            document_id=document.id,
            result=result,
            ctx=ctx,
            supplier=supplier,
            duplicate=duplicate,
            settings=settings,
            today=today,
        )
    except DraftError as exc:
        return _fail(repo, job, exc.code, retry=False)
    repo.complete_job(job, draft)
    log.info("job %s done: draft %s", job.id, draft.grp)


def run_pass(
    repo: Repository,
    files: FileStore,
    settings: Settings,
    extractor: Extractor | None = None,
    today: date | None = None,
    max_jobs: int = MAX_JOBS_PER_PASS,
) -> int:
    """Take jobs until none is left (or max_jobs). Returns how many were handled."""
    extractor = extractor or (lambda data: extract_document(data, settings=settings))
    today = today or date.today()
    handled = 0
    while handled < max_jobs:
        job = repo.claim_next_job()
        if job is None:
            break
        handled += 1
        try:
            if job.type == "export_pdf":
                process_export(job, repo, files)
            elif job.type == "export_backup":
                process_backup(job, repo, files)
            elif job.type in IMPORT_JOB_TYPES:
                process_import(job, repo, files)
            else:
                process_job(job, repo, files, settings, extractor, today)
        except Exception as exc:  # noqa: BLE001 - one bad job must not stop the queue
            # Only the exception's type is logged: its text could hold document data.
            log.error("job %s crashed: %s", job.id, type(exc).__name__)
            try:
                repo.fail_job(job, "internal_error", retry=False)
            except Exception as inner:  # noqa: BLE001
                log.error("job %s could not be marked failed: %s", job.id, type(inner).__name__)
    return handled


class Runner:
    """Runs passes one at a time. A wake that arrives during a pass makes it go round again."""

    def __init__(self, run: Callable[[], int]) -> None:
        self._run = run
        self._guard = threading.Lock()  # makes "is a pass running / go again" one atomic decision
        self._running = False
        self._again = False

    def wake(self) -> bool:
        """Run a pass now (call this from a background thread). False if one is already running."""
        with self._guard:
            if self._running:
                self._again = True  # the running pass looks again before it stops
                return False
            self._running = True
        while True:
            with self._guard:
                self._again = False
            try:
                self._run()
            except Exception as exc:  # noqa: BLE001
                log.error("pass failed: %s", type(exc).__name__)
            with self._guard:
                if not self._again:
                    self._running = False
                    return True
