"""Chart of accounts and opening balances (#123)."""

from __future__ import annotations

import io
from pathlib import Path

import pytest
from openpyxl import Workbook

from kontix_ai.imports import ImportRefused, parse_chart_of_accounts, parse_opening_balances

FIXTURES = Path(__file__).parent / "fixtures" / "imports"
CHART_HEADER = "code,name_sq,name_en,type,parent\n"


def errors_by_row(result) -> dict[int, str]:
    return {e.row_no: e.code for e in result.errors}


def xlsx(rows: list[list]) -> bytes:
    wb = Workbook()
    for row in rows:
        wb.active.append(row)
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()


# --- chart of accounts ---------------------------------------------------------


def test_chart_sample() -> None:
    result = parse_chart_of_accounts((FIXTURES / "chart_of_accounts.csv").read_bytes())

    assert result.ok
    assert result.kind == "chart_of_accounts"
    assert [r.row_no for r in result.rows] == [2, 3, 4, 5, 6, 7]
    assert result.rows[1].fields == {"code": "1200", "name_sq": "Pajisjet", "name_en": "Equipment", "type": "asset", "parent": "1000"}
    assert result.rows[0].fields["parent"] is None
    assert result.rows[3].fields["name_sq"] == "Furnitorët"


def test_the_starter_chart_of_the_repo_parses_without_errors() -> None:
    seed = Path(__file__).parents[3] / "data" / "seed" / "chart-of-accounts.csv"
    result = parse_chart_of_accounts(seed.read_bytes())
    assert result.ok
    assert len(result.rows) == 45  # the 45 accounts of the template (notes/database.md)


def test_albanian_headers_and_types_and_one_name_column() -> None:
    data = "Kodi;Emri;Lloji\r\n1200;Pajisjet;Aktiv\r\n4010;Furnitorët;Detyrim\r\n3100;Kapitali;Kapital\r\n7100;Shitjet;Të ardhura\r\n6100;Qiraja;Shpenzime\r\n".encode("utf-8-sig")
    result = parse_chart_of_accounts(data)
    assert result.ok
    assert [r.fields["type"] for r in result.rows] == ["asset", "liability", "equity", "revenue", "expense"]
    assert result.rows[0].fields["name_sq"] == result.rows[0].fields["name_en"] == "Pajisjet"  # one name fills both


def test_only_one_language_copies_to_the_other() -> None:
    result = parse_chart_of_accounts(b"code,name_en,type\n1200,Equipment,asset\n")
    assert result.rows[0].fields["name_sq"] == "Equipment"


def test_chart_row_errors() -> None:
    data = (
        CHART_HEADER
        + "1200,Pajisjet,Equipment,asset,\n"  # 2 ok
        + "12a0,Bad code,Bad code,asset,\n"  # 3
        + "1200,Again,Again,asset,\n"  # 4 duplicate code
        + "1300,Typo,Typo,assett,\n"  # 5
        + "1400,Own parent,Own parent,asset,1400\n"  # 6
        + ",No code,No code,asset,\n"  # 7
        + "1500,,,asset,\n"  # 8 no name
        + "1600,Odd parent,Odd parent,asset,x1\n"  # 9
    ).encode()
    result = parse_chart_of_accounts(data)
    assert errors_by_row(result) == {3: "bad_account_code", 4: "duplicate_row", 5: "bad_type", 6: "bad_parent", 7: "missing_code", 8: "missing_name", 9: "bad_parent"}
    assert [r.row_no for r in result.rows] == [2]


def test_chart_without_a_type_column_is_refused() -> None:
    with pytest.raises(ImportRefused) as refused:
        parse_chart_of_accounts(b"code,name_sq\n1200,Pajisjet\n")
    assert refused.value.code == "bad_header"


def test_chart_from_excel_with_numeric_codes() -> None:
    result = parse_chart_of_accounts(xlsx([["code", "name_sq", "name_en", "type"], [1200, "Pajisjet", "Equipment", "asset"], [1210.0, "Automjetet", "Vehicles", "asset"]]))
    assert [r.fields["code"] for r in result.rows] == ["1200", "1210"]  # 1200 is a code, not a number with a decimal point


def test_chart_with_a_formula_is_refused() -> None:
    with pytest.raises(ImportRefused) as refused:
        parse_chart_of_accounts((CHART_HEADER + '1200,"=1+1",Equipment,asset,\n').encode())
    assert refused.value.code == "formula_refused"


def test_chart_rejects_an_xml_file() -> None:
    with pytest.raises(ImportRefused) as refused:
        parse_chart_of_accounts(b"<?xml version='1.0'?><a/>")
    assert refused.value.code == "unsupported_file"


# --- opening balances -----------------------------------------------------------


def test_opening_balances_sample_is_balanced() -> None:
    result = parse_opening_balances((FIXTURES / "opening_balances.csv").read_bytes())

    assert result.ok
    assert result.kind == "opening_balances"
    assert [r.fields["code"] for r in result.rows] == ["2610", "2410", "4010", "3100"]
    assert result.rows[0].fields == {"code": "2610", "debit": "1000.00", "credit": "0.00", "partner_nui": None}
    assert result.rows[2].fields["credit"] == "200.00"
    assert result.rows[2].fields["partner_nui"] == "822222222"
    assert result.summary == {"total_debit": "1350.50", "total_credit": "1350.50", "balanced": True, "line_count": 4}


def test_unbalanced_file_is_shown_not_refused() -> None:
    result = parse_opening_balances(b"code,debit,credit\n2610,100.00,\n3100,,99.99\n")
    assert result.ok  # the rows are fine; the draft will carry the reason
    assert result.summary["balanced"] is False
    assert (result.summary["total_debit"], result.summary["total_credit"]) == ("100.00", "99.99")


def test_opening_balance_row_errors() -> None:
    data = (
        "code;debit;credit;partner_nui\n"
        "2610;100,00;;\n"  # 2 ok
        "2410;-5,00;;\n"  # 3 negative
        "2411;1,00;2,00;\n"  # 4 both
        "2412;;;\n"  # 5 nothing
        "2413;10,00;;12345\n"  # 6 NUI
        "2414;abc;;\n"  # 7
        "2610;100,00;;\n"  # 8 duplicate of line 2
        "2610;100,00;;811111111\n"  # 9 same account, a partner: fine
    ).encode()
    result = parse_opening_balances(data)
    assert errors_by_row(result) == {3: "negative_amount", 4: "both_in_out", 5: "zero_amount", 6: "bad_nui", 7: "bad_amount", 8: "duplicate_row"}
    assert [r.row_no for r in result.rows] == [2, 9]


def test_opening_balances_need_both_columns() -> None:
    with pytest.raises(ImportRefused) as refused:
        parse_opening_balances(b"code,debit\n2610,1.00\n")
    assert refused.value.code == "bad_header"


def test_opening_balances_from_excel() -> None:
    result = parse_opening_balances(xlsx([["code", "debit", "credit", "partner_nui"], [2610, 1000.5, None, None], [3100, None, "1.000,50", None]]))
    assert result.ok
    assert result.summary["balanced"] is True
