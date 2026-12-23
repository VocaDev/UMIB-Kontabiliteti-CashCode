"""The export_pdf job: the reports of a month, a posted invoice, a VAT book of a month, or the annual pack
of a year, as a PDF in the bucket "exports".

The database picks the data (`export_pdf_data`, `vat_book_pdf_data` or `annual_pack_pdf_data`, for one
running job only); this module lays it out.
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

    def row(self, label: str, amounts: list[str], bold: bool = False, widths: int = 14, chars: int | None = None) -> None:
        first, *rest = wrap(label, chars or (60 if len(amounts) <= 1 else 38))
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
    for line in wrap(company.get("address") or "", 90):
        doc.text(MARGIN, page.next(), line)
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


# The annual pack (#238). The policy texts are those of the "Shënimet" tab (src/messages/sq.json,
# year.statement.policy.*); a test keeps the two the same.
POLICIES = {
    "notes.policy.basis": "Pasqyrat janë përgatitur nga librat e biznesit, sipas Ligjit nr. 06/L-032. Të ardhurat dhe shpenzimet "
                          "regjistrohen kur ndodhin, jo kur paguhen.",
    "notes.policy.currency": "Të gjitha shumat janë në euro.",
    "notes.policy.revenue": "Të ardhurat regjistrohen kur lëshohet fatura, pa TVSH.",
    "notes.policy.fixed_assets": "Pajisjet regjistrohen me koston e blerjes dhe amortizohen në pjesë të barabarta, çdo muaj, "
                                 "gjatë jetës së tyre të dobishme.",
    "notes.policy.inventory": "Malli regjistrohet me koston e blerjes.",
    "notes.policy.receivables": "Shumat që klientët i kanë borxh biznesit tregohen sa janë të papaguara, pa zbritje për borxhe "
                                "të dyshimta.",
    "notes.policy.vat": "Kur biznesi është i regjistruar në TVSH, TVSH-ja e zbritshme nuk hyn në shpenzime. Ajo tregohet si kërkesë "
                        "ose detyrim ndaj ATK-së.",
}
ACTIVITIES = [("operating", "Veprimtaritë operative"), ("investing", "Veprimtaritë investuese"),
              ("financing", "Veprimtaritë financuese")]
EQUITY_LINES = {
    "opening": "Kapitali në fillim të vitit", "result": "Fitimi (humbja) i vitit", "new_capital": "Kapital i ri nga pronarët",
    "withdrawals": "Tërheqje, dividendë dhe ndryshime të tjera", "closing": "Kapitali në fund të vitit",
}
NOTE_TABLES = [("fixed_assets", "Pajisjet dhe asetet e tjera fikse"), ("receivables", "Kërkesat ndaj klientëve"),
               ("payables", "Detyrimet ndaj furnitorëve")]


def annual_pack_pdf(data: dict[str, Any]) -> bytes:
    """The five statements of a year, each on its own page, this year beside last year, then the signature."""
    year, company = int(data["year"]), data["company"]
    doc = Document(f"Pasqyrat vjetore {year}")
    page = Page(doc)
    years = [str(year), str(year - 1)]

    def pair(row: dict[str, Any]) -> tuple[Decimal, Decimal]:
        return Decimal(row["amount"]), Decimal(row["prior"])

    def two(label: str, values: tuple[Decimal, Decimal], bold: bool = False) -> None:
        page.row(label, [money(value) for value in values], bold=bold, chars=60)

    def last(label: str, values: tuple[Decimal, Decimal]) -> None:
        """The figure a statement ends on, under a line."""
        page.next(3)
        page.rule()
        two(label, values, bold=True)

    def lines(rows: list[dict[str, Any]], kind: str) -> tuple[Decimal, Decimal]:
        """The accounts of one kind and their total."""
        total = (ZERO, ZERO)
        for row in rows:
            if row["kind"] == kind:
                values = pair(row)
                two(f"{row['code']} {row['name']}", values)
                total = (total[0] + values[0], total[1] + values[1])
        return total

    def only(rows: list[dict[str, Any]], kind: str) -> tuple[Decimal, Decimal]:
        return next(pair(row) for row in rows if row["kind"] == kind)

    def statement(title: str, when: str) -> None:
        if doc.pages[-1]:
            doc.new_page()
        _header(doc, page, title, company)
        doc.text(MARGIN, page.next(), when)
        closed = data.get("closed_on")
        doc.text(MARGIN, page.next(), f"Viti {year} u mbyll më {date_sq(closed)}. Shumat janë në euro." if closed
                 else f"Projekt: viti {year} nuk është mbyllur ende, prandaj shifrat mund të ndryshojnë. Shumat janë në euro.")
        page.next(6)

    def add(a: tuple[Decimal, Decimal], b: tuple[Decimal, Decimal]) -> tuple[Decimal, Decimal]:
        return a[0] + b[0], a[1] + b[1]

    span = f"Për vitin nga 01.01.{year} deri më 31.12.{year}, krahasuar me vitin {year - 1}"

    balance = data["balance"]
    statement("1. Bilanci i gjendjes", f"Më 31.12.{year}, krahasuar me 31.12.{year - 1}")
    page.row("Pasuritë", years, bold=True)
    two("Pasuritë gjithsej", lines(balance, "asset"), bold=True)
    page.heading("Detyrimet", 9)
    liabilities = lines(balance, "liability")
    two("Detyrimet gjithsej", liabilities, bold=True)
    page.heading("Kapitali", 9)
    equity = lines(balance, "equity")
    result = only(balance, "result")
    if any(result):  # after the close it is inside 3400
        two("Fitimi (humbja) ende i pambyllur", result)
    equity = add(equity, result)
    two("Kapitali gjithsej", equity, bold=True)
    last("Detyrimet dhe kapitali gjithsej", add(liabilities, equity))

    income = data["income"]
    statement("2. Pasqyra e të ardhurave", span)
    page.row("Të ardhurat", years, bold=True)
    two("Të ardhurat gjithsej", lines(income, "revenue"), bold=True)
    page.heading("Shpenzimet", 9)
    two("Shpenzimet gjithsej", lines(income, "expense"), bold=True)
    last("Fitimi (humbja) i vitit", only(income, "result"))

    cash = data["cash"]
    statement("3. Pasqyra e rrjedhës së parasë", span)
    page.row("", years, bold=True)
    two("Paraja në fillim të vitit", only(cash, "opening"), bold=True)
    for kind, label in ACTIVITIES:
        page.heading(label, 9)
        two(f"Gjithsej: {label.lower()}", lines(cash, kind), bold=True)
    last("Paraja në fund të vitit (banka dhe arka)", only(cash, "closing"))

    statement("4. Pasqyra e ndryshimeve në kapital", span)
    page.row("", years, bold=True)
    for kind, label in EQUITY_LINES.items():
        values = only(data["equity"], kind)
        if kind == "closing":
            last(label, values)
        else:
            two(label, values, bold=kind == "opening")

    notes = data["notes"]
    statement("5. Shënimet", span)
    page.heading("Si janë përgatitur pasqyrat", 10)
    for row in notes:
        if row["section"] == "policy":
            for text in wrap(POLICIES[row["key"]], 105):
                doc.text(MARGIN, page.next(12), text)
            page.next(4)
    for section, label in NOTE_TABLES:
        rows = [row for row in notes if row["section"] == section]
        page.heading(label, 10)
        if not rows:
            doc.text(MARGIN, page.next(), "Nuk ka asnjë shumë në këto dy vite.")
            continue
        fields = ("prior", "opening", "movement", "closing")
        page.row("Llogaria", [f"Fundi {year - 1}", "Fillimi", "Ndryshimi", f"Fundi {year}"], bold=True)
        for row in rows:
            page.row(f"{row['code']} {row['name']}", [money(Decimal(row[field])) for field in fields])
        page.row("Gjithsej", [money(sum((Decimal(row[field]) for row in rows), ZERO)) for field in fields], bold=True)

    if doc.y - 120 < MARGIN:  # the signature stays in one piece
        doc.new_page()
    page.heading("Për kompaninë", 10)
    for label in ("Drejtori (emri dhe mbiemri)", "Nënshkrimi", "Data"):
        y = page.next(28)
        doc.text(MARGIN, y, label)
        doc.rule(MARGIN + 150, y - 2, MARGIN + 370, y - 2)
    ids = f", NUI {company['nui']}" if company.get("nui") else ""
    doc.footers(f"{company.get('name') or ''}{ids}. Pasqyrat vjetore {year}")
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
        layout = {"reports": reports_pdf, "annual_pack": annual_pack_pdf, **dict.fromkeys(VAT_BOOKS, vat_book_pdf)}
        pdf = layout.get(kind, invoice_pdf)(data)
    except Exception:  # noqa: BLE001 - the same data would fail again
        return fail("render_failed", False)
    try:
        files.upload(f"exports/{job.company_id}/{job.id}", pdf, "application/pdf")
    except Exception:  # noqa: BLE001 - any storage problem is a retry
        return fail("upload_failed", True)
    repo.complete_export(job)
    log.info("job %s done: %d bytes", job.id, len(pdf))
