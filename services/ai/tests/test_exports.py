"""The export_pdf job: the PDF writer, the two layouts, and the job with a fake repository and store.

The PDFs are read back with pypdf (already a dependency), so the tests check what a reader sees.
No database and no Storage.
"""

from __future__ import annotations

import io
import json
from dataclasses import replace
from decimal import Decimal
from pathlib import Path
from typing import Any

import pypdf
import pytest

from kontix_ai.config import Settings
from kontix_ai.exports import POLICIES, VAT_BOOKS, annual_pack_pdf, date_sq, invoice_pdf, money, number, process_export, reports_pdf, vat_book_pdf
from kontix_ai.jobs import run_pass
from kontix_ai.pdf import Document, encode
from kontix_ai.repository import MAX_ATTEMPTS, Job

COMPANY = {"name": "Furra A (Sh.p.k.)", "nui": "810000000", "vat_number": "330000000"}
REPORTS = {
    "kind": "reports", "company": COMPANY, "year": 2026, "month": 10,
    "accounts": [
        {"code": "2410", "name": "Klientët vendorë", "type": "asset", "opening": "0", "debit": "118.00", "credit": "0.00"},
        {"code": "2610", "name": "Banka", "type": "asset", "opening": "1000.00", "debit": "0", "credit": "0"},
        {"code": "3100", "name": "Kapitali", "type": "equity", "opening": "-950.00", "debit": "0", "credit": "0"},
        {"code": "4720", "name": "TVSH e pagueshme", "type": "liability", "opening": "0", "debit": "0.00", "credit": "18.00"},
        {"code": "6400", "name": "Karburanti", "type": "expense", "opening": "0", "debit": "30.00", "credit": "0"},
        {"code": "7010", "name": "Shitja e produkteve", "type": "revenue", "opening": "-50.00", "debit": "0.00", "credit": "100.00"},
        {"code": "4010", "name": "Furnitorët", "type": "liability", "opening": "0", "debit": "0", "credit": "30.00"},
    ],
}
INVOICE = {
    "kind": "invoice", "company": COMPANY,
    "invoice": {"kind": "sales", "number": "SH-2026-0001", "issue_date": "2026-10-05", "due_date": "2026-10-20",
                "net_total": "1100.00", "vat_total": "180.00", "gross_total": "1280.00"},
    "partner": {"name": "Klienti Alfa", "nui": "810000001", "vat_number": None, "address": "Rr. Çamëria, Mitrovicë"},
    "lines": [
        {"description": "Bukë (e zezë)", "quantity": "2.000", "unit_price": "50.0000", "vat_rate": "18.00", "net": "100.00", "vat": "18.00"},
        {"description": "Karburant", "quantity": "719.942", "unit_price": "1.3890", "vat_rate": "18.00", "net": "1000.00", "vat": "162.00"},
    ],
}


def text_of(pdf: bytes) -> str:
    reader = pypdf.PdfReader(io.BytesIO(pdf))
    return "\n".join(page.extract_text(extraction_mode="layout") for page in reader.pages)


def test_the_writer_makes_a_valid_pdf_with_albanian_letters() -> None:
    doc = Document("Provë (ë)")
    doc.text(50, 800, "Çelësi i Ëndrrave: 1 234,56 € \\ (kllapa)", 12, "bold")
    doc.amount(545, 780, "-18,00")
    doc.rule(50, 770, 545, 770)
    doc.new_page()
    doc.text(50, 800, "Faqja 2")
    pdf = doc.to_bytes()
    assert pdf.startswith(b"%PDF-1.4") and pdf.rstrip().endswith(b"%%EOF")
    reader = pypdf.PdfReader(io.BytesIO(pdf), strict=True)
    assert len(reader.pages) == 2 and reader.metadata.title == "Provë (ë)"
    assert "Çelësi i Ëndrrave: 1 234,56 € \\ (kllapa)" in reader.pages[0].extract_text()
    assert "-18,00" in reader.pages[0].extract_text()


def test_text_is_escaped_and_letters_outside_winansi_are_replaced() -> None:
    assert encode("a(b)c\\") == b"a\\(b\\)c\\\\"
    assert encode("−1 234\nx") == b"-1 234 x"
    assert encode("日") == b"?"


def test_amounts_dates_and_quantities_are_exact() -> None:
    assert [money(Decimal(v)) for v in ("0", "1234.5", "-1234567.891", "999.995")] == [
        "0,00", "1 234,50", "-1 234 567,89", "1 000,00"]  # Decimal rounds half to even; inputs have 2 decimals
    assert [number(Decimal("2.000")), number(Decimal("719.942")), number(Decimal("50.0000"), 2), number(Decimal("1.3890"), 2)] == [
        "2", "719,942", "50,00", "1,389"]
    assert number(Decimal("3"), 2) == "3,00"
    assert date_sq("2026-10-05") == "05.10.2026" and date_sq(None) == ""


def test_reports_have_the_three_statements_with_the_screen_s_figures() -> None:
    text = text_of(reports_pdf(REPORTS))
    assert "Furra A (Sh.p.k.)" in text and "NUI 810000000" in text and "Raportet, tetor 2026" in text
    lines = [" ".join(line.split()) for line in text.splitlines()]
    # Pasqyra e të ardhurave of October: revenue 100 (credit - debit), expenses 30 (debit - credit)
    assert "Pasqyra e të ardhurave, tetor 2026" in text
    assert "7010 Shitja e produkteve 100,00" in lines and "6400 Karburanti 30,00" in lines
    assert "Fitimi (humbja) i muajit 70,00" in lines
    # Bilanci i gjendjes at the last day: assets 1 118, liabilities 48, equity 950 + the unclosed
    # profit 120 (September's 50 and October's 70), as figures.ts counts it
    assert "Bilanci i gjendjes, më 31.10.2026" in text
    assert "Pasuritë gjithsej 1 118,00" in lines and "Detyrimet gjithsej 48,00" in lines
    assert "Fitimi i pambyllur në kapital 120,00" in lines and "Kapitali gjithsej 1 070,00" in lines
    assert "Bilanci vërtetues, tetor 2026" in text


def test_reports_say_from_when_their_figures_are() -> None:
    assert "Shifrat janë të datës 05.11.2026, ora 10:30." in text_of(reports_pdf(dict(REPORTS, read_at="05.11.2026 10:30")))
    assert "Shifrat janë" not in text_of(reports_pdf(REPORTS))


def test_the_trial_balance_adds_up() -> None:
    text = text_of(reports_pdf(REPORTS)).splitlines()
    total = next(line for line in reversed(text) if line.strip().startswith("Gjithsej"))
    # opening 0 (1000 - 950 - 50), debit 148, credit 148, closing 0
    assert total.split()[1:] == ["0,00", "148,00", "148,00", "0,00"]


def test_december_s_income_leaves_the_closing_entry_out() -> None:
    # 120 000 of revenue in the year, 10 000 of it in December; the closing entry moved it all to 3400.
    december = dict(REPORTS, month=12, accounts=[
        {"code": "2610", "name": "Banka", "type": "asset", "opening": "110000.00", "debit": "10000.00", "credit": "0", "closed": "0"},
        {"code": "3400", "name": "Fitimi i mbajtur", "type": "equity", "opening": "0", "debit": "0.00", "credit": "120000.00", "closed": "-120000.00"},
        {"code": "7010", "name": "Shitja", "type": "revenue", "opening": "-110000.00", "debit": "120000.00", "credit": "10000.00", "closed": "120000.00"},
    ])
    lines = [" ".join(line.split()) for line in text_of(reports_pdf(december)).splitlines()]
    assert "7010 Shitja 10 000,00" in lines and "Fitimi (humbja) i muajit 10 000,00" in lines
    assert "Fitimi i pambyllur në kapital 0,00" in lines and "Kapitali gjithsej 120 000,00" in lines
    assert "7010 Shitja -110 000,00 120 000,00 10 000,00 0,00" in lines  # the trial balance keeps it


def test_a_long_report_goes_on_to_a_second_page() -> None:
    many = dict(REPORTS, accounts=[dict(REPORTS["accounts"][0], code=f"{2000 + i}") for i in range(80)])
    assert len(pypdf.PdfReader(io.BytesIO(reports_pdf(many))).pages) >= 2


def test_an_invoice_shows_the_partner_lines_and_totals() -> None:
    text = text_of(invoice_pdf(INVOICE))
    for part in ("Faturë shitjeje SH-2026-0001", "Data e lëshimit: 05.10.2026", "Afati i pagesës: 20.10.2026", "Blerësi",
                 "Klienti Alfa", "Rr. Çamëria, Mitrovicë", "NUI 810000001", "Bukë (e zezë)", "719,942", "1,389",
                 "1 000,00", "162,00", "Për t'u paguar (EUR)", "1 280,00"):
        assert part in text, part
    # The seller's address is printed only when the company has one
    assert "Agim Ramadani" not in text
    assert "Rr. Agim Ramadani 12, Prishtinë" in text_of(invoice_pdf(dict(INVOICE, company=dict(COMPANY, address="Rr. Agim Ramadani 12, Prishtinë"))))
    purchase = dict(INVOICE, invoice=dict(INVOICE["invoice"], kind="purchase", due_date=None))
    text = text_of(invoice_pdf(purchase))
    assert "Faturë blerjeje" in text and "Shitësi" in text and "Afati" not in text


def test_long_text_wraps_whole_and_the_amounts_stay_on_the_first_line() -> None:
    description = ("Mirëmbajtje mujore e sistemit dhe mbështetje teknike për arkën fiskale, "
                   "printerin e kuzhinës dhe rrjetin e lokalit, sipas kontratës nr. 14/2026")
    caps = "SHËRBIME KONSULENCE PËR KONTABILITET DHE RAPORTIM FINANCIAR VJETOR"
    address = "Rruga Mbretëresha Teutë, Ndërtesa B, hyrja e dytë, kati i tretë, zyra nr. 12, 40000 Mitrovicë, Kosovë"
    data = dict(INVOICE, partner=dict(INVOICE["partner"], address=address),
                lines=[dict(INVOICE["lines"][0], description=description), dict(INVOICE["lines"][1], description=caps)])
    pdf = invoice_pdf(data)
    lines = [" ".join(line.split()) for line in text_of(pdf).splitlines() if line.strip()]
    whole = " ".join(lines)
    assert "…" not in whole and address in whole
    first = next(i for i, line in enumerate(lines) if line.startswith("Mirëmbajtje"))
    assert lines[first].endswith(" 2 50,00 18 100,00 18,00")  # the amounts sit beside the first line
    second = next(i for i, line in enumerate(lines) if line.startswith("SHËRBIME"))
    assert lines[second].endswith(" 719,942 1,389 18 1 000,00 162,00")
    # every word of both descriptions is there, in order, on the lines of its own row
    assert " ".join([lines[first].removesuffix(" 2 50,00 18 100,00 18,00"), *lines[first + 1:second]]) == description
    assert len(lines[second].removesuffix(" 719,942 1,389 18 1 000,00 162,00")) <= 30  # capitals are wider
    assert all(word in whole for word in caps.split())

    name = "Të ardhurat nga shërbimet e mirëmbajtjes dhe të mbështetjes teknike për klientët vendorë"
    report = dict(REPORTS, accounts=[dict(REPORTS["accounts"][5], name=name)])
    text = " ".join(text_of(reports_pdf(report)).split())
    assert "…" not in text and all(word in text for word in name.split())


# The rows of both books and the total of each column. src/modules/exports/books.test.ts sums the Excel
# file of the same rows, so the PDF's totals are the Excel books' totals.
BOOKS = json.loads((Path(__file__).parent / "fixtures" / "vat-books.json").read_text(encoding="utf-8"))
BOOK_TITLES = {"vat_sales": "Libri i shitjeve, tetor 2026", "vat_purchases": "Libri i blerjeve, tetor 2026"}


def book(kind: str, rows: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    return {"kind": kind, "company": COMPANY, "year": 2026, "month": 10, "rows": BOOKS[kind]["rows"] if rows is None else rows}


def label(column: str) -> str:
    return column.upper() if column[0] == "k" else column[1:]


@pytest.mark.parametrize("kind", ["vat_sales", "vat_purchases"])
def test_a_vat_book_has_a_row_per_document_and_the_excel_books_totals(kind: str) -> None:
    pdf = vat_book_pdf(book(kind))
    box = pypdf.PdfReader(io.BytesIO(pdf)).pages[0].mediabox
    assert (box.width, box.height) == (842, 595)
    text = text_of(pdf)
    assert BOOK_TITLES[kind] in text and "Furra A (Sh.p.k.)" in text and "Nr. TVSH 330000000" in text
    lines = [line.split() for line in text.splitlines() if line.strip()]
    totals = BOOKS[kind]["totals"]
    shown = [c for c in VAT_BOOKS[kind][1] if c in totals]  # ATK's order, the empty columns left out
    head = next(i for i, words in enumerate(lines) if words[0] == "Data")
    last = next(i for i, words in enumerate(lines) if words[0] == "Gjithsej")
    span = -(-len(shown) // 6)  # six amounts on a line
    printed = lines[head][-len(shown[:6]):] + [word for words in lines[head + 1:head + span] for word in words]
    assert printed == [label(c) for c in shown]
    amounts = " ".join(word for words in lines[last:last + span] for word in words).removeprefix("Gjithsej ")
    assert amounts == " ".join(money(Decimal(totals[c])) for c in shown)
    for row, code in zip(BOOKS[kind]["rows"], BOOKS[kind]["codes"]):
        at = next(words for words in lines if row["document_no"] in words)
        assert at[0] == date_sq(row["entry_date"]) and (not code or code in at)


def test_the_vat_book_of_an_empty_month_says_so_and_totals_zero() -> None:
    text = text_of(vat_book_pdf(book("vat_sales", [])))
    assert "Nuk ka asnjë dokument me TVSH në këtë muaj." in text
    total = next(line for line in text.splitlines() if line.strip().startswith("Gjithsej"))
    assert total.split() == ["Gjithsej", "0,00"]


def test_a_long_vat_book_repeats_its_header_and_prints_every_document() -> None:
    row = dict(BOOKS["vat_sales"]["rows"][0], partner_name="Ndërmarrja për Prodhim, Tregti dhe Shërbime Çlirimi Sh.p.k. Mitrovicë")
    rows = [dict(row, document_no=f"SH-2026-{i:04d}") for i in range(1, 121)]
    reader = pypdf.PdfReader(io.BytesIO(vat_book_pdf(book("vat_sales", rows))))
    pages = [page.extract_text(extraction_mode="layout") for page in reader.pages]
    assert len(pages) >= 3 and all("Nr. i faturës" in page for page in pages)
    whole = "\n".join(pages)
    assert all(whole.count(r["document_no"]) == 1 for r in rows)
    assert money(Decimal("1234567.89") * 120) in whole


def test_every_column_of_a_vat_book_can_be_printed() -> None:
    columns = VAT_BOOKS["vat_purchases"][1]
    row = dict(BOOKS["vat_purchases"]["rows"][0], **{c: f"{i + 1}.01" for i, c in enumerate(columns)})
    words = text_of(vat_book_pdf(book("vat_purchases", [row]))).split()
    assert all(label(c) in words for c in columns)
    assert all(words.count(f"{i + 1},01") == 2 for i in range(len(columns)))  # its row and the total


# ---- The annual pack (#238). The same rows and totals are checked against the screen's in
# src/modules/reports/statements.test.ts.
PACK = json.loads((Path(__file__).parent / "fixtures" / "annual-pack.json").read_text(encoding="utf-8"))
STATEMENTS = ["1. Bilanci i gjendjes", "2. Pasqyra e të ardhurave", "3. Pasqyra e rrjedhës së parasë",
              "4. Pasqyra e ndryshimeve në kapital", "5. Shënimet"]


def test_the_annual_pack_has_the_five_statements_each_with_the_company_and_a_page_number() -> None:
    pages = [page.extract_text(extraction_mode="layout") for page in pypdf.PdfReader(io.BytesIO(annual_pack_pdf(PACK["data"]))).pages]
    assert len(pages) == 5
    for number, (page, title) in enumerate(zip(pages, STATEMENTS), start=1):
        assert title in page and page.count("Furra Dardania Sh.p.k.") == 2 and "NUI 810000238" in page
        assert "Pasqyrat vjetore 2026" in page and f"Faqja {number} nga 5" in page
    assert "Drejtori (emri dhe mbiemri)" in pages[4] and "Nënshkrimi" in pages[4]


@pytest.mark.parametrize(("label", "key"), [
    ("Pasuritë gjithsej", "total_assets"), ("Detyrimet gjithsej", "total_liabilities"), ("Kapitali gjithsej", "total_equity"),
    ("Detyrimet dhe kapitali gjithsej", "total_assets"), ("Të ardhurat gjithsej", "total_revenue"),
    ("Shpenzimet gjithsej", "total_expenses"), ("Fitimi (humbja) i vitit", "profit"),
    ("Gjithsej: veprimtaritë operative", "operating"), ("Gjithsej: veprimtaritë investuese", "investing"),
    ("Gjithsej: veprimtaritë financuese", "financing"), ("Paraja në fund të vitit (banka dhe arka)", "money"),
    ("Kapitali në fund të vitit", "total_equity"),
])
def test_the_annual_pack_s_totals_are_this_year_s_beside_last_year_s(label: str, key: str) -> None:
    rows = [" ".join(line.split()) for line in text_of(annual_pack_pdf(PACK["data"])).splitlines()]
    this_year, last_year = (money(Decimal(value)) for value in PACK["expected"][key])
    assert f"{label} {this_year} {last_year}" in rows


def test_the_annual_pack_says_whether_the_year_is_closed() -> None:
    assert "Projekt: viti 2026 nuk është mbyllur ende" in text_of(annual_pack_pdf(PACK["data"]))
    closed = text_of(annual_pack_pdf(dict(PACK["data"], closed_on="2027-01-12")))
    assert "Viti 2026 u mbyll më 12.01.2027." in closed and "Projekt" not in closed


def test_an_empty_year_still_has_five_statements_and_a_signature() -> None:
    zero = {"amount": "0.00", "prior": "0.00"}
    data = dict(PACK["data"], balance=[dict(zero, kind="result")], income=[dict(zero, kind="result")],
                cash=[dict(zero, kind="opening"), dict(zero, kind="closing")],
                equity=[dict(zero, kind=row["kind"]) for row in PACK["data"]["equity"]],
                notes=[row for row in PACK["data"]["notes"] if row["section"] == "policy"])
    text = text_of(annual_pack_pdf(data))
    assert "Faqja 5 nga 5" in text and text.count("Nuk ka asnjë shumë në këto dy vite.") == 3 and "Nënshkrimi" in text


def test_the_policies_are_the_ones_on_the_screen() -> None:
    messages = json.loads((Path(__file__).parents[3] / "src" / "messages" / "sq.json").read_text(encoding="utf-8"))
    assert POLICIES == {key: messages[f"year.statement.policy.{key.rsplit('.', 1)[1]}"] for key in POLICIES}
    assert {row["key"] for row in PACK["data"]["notes"] if row["section"] == "policy"} == set(POLICIES)


class Repo:
    def __init__(self, data: dict[str, Any] | Exception) -> None:
        self.data, self.done, self.failed = data, [], []
        self.queue: list[Job] = []

    def export_data(self, job: Job) -> dict[str, Any]:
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
        raise AssertionError("an export downloads nothing")


JOB = Job("job-1", "company-1", "period-1", 1, "export_pdf", "reports")


def test_the_job_saves_the_pdf_at_company_and_job_then_marks_it_done() -> None:
    repo, store = Repo(REPORTS), Store()
    process_export(JOB, repo, store)
    data, content_type = store.saved["exports/company-1/job-1"]
    assert data.startswith(b"%PDF") and content_type == "application/pdf"
    assert repo.done == ["job-1"] and repo.failed == []


@pytest.mark.parametrize(("data", "store", "code", "retry"), [
    (RuntimeError("db down"), Store(), "export_data_failed", True),
    ({"kind": "invoice", "company": COMPANY}, Store(), "render_failed", False),
    (REPORTS, Store(OSError("503")), "upload_failed", True),
])
def test_a_failure_is_a_code_and_only_passing_ones_are_retried(data: Any, store: Store, code: str, retry: bool) -> None:
    repo = Repo(data)
    process_export(JOB, repo, store)
    assert repo.failed == [("job-1", code, retry)] and repo.done == [] and store.saved == {}
    repo = Repo(data)
    process_export(replace(JOB, attempts=MAX_ATTEMPTS), repo, store)
    assert repo.failed == [("job-1", code, False)]  # the last attempt fails for good


@pytest.mark.parametrize("kind", ["vat_sales", "vat_purchases"])
def test_a_vat_book_job_saves_its_pdf(kind: str) -> None:
    repo, store = Repo(book(kind)), Store()
    process_export(replace(JOB, export_kind=kind), repo, store)
    assert repo.done == ["job-1"] and store.saved["exports/company-1/job-1"][0].startswith(b"%PDF")
    assert BOOK_TITLES[kind] in text_of(store.saved["exports/company-1/job-1"][0])


def test_an_annual_pack_job_saves_its_pdf() -> None:
    repo, store = Repo(PACK["data"]), Store()
    process_export(replace(JOB, export_kind="annual_pack"), repo, store)
    assert repo.done == ["job-1"] and "Faqja 5 nga 5" in text_of(store.saved["exports/company-1/job-1"][0])


def test_the_loop_sends_an_export_job_to_the_export_and_spends_no_ai_read() -> None:
    repo, store = Repo(INVOICE), Store()
    repo.queue = [replace(JOB, export_kind="invoice", target_id="invoice-1")]

    def extractor(data: bytes) -> Any:
        raise AssertionError("an export never calls the model")

    assert run_pass(repo, store, Settings(), extractor=extractor) == 1  # type: ignore[arg-type]
    assert repo.done == ["job-1"] and list(store.saved) == ["exports/company-1/job-1"]
