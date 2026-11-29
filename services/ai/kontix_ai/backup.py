"""The export_backup job (#128): the whole company as one ZIP in the bucket "backups".

The database picks the data (`backup_data`, for one running job only); this module only writes it:

- `<table>.csv` for every company table (UTF-8 with a BOM, columns in name order, values exactly as stored:
  null is empty, JSON stays JSON). The documents list is `documents.csv`, the audit log `audit_log.csv`.
- `chain.csv`: seq, entry_no, prev_hash and hash of every journal entry.
- `chain.txt`: the canonical text v2 of every entry in seq order, one block per entry, blocks separated by an
  empty line. sha256 of a block (UTF-8) is that entry's hash, the same check verify_chain makes.
- `README.txt`: what is inside, and whether the chain was whole when the backup was made.
"""

from __future__ import annotations

import csv
import hashlib
import io
import json
import logging
import zipfile
from decimal import Decimal
from typing import Any, Protocol

from .exports import FileUpload
from .repository import MAX_ATTEMPTS, Job

log = logging.getLogger("kontix_ai.backup")
ZERO_HASH = "0" * 64


def cell(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, Decimal):
        return format(value, "f")  # never 1E-7
    if isinstance(value, (dict, list)):  # a Decimal inside becomes a string, digit for digit
        return json.dumps(value, ensure_ascii=False, sort_keys=True, default=cell)
    return str(value)


def table_csv(rows: list[dict[str, Any]]) -> bytes:
    columns = sorted({key for row in rows for key in row})
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\r\n")
    writer.writerow(columns)
    for row in rows:
        writer.writerow([cell(row.get(column)) for column in columns])
    return ("﻿" + out.getvalue()).encode("utf-8")


def check_chain(chain: list[dict[str, Any]]) -> str:
    """'whole (N entries)', or where it breaks: a hash that isn't sha256 of its text, or a missing link."""
    previous = ZERO_HASH
    for expected_seq, entry in enumerate(chain, start=1):
        if int(entry["seq"]) != expected_seq or entry["prev_hash"] != previous:
            return f"broken at entry {entry['seq']}: the link to the entry before it does not match"
        if hashlib.sha256(entry["text"].encode("utf-8")).hexdigest() != entry["hash"]:
            return f"broken at entry {entry['seq']}: its hash is not sha256 of its text"
        previous = entry["hash"]
    return f"whole ({len(chain)} entries)"


def backup_zip(data: dict[str, Any]) -> bytes:
    chain = data["chain"]
    tables = data["tables"]
    readme = (
        "Kontix backup of company {company}\n\n"
        "One CSV per table (UTF-8 with BOM). The documents list is documents.csv; the files themselves stay in Storage.\n"
        "The CSVs hold the raw values, with no formula guard: import every column as text, not by opening the file.\n"
        "chain.csv lists every journal entry with its prev_hash and hash.\n"
        "chain.txt holds the canonical text v2 of every entry, in seq order, separated by an empty line.\n"
        "Check: sha256 (UTF-8) of each block is its hash, and each prev_hash is the hash of the entry before.\n\n"
        "Chain when the backup was made: {check}\n"
        "Tables: {tables}\n"
    ).format(company=data["company_id"], check=check_chain(chain), tables=", ".join(sorted(tables)))
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("README.txt", readme)
        for name in sorted(tables):
            archive.writestr(f"{name}.csv", table_csv(tables[name]))
        archive.writestr("chain.csv", table_csv([{key: entry[key] for key in ("seq", "entry_no", "prev_hash", "hash")}
                                                 for entry in chain]))
        archive.writestr("chain.txt", "\n\n".join(entry["text"] for entry in chain).encode("utf-8"))
    return out.getvalue()


class BackupRepository(Protocol):
    def backup_data(self, job: Job) -> dict[str, Any]: ...

    def complete_export(self, job: Job) -> None: ...

    def fail_job(self, job: Job, error_code: str, *, retry: bool) -> None: ...


def process_backup(job: Job, repo: BackupRepository, files: FileUpload) -> None:
    """Make the ZIP and put it at backups/{company_id}/{job_id}. Errors are codes, never company data."""

    def fail(code: str, retry: bool) -> None:
        will_retry = retry and job.attempts < MAX_ATTEMPTS
        log.info("job %s %s (%s)", job.id, "requeued" if will_retry else "failed", code)
        repo.fail_job(job, code, retry=will_retry)

    try:
        data = repo.backup_data(job)
    except Exception:  # noqa: BLE001 - the database may come back; its text is not logged
        return fail("backup_data_failed", True)
    try:
        archive = backup_zip(data)
    except Exception:  # noqa: BLE001 - the same data would fail again
        return fail("render_failed", False)
    try:
        files.upload(f"backups/{job.company_id}/{job.id}", archive, "application/zip")
    except Exception:  # noqa: BLE001 - any storage problem is a retry
        return fail("upload_failed", True)
    repo.complete_export(job)
    log.info("job %s done: %d bytes", job.id, len(archive))
