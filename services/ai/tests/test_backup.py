"""The export_backup job (#128): the ZIP, the chain check, and the job with a fake repository and store.

No database and no Storage. The chain fixture is hashed here the way the ledger hashes it (sha256 of the
canonical text v2, UTF-8), so a backup checks the same way verify_chain does.
"""

from __future__ import annotations

import csv
import hashlib
import io
import zipfile
from dataclasses import replace
from typing import Any

import pytest

from kontix_ai.backup import ZERO_HASH, backup_zip, cell, check_chain, process_backup, table_csv
from kontix_ai.config import Settings
from kontix_ai.jobs import run_pass
from kontix_ai.pg_repository import PgRepository
from kontix_ai.repository import MAX_ATTEMPTS, Job
from test_pg_repository import Conn

COMPANY = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"


def make_chain(*bodies: str) -> list[dict[str, Any]]:
    chain, previous = [], ZERO_HASH
    for seq, body in enumerate(bodies, start=1):
        text = f"v2|{COMPANY}|{seq}|RK-2026-{seq:04d}|2026-10-0{seq}|{body}|-|{previous}\nL|1|2610|118.00|0.00|-|-|-"
        digest = hashlib.sha256(text.encode("utf-8")).hexdigest()
        chain.append({"seq": seq, "entry_no": f"RK-2026-{seq:04d}", "prev_hash": previous, "hash": digest, "text": text})
        previous = digest
    return chain


DATA = {
    "company_id": COMPANY,
    "tables": {
        "companies": [{"id": COMPANY, "name": "Furra A", "vat_registered": True, "nui": None}],
        "accounts": [{"id": "a1", "company_id": COMPANY, "code": "2610", "name_sq": "Banka"},
                     {"id": "a2", "company_id": COMPANY, "code": "4720", "name_sq": "TVSH, e \"pagueshme\""}],
        "audit_log": [{"id": 1, "company_id": COMPANY, "action": "post", "data": {"seq": 1, "emri": "Çelësi"}}],
        "documents": [],
    },
    "chain": make_chain("Shitje tetor", "Blerje ë/ç"),
}


def unzip(archive: bytes) -> dict[str, bytes]:
    with zipfile.ZipFile(io.BytesIO(archive)) as z:
        assert z.testzip() is None
        return {name: z.read(name) for name in z.namelist()}


def rows(data: bytes) -> list[list[str]]:
    assert data.startswith("﻿".encode("utf-8"))
    return list(csv.reader(io.StringIO(data.decode("utf-8-sig"))))


def test_cells_keep_the_stored_values() -> None:
    assert [cell(None), cell(True), cell(False), cell(12), cell("118.00"), cell({"b": 1, "a": "ë"})] == [
        "", "true", "false", "12", "118.00", '{"a": "ë", "b": 1}']


def test_a_table_is_a_csv_with_a_bom_and_columns_in_name_order() -> None:
    assert rows(table_csv(DATA["tables"]["accounts"])) == [
        ["code", "company_id", "id", "name_sq"],
        ["2610", COMPANY, "a1", "Banka"],
        ["4720", COMPANY, "a2", 'TVSH, e "pagueshme"'],
    ]
    assert rows(table_csv([])) == [[]]


def test_the_zip_has_every_table_the_chain_and_a_readme() -> None:
    files = unzip(backup_zip(DATA))
    assert sorted(files) == ["README.txt", "accounts.csv", "audit_log.csv", "chain.csv", "chain.txt", "companies.csv",
                             "documents.csv"]
    assert rows(files["audit_log.csv"])[1] == ["post", COMPANY, '{"emri": "Çelësi", "seq": 1}', "1"]
    assert rows(files["companies.csv"])[1] == [COMPANY, "Furra A", "", "true"]
    readme = files["README.txt"].decode("utf-8")
    assert f"company {COMPANY}" in readme and "Chain when the backup was made: whole (2 entries)" in readme
    assert "raw values, with no formula guard: import every column as text" in readme


def test_the_chain_file_gives_the_same_hashes_as_verify_chain() -> None:
    files = unzip(backup_zip(DATA))
    blocks = files["chain.txt"].decode("utf-8").split("\n\n")
    listed = rows(files["chain.csv"])
    assert listed[0] == ["entry_no", "hash", "prev_hash", "seq"]
    assert [hashlib.sha256(block.encode("utf-8")).hexdigest() for block in blocks] == [row[1] for row in listed[1:]]
    assert listed[1][2] == ZERO_HASH and listed[2][2] == listed[1][1]


def test_a_broken_chain_is_still_backed_up_and_the_readme_says_where() -> None:
    changed = [dict(entry) for entry in DATA["chain"]]
    changed[1]["text"] = changed[1]["text"].replace("118.00", "119.00")
    assert check_chain(changed) == "broken at entry 2: its hash is not sha256 of its text"
    unlinked = [dict(entry) for entry in DATA["chain"]]
    unlinked[1]["prev_hash"] = "f" * 64
    assert check_chain(unlinked) == "broken at entry 2: the link to the entry before it does not match"
    assert check_chain([]) == "whole (0 entries)"
    readme = unzip(backup_zip(dict(DATA, chain=changed)))["README.txt"].decode("utf-8")
    assert "broken at entry 2" in readme


def test_money_goes_from_the_database_s_json_to_the_csv_without_floats() -> None:
    # raw JSON numbers, written as jsonb writes a numeric: with the column's scale
    raw = ('{"company_id": "c", "chain": [], "tables": {'
           '"journal_lines": [{"debit": 118.00, "credit": 0.10}, {"debit": 9999999999999999.99, "credit": 0.00}],'
           '"invoice_lines": [{"quantity": 1.000, "unit_price": 0.0000001}],'
           '"audit_log": [{"data": {"gross": 118.00, "lines": [0.10]}}]}}')
    data = PgRepository(Conn({"backup_data": [(raw,)]})).backup_data(JOB)
    files = unzip(backup_zip(data))
    assert rows(files["journal_lines.csv"]) == [["credit", "debit"], ["0.10", "118.00"], ["0.00", "9999999999999999.99"]]
    assert rows(files["invoice_lines.csv"])[1] == ["1.000", "0.0000001"]  # never 1E-7
    assert rows(files["audit_log.csv"])[1] == ['{"gross": "118.00", "lines": ["0.10"]}']  # inside JSON: as text


class Repo:
    def __init__(self, data: dict[str, Any] | Exception) -> None:
        self.data, self.done, self.failed, self.queue = data, [], [], []

    def backup_data(self, job: Job) -> dict[str, Any]:
        if isinstance(self.data, Exception):
            raise self.data
        return self.data

    def complete_export(self, job: Job) -> None:
        self.done.append(job.id)

    def fail_job(self, job: Job, error_code: str, *, retry: bool) -> None:
        self.failed.append((job.id, error_code, retry))

    def claim_next_job(self) -> Job | None:
        return self.queue.pop(0) if self.queue else None


class Store:
    def __init__(self, error: Exception | None = None) -> None:
        self.error, self.saved = error, {}

    def upload(self, storage_path: str, data: bytes, content_type: str) -> None:
        if self.error:
            raise self.error
        self.saved[storage_path] = (data, content_type)

    def download(self, storage_path: str) -> bytes:
        raise AssertionError("a backup downloads nothing")


JOB = Job("job-1", COMPANY, COMPANY, 1, "export_backup")


def test_the_job_saves_the_zip_at_company_and_job_then_marks_it_done() -> None:
    repo, store = Repo(DATA), Store()
    process_backup(JOB, repo, store)
    data, content_type = store.saved[f"backups/{COMPANY}/job-1"]
    assert content_type == "application/zip" and "chain.txt" in unzip(data)
    assert repo.done == ["job-1"] and repo.failed == []


@pytest.mark.parametrize(("data", "store", "code", "retry"), [
    (RuntimeError("db down"), Store(), "backup_data_failed", True),
    ({"company_id": COMPANY, "tables": {}}, Store(), "render_failed", False),
    (DATA, Store(OSError("503")), "upload_failed", True),
])
def test_a_failure_is_a_code_and_only_passing_ones_are_retried(data: Any, store: Store, code: str, retry: bool) -> None:
    repo = Repo(data)
    process_backup(JOB, repo, store)
    assert repo.failed == [("job-1", code, retry)] and repo.done == [] and store.saved == {}
    repo = Repo(data)
    process_backup(replace(JOB, attempts=MAX_ATTEMPTS), repo, store)
    assert repo.failed == [("job-1", code, False)]


def test_the_loop_sends_a_backup_job_to_the_backup() -> None:
    repo, store = Repo(DATA), Store()
    repo.queue = [JOB]

    def extractor(data: bytes) -> Any:
        raise AssertionError("a backup never calls the model")

    assert run_pass(repo, store, Settings(), extractor=extractor) == 1  # type: ignore[arg-type]
    assert repo.done == ["job-1"] and list(store.saved) == [f"backups/{COMPANY}/job-1"]
