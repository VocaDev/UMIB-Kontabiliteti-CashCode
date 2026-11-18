"""Money, dates and line hashes: the odd ways people write them (#123)."""

from __future__ import annotations

from datetime import date
from decimal import Decimal

import pytest

from kontix_ai.imports.common import line_hash, money_str, normalise, parse_date, parse_money


@pytest.mark.parametrize(
    "text, expected",
    [
        ("1.234,56", "1234.56"),  # Kosovo style
        ("1,234.56", "1234.56"),  # English style
        ("1234,56", "1234.56"),
        ("1234.56", "1234.56"),
        ("2,00", "2.00"),
        ("0,5", "0.50"),
        (",50", "0.50"),
        ("1.234", "1234.00"),  # one separator + 3 digits is a thousands mark
        ("1,234", "1234.00"),
        ("12.345.678", "12345678.00"),
        ("1'234.50", "1234.50"),
        ("1 234,50 EUR", "1234.50"),
        ("1 234,50", "1234.50"),  # no-break space
        ("€ 12.5", "12.50"),
        ("-12,30", "-12.30"),
        ("−12,30", "-12.30"),  # unicode minus
        ("(12,30)", "-12.30"),  # accountant's negative
        ("12,30-", "-12.30"),  # trailing minus
        ("+5", "5.00"),
        ("1.234,560", "1234.56"),  # extra zero decimals are harmless
        ("0", "0.00"),
    ],
)
def test_parse_money_accepts(text: str, expected: str) -> None:
    assert money_str(parse_money(text)) == expected


@pytest.mark.parametrize("text", ["", "abc", "12,3x", "1.2.3,4", "1,23,4", "1.234,567", "0,123", "--5", ",", "1,234,5", "12 345 EUR x"])
def test_parse_money_rejects(text: str) -> None:
    with pytest.raises(ValueError):
        parse_money(text)


def test_money_is_a_decimal_never_a_float() -> None:
    assert isinstance(parse_money("0,10"), Decimal)
    assert parse_money("0,10") + parse_money("0,20") == Decimal("0.30")


@pytest.mark.parametrize(
    "text",
    ["02.11.2026", "2.11.2026", "02/11/2026", "02-11-2026", "2026-11-02", "02.11.26", "20261102", "2026-11-02 14:30:00", "2026-11-02T14:30:00Z", "02.11.2026 08:15"],
)
def test_parse_date_accepts_day_first_and_iso(text: str) -> None:
    assert parse_date(text) == date(2026, 11, 2)


@pytest.mark.parametrize("text", ["", "31.02.2026", "2026-13-01", "11/31/2026", "02.11.1850", "yesterday", "2026-11"])
def test_parse_date_rejects(text: str) -> None:
    with pytest.raises(ValueError):
        parse_date(text)


def test_normalise_drops_accents_case_and_punctuation() -> None:
    assert normalise("Përshkrimi") == "pershkrimi"
    assert normalise(" Data e valutës ") == "dataevalutes"
    assert normalise("Name (SQ)") == "namesq"


def test_line_hash_tells_two_equal_lines_apart_and_is_repeatable() -> None:
    a = line_hash("f" * 64, 3, "REF-001")
    assert a == line_hash("f" * 64, 3, "REF-001")  # same file twice: same hash, so the line is skipped
    assert a != line_hash("f" * 64, 4, "REF-001")  # two equal coffees: different row
    assert a != line_hash("e" * 64, 3, "REF-001")  # another statement
    assert line_hash("f" * 64, 3, None) == line_hash("f" * 64, 3, "")
