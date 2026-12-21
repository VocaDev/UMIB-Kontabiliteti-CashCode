"""The real SQL of the job loop, as the `kontix_worker` role. Matches the contract with #108.

This is the only module that names tables. It is written against the plain DB-API
(`cursor.execute(sql, params)` with `%s`, `commit`, `rollback`), which psycopg 3 and
psycopg2 both follow, so it takes any connection object and imports no driver.

Every write goes to: entry_drafts, entry_draft_lines, ai_decisions, ai_usage, jobs, the
status of documents, import_rows and the status, summary and hash of import_batches. There is no statement on journal tables, balances or periods here, and
`kontix_worker` has no rights on them either.
"""

from __future__ import annotations

import json
from datetime import date
from decimal import Decimal
from typing import Any

from .import_job import IMPORT_JOB_TYPES, ImportBatch
from .imports import ParseResult
from .repository import MAX_ATTEMPTS, Category, CompanyContext, DocumentInfo, Job, NewDraft, SupplierInfo, VatCode

# A job left "running" this long is taken as abandoned (the worker was stopped mid-job).
STALE_MINUTES = 10
# The job types this worker runs.
JOB_TYPES = "('read_document', 'export_pdf', 'export_backup', 'import_bank', 'import_excel')"

_RATE_JOIN = """
  left join public.vat_rates vr on vr.code = v.vat_rate_code
       and vr.valid_from <= %(on)s and (vr.valid_to is null or vr.valid_to >= %(on)s)
"""


def _read(method: Any) -> Any:
    """A read runs in its own transaction: committed after, rolled back on error."""

    def wrapper(self: "PgRepository", *args: Any, **kwargs: Any) -> Any:
        return self._transaction(lambda: method(self, *args, **kwargs))

    wrapper.__name__ = method.__name__
    return wrapper


def _str(value: Any) -> str | None:
    return None if value is None else str(value)


class PgRepository:
    def __init__(self, conn: Any) -> None:
        self.conn = conn

    def _run(self, sql: str, params: Any = None) -> list[tuple[Any, ...]]:
        with self.conn.cursor() as cur:
            cur.execute(sql, params)
            return list(cur.fetchall()) if cur.description else []

    def _transaction(self, work: Any) -> Any:
        try:
            result = work()
            self.conn.commit()
            return result
        except Exception:
            self.conn.rollback()
            raise

    # ---- jobs ----------------------------------------------------------------------
    def claim_next_job(self) -> Job | None:
        def work() -> Job | None:
            # A job whose worker died on its last attempt stays "running", and the query below never takes
            # it again (attempts < MAX_ATTEMPTS). Fail it here, so its export, document or import isn't stuck.
            for job_id, company_id, target_id, attempts, job_type, export_kind in self._run(
                f"""select id, company_id, target_id, attempts, type, export_kind from public.jobs
                    where type in {JOB_TYPES} and status = 'running' and attempts >= %s
                      and updated_at < now() - interval '{STALE_MINUTES} minutes'
                    order by created_at
                    limit 50
                    for update skip locked""",
                (MAX_ATTEMPTS,),
            ):
                self._fail(Job(str(job_id), str(company_id), str(target_id), attempts, job_type, export_kind),
                           "worker_lost", retry=False)
            rows = self._run(
                f"""select id, company_id, target_id, attempts, type, export_kind from public.jobs
                    where type in {JOB_TYPES} and attempts < %s
                      and (status = 'queued'
                           or (status = 'running' and updated_at < now() - interval '{STALE_MINUTES} minutes'))
                    order by created_at
                    limit 1
                    for update skip locked""",
                (MAX_ATTEMPTS,),
            )
            if not rows:
                return None
            job_id, company_id, target_id, attempts, job_type, export_kind = rows[0]
            self._run(
                "update public.jobs set status = 'running', attempts = attempts + 1, error_code = null, updated_at = now() where id = %s",
                (job_id,),
            )
            return Job(str(job_id), str(company_id), str(target_id), attempts + 1, job_type, export_kind)

        return self._transaction(work)

    def fail_job(self, job: Job, error_code: str, *, retry: bool) -> None:
        self._transaction(lambda: self._fail(job, error_code, retry=retry))

    def _fail(self, job: Job, error_code: str, *, retry: bool) -> None:
        """The writes of a failed job, inside the caller's transaction."""
        self._run(
            "update public.jobs set status = %s, error_code = %s, updated_at = now() where id = %s",
            ("queued" if retry else "failed", error_code, job.id),
        )
        if not retry and job.type == "read_document":
            self._run(
                "update public.documents set status = 'rejected' where id = %s and company_id = %s",
                (job.target_id, job.company_id),
            )
        if not retry and job.type in IMPORT_JOB_TYPES:
            # Only a batch still being read: a cancelled one stays cancelled.
            self._run(
                """update public.import_batches set status = 'failed', failure_code = %s
                   where id = %s and company_id = %s and status in ('uploading', 'reading')""",
                (error_code, job.target_id, job.company_id),
            )

    # ---- imports (#155) --------------------------------------------------------------
    @_read
    def import_batch(self, job: Job) -> ImportBatch | None:
        rows = self._run(
            "select id, company_id, kind from public.import_batches where id = %s and company_id = %s",
            (job.target_id, job.company_id),
        )
        return ImportBatch(str(rows[0][0]), str(rows[0][1]), rows[0][2]) if rows else None

    def start_import(self, job: Job) -> bool:
        return self._transaction(lambda: bool(self._run(
            """update public.import_batches set status = 'reading'
               where id = %s and company_id = %s and status in ('uploading', 'reading') returning id""",
            (job.target_id, job.company_id),
        )))

    def complete_import(self, job: Job, result: ParseResult) -> bool:
        def work() -> bool:
            # The lock keeps a cancel from landing between the rows and "ready"; it waits and then sees ready.
            if not self._run(
                """select id from public.import_batches
                   where id = %s and company_id = %s and status = 'reading' for update""",
                (job.target_id, job.company_id),
            ):
                return False
            # One statement for every row (up to 20000), not one round trip each.
            self._run(
                """insert into public.import_rows (batch_id, company_id, row_no, fields, error_code)
                   select %s, %s, r.row_no, r.fields, r.error_code
                   from jsonb_to_recordset(%s::jsonb) as r(row_no int, fields jsonb, error_code text)""",
                (job.target_id, job.company_id, json.dumps(result.to_import_rows())),
            )
            self._run(
                """update public.import_batches set status = 'ready', failure_code = null,
                     summary = %s::jsonb, file_sha256 = %s
                   where id = %s and company_id = %s""",
                (json.dumps(result.summary), result.file_sha256, job.target_id, job.company_id),
            )
            self._run(
                "update public.jobs set status = 'done', error_code = null, updated_at = now() where id = %s", (job.id,)
            )
            return True

        return self._transaction(work)

    # ---- exports (#125) --------------------------------------------------------------
    @_read
    def export_data(self, job: Job) -> dict[str, Any]:
        # The VAT books (#353) and the annual pack (#238) have a function of their own.
        source = {"vat_sales": "vat_book_pdf_data", "vat_purchases": "vat_book_pdf_data",
                  "annual_pack": "annual_pack_pdf_data"}.get(job.export_kind or "", "export_pdf_data")
        # The reports say from when their figures are (#390): Kosovo's time of this read, in the same statement.
        read_at = (""" || jsonb_build_object('read_at', to_char(now() at time zone 'Europe/Belgrade', 'DD.MM.YYYY HH24:MI'))"""
                   if job.export_kind == "reports" else "")
        (data,), = self._run(f"select public.{source}(%s){read_at}", (job.id,))
        return json.loads(data) if isinstance(data, str) else data

    @_read
    def backup_data(self, job: Job) -> dict[str, Any]:
        # as text, so the driver doesn't parse the JSON: its numbers are money and must not become floats.
        # jsonb writes a numeric with its scale, and Decimal keeps it (118.00 stays 118.00).
        (data,), = self._run("select public.backup_data(%s)::text", (job.id,))
        return json.loads(data, parse_float=Decimal)

    def complete_export(self, job: Job) -> None:
        self._transaction(lambda: self._run(
            "update public.jobs set status = 'done', error_code = null, updated_at = now() where id = %s", (job.id,)
        ))

    # ---- reads ---------------------------------------------------------------------
    @_read
    def get_document(self, job: Job) -> DocumentInfo | None:
        rows = self._run(
            "select id, storage_path from public.documents where id = %s and company_id = %s",
            (job.target_id, job.company_id),
        )
        return DocumentInfo(str(rows[0][0]), rows[0][1]) if rows else None

    @_read
    def load_context(self, job: Job, on_date: date) -> CompanyContext:
        p = {"company": job.company_id, "doc": job.target_id, "on": on_date}
        company = self._run(
            """select c.vat_registered, c.safe_limit,
                      coalesce((select pr.account_type = 'business' from public.documents d
                                join public.profiles pr on pr.id = d.uploaded_by
                                where d.id = %(doc)s), false)
               from public.companies c where c.id = %(company)s""",
            p,
        )
        if not company:
            raise LookupError("company_missing")
        vat_registered, safe_limit, own_business = company[0]
        # A worker deployed before the grant on companies.nui (#214) still reads documents, without the own-NUI rule.
        nui = None
        if self._run("select has_column_privilege('public.companies', 'nui', 'select')")[0][0]:
            nui = self._run("select nui from public.companies where id = %(company)s", p)[0][0]
        categories = [
            Category(
                str(cid), label, str(acc_id), acc_code,
                VatCode(str(vid), vcode, kind, rate) if vid else None,
            )
            for cid, label, acc_id, acc_code, vid, vcode, kind, rate in self._run(
                f"""select c.id, c.label_sq, c.account_id, a.code, v.id, v.code, v.kind, vr.rate
                    from public.categories c
                    join public.accounts a on a.id = c.account_id and a.company_id = c.company_id
                    left join public.vat_codes v on v.id = c.default_vat_code_id
                    {_RATE_JOIN}
                    where c.company_id = %(company)s and c.direction = 'in' and c.is_active and a.is_active""",
                p,
            )
        ]
        posting = {
            purpose: str(account_id)
            for purpose, account_id in self._run(
                "select purpose, account_id from public.posting_accounts where company_id = %s", (job.company_id,)
            )
        }
        input_codes = [
            VatCode(str(vid), code, kind, rate)
            for vid, code, kind, rate in self._run(
                f"""select v.id, v.code, v.kind, vr.rate from public.vat_codes v
                    {_RATE_JOIN.replace('left join', 'join')}
                    where v.kind = 'input'""",
                p,
            )
        ]
        return CompanyContext(
            vat_registered=bool(vat_registered),
            own_business=bool(own_business),
            safe_limit=Decimal(safe_limit) if safe_limit is not None else None,
            categories=categories,
            posting_accounts=posting,
            input_vat_codes=input_codes,
            nui=nui,
        )

    @_read
    def find_supplier(self, company_id: str, nui: str | None) -> SupplierInfo | None:
        if not nui:
            return None
        rows = self._run(
            "select id from public.partners where company_id = %s and nui = %s and kind in ('supplier', 'both') limit 1",
            (company_id, nui),
        )
        info = SupplierInfo(str(rows[0][0])) if rows else None
        # A worker deployed before the supplier_rules migration (#356) still reads documents: nothing is "confirmed" yet.
        if info and self._run("select to_regclass('public.supplier_rules') is not null")[0][0]:
            rule = self._run(
                """select r.account_id, a.name_sq, r.category_id, r.vat_code_id from public.supplier_rules r
                   join public.accounts a on a.id = r.account_id and a.company_id = r.company_id
                   where r.company_id = %s and r.partner_id = %s and a.is_active""",
                (company_id, info.partner_id),
            )
            if rule:
                account_id, account_name, category_id, vat_code_id = rule[0]
                info = SupplierInfo(info.partner_id, str(account_id), account_name, _str(category_id), _str(vat_code_id))
        return info

    @_read
    def is_duplicate(self, company_id: str, nui: str | None, number: str | None, gross: Decimal | None) -> bool:
        if not (nui and number and gross is not None):
            return False
        rows = self._run(
            """select 1 from public.entry_drafts
               where company_id = %s and status <> 'rejected'
                 and ai_fields -> 'fields' ->> 'supplier_nui' = %s
                 and ai_fields -> 'fields' ->> 'document_number' = %s
                 and ai_fields -> 'fields' ->> 'total_gross' = %s
               limit 1""",
            (company_id, nui, number, f"{gross:.2f}"),
        )
        return bool(rows)

    def reserve_usage(self, company_id: str, daily_limit: int) -> bool:
        def work() -> bool:
            return bool(
                self._run(
                    """insert into public.ai_usage as u (company_id, day, count) values (%s, current_date, 1)
                       on conflict (company_id, day) do update set count = u.count + 1 where u.count < %s
                       returning count""",
                    (company_id, daily_limit),
                )
            )

        return self._transaction(work)

    # ---- the one write path -------------------------------------------------------------
    def complete_job(self, job: Job, draft: NewDraft) -> None:
        def work() -> None:
            (draft_id, final_grp), = self._run(
                """insert into public.entry_drafts
                     (company_id, source, status, entry_date, description, document_id, partner_id, category_id,
                      grp, reason, question, unbalanced_reason, ai_fields)
                   values (%s, 'ai', 'draft', %s, %s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb)
                   returning id, grp""",
                (draft.company_id, draft.entry_date, draft.description, draft.document_id, draft.partner_id,
                 draft.category_id, draft.grp, draft.reason, draft.question, draft.unbalanced_reason,
                 json.dumps(draft.ai_fields)),
            )
            for n, line in enumerate(draft.lines, start=1):
                self._run(
                    """insert into public.entry_draft_lines
                         (draft_id, company_id, line_no, account_id, partner_id, debit, credit, description,
                          vat_code_id, vat_role, confidence)
                       values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
                    (draft_id, draft.company_id, n, line.account_id, line.partner_id, line.debit, line.credit,
                     line.description, line.vat_code_id, line.vat_role, line.confidence),
                )
            # The group is read back: the "never safe" trigger may have changed it, and the log must say what stands.
            self._run(
                """insert into public.ai_decisions (company_id, draft_id, model_version, fields, confidence, grp, reason)
                   values (%s, %s, %s, %s::jsonb, %s::jsonb, %s, %s)""",
                (draft.company_id, draft_id, draft.model_version, json.dumps(draft.ai_fields["fields"]),
                 json.dumps(draft.ai_fields["confidence"]), final_grp, draft.reason),
            )
            self._run(
                "update public.jobs set status = 'done', error_code = null, updated_at = now() where id = %s", (job.id,)
            )
            self._run(
                "update public.documents set status = 'waiting' where id = %s and company_id = %s",
                (draft.document_id, draft.company_id),
            )

        self._transaction(work)
