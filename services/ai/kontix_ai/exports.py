"""The export_pdf job: the reports of a month, a posted invoice, or a VAT book of a month, as a PDF in
the bucket "exports".

The database picks the data (`export_pdf_data` or `vat_book_pdf_data`, for one running job only); this
module lays it out.
Amounts are Decimal, read from text, never floats. The reports follow the Raportet screen
(src/modules/ledger/figures.ts): revenue is credit - debit, expenses debit - credit, and the balance
sheet reads the closing balances. The labels are Albanian, the language of ATK's forms.
"""

from __future__ import annotations

import calendar
import logging
import textwrap
from dataclasses import dataclass
from decimal import Decimal
from typing import Any, Callable, Protocol

from .pdf import MARGIN, PAGE_WIDTH, Document
from .repository import MAX_ATTEMPTS, Job

log = logging.getLogger("kontix_ai.exports")

MONTHS = ["janar", "shkurt", "mars", "prill", "maj", "qershor", "korrik", "gusht", "shtator", "tetor", "nëntor", "dhjetor"]
RIGHT = PAGE_WIDTH - MARGIN
ZERO = Decimal("0")


def money(value: Decimal) -> str:
    """1234.5 -> "1 234,50", as the app shows amounts (exact, 2 decimals)."""
    sign = "-" if value < 0 else ""
    whole, cents = f"{abs(value):.2f}".split(".")
    groups = []
    while whole:
        groups.insert(0, whole[-3:])
        whole = whole[:-3]
    return f"{sign}{' '.join(groups)},{cents}"


def number(value: Decimal, decimals: int = 0) -> str:
    """A quantity or a price: no trailing zeros beyond `decimals`, with a decimal comma."""
    text = f"{value:f}"
    if "." in text:
        whole, fraction = text.split(".")
        fraction = fraction.rstrip("0").ljust(decimals, "0")
        return f"{whole},{fraction}" if fraction else whole
    return f"{text},{'0' * decimals}" if decimals else text


def date_sq(iso: str | None) -> str:
    if not iso:
        return ""
    year, month, day = iso[:10].split("-")
    return f"{day}.{month}.{year}"


def wrap(text: str | None, chars: int) -> list[str]:
    """The whole text on as many lines as it needs. Capitals are wider, so fewer of them fit."""
    text = text or ""
    if sum(ch.isupper() for ch in text) > len(text) / 2:
        chars = chars * 4 // 5
    return textwrap.wrap(text, chars) or [""]


class Page:
    """Writes rows top to bottom and starts a new page when one is full."""

    def __init__(self, doc: Document) -> None:
        self.doc = doc

    def next(self, height: float = 14) -> float:
        if self.doc.y - height < MARGIN:
            self.doc.new_page()
        self.doc.y -= height
        return self.doc.y

    def heading(self, text: str, size: float = 12) -> None:
        self.doc.text(MARGIN, self.next(size + 12), text, size, "bold")
        self.next(4)

    def row(self, label: str, amounts: list[str], bold: bool = False, widths: int = 14) -> None:
        first, *rest = wrap(label, 60 if len(amounts) <= 1 else 38)
        font = "bold" if bold else "regular"
        y = self.next()
        self.doc.text(MARGIN, y, first, 9, font)
        for i, value in enumerate(reversed(amounts)):
            self.doc.amount(RIGHT - i * widths * 5.4, y, value)
        for line in rest:  # under the label only; the amounts stay beside its first line
            self.doc.text(MARGIN, self.next(11), line, 9, font)

    def rule(self) -> None:
        y = self.next(4) + 2
        self.doc.rule(MARGIN, y, RIGHT, y)


@dataclass(frozen=True)
class Account:
    code: str
    name: str
    type: str
    opening: Decimal
    debit: Decimal
    credit: Decimal
    closed: Decimal = ZERO  # debit - credit of the year's closing entry, part of debit and credit

    @property
    def closing(self) -> Decimal:
        return self.opening + self.debit - self.credit


def _header(doc: Document, page: Page, title: str, company: dict[str, Any]) -> None:
    page.heading(company.get("name") or "", 14)
    ids = [f"NUI {company['nui']}" if company.get("nui") else "", f"Nr. TVSH {company['vat_number']}" if company.get("vat_number") else ""]
    doc.text(MARGIN, page.next(), "   ".join(part for part in ids if part))
    page.heading(title, 12)


def reports_pdf(data: dict[str, Any]) -> bytes:
    """Pasqyra e të ardhurave of the month, Bilanci i gjendjes at its last day, and the trial balance."""
    year, month = int(data["year"]), int(data["month"])
    period = f"{MONTHS[month - 1]} {year}"
    last_day = f"{calendar.monthrange(year, month)[1]:02d}.{month:02d}.{year}"
    accounts = [Account(a["code"], a["name"], a["type"], Decimal(a["opening"]), Decimal(a["debit"]), Decimal(a["credit"]),
                        Decimal(a.get("closed", "0")))
                for a in data["accounts"]]
    doc = Document(f"Raportet {period}")
    page = Page(doc)
    _header(doc, page, f"Raportet, {period}", data["company"])
    if data.get("read_at"):  # "05.11.2026 10:30", when the worker read the books
        day, time = data["read_at"].split(" ")
        doc.text(MARGIN, page.next(), f"Shifrat janë të datës {day}, ora {time}.")

    def group(kind: str, amount_of: Callable[[Account], Decimal]) -> Decimal:
        total = ZERO
        for account in accounts:
            amount = amount_of(account)
            if account.type == kind and amount != 0:
                page.row(f"{account.code} {account.name}", [money(amount)])
                total += amount
        return total

    page.heading(f"Pasqyra e të ardhurave, {period}", 11)
    # Without the closing entry: it isn't activity of December. The balance sheet and the trial balance keep it.
    revenue = group("revenue", lambda a: a.credit - a.debit + a.closed)
    page.row("Të ardhurat gjithsej", [money(revenue)], bold=True)
    expenses = group("expense", lambda a: a.debit - a.credit - a.closed)
    page.row("Shpenzimet gjithsej", [money(expenses)], bold=True)
    page.rule()
    page.row("Fitimi (humbja) i muajit", [money(revenue - expenses)], bold=True)

    page.heading(f"Bilanci i gjendjes, më {last_day}", 11)
    assets = group("asset", lambda a: a.closing)
    page.row("Pasuritë gjithsej", [money(assets)], bold=True)
    liabilities = group("liability", lambda a: -a.closing)
    page.row("Detyrimet gjithsej", [money(liabilities)], bold=True)
    equity = group("equity", lambda a: -a.closing)
    current = -sum((a.closing for a in accounts if a.type in ("revenue", "expense")), ZERO)
    page.row("Fitimi i pambyllur në kapital", [money(current)])
    page.rule()
    page.row("Kapitali gjithsej", [money(equity + current)], bold=True)

    page.heading(f"Bilanci vërtetues, {period}", 11)
    page.row("Llogaria", ["Saldo fill.", "Debi", "Kredi", "Saldo përf."], bold=True)
    for account in accounts:
        page.row(f"{account.code} {account.name}",
                 [money(account.opening), money(account.debit), money(account.credit), money(account.closing)])
    page.rule()
    total = [sum((getattr(a, field) for a in accounts), ZERO) for field in ("opening", "debit", "credit", "closing")]
    page.row("Gjithsej", [money(value) for value in total], bold=True)
    return doc.to_bytes()


def invoice_pdf(data: dict[str, Any]) -> bytes:
    invoice, partner, company = data["invoice"], data["partner"], data["company"]
    sales = invoice["kind"] == "sales"
    doc = Document(f"Fatura {invoice['number']}")
    page = Page(doc)
    _header(doc, page, f"{'Faturë shitjeje' if sales else 'Faturë blerjeje'} {invoice['number']}", company)
    doc.text(MARGIN, page.next(), f"Data e lëshimit: {date_sq(invoice['issue_date'])}")
    if invoice.get("due_date"):
        doc.text(MARGIN, page.next(), f"Afati i pagesës: {date_sq(invoice['due_date'])}")
    page.heading("Blerësi" if sales else "Shitësi", 10)
    for part in (partner.get("name"), partner.get("address"),
                 f"NUI {partner['nui']}" if partner.get("nui") else None,
                 f"Nr. TVSH {partner['vat_number']}" if partner.get("vat_number") else None):
        if part:
            for line in wrap(part, 90):
                doc.text(MARGIN, page.next(), line)

    page.heading("Artikujt", 10)
    page.row("Përshkrimi", ["Sasia", "Çmimi", "TVSH %", "Neto", "TVSH"], bold=True, widths=12)
    for line in data["lines"]:
        rate = number(Decimal(line["vat_rate"])) if line.get("vat_rate") is not None else "-"
        page.row(line["description"], [number(Decimal(line["quantity"])), number(Decimal(line["unit_price"]), 2), rate,
                                       money(Decimal(line["net"])), money(Decimal(line["vat"]))], widths=12)
    page.rule()
    page.row("Neto gjithsej", [money(Decimal(invoice["net_total"]))])
    page.row("TVSH gjithsej", [money(Decimal(invoice["vat_total"]))])
    page.row("Për t'u paguar (EUR)", [money(Decimal(invoice["gross_total"]))], bold=True)
    return doc.to_bytes()


# ATK's columns in ATK's order and the special codes of column 4, as the CSV and Excel files have them
# (src/modules/exports/books.ts). tests/fixtures/vat-books.json checks both sides with the same rows.
VAT_BOOKS: dict[str, tuple[str, list[str], list[tuple[tuple[str, ...], str]]]] = {
    "vat_sales": (
        "Libri i shitjeve",
        ["c9", "c10a", "c10b", "c10c", "c10", "c11", "c12", "c16", "c20", "c24", "c28", "k1",
         "c14", "c18", "c22", "c26", "k2", "c30"],
        [(("c28",), "6"), (("c11",), "3"), (("c10a",), "2"), (("c24",), "4"), (("c26",), "5")],
    ),
    "vat_purchases": (
        "Libri i blerjeve",
        ["c31", "c32", "c33", "c34", "c35", "c39", "c43", "c47", "c53", "c57", "c61", "c65", "k1",
         "c37", "c41", "c45", "c49", "c51", "c55", "c59", "c63", "k2", "c67"],
        [(("c65",), "11"), (("c35", "c37", "c39", "c41"), "8"), (("c61",), "9"), (("c63",), "10")],
    ),
}
# The text columns of a book on a landscape page: where each starts and how many characters fit.
_BOOK_TEXT = [("Data", MARGIN, 12), ("Nr. i faturës", MARGIN + 48, 15), ("Partneri", MARGIN + 118, 34),
              ("NUI", MARGIN + 270, 11), ("Nr. TVSH", MARGIN + 318, 11)]
_PER_LINE = 6  # amounts beside the text columns; a book with more columns goes on under them
_STEP = 62


def _book_code(row: dict[str, Any], codes: list[tuple[tuple[str, ...], str]]) -> str:
    """Column 4: the partner's NUI, or ATK's special code for a row of that kind."""
    if row.get("partner_nui"):
        return str(row["partner_nui"])
    return next((code for columns, code in codes if any(Decimal(row.get(c) or "0") != 0 for c in columns)), "")


def vat_book_pdf(data: dict[str, Any]) -> bytes:
    """Libri i shitjeve or Libri i blerjeve of a month, a row per document, with the total of each column.

    A column with no amount in the month isn't printed, so the others stay readable; the total VAT
    (column 30 or 67) always is.
    """
    name, columns, codes = VAT_BOOKS[data["kind"]]
    rows = data["rows"]
    title = f"{name}, {MONTHS[int(data['month']) - 1]} {data['year']}"
    amounts = [{c: Decimal(row.get(c) or "0") for c in columns} for row in rows]
    shown = [c for c in columns if c == columns[-1] or any(values[c] != 0 for values in amounts)]
    blocks = [shown[i:i + _PER_LINE] for i in range(0, len(shown), _PER_LINE)]
    doc = Document(title, landscape=True)
    page = Page(doc)
    right = doc.width - MARGIN

    def line(texts: list[list[str]], values: list[list[str]], font: str = "regular") -> None:
        for i in range(max(len(values), *(len(text) for text in texts))):
            y = page.next(11)
            for (_, x, _chars), text in zip(_BOOK_TEXT, texts):
                if i < len(text):
                    doc.text(x, y, text[i], 7.5, font)
            for j, value in enumerate(reversed(values[i] if i < len(values) else [])):
                doc.amount(right - j * _STEP, y, value, 7)

    def rule() -> None:
        y = page.next(4) + 1
        doc.rule(MARGIN, y, right, y)

    def head() -> None:
        # ATK's column names: 9, 10a, …, K1, …, and each block lines up with its amounts below.
        line([[label] for label, _, _ in _BOOK_TEXT], [[c.upper() if c[0] == "k" else c[1:] for c in block] for block in blocks], "bold")
        rule()

    def room(lines: int) -> None:
        """A row stays whole: it goes to a new page, under the header, when it doesn't fit on this one."""
        if doc.y - lines * 11 - 8 < MARGIN:
            doc.new_page()
            head()

    _header(doc, page, title, data["company"])
    doc.text(MARGIN, page.next(), "Numrat e kolonave janë ata të librit të ATK-së. Kolonat pa shuma nuk shtypen.", 8)
    page.next(6)
    head()
    if not rows:
        doc.text(MARGIN, page.next(12), "Nuk ka asnjë dokument me TVSH në këtë muaj.", 8)
    for row, values in zip(rows, amounts):
        cells = [date_sq(row["entry_date"]), row.get("document_no"), row.get("partner_name"), _book_code(row, codes), row.get("partner_vat_number")]
        texts = [wrap(cell, chars) for cell, (_, _, chars) in zip(cells, _BOOK_TEXT)]
        room(max(len(blocks), *(len(text) for text in texts)))
        line(texts, [[money(values[c]) for c in block] for block in blocks])
        page.next(3)
    room(len(blocks) + 1)
    rule()
    totals = {c: sum((values[c] for values in amounts), ZERO) for c in shown}
    line([["Gjithsej"]], [[money(totals[c]) for c in block] for block in blocks], "bold")
    return doc.to_bytes()


class ExportRepository(Protocol):
    def export_data(self, job: Job) -> dict[str, Any]: ...

    def complete_export(self, job: Job) -> None: ...

    def fail_job(self, job: Job, error_code: str, *, retry: bool) -> None: ...


class FileUpload(Protocol):
    def upload(self, storage_path: str, data: bytes, content_type: str) -> None: ...


def process_export(job: Job, repo: ExportRepository, files: FileUpload) -> None:
    """Make the PDF and put it at exports/{company_id}/{job_id}. Errors are codes, never document data."""

    def fail(code: str, retry: bool) -> None:
        will_retry = retry and job.attempts < MAX_ATTEMPTS
        log.info("job %s %s (%s)", job.id, "requeued" if will_retry else "failed", code)
        repo.fail_job(job, code, retry=will_retry)

    try:
        data = repo.export_data(job)
    except Exception:  # noqa: BLE001 - the database may come back; its text is not logged
        return fail("export_data_failed", True)
    try:
        kind = data.get("kind")
        pdf = reports_pdf(data) if kind == "reports" else vat_book_pdf(data) if kind in VAT_BOOKS else invoice_pdf(data)
    except Exception:  # noqa: BLE001 - the same data would fail again
        return fail("render_failed", False)
    try:
        files.upload(f"exports/{job.company_id}/{job.id}", pdf, "application/pdf")
    except Exception:  # noqa: BLE001 - any storage problem is a retry
        return fail("upload_failed", True)
    repo.complete_export(job)
    log.info("job %s done: %d bytes", job.id, len(pdf))
