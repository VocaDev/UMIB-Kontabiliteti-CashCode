"""Restore drill (#232): load a Kontix company backup ZIP (#128) into a local database and check it.

The script checks the ZIP itself (chain.txt against chain.csv) and turns it into one SQL file, from the template
restore_backup.sql. Run that file with psql as the migration owner on a database that has all migrations and
not this company. In one transaction it loads every company table with its own ids (the hash covers the company
and partner ids), maps the old VAT ids to this database's by code, gives users this database doesn't have a
placeholder login, and checks: the foreign keys, verify_chain, every hash against chain.csv, the chain head,
and the trial balance against the ZIP's to the cent. A failed check stops it and nothing is saved.
notes/architecture.md ("Restore") explains each step.

Usage, from the repository root (local Supabase):
    python scripts/restore_backup.py backup.zip -o restore.sql
    docker cp restore.sql supabase_db_<project>:/tmp/restore.sql
    docker exec supabase_db_<project> psql -U postgres -v ON_ERROR_STOP=1 -f /tmp/restore.sql

Standard library only (Python 3.12).
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import re
import sys
import uuid
import zipfile
from decimal import Decimal
from pathlib import Path

ZERO_HASH = "0" * 64
NOT_LOADED = {"chain.csv", "vat_codes.csv", "vat_rates.csv"}  # checks and maps, not company tables


class RestoreError(Exception):
    pass


def read_csv(archive: zipfile.ZipFile, name: str) -> list[dict[str, str | None]]:
    """The rows of one CSV of the backup. An empty cell is null, as backup.py writes it."""
    with archive.open(name) as raw:
        text = io.TextIOWrapper(raw, encoding="utf-8-sig", newline="")
        return [{key: (value if value != "" else None) for key, value in row.items()} for row in csv.DictReader(text)]


def check_chain(chain: list[dict[str, str | None]], blocks: list[str]) -> None:
    """chain.txt against chain.csv, before anything touches the database: seq 1..n, each prev_hash is the
    hash before it, and sha256 of each block is its hash."""
    if len(blocks) != len(chain):
        raise RestoreError(f"chain.txt has {len(blocks)} entries, chain.csv has {len(chain)}")
    previous = ZERO_HASH
    for expected, (row, block) in enumerate(zip(chain, blocks), start=1):
        if int(row["seq"] or 0) != expected or row["prev_hash"] != previous:
            raise RestoreError(f"chain.csv breaks at entry {row['seq']}: the link to the entry before it")
        if hashlib.sha256(block.encode("utf-8")).hexdigest() != row["hash"]:
            raise RestoreError(f"chain.txt breaks at entry {row['seq']}: its hash is not sha256 of its text")
        previous = row["hash"]


def trial_balance(tables: dict) -> list[dict]:
    """The original's trial balance, from the ZIP itself: debit and credit per account code, to the cent."""
    code_of = {row["id"]: row["code"] for row in tables.get("accounts", [])}
    totals: dict[str, list[Decimal]] = {}
    for line in tables.get("journal_lines", []):
        code = code_of.get(line["account_id"])
        if code is None:
            raise RestoreError(f"journal line {line['id']} names an account that is not in accounts.csv")
        sums = totals.setdefault(code, [Decimal("0"), Decimal("0")])
        sums[0] += Decimal(line["debit"] or "0")
        sums[1] += Decimal(line["credit"] or "0")
    return [{"code": code, "debit": str(d.quantize(Decimal("0.01"))), "credit": str(c.quantize(Decimal("0.01")))}
            for code, (d, c) in sorted(totals.items())]


def literal(value: object) -> str:
    """JSON as a dollar-quoted SQL literal, with a tag the text doesn't contain."""
    text = json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    tag, n = "$kx$", 0
    while tag in text:
        n += 1
        tag = f"$kx{n}$"
    return f"{tag}{text}{tag}::jsonb"


def build_sql(zip_path: Path) -> tuple[str, str]:
    with zipfile.ZipFile(zip_path) as archive:
        names = set(archive.namelist())
        for needed in ("companies.csv", "chain.csv", "chain.txt"):
            if needed not in names:
                raise RestoreError(f"{needed} is missing: this is not a Kontix company backup")
        tables = {name[:-4]: read_csv(archive, name) for name in sorted(names)
                  if name.endswith(".csv") and name not in NOT_LOADED}
        chain = read_csv(archive, "chain.csv")
        text = archive.read("chain.txt").decode("utf-8")
        blocks = text.split("\n\n") if text else []
        if "vat_codes.csv" not in names or "vat_rates.csv" not in names:
            raise RestoreError("vat_codes.csv or vat_rates.csv is missing: the backup was made before #232 and its VAT "
                               "ids can't be mapped to this database. Make a new backup.")
        vat = [{"kind": kind, "old_id": row["id"], "code": row["code"], "valid_from": row.get("valid_from")}
               for kind in ("vat_codes", "vat_rates") for row in read_csv(archive, f"{kind}.csv")]

    if len(tables["companies"]) != 1:
        raise RestoreError("companies.csv must hold exactly one company")
    company = str(uuid.UUID(tables["companies"][0]["id"] or ""))
    for name, rows in tables.items():
        if name != "companies" and any(row.get("company_id") != company for row in rows):
            raise RestoreError(f"{name}.csv has a row of another company")
    check_chain(chain, blocks)

    for name in tables:
        if not re.fullmatch(r"[a-z_][a-z0-9_]*", name):
            raise RestoreError(f"{name}.csv is not a Kontix table name")

    template = Path(__file__).with_name("restore_backup.sql").read_text(encoding="utf-8")
    data = "\n".join(
        [f"insert into kx_rows (tbl, rows) values ('{name}', {literal(rows)});" for name, rows in tables.items()]
        + [f"insert into kx_chain select * from jsonb_to_recordset({literal(chain)}) "
           "as x(seq bigint, entry_no text, prev_hash text, hash text);",
           f"insert into kx_vat select * from jsonb_to_recordset({literal(vat)}) "
           "as x(kind text, old_id uuid, code text, valid_from date);",
           f"insert into kx_tb select * from jsonb_to_recordset({literal(trial_balance(tables))}) "
           "as x(code text, debit numeric(18,2), credit numeric(18,2));"])
    sql = template.replace("-- {{company}}", f"select set_config('kx.company', '{company}', true);").replace(
        "-- {{data}}", data)
    return company, sql


def main() -> int:
    parser = argparse.ArgumentParser(description="Turn a Kontix company backup ZIP into a checked restore SQL file.")
    parser.add_argument("zip", type=Path, help="the backup ZIP, as Kontix made it")
    parser.add_argument("-o", "--output", type=Path, required=True, help="the SQL file to write")
    args = parser.parse_args()
    try:
        company, sql = build_sql(args.zip)
    except (RestoreError, zipfile.BadZipFile, KeyError, ValueError, OSError) as error:
        print(f"restore_backup: {error}", file=sys.stderr)
        return 1
    args.output.write_text(sql, encoding="utf-8", newline="\n")
    print(f"Company {company}: the chain in the ZIP is whole. Wrote {args.output}; run it with psql (see the top of this script).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
