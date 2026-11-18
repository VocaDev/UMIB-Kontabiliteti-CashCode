"""camt.053 statements (#123): the sample, odd entries, and a hostile file."""

from __future__ import annotations

from pathlib import Path

import pytest

from kontix_ai.imports import ImportRefused, parse_bank_statement, parse_camt053

SAMPLE = (Path(__file__).parent / "fixtures" / "imports" / "camt053_sample.xml").read_text(encoding="utf-8")
NS = "urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"


def parse(xml: str):
    return parse_camt053(xml.encode("utf-8"))


def test_sample_statement() -> None:
    result = parse_bank_statement(SAMPLE.encode("utf-8"))  # told apart from a CSV by its bytes

    assert result.ok
    assert [r.row_no for r in result.rows] == [1, 2, 3]
    assert [r.fields["amount"] for r in result.rows] == ["250.00", "-80.50", "-19.50"]
    assert [r.fields["booking_date"] for r in result.rows] == ["2026-11-02", "2026-11-03", "2026-11-03"]
    assert [r.fields["value_date"] for r in result.rows] == ["2026-11-02", "2026-11-04", "2026-11-03"]
    assert [r.fields["counterparty"] for r in result.rows] == ["Klient Shembull Sh.p.k.", "Furnitori Shembull", None]  # debtor for money in, creditor for money out
    assert [r.fields["reference"] for r in result.rows] == ["BNK-0001", "2", "3"]
    assert [r.fields["description"] for r in result.rows] == ["Fature 2026-014", "Fature blerje 55 Nov", "Komision mujor"]
    assert len({r.fields["line_hash"] for r in result.rows}) == 3
    assert result.summary == {
        "opening_balance": "1000.00",
        "closing_balance": "1150.00",
        "currency": "EUR",
        "iban": "XK051234567890123456",
        "from_date": "2026-11-02",
        "to_date": "2026-11-03",
        "line_count": 3,
        "order": "oldest_first",
    }


def test_opening_plus_lines_must_equal_closing() -> None:
    result = parse(SAMPLE.replace('<Amt Ccy="EUR">1150.00</Amt>', '<Amt Ccy="EUR">1151.00</Amt>'))
    assert [(e.row_no, e.code) for e in result.errors] == [(0, "balance_mismatch")]


def test_a_bad_entry_is_an_error_and_the_others_survive() -> None:
    result = parse(SAMPLE.replace('<Amt Ccy="EUR">80.50</Amt>', '<Amt Ccy="EUR">80,50</Amt>'))
    assert [(e.row_no, e.code) for e in result.errors] == [(2, "bad_amount")]
    assert [r.row_no for r in result.rows] == [1, 3]


def test_amount_with_a_dot_is_never_read_as_thousands() -> None:
    result = parse(SAMPLE.replace('<Amt Ccy="EUR">250.00</Amt>', '<Amt Ccy="EUR">1.234</Amt>'))
    assert result.errors[0].code == "bad_amount"  # XML decimals use a dot: 1.234 would be 1,234 cents' worth of nonsense, so it is refused


def test_reversal_flips_the_sign() -> None:
    result = parse(SAMPLE.replace("<Sts>BOOK</Sts>", "<RvslInd>true</RvslInd><Sts>BOOK</Sts>", 1))
    assert result.rows[0].fields["amount"] == "-250.00"


def test_bad_indicator_and_missing_date() -> None:
    result = parse(SAMPLE.replace("<CdtDbtInd>DBIT</CdtDbtInd>", "<CdtDbtInd>XXXX</CdtDbtInd>", 1))
    assert result.errors[0].code == "bad_indicator"
    result = parse(SAMPLE.replace("<BookgDt><Dt>2026-11-02</Dt></BookgDt><ValDt><Dt>2026-11-02</Dt></ValDt>", ""))
    assert result.errors[0].code == "bad_date"


# --- hostile or wrong files --------------------------------------------------

BILLION_LAUGHS = f"""<?xml version="1.0"?>
<!DOCTYPE lolz [
  <!ENTITY lol "lol">
  <!ENTITY lol1 "&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;">
  <!ENTITY lol2 "&lol1;&lol1;&lol1;&lol1;&lol1;&lol1;&lol1;&lol1;&lol1;&lol1;">
  <!ENTITY lol3 "&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;">
]>
<Document xmlns="{NS}"><BkToCstmrStmt><Stmt><Id>&lol3;</Id></Stmt></BkToCstmrStmt></Document>"""

EXTERNAL_ENTITY = f"""<?xml version="1.0"?>
<!DOCTYPE d [<!ENTITY secret SYSTEM "file:///etc/passwd">]>
<Document xmlns="{NS}"><BkToCstmrStmt><Stmt><Id>&secret;</Id></Stmt></BkToCstmrStmt></Document>"""


@pytest.mark.parametrize("xml", [BILLION_LAUGHS, EXTERNAL_ENTITY], ids=["entity bomb", "external entity"])
def test_entity_bomb_and_external_entities_are_refused(xml: str) -> None:
    with pytest.raises(ImportRefused) as refused:
        parse_bank_statement(xml.encode())
    assert refused.value.code == "xml_refused"


def test_not_xml_and_not_camt_and_several_statements_are_refused() -> None:
    cases = {
        "bad_xml": "<Document xmlns='x'><oops></Document>",
        "not_camt053": "<Document xmlns='urn:iso:std:iso:20022:tech:xsd:pain.001.001.03'/>",
        "no_rows": f"<Document xmlns='{NS}'><BkToCstmrStmt/></Document>",
    }
    for code, xml in cases.items():
        with pytest.raises(ImportRefused) as refused:
            parse(xml)
        assert refused.value.code == code

    start, end = SAMPLE.index("<Stmt>"), SAMPLE.index("</Stmt>") + len("</Stmt>")
    two = SAMPLE[:end] + SAMPLE[start:end] + SAMPLE[end:]
    with pytest.raises(ImportRefused) as refused:
        parse(two)
    assert refused.value.code == "multiple_statements"
