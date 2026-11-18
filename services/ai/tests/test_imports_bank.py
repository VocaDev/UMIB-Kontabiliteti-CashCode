"""Bank statements as CSV and .xlsx (#123). Camt.053 is in test_imports_camt.py."""

from __future__ import annotations

import csv
import io
import zipfile
from datetime import datetime
from pathlib import Path

import pytest
from openpyxl import Workbook

from kontix_ai.imports import ImportRefused, parse_bank_statement
from kontix_ai.imports import table as table_module

FIXTURES = Path(__file__).parent / "fixtures" / "imports"
HEADER = "Date;Description;Counterparty;Reference;Amount;Balance"


def fixture(name: str) -> bytes:
    return (FIXTURES / name).read_bytes()


def amounts(result) -> list[str]:
    return [r.fields["amount"] for r in result.rows]


def errors_by_row(result) -> dict[int, str]:
    return {e.row_no: e.code for e in result.errors}


def xlsx(rows: list[list]) -> bytes:
    wb = Workbook()
    ws = wb.active
    for row in rows:
        ws.append(row)
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()


# --- the sample files -------------------------------------------------------


def test_albanian_semicolon_file_with_bom_preamble_and_blank_line() -> None:
    data = fixture("bank_sq_semicolon.csv")
    assert data.startswith(b"\xef\xbb\xbf")  # a UTF-8 BOM
    result = parse_bank_statement(data)

    assert result.ok
    assert [r.row_no for r in result.rows] == [3, 4, 6, 7]  # physical lines: the preamble and the blank line count
    assert amounts(result) == ["-2.00", "-2.00", "1180.00", "-500.00"]
    assert [r.fields["booking_date"] for r in result.rows] == ["2026-11-02", "2026-11-02", "2026-11-03", "2026-11-04"]
    assert result.rows[3].fields["value_date"] == "2026-11-05"
    assert result.rows[2].fields["description"] == "Pagesë nga klienti"
    assert result.rows[2].fields["counterparty"] == "Liria Retailers"
    assert result.rows[2].fields["balance"] == "2176.00"
    assert all(isinstance(r.fields["amount"], str) for r in result.rows)
    assert result.summary["opening_balance"] == "1000.00"
    assert result.summary["closing_balance"] == "1676.00"
    assert result.summary["currency"] == "EUR"
    assert result.summary["line_count"] == 4


def test_two_equal_coffees_on_one_day_stay_two_lines() -> None:
    first, second = parse_bank_statement(fixture("bank_sq_semicolon.csv")).rows[:2]
    assert first.fields["amount"] == second.fields["amount"]
    assert first.fields["reference"] == second.fields["reference"]
    assert first.fields["line_hash"] != second.fields["line_hash"]


def test_same_file_twice_gives_the_same_hashes() -> None:
    a = [r.fields["line_hash"] for r in parse_bank_statement(fixture("bank_sq_semicolon.csv")).rows]
    b = [r.fields["line_hash"] for r in parse_bank_statement(fixture("bank_sq_semicolon.csv")).rows]
    assert a == b


def test_english_comma_file_newest_first_with_quoted_commas_and_thousands() -> None:
    result = parse_bank_statement(fixture("bank_en_comma_newest_first.csv"))

    assert result.ok
    assert [r.row_no for r in result.rows] == [2, 3, 4]
    assert amounts(result) == ["-48.10", "-86.40", "1234.50"]  # "1,234.50" is quoted and has a thousands comma
    assert result.rows[0].fields["description"] == 'Office "Lulet" supplies, paper'
    assert result.summary["order"] == "newest_first"
    assert result.summary["opening_balance"] == "5000.00"
    assert result.summary["closing_balance"] == "6100.00"
    assert (result.summary["from_date"], result.summary["to_date"]) == ("2026-11-01", "2026-11-09")


# --- odd formats ------------------------------------------------------------


def csv_with(delimiter: str, amount_cells: list[str] | None = None) -> bytes:
    cells = amount_cells or ["1.234,56", "-2,00"]
    lines = [["Date", "Description", "Reference", "Amount"]] + [["02.11.2026", f"line {i}", f"R{i}", c] for i, c in enumerate(cells)]
    return "\r\n".join(delimiter.join(f'"{c}"' if delimiter in c else c for c in line) for line in lines).encode()


@pytest.mark.parametrize("delimiter", [";", ",", "\t", "|"])
def test_the_delimiter_is_found_even_with_comma_decimals(delimiter: str) -> None:
    result = parse_bank_statement(csv_with(delimiter))
    assert result.ok
    assert amounts(result) == ["1234.56", "-2.00"]


def test_negative_formats() -> None:
    result = parse_bank_statement(csv_with(";", ["-12,30", "(12,30)", "12,30-", "−12,30", "+5,00"]))
    assert amounts(result) == ["-12.30", "-12.30", "-12.30", "-12.30", "5.00"]


def test_line_endings_and_encodings() -> None:
    text = "Date;Description;Amount\r\n02.11.2026;Pagesë për çmim;1,50\r\n"
    for data in (text.encode("utf-8"), b"\xef\xbb\xbf" + text.encode("utf-8"), text.encode("cp1250"), text.encode("utf-16"), text.replace("\r\n", "\n").encode()):
        result = parse_bank_statement(data)
        assert result.ok, data
        assert result.rows[0].fields["description"] == "Pagesë për çmim"
        assert result.rows[0].fields["amount"] == "1.50"


def test_debit_and_credit_columns_either_sign() -> None:
    data = "Data;Debi;Kredi\n02.11.2026;10,00;\n03.11.2026;-5,00;\n04.11.2026;;7,50\n".encode()
    result = parse_bank_statement(data)
    assert result.ok
    assert amounts(result) == ["-10.00", "-5.00", "7.50"]


def test_currency_column() -> None:
    result = parse_bank_statement(b"Date;Amount;Currency\n02.11.2026;5,00;eur\n")
    assert result.rows[0].fields["currency"] == "EUR"


# --- bad rows: reported with the line number, the rest still parsed ---------


def test_bad_rows_become_errors_with_line_numbers_and_the_good_rows_survive() -> None:
    data = (
        f"{HEADER}\n"
        "02.11.2026;ok;A;R1;5,00;\n"  # line 2: good
        "31.02.2026;bad date;A;R2;5,00;\n"  # 3
        "03.11.2026;bad amount;A;R3;five;\n"  # 4
        "03.11.2026;zero;A;R4;0,00;\n"  # 5
        "03.11.2026;empty;A;R5;;\n"  # 6
        "03.11.2026;1,2,3;A;R6;1,2,3;\n"  # 7
        "04.11.2026;good again;A;R7;-1.234,50;\n"  # 8
    ).encode()
    result = parse_bank_statement(data)

    assert errors_by_row(result) == {3: "bad_date", 4: "bad_amount", 5: "zero_amount", 6: "missing_amount", 7: "bad_amount"}
    assert [r.row_no for r in result.rows] == [2, 8]
    assert not result.ok
    assert result.errors[0].raw["booking_date"] == "31.02.2026"  # the cells as read, for the preview


def test_debit_and_credit_in_one_row_is_an_error() -> None:
    result = parse_bank_statement(b"Data;Debi;Kredi\n02.11.2026;1,00;2,00\n")
    assert errors_by_row(result) == {2: "both_in_out"}


def test_mixed_currencies_are_flagged() -> None:
    result = parse_bank_statement(b"Date;Amount;Currency\n02.11.2026;5,00;EUR\n03.11.2026;5,00;USD\n")
    assert errors_by_row(result) == {0: "mixed_currency"}


def test_running_balance_that_does_not_add_up_flags_the_line() -> None:
    data = f"{HEADER}\n02.11.2026;a;;;-2,00;98,00\n03.11.2026;b;;;-3,00;95,00\n04.11.2026;c;;;-4,00;80,00\n05.11.2026;d;;;-5,00;75,00\n".encode()
    result = parse_bank_statement(data)
    assert errors_by_row(result) == {4: "balance_mismatch"}  # 95 - 4 is 91, not 80
    assert [r.row_no for r in result.rows] == [2, 3, 5]


def test_to_import_rows_has_the_shape_of_the_import_rows_table() -> None:
    result = parse_bank_statement(f"{HEADER}\n02.11.2026;ok;;R1;5,00;\nnot a date;bad;;R2;5,00;\n".encode())
    rows = result.to_import_rows()
    assert [(r["row_no"], r["error_code"]) for r in rows] == [(2, None), (3, "bad_date")]
    assert rows[0]["fields"]["amount"] == "5.00"
    assert rows[1]["fields"]["raw"]["booking_date"] == "not a date"


# --- files that are refused as a whole --------------------------------------


@pytest.mark.parametrize("data, code", [(b"", "empty_file"), (b" \r\n \n", "empty_file"), (b"foo;bar\n1;2\n", "bad_header"), (b"Date;Description\n02.11.2026;x\n", "bad_header")])
def test_wrong_header_or_empty_file_is_refused(data: bytes, code: str) -> None:
    with pytest.raises(ImportRefused) as refused:
        parse_bank_statement(data)
    assert refused.value.code == code


def test_a_header_without_lines_is_refused() -> None:
    with pytest.raises(ImportRefused) as refused:
        parse_bank_statement(f"{HEADER}\n".encode())
    assert refused.value.code == "no_rows"


@pytest.mark.parametrize("cell", ["=1+1", "=HYPERLINK(\"http://x\",\"y\")", "@SUM(A1)", "+cmd|' /C calc'!A0", "-HYPERLINK(\"x\")", "  =1+1"])
def test_csv_with_a_formula_is_refused(cell: str) -> None:
    out = io.StringIO()
    csv.writer(out, delimiter=";").writerows([HEADER.split(";"), ["02.11.2026", cell, "", "R1", "5,00", ""]])
    with pytest.raises(ImportRefused) as refused:
        parse_bank_statement(out.getvalue().encode())
    assert refused.value.code == "formula_refused"


def test_a_minus_sign_in_text_is_not_a_formula() -> None:
    result = parse_bank_statement(f"{HEADER}\n02.11.2026;- pagesë;;R1;-5,00;\n".encode())
    assert result.ok


def test_old_xls_is_refused() -> None:
    with pytest.raises(ImportRefused) as refused:
        parse_bank_statement(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + b"0" * 100)
    assert refused.value.code == "unsupported_file"


def test_too_big_and_too_many_rows_are_refused(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(table_module, "MAX_BYTES", 50)
    with pytest.raises(ImportRefused) as refused:
        parse_bank_statement(csv_with(";"))
    assert refused.value.code == "file_too_large"
    monkeypatch.undo()
    monkeypatch.setattr(table_module, "MAX_ROWS", 2)
    with pytest.raises(ImportRefused) as refused:
        parse_bank_statement(csv_with(";"))
    assert refused.value.code == "too_many_rows"


# --- .xlsx ------------------------------------------------------------------


def test_xlsx_with_dates_floats_and_text_amounts() -> None:
    data = xlsx(
        [
            [],  # an empty first row: row numbers are still the sheet's
            ["Date", "Description", "Reference", "Amount", "Balance"],
            [datetime(2026, 11, 2), "Kafe", "R1", 12.3, 1000.1],  # numbers stored as numbers
            ["03.11.2026", "Qira", "R2", "-1.234,50", None],  # text cells typed the Kosovo way
            [datetime(2026, 11, 4, 9, 30), "Kafe", "R3", -2, None],
        ]
    )
    result = parse_bank_statement(data)

    assert result.ok
    assert [r.row_no for r in result.rows] == [3, 4, 5]
    assert amounts(result) == ["12.30", "-1234.50", "-2.00"]  # never 12.299999
    assert [r.fields["booking_date"] for r in result.rows] == ["2026-11-02", "2026-11-03", "2026-11-04"]
    assert result.rows[0].fields["balance"] == "1000.10"


def test_xlsx_with_a_formula_is_refused() -> None:
    data = xlsx([["Date", "Description", "Amount"], [datetime(2026, 11, 2), "Kafe", 5], [datetime(2026, 11, 3), "Total", "=SUM(C2:C2)"]])
    with pytest.raises(ImportRefused) as refused:
        parse_bank_statement(data)
    assert refused.value.code == "formula_refused"


def test_xlsx_with_macros_is_refused() -> None:
    plain = xlsx([["Date", "Amount"], [datetime(2026, 11, 2), 5]])
    out = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(plain)) as source, zipfile.ZipFile(out, "w") as target:
        for item in source.infolist():
            target.writestr(item, source.read(item.filename))
        target.writestr("xl/vbaProject.bin", b"fake macro")
    with pytest.raises(ImportRefused) as refused:
        parse_bank_statement(out.getvalue())
    assert refused.value.code == "macros_refused"


def test_a_workbook_that_expands_too_much_is_refused(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(table_module, "MAX_UNZIPPED_BYTES", 100)
    with pytest.raises(ImportRefused) as refused:
        parse_bank_statement(xlsx([["Date", "Amount"], [datetime(2026, 11, 2), 5]]))
    assert refused.value.code == "file_too_large"


def test_a_broken_zip_is_refused() -> None:
    with pytest.raises(ImportRefused) as refused:
        parse_bank_statement(b"PK\x03\x04 this is not a workbook")
    assert refused.value.code == "bad_xlsx"
