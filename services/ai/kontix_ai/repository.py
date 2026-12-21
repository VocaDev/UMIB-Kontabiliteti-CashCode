"""What the job loop needs from the database, as a small interface.

`jobs.py` and `drafting.py` only talk to this Protocol, so they are tested with a fake.
The real SQL is in `pg_repository.py` and is the only place that knows the table names
(the contract with #108). Nothing here can post an entry: there is no method for it.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
from typing import TYPE_CHECKING, Any, Protocol

if TYPE_CHECKING:  # import_job imports Job from here, so these are for the types only
    from .import_job import ImportBatch
    from .imports import ParseResult

MAX_ATTEMPTS = 3


@dataclass(frozen=True)
class Job:
    id: str
    company_id: str
    target_id: str  # the document id (an export: the period or the invoice; an import: the batch); ids only
    attempts: int  # already counted for this run
    type: str = "read_document"  # or export_pdf (#125), export_backup (#128), import_bank, import_excel (#155)
    export_kind: str | None = None  # export_pdf only: reports, invoice, vat_sales, vat_purchases or annual_pack


@dataclass(frozen=True)
class DocumentInfo:
    id: str
    storage_path: str


@dataclass(frozen=True)
class VatCode:
    id: str
    code: str
    kind: str  # output, input, reverse_charge, import, exempt, out_of_scope
    rate: Decimal | None  # percent, from vat_rates; None when the code has no single rate


@dataclass(frozen=True)
class Category:
    id: str | None  # None for a confirmed account that no category uses
    label_sq: str
    account_id: str
    account_code: str
    vat_code: VatCode | None


@dataclass(frozen=True)
class CompanyContext:
    """The company's own data, the only source of accounts and VAT codes."""

    vat_registered: bool
    own_business: bool  # an own-business company gets a plain question instead of "decide"
    safe_limit: Decimal | None
    categories: list[Category]  # active ones with direction 'in'
    posting_accounts: dict[str, str]  # purpose -> account id: payables, cash, bank, vat_input
    input_vat_codes: list[VatCode]  # kind 'input' with a rate valid on the document's date
    nui: str | None = None  # the company's own NUI: a bill issued under it is a sale, never a purchase (#214)


@dataclass(frozen=True)
class SupplierInfo:
    partner_id: str
    # What a person confirmed for this supplier the last time (supplier_rules, #356), if anything.
    confirmed_account_id: str | None = None
    confirmed_account_name: str = ""
    confirmed_category_id: str | None = None
    confirmed_vat_code_id: str | None = None


@dataclass(frozen=True)
class DraftLine:
    account_id: str
    debit: Decimal
    credit: Decimal
    description: str
    vat_code_id: str | None = None
    vat_role: str | None = None  # base or tax, set together with vat_code_id
    partner_id: str | None = None  # on the line that owes the supplier
    confidence: float | None = None


@dataclass(frozen=True)
class NewDraft:
    company_id: str
    document_id: str
    entry_date: date | None
    description: str
    partner_id: str | None
    category_id: str | None
    grp: str  # safe, decide, ask_owner
    reason: str  # Albanian, shown to the user
    question: str | None
    unbalanced_reason: str | None  # set when there are no lines
    ai_fields: dict[str, Any]  # what the model read, with confidence per field
    lines: list[DraftLine] = field(default_factory=list)
    model_version: str = ""


class Repository(Protocol):
    def claim_next_job(self) -> Job | None:
        """Take the next queued job of a type this worker runs (FOR UPDATE SKIP LOCKED), mark it running."""

    def get_document(self, job: Job) -> DocumentInfo | None: ...

    def load_context(self, job: Job, on_date: date) -> CompanyContext: ...

    def find_supplier(self, company_id: str, nui: str | None) -> SupplierInfo | None: ...

    def is_duplicate(self, company_id: str, nui: str | None, number: str | None, gross: Decimal | None) -> bool: ...

    def reserve_usage(self, company_id: str, daily_limit: int) -> bool:
        """Count one AI read for today. False when the company is at its daily limit."""

    def complete_job(self, job: Job, draft: NewDraft) -> None:
        """In ONE transaction: the draft, its lines, the ai_decisions row, job done, document waiting."""

    def fail_job(self, job: Job, error_code: str, *, retry: bool) -> None:
        """Job back to queued (retry) or failed, with a code and never a message."""

    def export_data(self, job: Job) -> dict[str, Any]:
        """What an export_pdf job prints, from `export_pdf_data`, `vat_book_pdf_data` for a VAT book, or
        `annual_pack_pdf_data` for a year's pack (only for this running job)."""

    def backup_data(self, job: Job) -> dict[str, Any]:
        """Every company table and the chain, from `backup_data` (only for this running job)."""

    def complete_export(self, job: Job) -> None:
        """The PDF or the backup is in Storage: the job is done."""

    def import_batch(self, job: Job) -> ImportBatch | None:
        """The batch an import job reads: id, company and kind."""

    def start_import(self, job: Job) -> bool:
        """Batch to reading, only from uploading or reading. False when it is past that."""

    def complete_import(self, job: Job, result: ParseResult) -> bool:
        """In ONE transaction: import_rows, the batch ready with its summary and hash, the job done."""
